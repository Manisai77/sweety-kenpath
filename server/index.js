import { makeApp } from './app.js';
import { connect } from './db.js';
const db = connect(process.env.DATABASE_URL);
const app = makeApp(db);
const port = Number(process.env.PORT || 3001);
await db.query('SELECT 1');
const server = app.listen(port, '127.0.0.1', () => console.log(`Sweety API: http://localhost:${port}`));
function stop() { server.close(async () => { await db.end(); }); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

