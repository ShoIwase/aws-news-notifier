import { FEEDS, fetchFeed } from '../src/feeds';

describe('RSSフィード（実際に取得する）', () => {
  it.concurrent.each(FEEDS)('$name', async feed => {
    const items = await fetchFeed(feed);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items.slice(0, 5)) {
      expect(item.title).toBeTruthy();
      expect(item.link).toMatch(/^https?:/);
      expect(new Date(item.isoDate ?? item.pubDate ?? '').getTime()).not.toBeNaN();
    }
  }, 30000);
});
