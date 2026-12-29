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

  // 日本語の見出しと要約（要約していない記事は NULL）
  await pool.query('ALTER TABLE announcements ADD COLUMN IF NOT EXISTS title_ja TEXT');
  await pool.query('ALTER TABLE announcements ADD COLUMN IF NOT EXISTS summary_ja TEXT');

  // 取得元（feeds.ts の id）。複数の取得元に対応する前の行はすべてAWSの新機能
  await pool.query(
    "ALTER TABLE announcements ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'aws-whats-new'"
  );
  console.log('DB initialized');
}
