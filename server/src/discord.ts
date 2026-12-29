import { pool } from './db';

// Discordの上限（1通に埋め込み10件、合計6000文字）に収まるように区切る
const EMBEDS_PER_MESSAGE = 10;
const TITLE_MAX = 250;
const SUMMARY_MAX = 200;
// Webhookを長く止めていた後に、古い記事がまとめて届くのを防ぐ
const MAX_AGE_DAYS = 3;

type PendingRow = {
  id: string;
  title: string;
  summary: string | null;
  link: string;
  published_at: Date;
  services: string[];
};

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function buildEmbed(row: PendingRow) {
  return {
    title: truncate(row.title, TITLE_MAX),
    url: row.link,
    description: truncate((row.summary ?? '').replace(/\s+/g, ' ').trim(), SUMMARY_MAX),
    color: 0xff9900,
    timestamp: new Date(row.published_at).toISOString(),
    ...(row.services.length > 0 && { footer: { text: row.services.join(' / ') } }),
  };
}

// 未送信のアナウンスを古い順に送る。失敗した分は未送信のまま残り、次の回で送り直す。
export async function notifyDiscord(): Promise<void> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) return;

  const since = new Date(Date.now() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
  const { rows } = await pool.query<PendingRow>(
    `SELECT id, title, summary, link, published_at, services FROM announcements
     WHERE notified_at IS NULL AND created_at > $1
     ORDER BY published_at`,
    [since]
  );

  for (let i = 0; i < rows.length; i += EMBEDS_PER_MESSAGE) {
    const chunk = rows.slice(i, i + EMBEDS_PER_MESSAGE);
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'AWS 新機能',
          embeds: chunk.map(buildEmbed),
          allowed_mentions: { parse: [] },
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        console.error(`Discord notification failed: ${res.status} ${await res.text()}`);
        return;
      }
    } catch (err) {
      console.error('Discord notification failed:', err);
      return;
    }

    for (const row of chunk) {
      await pool.query('UPDATE announcements SET notified_at = NOW() WHERE id = $1', [row.id]);
    }
    console.log(`Discord: sent ${chunk.length}`);
  }
}
