import cron from 'node-cron';
import { app } from './app';
import { initDb } from './db';
import { sendDigest } from './discord';
import { fetchAndStoreAnnouncements } from './rss';

const PORT = process.env.PORT || 3000;

// 通知する時刻（日本時間）
const NOTIFY_CRON = process.env.NOTIFY_CRON || '0 8,12,19 * * *';

let retryDigest = false;

// 失敗してもサーバーは止めず、次の回に任せる
async function runDigest() {
  try {
    await fetchAndStoreAnnouncements();
    retryDigest = !await sendDigest();
  } catch (err) {
    retryDigest = true;
    console.error('Digest failed:', err);
  }
}

async function runFetch() {
  // 前回の通知に失敗していたら、次の通知時刻を待たずに送り直す
  if (retryDigest) return runDigest();
  try {
    await fetchAndStoreAnnouncements();
  } catch (err) {
    console.error('Fetch failed:', err);
  }
}

async function main() {
  await initDb();
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

  // 件数の少ないフィードから記事が流れて消える前に、30分ごとに保存しておく
  cron.schedule('*/30 * * * *', runFetch);
  cron.schedule(NOTIFY_CRON, runDigest, { timezone: 'Asia/Tokyo' });
  await runFetch();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
