import type Parser from 'rss-parser';
import { pool } from './db';
import { AWS_WHATS_NEW, FEEDS, Feed, fetchFeed } from './feeds';
import { sendPushNotifications } from './notifications';

// 過去の全記事を返すフィードもあるので、新しいほうからこの件数だけ見る
const MAX_ITEMS = 100;
const MAX_SUMMARY = 3000;
// これより古い記事がフィードに現れても、新着として通知しない
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const AWS_SERVICES = [
  'Lambda', 'EC2', 'S3', 'RDS', 'DynamoDB', 'CloudFront', 'ECS', 'EKS',
  'Bedrock', 'SageMaker', 'CloudWatch', 'IAM', 'VPC', 'Route 53', 'SNS',
  'SQS', 'API Gateway', 'Amplify', 'CodePipeline', 'CodeBuild',
];

// 「specs」のECSや「records」のRDSを拾わないよう、単語単位で照合する（複数形の s は許す）
const SERVICE_PATTERNS = AWS_SERVICES.map(name => ({
  name,
  pattern: new RegExp(`(?<![a-z0-9])${name}s?(?![a-z0-9])`, 'i'),
}));

export function extractServices(title: string, summary: string): string[] {
  const text = `${title} ${summary}`;
  return SERVICE_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}

let running: Promise<void> | null = null;

// 定期実行と手動実行が重なっても二重に保存しないよう、実行中なら同じ処理を待つ
export function fetchAndStoreAnnouncements(): Promise<void> {
  running ??= run().finally(() => { running = null; });
  return running;
}

// 1つの取得元が失敗しても、ほかの取得元は続ける
async function run() {
  console.log('Fetching feeds...');
  const results = await Promise.allSettled(FEEDS.map(feed => fetchFeed(feed)));
  for (const [i, result] of results.entries()) {
    const feed = FEEDS[i];
    try {
      if (result.status === 'rejected') throw result.reason;
      await storeNewItems(feed, result.value);
    } catch (err) {
      console.error(`Fetch failed: ${feed.id}:`, err);
    }
  }
}

async function storeNewItems(feed: Feed, feedItems: Parser.Item[]) {
  const publishedAt = (item: Parser.Item) => {
    const date = new Date(item.isoDate ?? item.pubDate ?? '');
    return Number.isNaN(date.getTime()) ? new Date() : date;
  };
  const items = feedItems
    .map(item => ({ ...item, date: publishedAt(item) }))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, MAX_ITEMS);

  // 取得元を足した直後は全件が新着になるため、保存だけして通知しない
  const existing = await pool.query('SELECT id FROM announcements WHERE source = $1 LIMIT 1', [feed.id]);
  const isFirstRun = existing.rows.length === 0;
  const newItems: { title: string; services: string[]; link: string }[] = [];

  for (const item of items) {
    // Atomの id は guid に入らないので link を使う
    const id = item.guid || item.link || '';
    if (!id || !item.title || !item.link) continue;

    const exists = await pool.query('SELECT id FROM announcements WHERE id = $1', [id]);
    if (exists.rows.length > 0) continue;

    const summary = (item.contentSnippet || '').slice(0, MAX_SUMMARY);
    const services = extractServices(item.title, summary);
    const skipNotify = isFirstRun || Date.now() - item.date.getTime() > MAX_AGE_MS;
    await pool.query(
      `INSERT INTO announcements (id, source, title, summary, link, published_at, services, notified_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, feed.id, item.title.trim(), summary, item.link, item.date, services, skipNotify ? new Date() : null]
    );

    if (skipNotify) continue;
    newItems.push({ title: item.title, services, link: item.link });
    console.log(`New [${feed.id}]: ${item.title}`);
  }

  // アプリのプッシュ通知はAWSの新機能だけを対象にする
  if (feed.id === AWS_WHATS_NEW && newItems.length > 0) {
    try {
      await sendPushNotifications(newItems);
    } catch (err) {
      console.error('Expo push failed:', err);
    }
  }
}
