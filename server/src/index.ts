import express from 'express';
import cron from 'node-cron';
import { initDb, pool } from './db';
import { fetchAndStoreAnnouncements } from './rss';

const app = express();
app.use(express.json());

// デバイストークン登録
app.post('/devices', async (req, res) => {
  const { token, subscribedServices = [] } = req.body;
  if (!token) return res.status(400).json({ error: 'token required' });

  await pool.query(
    `INSERT INTO device_tokens (token, subscribed_services)
     VALUES ($1, $2)
     ON CONFLICT (token) DO UPDATE SET subscribed_services = $2`,
    [token, subscribedServices]
  );
  res.json({ ok: true });
});

// アナウンス一覧取得
app.get('/announcements', async (req, res) => {
  const limit = parseInt(req.query.limit as string) || 50;
  const service = req.query.service as string | undefined;

  const { rows } = service
    ? await pool.query(
        'SELECT * FROM announcements WHERE $1 = ANY(services) ORDER BY published_at DESC LIMIT $2',
        [service, limit]
      )
    : await pool.query(
        'SELECT * FROM announcements ORDER BY published_at DESC LIMIT $1',
        [limit]
      );

  res.json(rows);
});

// 利用可能なサービス一覧
app.get('/services', async (_req, res) => {
  const { rows } = await pool.query('SELECT services FROM announcements');
  const all = rows.flatMap(r => r.services as string[]);
  const unique = [...new Set(all)].sort();
  res.json(unique);
});

// 手動トリガー（内部専用）
app.post('/fetch', async (req, res) => {
  const secret = req.headers['x-internal-secret'];
  if (!process.env.INTERNAL_SECRET || secret !== process.env.INTERNAL_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  await fetchAndStoreAnnouncements();
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;

async function main() {
  await initDb();
  await fetchAndStoreAnnouncements();

  // 15分ごとにRSSをチェック
  cron.schedule('*/15 * * * *', fetchAndStoreAnnouncements);

  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

main().catch(console.error);
