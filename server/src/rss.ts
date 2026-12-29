import Parser from 'rss-parser';
import { pool } from './db';
import { notifyDiscord } from './discord';
import { sendPushNotifications } from './notifications';

const parser = new Parser();
const AWS_RSS_URL = 'https://aws.amazon.com/new/feed/';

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

// 定期実行と手動実行が重なっても二重に通知しないよう、実行中なら同じ処理を待つ
export function fetchAndStoreAnnouncements(): Promise<void> {
  running ??= run().finally(() => { running = null; });
  return running;
}

async function run() {
  try {
    await storeNewAnnouncements();
  } finally {
    // RSSの取得に失敗した回でも、前回送れなかった分は送り直す
    await notifyDiscord();
  }
}

async function storeNewAnnouncements() {
  console.log('Fetching AWS RSS feed...');
  const feed = await parser.parseURL(AWS_RSS_URL);
  const newItems: { title: string; services: string[]; link: string }[] = [];

  // 初回起動ではフィード全件が新着になるため、保存だけして通知しない
  const existing = await pool.query('SELECT id FROM announcements LIMIT 1');
  const isFirstRun = existing.rows.length === 0;

  for (const item of feed.items) {
    const id = item.guid || item.link || '';
    if (!id || !item.title || !item.link) continue;

    const exists = await pool.query('SELECT id FROM announcements WHERE id = $1', [id]);
    if (exists.rows.length > 0) continue;

    const services = extractServices(item.title, item.contentSnippet || '');
    await pool.query(
      `INSERT INTO announcements (id, title, summary, link, published_at, services, notified_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, item.title, item.contentSnippet || '', item.link,
       item.pubDate ? new Date(item.pubDate) : new Date(), services,
       isFirstRun ? new Date() : null]
    );

    newItems.push({ title: item.title, services, link: item.link });
    console.log(`New: ${item.title}`);
  }

  if (newItems.length > 0 && !isFirstRun) {
    try {
      await sendPushNotifications(newItems);
    } catch (err) {
      console.error('Expo push failed:', err);
    }
  }
}
