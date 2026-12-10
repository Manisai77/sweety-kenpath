import { connect, migrate } from './db.js';
const db = connect(process.env.DATABASE_URL);
try { await migrate(db); console.log('Database tables are ready.'); }
finally { await db.end(); }

