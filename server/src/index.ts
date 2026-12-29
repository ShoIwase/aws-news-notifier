import cron from 'node-cron';
import { app } from './app';
import { initDb } from './db';
import { fetchAndStoreAnnouncements } from './rss';

const PORT = process.env.PORT || 3000;

// 取得に失敗してもサーバーは止めず、次の回に任せる
async function runFetch() {
  try {
    await fetchAndStoreAnnouncements();
  } catch (err) {
    console.error('Fetch failed:', err);
  }
}

async function main() {
  await initDb();
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

  // 15分ごとにRSSをチェック
  cron.schedule('*/15 * * * *', runFetch);
  await runFetch();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
