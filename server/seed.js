import bcrypt from 'bcryptjs';
import { connect } from './db.js';
import { todayIn } from './domain.js';
const pool = connect(process.env.DATABASE_URL);
const client = await pool.connect();
const email = 'demo@example.test';
const password = 'sweety-demo-2026';
try {
  await client.query('BEGIN');
  const hash = await bcrypt.hash(password, 12);
  const { rows: [user] } = await client.query(
    'INSERT INTO users (name,email,password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name,password_hash=EXCLUDED.password_hash RETURNING id',
    ['Demo Patient',email,hash]);
  const today = todayIn(process.env.APP_TIME_ZONE || 'Asia/Kolkata');
  await client.query(`INSERT INTO readings (user_id,reading_date,slot,glucose) VALUES
    ($1,$2::date,1,99),($1,$2::date,2,131),($1,$2::date,3,118),
    ($1,$2::date-1,1,106),($1,$2::date-1,4,128),
    ($1,date_trunc('month',$2::date)::date-3,1,102),
    ($1,date_trunc('month',$2::date)::date-2,3,144)
    ON CONFLICT (user_id,reading_date,slot) DO NOTHING`, [user.id,today]);
  await client.query('COMMIT');
  console.log(`Local demo: ${email} / ${password} (synthetic readings only)`);
} catch (error) { await client.query('ROLLBACK'); throw error; }
finally { client.release(); await pool.end(); }

