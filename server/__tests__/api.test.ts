import { newDb } from 'pg-mem';
import request from 'supertest';
import express from 'express';
import { Pool } from 'pg';

// pg-memのPoolで本物のpgを差し替える
const db = newDb();
const { Pool: MockPool } = db.adapters.createPg();

jest.mock('pg', () => ({
  Pool: jest.fn().mockImplementation(() => new (MockPool as unknown as typeof Pool)()),
}));

// モック後にインポート
import { initDb, pool } from '../src/db';

async function buildApp() {
  const app = express();
  app.use(express.json());

  app.post('/devices', async (req, res) => {
    const { token, subscribedServices = [] } = req.body;
    if (!token) return res.status(400).json({ error: 'token required' });
    await pool.query(
      `INSERT INTO device_tokens (token, subscribed_services)
       VALUES ($1, $2)
       ON CONFLICT (token) DO UPDATE SET subscribed_services = $2`,
      [token, subscribedServices]
    );
    res.json({ ok: true });
  });

  app.get('/announcements', async (req, res) => {
    const limit = parseInt(req.query.limit as string) || 50;
    const service = req.query.service as string | undefined;
    const { rows } = service
      ? await pool.query(
          'SELECT * FROM announcements WHERE $1 = ANY(services) ORDER BY published_at DESC LIMIT $2',
          [service, limit]
        )
      : await pool.query(
          'SELECT * FROM announcements ORDER BY published_at DESC LIMIT $1',
          [limit]
        );
    res.json(rows);
  });

  app.get('/services', async (_req, res) => {
    const { rows } = await pool.query('SELECT services FROM announcements');
    const all = rows.flatMap((r: { services: string[] }) => r.services);
    const unique = [...new Set(all)].sort();
    res.json(unique);
  });

  app.post('/fetch', async (req, res) => {
    const secret = req.headers['x-internal-secret'];
    if (!process.env.INTERNAL_SECRET || secret !== process.env.INTERNAL_SECRET) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    res.json({ ok: true });
  });

  return app;
}

describe('API エンドポイント', () => {
  let app: express.Express;

  beforeAll(async () => {
    await initDb();
    app = await buildApp();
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
        `INSERT INTO announcements (id, title, summary, link, published_at, services)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        ['test-1', 'Lambda update', 'summary', 'https://example.com', new Date(), ['Lambda']]
      );
      const res = await request(app).get('/announcements');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].title).toBe('Lambda update');
    });

    it('serviceパラメータでフィルタリングできる', async () => {
      await pool.query(
        `INSERT INTO announcements (id, title, summary, link, published_at, services)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        ['test-2', 'S3 update', 'summary', 'https://example.com/2', new Date(), ['S3']]
      );
      const res = await request(app).get('/announcements?service=Lambda');
      expect(res.status).toBe(200);
      expect(res.body.every((a: { services: string[] }) => a.services.includes('Lambda'))).toBe(true);
    });
  });

  describe('GET /services', () => {
    it('DBに存在するサービス一覧を返す', async () => {
      const res = await request(app).get('/services');
      expect(res.status).toBe(200);
      expect(res.body).toContain('Lambda');
      expect(res.body).toContain('S3');
    });
  });

  describe('POST /devices', () => {
    it('デバイストークンを登録できる', async () => {
      const res = await request(app)
        .post('/devices')
        .send({ token: 'ExponentPushToken[test-token]', subscribedServices: ['Lambda'] });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
    });

    it('tokenなしは400を返す', async () => {
      const res = await request(app).post('/devices').send({});
      expect(res.status).toBe(400);
    });

    it('同じtokenで再登録すると上書きされる', async () => {
      const token = 'ExponentPushToken[dup-token]';
      await request(app).post('/devices').send({ token, subscribedServices: ['S3'] });
      await request(app).post('/devices').send({ token, subscribedServices: ['Lambda', 'EC2'] });

      const { rows } = await pool.query('SELECT subscribed_services FROM device_tokens WHERE token = $1', [token]);
      expect(rows[0].subscribed_services).toEqual(['Lambda', 'EC2']);
    });
  });

  describe('POST /fetch 認証', () => {
    const originalSecret = process.env.INTERNAL_SECRET;

    beforeEach(() => {
      process.env.INTERNAL_SECRET = 'test-secret-123';
    });

    afterEach(() => {
      process.env.INTERNAL_SECRET = originalSecret;
    });

    it('正しいsecretなら200を返す', async () => {
      const res = await request(app)
        .post('/fetch')
        .set('x-internal-secret', 'test-secret-123');
      expect(res.status).toBe(200);
    });

    it('secretなしは401を返す', async () => {
      const res = await request(app).post('/fetch');
      expect(res.status).toBe(401);
    });

    it('間違ったsecretは401を返す', async () => {
      const res = await request(app)
        .post('/fetch')
        .set('x-internal-secret', 'wrong-secret');
      expect(res.status).toBe(401);
    });
  });
});
