require('dotenv').config();
const fs = require('fs'), path = require('path');
const { Pool } = require('pg');
const DIR = path.join(__dirname, 'migrations');
async function run() {
  if (!process.env.DATABASE_URL) { console.error('DATABASE_URL not set'); process.exit(1); }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false });
  // Supabase CLI maintains its own canonical migration history. This legacy
  // runner uses public.schema_migrations and must never replay SQL against a
  // database already managed by Supabase migrations.
  const supabaseLedger = await pool.query("SELECT to_regclass('supabase_migrations.schema_migrations') AS table_name");
  if (supabaseLedger.rows[0] && supabaseLedger.rows[0].table_name) {
    const history = await pool.query('SELECT count(*)::int AS count FROM supabase_migrations.schema_migrations');
    if (history.rows[0].count > 0) {
      console.error('Refusing to run: Supabase migration history exists. Use the tracked Supabase migration workflow; this legacy runner uses a separate ledger and could replay applied SQL.');
      await pool.end();
      process.exitCode = 1;
      return;
    }
  }
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (filename VARCHAR(255) PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const applied = new Set((await pool.query('SELECT filename FROM schema_migrations')).rows.map(r => r.filename));
  const pending = fs.readdirSync(DIR).filter(f => f.endsWith('.sql')).sort().filter(f => !applied.has(f));
  if (!pending.length) { console.log('No pending migrations.'); await pool.end(); return; }
  for (const file of pending) {
    console.log(`Applying ${file}...`);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(fs.readFileSync(path.join(DIR, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`  ok ${file}`);
    } catch (err) { await client.query('ROLLBACK'); console.error(`  FAILED: ${err.message}`); throw err; }
    finally { client.release(); }
  }
  console.log(`Done. Applied ${pending.length} migration(s).`);
  await pool.end();
}
run().catch(err => { console.error(err); process.exit(1); });
