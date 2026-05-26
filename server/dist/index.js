"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const node_cron_1 = __importDefault(require("node-cron"));
const db_1 = require("./db");
const rss_1 = require("./rss");
const app = (0, express_1.default)();
app.use(express_1.default.json());
// デバイストークン登録
app.post('/devices', async (req, res) => {
    const { token, subscribedServices = [] } = req.body;
    if (!token)
        return res.status(400).json({ error: 'token required' });
    await db_1.pool.query(`INSERT INTO device_tokens (token, subscribed_services)
     VALUES ($1, $2)
     ON CONFLICT (token) DO UPDATE SET subscribed_services = $2`, [token, subscribedServices]);
    res.json({ ok: true });
});
// アナウンス一覧取得
app.get('/announcements', async (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const service = req.query.service;
    const { rows } = service
        ? await db_1.pool.query('SELECT * FROM announcements WHERE $1 = ANY(services) ORDER BY published_at DESC LIMIT $2', [service, limit])
        : await db_1.pool.query('SELECT * FROM announcements ORDER BY published_at DESC LIMIT $1', [limit]);
    res.json(rows);
});
// 利用可能なサービス一覧
app.get('/services', async (_req, res) => {
    const { rows } = await db_1.pool.query('SELECT DISTINCT unnest(services) as service FROM announcements ORDER BY service');
    res.json(rows.map(r => r.service));
});
// 手動トリガー（開発用）
app.post('/fetch', async (_req, res) => {
    await (0, rss_1.fetchAndStoreAnnouncements)();
    res.json({ ok: true });
});
const PORT = process.env.PORT || 3000;
async function main() {
    await (0, db_1.initDb)();
    await (0, rss_1.fetchAndStoreAnnouncements)();
    // 15分ごとにRSSをチェック
    node_cron_1.default.schedule('*/15 * * * *', rss_1.fetchAndStoreAnnouncements);
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}
main().catch(console.error);
