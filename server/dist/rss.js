"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchAndStoreAnnouncements = fetchAndStoreAnnouncements;
const rss_parser_1 = __importDefault(require("rss-parser"));
const db_1 = require("./db");
const notifications_1 = require("./notifications");
const parser = new rss_parser_1.default();
const AWS_RSS_URL = 'https://aws.amazon.com/new/feed/';
const AWS_SERVICES = [
    'Lambda', 'EC2', 'S3', 'RDS', 'DynamoDB', 'CloudFront', 'ECS', 'EKS',
    'Bedrock', 'SageMaker', 'CloudWatch', 'IAM', 'VPC', 'Route 53', 'SNS',
    'SQS', 'API Gateway', 'Amplify', 'CodePipeline', 'CodeBuild',
];
function extractServices(title, summary) {
    const text = `${title} ${summary}`;
    return AWS_SERVICES.filter(svc => text.toLowerCase().includes(svc.toLowerCase()));
}
async function fetchAndStoreAnnouncements() {
    console.log('Fetching AWS RSS feed...');
    const feed = await parser.parseURL(AWS_RSS_URL);
    const newItems = [];
    for (const item of feed.items) {
        const id = item.guid || item.link || '';
        if (!id || !item.title || !item.link)
            continue;
        const exists = await db_1.pool.query('SELECT id FROM announcements WHERE id = $1', [id]);
        if (exists.rows.length > 0)
            continue;
        const services = extractServices(item.title, item.contentSnippet || '');
        await db_1.pool.query(`INSERT INTO announcements (id, title, summary, link, published_at, services)
       VALUES ($1, $2, $3, $4, $5, $6)`, [id, item.title, item.contentSnippet || '', item.link, item.pubDate ? new Date(item.pubDate) : new Date(), services]);
        newItems.push({ title: item.title, services, link: item.link });
        console.log(`New: ${item.title}`);
    }
    if (newItems.length > 0) {
        await (0, notifications_1.sendPushNotifications)(newItems);
    }
}
