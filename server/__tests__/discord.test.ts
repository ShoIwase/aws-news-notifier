import { newDb } from 'pg-mem';
import { Pool } from 'pg';

const db = newDb();
const { Pool: MockPool } = db.adapters.createPg();

jest.mock('pg', () => ({
  Pool: jest.fn().mockImplementation(() => new (MockPool as unknown as typeof Pool)()),
}));

const mockFetchFeed = jest.fn();
jest.mock('../src/feeds', () => ({
  ...jest.requireActual('../src/feeds'),
  fetchFeed: (feed: unknown) => mockFetchFeed(feed),
}));
jest.mock('../src/notifications', () => ({ sendPushNotifications: jest.fn() }));

const mockSummarize = jest.fn();
jest.mock('../src/summarize', () => ({ summarizeInJapanese: (...args: unknown[]) => mockSummarize(...args) }));

import { initDb, pool } from '../src/db';
import { buildMessages, sendDigest, PendingRow } from '../src/discord';
import { FEEDS } from '../src/feeds';
import { fetchAndStoreAnnouncements } from '../src/rss';

const item = (key: string, ageDays = 0) => ({
  guid: key,
  title: `title ${key}`,
  link: `https://example.com/${key}`,
  contentSnippet: 'body',
  isoDate: new Date(Date.now() - ageDays * 86_400_000).toISOString(),
});
const EN = FEEDS.find(f => f.lang === 'en')!;
const JA = FEEDS.find(f => f.lang === 'ja')!;

describe('Discord通知', () => {
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;
  const bodies = () => mockFetch.mock.calls.map(([, init]) => JSON.parse(init.body));
  const setFeeds = (feeds: Record<string, unknown[] | Error>) =>
    mockFetchFeed.mockImplementation(async (feed: { id: string }) => {
      const items = feeds[feed.id] ?? [];
      if (items instanceof Error) throw items;
      return items;
    });

  beforeAll(async () => {
    global.fetch = mockFetch;
    process.env.DISCORD_WEBHOOK_URL = 'https://discord.example/webhook';
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await initDb();
  });

  beforeEach(() => {
    mockFetch.mockReset().mockResolvedValue({ ok: true });
    mockSummarize.mockReset().mockResolvedValue(null);
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    delete process.env.DISCORD_WEBHOOK_URL;
    jest.restoreAllMocks();
    await pool.end();
  });

  // 以下は同じDBの状態を引き継いで順に進む
  it('取得元を足した直後の分は保存だけして送らない', async () => {
    setFeeds({ [EN.id]: [item('en1')] });
    await fetchAndStoreAnnouncements();
    setFeeds({ [EN.id]: [item('en1')], [JA.id]: [item('ja1')] });
    await fetchAndStoreAnnouncements();
    expect((await pool.query('SELECT id FROM announcements')).rows).toHaveLength(2);
    expect(await sendDigest()).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('1つの取得元が失敗しても、ほかの新着は保存する。古い記事は通知しない', async () => {
    setFeeds({ [EN.id]: new Error('down'), [JA.id]: [item('ja2'), item('ja-old', 30)] });
    await fetchAndStoreAnnouncements();
    setFeeds({ [EN.id]: [item('en2')] });
    await Promise.all([fetchAndStoreAnnouncements(), fetchAndStoreAnnouncements()]);
    const { rows } = await pool.query('SELECT id FROM announcements WHERE notified_at IS NULL');
    expect(rows.map((r: { id: string }) => r.id).sort()).toEqual(['en2', 'ja2']);
  });

  it('失敗したら送り直し、要約は英語の記事だけに1回だけ作る', async () => {
    mockSummarize.mockResolvedValue({ title: '日本語の見出し', summary: '要約です。' });
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'error' });
    expect(await sendDigest()).toBe(false);
    expect(await sendDigest()).toBe(true);
    expect(mockSummarize).toHaveBeenCalledTimes(1);

    const body = bodies()[1];
    expect(body.content).toBe('**新着 2件**');
    expect(body.embeds.map((e: { title: string }) => e.title)).toEqual([EN.name, JA.name]);
    expect(body.embeds[0].description).toBe('**[日本語の見出し](https://example.com/en2)**\n要約です。');
    expect(body.embeds[1].description).toBe('**[title ja2](https://example.com/ja2)**');
  });

  it('取得元から外したサイトの未送信分は送らない', async () => {
    await pool.query(
      `INSERT INTO announcements (id, source, title, link, published_at, services)
       VALUES ('removed', 'removed-feed', 't', 'https://example.com', NOW(), '{}')`
    );
    expect(await sendDigest()).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('送信済みは再送しない', async () => {
    expect(await sendDigest()).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('buildMessages', () => {
  const row = (source: string, n: number, title = 'あ'.repeat(200)): PendingRow => ({
    id: `${source}-${n}`, source, title, summary: null, link: `https://example.com/${n}`,
    title_ja: null, summary_ja: 'い'.repeat(300),
  });

  it('大量でも漏れなく、Discordの上限に収める', () => {
    const rows = FEEDS.flatMap(f => Array.from({ length: 30 }, (_, n) => row(f.id, n)));
    const messages = buildMessages(rows);
    expect(messages.flatMap(m => m.ids).sort()).toEqual(rows.map(r => r.id).sort());
    for (const { embeds } of messages) {
      expect(embeds.length).toBeLessThanOrEqual(10);
      expect(embeds.every(e => e.description.length <= 4096)).toBe(true);
      expect(embeds.reduce((sum, e) => sum + e.title.length + e.description.length, 0)).toBeLessThanOrEqual(6000);
    }
  });

  it('取得元が10を超えても1通の埋め込みは10件まで', () => {
    const messages = buildMessages(FEEDS.map(f => ({ ...row(f.id, 1, 't'), summary_ja: null })));
    expect(messages.map(m => m.embeds.length)).toEqual([10, FEEDS.length - 10]);
  });

  it('記事のタイトルの記号で書式が崩れない', () => {
    const [message] = buildMessages([{ ...row(JA.id, 1, '[速報] a_b*c'), summary_ja: null }]);
    expect(message.embeds[0].description).toBe('**[［速報］ a\\_b\\*c](https://example.com/1)**');
  });
});
