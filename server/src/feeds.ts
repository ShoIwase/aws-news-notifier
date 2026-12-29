import Parser from 'rss-parser';

export type Feed = {
  id: string;
  name: string;
  url: string;
  lang: 'ja' | 'en';
};

// 企業の技術ブログを中心にしている。通知ではこの順に並べる
export const FEEDS: Feed[] = [
  { id: 'aws-news-blog', name: 'AWS News Blog', url: 'https://aws.amazon.com/blogs/aws/feed/', lang: 'en' },
  { id: 'publickey', name: 'Publickey', url: 'https://www.publickey1.jp/atom.xml', lang: 'ja' },
  { id: 'serverworks', name: 'サーバーワークス', url: 'https://blog.serverworks.co.jp/feed', lang: 'ja' },
  { id: 'nri-netcom', name: 'NRIネットコム', url: 'https://tech.nri-net.com/feed', lang: 'ja' },
  { id: 'threeshake', name: 'スリーシェイク', url: 'https://sreake.com/feed/', lang: 'ja' },
  { id: 'iij-engineers', name: 'IIJ Engineers Blog', url: 'https://eng-blog.iij.ad.jp/feed', lang: 'ja' },
  { id: 'iij-sect', name: 'IIJ Security Diary', url: 'https://sect.iij.ad.jp/index.xml', lang: 'ja' },
  { id: 'iij-wizsafe', name: 'wizSafe（IIJ）', url: 'https://wizsafe.iij.ad.jp/feed/', lang: 'ja' },
  { id: 'docomo-business', name: 'NTTドコモビジネス', url: 'https://engineers.ntt.com/feed', lang: 'ja' },
  { id: 'cyberagent', name: 'サイバーエージェント', url: 'https://developers.cyberagent.co.jp/blog/feed/', lang: 'ja' },
  { id: 'kaminashi', name: 'カミナシ', url: 'https://kaminashi-developer.hatenablog.jp/feed', lang: 'ja' },
  { id: 'developersio', name: 'DevelopersIO', url: 'https://dev.classmethod.jp/feed/', lang: 'ja' },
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
