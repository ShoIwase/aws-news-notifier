import { newDb } from 'pg-mem';
import request from 'supertest';
import { Pool } from 'pg';

// pg-memのPoolで本物のpgを差し替える
const db = newDb();
const { Pool: MockPool } = db.adapters.createPg();

jest.mock('pg', () => ({
  Pool: jest.fn().mockImplementation(() => new (MockPool as unknown as typeof Pool)()),
}));

jest.mock('../src/discord', () => ({ sendDigest: jest.fn().mockResolvedValue(true) }));
jest.mock('../src/rss', () => ({ fetchAndStoreAnnouncements: jest.fn() }));

// モック後にインポート
import { initDb, pool } from '../src/db';
import { app } from '../src/app';

describe('API エンドポイント', () => {
  beforeAll(async () => {
    await initDb();
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('GET /announcements', () => {
    it('空のDBでは空配列を返す', async () => {
      const res = await request(app).get('/announcements');
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it('登録済みアナウンスを返す', async () => {
      await pool.query(
        `INSERT INTO announcements (id, title, summary, link, published_at)
         VALUES ($1, $2, $3, $4, $5)`,
        ['test-1', 'Lambda update', 'summary', 'https://example.com', new Date()]
      );
      const res = await request(app).get('/announcements');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].title).toBe('Lambda update');
    });
  });

  describe.each(['/fetch', '/notify'])('POST %s 認証', (path) => {
    const originalSecret = process.env.INTERNAL_SECRET;

    beforeEach(() => {
      process.env.INTERNAL_SECRET = 'test-secret-123';
    });

    afterEach(() => {
      process.env.INTERNAL_SECRET = originalSecret;
    });

    it('正しいsecretなら200を返す', async () => {
      const res = await request(app)
        .post(path)
        .set('x-internal-secret', 'test-secret-123');
      expect(res.status).toBe(200);
    });

    it('secretなしは401を返す', async () => {
      const res = await request(app).post(path);
      expect(res.status).toBe(401);
    });

    it('間違ったsecretは401を返す', async () => {
      const res = await request(app)
        .post(path)
        .set('x-internal-secret', 'wrong-secret');
      expect(res.status).toBe(401);
    });
  });
});
