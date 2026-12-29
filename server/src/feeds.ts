import Parser from 'rss-parser';

export type Feed = {
  id: string;
  name: string;
  url: string;
  lang: 'ja' | 'en';
};

export const AWS_WHATS_NEW = 'aws-whats-new';

// 通知ではこの順に並べる
export const FEEDS: Feed[] = [
  { id: AWS_WHATS_NEW, name: 'AWS 新機能', url: 'https://aws.amazon.com/new/feed/', lang: 'en' },
  { id: 'aws-news-blog', name: 'AWS News Blog', url: 'https://aws.amazon.com/blogs/aws/feed/', lang: 'en' },
  { id: 'aws-blog-ja', name: 'AWS 日本語ブログ', url: 'https://aws.amazon.com/jp/blogs/news/feed/', lang: 'ja' },
  { id: 'aws-ml-blog', name: 'AWS Machine Learning Blog', url: 'https://aws.amazon.com/blogs/machine-learning/feed/', lang: 'en' },
  { id: 'aws-security', name: 'AWS セキュリティ情報', url: 'https://aws.amazon.com/security/security-bulletins/rss/feed/', lang: 'en' },
  { id: 'openai', name: 'OpenAI', url: 'https://openai.com/news/rss.xml', lang: 'en' },
  { id: 'deepmind', name: 'Google DeepMind', url: 'https://deepmind.google/blog/rss.xml', lang: 'en' },
  { id: 'publickey', name: 'Publickey', url: 'https://www.publickey1.jp/atom.xml', lang: 'ja' },
  { id: 'itmedia-ai', name: 'ITmedia AI+', url: 'https://rss.itmedia.co.jp/rss/2.0/aiplus.xml', lang: 'ja' },
  { id: 'developersio', name: 'DevelopersIO', url: 'https://dev.classmethod.jp/feed/', lang: 'ja' },
  { id: 'iij-engineers', name: 'IIJ Engineers Blog', url: 'https://eng-blog.iij.ad.jp/feed', lang: 'ja' },
  { id: 'iij-sect', name: 'IIJ Security Diary', url: 'https://sect.iij.ad.jp/index.xml', lang: 'ja' },
  { id: 'iij-wizsafe', name: 'wizSafe（IIJ）', url: 'https://wizsafe.iij.ad.jp/feed/', lang: 'ja' },
  { id: 'zenn-aws', name: 'Zenn（AWS）', url: 'https://zenn.dev/topics/aws/feed', lang: 'ja' },
  { id: 'zenn-ai', name: 'Zenn（AI）', url: 'https://zenn.dev/topics/ai/feed', lang: 'ja' },
];

const parser = new Parser();

// 圧縮された応答を rss-parser の parseURL が展開できない取得元があるため、取得は fetch で行う
export async function fetchFeed(feed: Feed): Promise<Parser.Item[]> {
  const res = await fetch(feed.url, {
    headers: { 'User-Agent': 'aws-news-notifier', Accept: 'application/rss+xml, application/atom+xml, application/xml' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await parser.parseString(await res.text())).items;
}
