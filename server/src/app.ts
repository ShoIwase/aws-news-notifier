import express, { RequestHandler } from 'express';
import { pool } from './db';
import { sendDigest } from './discord';
import { fetchAndStoreAnnouncements } from './rss';

export const app = express();

// 記事の一覧（新しい順）
app.get('/announcements', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 50, 1), 500);
  const { rows } = await pool.query('SELECT * FROM announcements ORDER BY published_at DESC LIMIT $1', [limit]);
  res.json(rows);
});

// 手動トリガー（内部専用）
const requireSecret: RequestHandler = (req, res, next) => {
  const secret = req.headers['x-internal-secret'];
  if (!process.env.INTERNAL_SECRET || secret !== process.env.INTERNAL_SECRET) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
};

app.post('/fetch', requireSecret, async (_req, res) => {
  await fetchAndStoreAnnouncements();
  res.json({ ok: true });
});

app.post('/notify', requireSecret, async (_req, res) => {
  const ok = await sendDigest();
  res.status(ok ? 200 : 502).json({ ok });
});
