import Parser from 'rss-parser';

const AWS_RSS_URL = 'https://aws.amazon.com/new/feed/';

describe('AWS RSS フィード', () => {
  it('フィードを取得してアイテムが存在する', async () => {
    const parser = new Parser();
    const feed = await parser.parseURL(AWS_RSS_URL);

    expect(feed.title).toBeTruthy();
    expect(feed.items.length).toBeGreaterThan(0);
  }, 15000);

  it('各アイテムに必要なフィールドがある', async () => {
    const parser = new Parser();
    const feed = await parser.parseURL(AWS_RSS_URL);
    const item = feed.items[0];

    expect(item.title).toBeTruthy();
    expect(item.link).toBeTruthy();
    expect(item.pubDate).toBeTruthy();
  }, 15000);

  it('pubDateがパース可能な日付形式である', async () => {
    const parser = new Parser();
    const feed = await parser.parseURL(AWS_RSS_URL);

    for (const item of feed.items.slice(0, 5)) {
      if (item.pubDate) {
        const date = new Date(item.pubDate);
        expect(date.getTime()).not.toBeNaN();
      }
    }
  }, 15000);
});
