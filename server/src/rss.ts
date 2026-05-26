import Parser from 'rss-parser';
import { pool } from './db';
import { sendPushNotifications } from './notifications';

const parser = new Parser();
const AWS_RSS_URL = 'https://aws.amazon.com/new/feed/';

const AWS_SERVICES = [
  'Lambda', 'EC2', 'S3', 'RDS', 'DynamoDB', 'CloudFront', 'ECS', 'EKS',
  'Bedrock', 'SageMaker', 'CloudWatch', 'IAM', 'VPC', 'Route 53', 'SNS',
  'SQS', 'API Gateway', 'Amplify', 'CodePipeline', 'CodeBuild',
];

export function extractServices(title: string, summary: string): string[] {
  const text = `${title} ${summary}`;
  return AWS_SERVICES.filter(svc =>
    text.toLowerCase().includes(svc.toLowerCase())
  );
}

export async function fetchAndStoreAnnouncements() {
  console.log('Fetching AWS RSS feed...');
  const feed = await parser.parseURL(AWS_RSS_URL);
  const newItems: { title: string; services: string[]; link: string }[] = [];

  for (const item of feed.items) {
    const id = item.guid || item.link || '';
    if (!id || !item.title || !item.link) continue;

    const exists = await pool.query('SELECT id FROM announcements WHERE id = $1', [id]);
    if (exists.rows.length > 0) continue;

    const services = extractServices(item.title, item.contentSnippet || '');
    await pool.query(
      `INSERT INTO announcements (id, title, summary, link, published_at, services)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, item.title, item.contentSnippet || '', item.link, item.pubDate ? new Date(item.pubDate) : new Date(), services]
    );

    newItems.push({ title: item.title, services, link: item.link });
    console.log(`New: ${item.title}`);
  }

  if (newItems.length > 0) {
    await sendPushNotifications(newItems);
  }
}
