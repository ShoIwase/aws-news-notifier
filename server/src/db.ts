import { Pool } from 'pg';

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT,
      link TEXT NOT NULL,
      published_at TIMESTAMPTZ NOT NULL,
      services TEXT[] DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS device_tokens (
      id SERIAL PRIMARY KEY,
      token TEXT UNIQUE NOT NULL,
      subscribed_services TEXT[] DEFAULT '{}',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // Discordへ送信済みかどうか。列を足した時点の既存行は送信済みとして扱い（DEFAULT NOW()）、
  // その後に入る行は未送信（NULL）から始める。
  await pool.query(
    'ALTER TABLE announcements ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ DEFAULT NOW()'
  );
  await pool.query('ALTER TABLE announcements ALTER COLUMN notified_at DROP DEFAULT');
  console.log('DB initialized');
}
