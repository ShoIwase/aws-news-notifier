import { newDb } from 'pg-mem';
import { Pool } from 'pg';

const db = newDb();
const { Pool: MockPool } = db.adapters.createPg();

jest.mock('pg', () => ({
  Pool: jest.fn().mockImplementation(() => new (MockPool as unknown as typeof Pool)()),
}));

const mockParseURL = jest.fn();
jest.mock('rss-parser', () => jest.fn().mockImplementation(() => ({
  parseURL: (url: string) => mockParseURL(url),
})));
jest.mock('../src/notifications', () => ({ sendPushNotifications: jest.fn() }));

const mockSummarize = jest.fn();
jest.mock('../src/summarize', () => ({ summarizeInJapanese: (...args: unknown[]) => mockSummarize(...args) }));

import { initDb, pool } from '../src/db';
import { fetchAndStoreAnnouncements } from '../src/rss';

const item = (n: number) => ({
  guid: `id-${n}`,
  title: `Amazon S3 update ${n}`,
  link: `https://example.com/${n}`,
  contentSnippet: 'x'.repeat(500),
  pubDate: new Date(Date.now() - 60_000 + n).toISOString(),
});
const items = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => item(from + i));

describe('Discord通知', () => {
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;
  const sentTitles = () =>
    mockFetch.mock.calls.map(([, init]) => JSON.parse(init.body).embeds.map((e: { title: string }) => e.title));

  beforeAll(async () => {
    global.fetch = mockFetch;
    process.env.DISCORD_WEBHOOK_URL = 'https://discord.example/webhook';
    await initDb();
  });

  beforeEach(() => {
    mockFetch.mockReset().mockResolvedValue({ ok: true });
    mockSummarize.mockReset().mockResolvedValue(null);
  });

  afterAll(async () => {
    global.fetch = originalFetch;
    delete process.env.DISCORD_WEBHOOK_URL;
    await pool.end();
  });

  // 以下は同じDBの状態を引き継いで順に進む
  it('初回起動の分は保存だけして送らない', async () => {
    mockParseURL.mockResolvedValue({ items: items(1, 3) });
    await fetchAndStoreAnnouncements();
    const { rows } = await pool.query('SELECT id FROM announcements');
    expect(rows).toHaveLength(3);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('送信に失敗した分は次の回で送り直す', async () => {
    jest.spyOn(console, 'error').mockImplementationOnce(() => {});
    mockParseURL.mockResolvedValue({ items: items(1, 4) });
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'error' });
    await fetchAndStoreAnnouncements();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockFetch.mockClear();
    await fetchAndStoreAnnouncements();
    expect(sentTitles()).toEqual([['Amazon S3 update 4']]);
  });

  it('送信済みは再送しない', async () => {
    await fetchAndStoreAnnouncements();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('10件ごとに分け、文字数の上限に収める', async () => {
    mockParseURL.mockResolvedValue({ items: items(5, 16) });
    await fetchAndStoreAnnouncements();
    expect(sentTitles().map(t => t.length)).toEqual([10, 2]);
    const { embeds } = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(embeds[0].description.length).toBe(200);
    expect(embeds[0].footer.text).toBe('S3');
  });

  it('同時に実行しても二重に送らない', async () => {
    mockParseURL.mockResolvedValue({ items: items(17, 17) });
    await Promise.all([fetchAndStoreAnnouncements(), fetchAndStoreAnnouncements()]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('日本語の要約と原題を送り、再送では要約を作り直さない', async () => {
    jest.spyOn(console, 'error').mockImplementationOnce(() => {});
    mockParseURL.mockResolvedValue({ items: items(18, 18) });
    mockSummarize.mockResolvedValue({ title: 'S3の新機能', summary: '便利になりました。' });
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'error' });
    await fetchAndStoreAnnouncements();
    await fetchAndStoreAnnouncements();
    expect(mockSummarize).toHaveBeenCalledTimes(1);
    const [embed] = JSON.parse(mockFetch.mock.calls[1][1].body).embeds;
    expect(embed.title).toBe('S3の新機能');
    expect(embed.description).toBe('便利になりました。\n-# Amazon S3 update 18');
  });
});
