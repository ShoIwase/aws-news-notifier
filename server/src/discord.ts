import { pool } from './db';
import { summarizeInJapanese } from './summarize';

// Discordの上限（1通に埋め込み10件、合計6000文字）に収まるように区切る
const EMBEDS_PER_MESSAGE = 10;
const TITLE_MAX = 250;
const SUMMARY_MAX = 200;
const SUMMARY_JA_MAX = 300;
const ORIGINAL_TITLE_MAX = 120;
const TITLE_JA_MAX = 70;
const FOOTER_MAX = 100;
// Webhookを長く止めていた後に、古い記事がまとめて届くのを防ぐ
const MAX_AGE_DAYS = 3;

type PendingRow = {
  id: string;
  title: string;
  summary: string | null;
  link: string;
  published_at: Date;
  services: string[];
  title_ja: string | null;
  summary_ja: string | null;
};

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function buildEmbed(row: PendingRow) {
  const text = row.title_ja && row.summary_ja
    ? {
        title: truncate(row.title_ja, TITLE_JA_MAX),
        // 「-# 」はDiscordの小さい文字。訳が怪しいときに見比べられるよう原題を添える
        description: `${truncate(row.summary_ja, SUMMARY_JA_MAX)}\n-# ${truncate(row.title, ORIGINAL_TITLE_MAX)}`,
      }
    : {
        title: truncate(row.title, TITLE_MAX),
        description: truncate((row.summary ?? '').replace(/\s+/g, ' ').trim(), SUMMARY_MAX),
      };

  return {
    ...text,
    url: row.link,
    color: 0xff9900,
    timestamp: new Date(row.published_at).toISOString(),
    ...(row.services.length > 0 && { footer: { text: truncate(row.services.join(' / '), FOOTER_MAX) } }),
  };
}

// 日本語の要約を付ける。DBに保存し、再送のときに作り直さない。
async function addJapanese(row: PendingRow): Promise<PendingRow> {
  if (row.title_ja && row.summary_ja) return row;
  const ja = await summarizeInJapanese(row.title, row.summary ?? '');
  if (!ja) return row;
  await pool.query('UPDATE announcements SET title_ja = $1, summary_ja = $2 WHERE id = $3', [
    ja.title, ja.summary, row.id,
  ]);
  return { ...row, title_ja: ja.title, summary_ja: ja.summary };
}

// 未送信のアナウンスを古い順に送る。失敗した分は未送信のまま残り、次の回で送り直す。
export async function notifyDiscord(): Promise<void> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) return;

  const since = new Date(Date.now() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
  const { rows } = await pool.query<PendingRow>(
    `SELECT id, title, summary, link, published_at, services, title_ja, summary_ja FROM announcements
     WHERE notified_at IS NULL AND created_at > $1
     ORDER BY published_at`,
    [since]
  );

  for (let i = 0; i < rows.length; i += EMBEDS_PER_MESSAGE) {
    const chunk = await Promise.all(rows.slice(i, i + EMBEDS_PER_MESSAGE).map(addJapanese));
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
