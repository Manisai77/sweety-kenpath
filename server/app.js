import express from 'express';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SLOTS, todayIn, validDate, validateReading, reportRanges } from './domain.js';

const cookie = 'sweety_session';
const sessionMs = 7 * 24 * 60 * 60 * 1000;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const publicReading = 'id, to_char(reading_date,\'YYYY-MM-DD\') AS date, slot, glucose';
const authHash = bcrypt.hashSync('invalid-credential-sentinel', 12);

function token(req) {
  const match = (req.headers.cookie || '').match(/(?:^|;\s*)sweety_session=([a-f0-9]{64})(?:;|$)/);
  return match?.[1];
}
function credentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  return { email, password, validEmail: email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) };
}
function throttle(max, windowMs) {
  const attempts = new Map();
  let nextSweep = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextSweep) {
      for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
      nextSweep = now + windowMs;
    }
    const key = req.ip;
    const before = attempts.get(key);
    const current = before && before.until > now ? before : { count: 0, until: now + windowMs };
    if (current.count >= max) {
      res.set('Retry-After', String(Math.ceil((current.until - now) / 1000)));
      return res.status(429).json({ message: 'Too many attempts. Please try again shortly.' });
    }
    current.count++;
    attempts.set(key, current);
    next();
  };
}

export function makeApp(db, { timezone = process.env.APP_TIME_ZONE || 'Asia/Kolkata',
  secure = process.env.COOKIE_SECURE === 'true', clock = () => new Date() } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ strictTransportSecurity: secure ? undefined : false,
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: secure ? [] : null } } }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && (!req.is('application/json') || req.get('Sec-Fetch-Site') === 'cross-site')) {
      return res.status(415).json({ message: 'Send a same-site JSON request.' });
    }
    next();
  });
  app.use(express.json({ limit: '16kb' }));
  const cookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/' };
  const today = () => todayIn(timezone, clock());
  const bad = (res, message, status = 400) => res.status(status).json({ message });
  const authLimit = throttle(25, 10 * 60 * 1000);
  async function startSession(user, req, res) {
    const session = randomBytes(32).toString('hex');
    const previous = token(req);
    if (previous) await db.query('DELETE FROM sessions WHERE token_hash=$1', [digest(previous)]);
    await db.query('DELETE FROM sessions WHERE expires_at <= now()');
    await db.query('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,$3)',
      [digest(session), user.id, new Date(Date.now() + sessionMs)]);
    res.cookie(cookie, session, { ...cookieOptions, maxAge: sessionMs });
  }
  async function requireUser(req,res,next) {
    const value = token(req);
    if (!value) return bad(res,'Please sign in.',401);
    const { rows: [user] } = await db.query(
      'SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at > now()',
      [digest(value)]);
    if (!user) return bad(res,'Please sign in.',401);
    req.user = user;
    next();
  }
  app.post('/api/auth/register', authLimit, async (req,res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const {email,password,validEmail} = credentials(req.body);
    if (!name || name.length > 100) return bad(res,'Enter a name between 1 and 100 characters.');
    if (!validEmail) return bad(res,'Enter a valid email address.');
    if (password.length < 8 || Buffer.byteLength(password,'utf8') > 72)
      return bad(res,'Enter a password with at least 8 characters and no more than 72 UTF-8 bytes.');
    const hash = await bcrypt.hash(password,12);
    const { rows: [user] } = await db.query(
      'INSERT INTO users (name,email,password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id,name,email',
      [name,email,hash]);
    if (!user) return bad(res,'This email is already registered. Try signing in.',409);
    await startSession(user,req,res);
    res.status(201).json({user,today:today(),timezone});
  });
  app.post('/api/auth/login', authLimit, async (req,res) => {
    const {email,password,validEmail} = credentials(req.body);
    if (!validEmail || !password || Buffer.byteLength(password,'utf8') > 72)
      return bad(res,'Email or password is incorrect.',401);
    const { rows: [record] } = await db.query('SELECT id,name,email,password_hash FROM users WHERE email=$1',[email]);
    const ok = await bcrypt.compare(password,record?.password_hash || authHash);
    if (!ok || !record) return bad(res,'Email or password is incorrect.',401);
    const { password_hash: _, ...user } = record;
    await startSession(user,req,res);
    res.json({user,today:today(),timezone});
  });
  app.get('/api/auth/session', requireUser, (req,res) => res.json({user:req.user,today:today(),timezone}));
  app.post('/api/auth/logout', async (req,res) => {
    const value = token(req);
    if (value) await db.query('DELETE FROM sessions WHERE token_hash=$1',[digest(value)]);
    res.clearCookie(cookie,cookieOptions).status(204).end();
  });
  app.get('/api/dashboard', requireUser, async (req,res) => {
    const maxDate = today();
    const date = req.query.date ?? maxDate;
    if (!validDate(date) || date > maxDate) return bad(res,'Pick a valid date that is not in the future.');
    const ranges = reportRanges(date);
    const { rows } = await db.query(`
      WITH ranges (report, start_date, end_date) AS (
        VALUES ('daily',$2::date,$3::date), ('monthToDate',$4::date,$5::date), ('monthly',$6::date,$7::date)
      )
      SELECT ranges.report, count(r.id)::int AS count, min(r.glucose)::int AS low,
        max(r.glucose)::int AS high, round(avg(r.glucose),1)::float8 AS average,
        COALESCE(json_agg(json_build_object('id',r.id,'date',to_char(r.reading_date,'YYYY-MM-DD'),'slot',r.slot,'glucose',r.glucose) ORDER BY r.slot)
          FILTER (WHERE ranges.report='daily' AND r.id IS NOT NULL), '[]'::json) AS readings
      FROM ranges
      LEFT JOIN readings r ON r.user_id=$1 AND r.reading_date BETWEEN ranges.start_date AND ranges.end_date
      GROUP BY ranges.report
    `, [req.user.id,...ranges.daily,...ranges.monthToDate,...ranges.monthly]);
    const reports = Object.fromEntries(rows.map(({ report, readings, ...stats }) =>
      [report, { range:ranges[report], ...stats, ...(report === 'daily' ? {readings} : {}) }]));
    res.json({date,today:maxDate,timezone,reports});
  });
  async function save(req,res,id) {
    const maxDate = today();
    const error = validateReading(req.body,maxDate);
    if (error) return bad(res,error);
    const {date,slot,glucose} = req.body;
    try {
      // The unique slot constraint enforces the four-per-day limit even under concurrent requests.
      const query = id
        ? `UPDATE readings SET reading_date=$2,slot=$3,glucose=$4 WHERE user_id=$1 AND id=$5 RETURNING ${publicReading}`
        : `INSERT INTO readings (user_id,reading_date,slot,glucose) VALUES ($1,$2,$3,$4) RETURNING ${publicReading}`;
      const { rows:[reading] } = await db.query(query,[req.user.id,date,slot,glucose,...(id?[id]:[])]);
      if (!reading) return bad(res,'Reading not found.',404);
      res.status(id ? 200 : 201).json({reading});
    } catch (err) {
      if (err.code !== '23505') throw err;
      const {rows:[{count}]} = await db.query(
        'SELECT count(*)::int AS count FROM readings WHERE user_id=$1 AND reading_date=$2',
        [req.user.id,date]);
      return bad(res,count === 4
        ? `You can add only 4 readings per day. You already have a ${SLOTS[slot-1]} reading for this date.`
        : `You already have a ${SLOTS[slot-1]} reading for this date.`,409);
    }
  }
  function readingId(req) {
    const n = Number(req.params.id);
    return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : null;
  }
  app.post('/api/readings',requireUser,(req,res)=>save(req,res,null));
  app.put('/api/readings/:id',requireUser,(req,res)=>{
    const id=readingId(req);
    return id ? save(req,res,id) : bad(res,'Reading not found.',404);
  });
  app.delete('/api/readings/:id',requireUser,async (req,res)=>{
    const id=readingId(req);
    if (!id) return bad(res,'Reading not found.',404);
    const { rowCount } = await db.query('DELETE FROM readings WHERE user_id=$1 AND id=$2',[req.user.id,id]);
    if (!rowCount) return bad(res,'Reading not found.',404);
    res.status(204).end();
  });
  app.use('/api',(req,res)=>bad(res,'Endpoint not found.',404));
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
  app.use((err,req,res,next)=>{
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed') return bad(res,'Invalid JSON.');
    if (err.type === 'entity.too.large') return bad(res,'Request is too large.',413);
    console.error('Sweety request failed:',err.code || err.name);
    return bad(res,'Something went wrong. Please try again.',500);
  });
  return app;
}
