import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { connect,migrate } from '../server/db.js';
import { makeApp } from '../server/app.js';

async function database() {
  if (!process.env.TEST_DATABASE_URL) {
    const engine = new PGlite();
    await engine.exec(await readFile(new URL('../server/schema.sql',import.meta.url),'utf8'));
    return { db:engine, close:()=>engine.close() };
  }
  // A temporary schema avoids touching the database's other tables.
  const schema = 'sweety_test_' + randomUUID().replaceAll('-','');
  const admin=connect(process.env.TEST_DATABASE_URL);
  const db=connect(process.env.TEST_DATABASE_URL,{options:'-c search_path='+schema});
  await admin.query('CREATE SCHEMA '+schema);
  await migrate(db);
  return {db,close:async()=>{await db.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();}};
}

test('API: registration, login, reading CRUD, isolation, limits and report ranges',async t=>{
  const {db,close}=await database();
  const app=makeApp(db,{timezone:'Asia/Kolkata',clock:()=>new Date('2026-12-08T08:00:00Z')});
  const server=app.listen(0,'127.0.0.1');
  const canListen=await new Promise((resolve,reject)=>{ server.once('listening',resolve);server.once('error',reject); }).then(()=>true);
  assert.ok(canListen);
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await close();});
  const base='http://127.0.0.1:'+server.address().port+'/api';
  async function call(path,{method='GET',cookie,body,headers={}}={}) {
    const response=await fetch(base+path,{method,headers:{
      ...(cookie?{cookie}:{}),...(body!==undefined?{'content-type':'application/json'}:{}),...headers},
      body:body===undefined?undefined:JSON.stringify(body)});
    return { status:response.status, data:response.status===204?null:await response.json(),
      setCookie:response.headers.get('set-cookie'), cache:response.headers.get('cache-control') };
  }
  const post=(path,body,cookie)=>call(path,{method:'POST',body,cookie});
  const register=(email)=>post('/auth/register',{name:'Demo Test',email,password:'valid-password'});
  const dashboard=(cookie,date='2026-12-08')=>call('/dashboard?date='+date,{cookie});
  assert.equal((await dashboard()).status,401);
  assert.equal((await call('/auth/register',{method:'POST',body:{},headers:{'sec-fetch-site':'cross-site'}})).status,415);
  const one=await register('ONE@example.test');
  const two=await register('two@example.test');
  assert.equal(one.status,201);
  assert.equal(two.status,201);
  assert.match(one.setCookie,/HttpOnly/i);
  assert.match(one.setCookie,/SameSite=Strict/i);
  assert.equal(one.cache,'no-store');
  const alice=one.setCookie.split(';')[0], bob=two.setCookie.split(';')[0];
  const {rows:[record]}=await db.query('SELECT password_hash,email FROM users WHERE id=$1',[one.data.user.id]);
  assert.match(record.password_hash,/^\$2[aby]\$/);
  assert.equal(record.email,'one@example.test');
  assert.ok(!('password_hash' in one.data.user));
  assert.equal((await register('one@example.test')).status,409);
  assert.equal((await post('/auth/login',{email:'one@example.test',password:'wrong-password'})).status,401);
  const login=await post('/auth/login',{email:'one@example.test',password:'valid-password'});
  assert.equal(login.status,200);
  assert.equal((await call('/auth/session',{cookie:login.setCookie.split(';')[0]})).status,200);
  const add=(date,slot,glucose,cookie=alice)=>post('/readings',{date,slot,glucose},cookie);
  const bad=await add('2026-12-09',1,100);
  assert.equal(bad.status,400);
  assert.match(bad.data.message,/future/);
  for (const invalid of [39, 601, 100.5, '', '100'])
    assert.equal((await add('2026-12-08',1,invalid)).status,400);
  const first=await add('2026-12-08',1,99);
  assert.equal(first.status,201);
  const id=first.data.reading.id;
  const duplicate=await add('2026-12-08',1,100);
  assert.equal(duplicate.status,409);
  assert.match(duplicate.data.message,/already have/);
  const race=await Promise.all([add('2026-12-08',2,130),add('2026-12-08',2,130)]);
  assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  assert.equal((await add('2026-12-08',3,140)).status,201);
  assert.equal((await add('2026-12-08',4,102)).status,201);
  assert.match((await add('2026-12-08',4,111)).data.message,/only 4/);
  assert.equal((await add('2026-12-08',5,111)).status,400);
  assert.equal((await add('2026-12-01',1,80)).status,201);
  assert.equal((await add('2026-11-30',1,120)).status,201);
  assert.equal((await add('2026-10-31',1,500)).status,201);
  assert.equal((await dashboard(bob)).data.reports.daily.count,0);
  assert.equal((await add('2026-12-08',1,200,bob)).status,201);
  assert.equal((await call('/readings/'+id,{method:'DELETE',body:{},cookie:bob})).status,404);
  assert.equal((await call('/readings/'+id,{method:'PUT',body:{date:'2026-12-08',slot:1,glucose:100},cookie:bob})).status,404);
  const {reports}= (await dashboard(alice)).data;
  assert.deepEqual([reports.daily.count,reports.daily.low,reports.daily.high,reports.daily.average],[4,99,140,117.8]);
  assert.deepEqual(reports.daily.readings.map(r=>r.slot),[1,2,3,4]);
  assert.deepEqual(reports.monthToDate.range,['2026-12-01','2026-12-08']);
  assert.deepEqual([reports.monthToDate.count,reports.monthToDate.average],[5,110.2]);
  assert.deepEqual(reports.monthly.range,['2026-11-01','2026-11-30']);
  assert.deepEqual([reports.monthly.count,reports.monthly.low],[1,120]);
  const changed=await call('/readings/'+id,{method:'PUT',body:{date:'2026-12-07',slot:3,glucose:100},cookie:alice});
  assert.equal(changed.status,200);
  assert.equal((await dashboard(alice,'2026-12-07')).data.reports.daily.readings[0].id,id);
  assert.equal((await call('/readings/'+id,{method:'DELETE',body:{},cookie:alice})).status,204);
  assert.equal((await dashboard(alice,'2026-12-07')).data.reports.daily.average,null);
  assert.equal((await post('/auth/logout',{},alice)).status,204);
  assert.equal((await dashboard(alice)).status,401);
});
