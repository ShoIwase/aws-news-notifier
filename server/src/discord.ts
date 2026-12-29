import { pool } from './db';
import { FEEDS } from './feeds';
import { summarizeInJapanese } from './summarize';

// Discordの上限は、埋め込み1件の本文が4096文字、1通の合計が6000文字、1通に埋め込み10件
const DESCRIPTION_MAX = 4000;
const MESSAGE_MAX = 5500;
const EMBEDS_MAX = 10;
const TITLE_MAX = 120;
const SUMMARY_MAX = 200;
const SUMMARIZE_CONCURRENCY = 10;
// 長く止まっていた後に、古い記事がまとめて届くのを防ぐ
const MAX_AGE_DAYS = 3;

export type PendingRow = {
  id: string;
  source: string;
  title: string;
  summary: string | null;
  link: string;
  title_ja: string | null;
  summary_ja: string | null;
};

type Embed = { title: string; description: string; color: number };
export type Message = { ids: string[]; embeds: Embed[] };

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// 記事の文字がDiscordの書式やリンクの区切りとして解釈されないようにする
function escapeText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\[/g, '［')
    .replace(/\]/g, '］')
    .replace(/[\\*_`~|<>]/g, '\\$&');
}

function formatItem(row: PendingRow): string {
  const title = escapeText(truncate(row.title_ja ?? row.title, TITLE_MAX));
  const url = row.link.trim().replace(/\(/g, '%28').replace(/\)/g, '%29');
  const summary = row.summary_ja ? `\n${escapeText(truncate(row.summary_ja, SUMMARY_MAX))}` : '';
  return `**[${title}](${url})**${summary}`;
}

// 取得元ごとにまとめ、上限を超えるところで次の埋め込みや次の投稿に分ける
export function buildMessages(rows: PendingRow[]): Message[] {
  const messages: Message[] = [];
  let message: Message = { ids: [], embeds: [] };
  let size = 0;

  for (const feed of FEEDS) {
    let embed: Embed | null = null;
    for (const row of rows.filter(r => r.source === feed.id)) {
      const text = formatItem(row);
      const needed: number = text.length + 2 + (embed ? 0 : feed.name.length);
      const embedFull = embed !== null && embed.description.length + text.length + 2 > DESCRIPTION_MAX;
      const embedsFull = (embed === null || embedFull) && message.embeds.length >= EMBEDS_MAX;

      if (message.ids.length > 0 && (size + needed > MESSAGE_MAX || embedsFull)) {
        messages.push(message);
        message = { ids: [], embeds: [] };
        size = 0;
        embed = null;
      } else if (embedFull) {
        embed = null;
      }
      if (!embed) {
        embed = { title: feed.name, description: '', color: 0xff9900 };
        message.embeds.push(embed);
        size += feed.name.length;
      }
      embed.description += (embed.description ? '\n\n' : '') + text;
      size += text.length + 2;
      message.ids.push(row.id);
    }
  }
  if (message.ids.length > 0) messages.push(message);
  return messages;
}

// 英語の記事に日本語の要約を付ける。DBに保存し、再送のときに作り直さない。
async function addJapanese(row: PendingRow): Promise<PendingRow> {
  const lang = FEEDS.find(f => f.id === row.source)?.lang;
  if (lang !== 'en' || row.title_ja) return row;
  const ja = await summarizeInJapanese(row.title, row.summary ?? '');
  if (!ja) return row;
  await pool.query('UPDATE announcements SET title_ja = $1, summary_ja = $2 WHERE id = $3', [
    ja.title, ja.summary, row.id,
  ]);
  return { ...row, title_ja: ja.title, summary_ja: ja.summary };
}

async function post(webhookUrl: string, body: object): Promise<boolean> {
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'AWS・AIニュース', allowed_mentions: { parse: [] }, ...body }),
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) return true;
    console.error(`Discord notification failed: ${res.status} ${await res.text()}`);
  } catch (err) {
    console.error('Discord notification failed:', err);
  }
  return false;
}

let running: Promise<boolean> | null = null;

// 未送信の記事をまとめて送る。すべて送れたら true。失敗した分は未送信のまま残る。
export function sendDigest(): Promise<boolean> {
  running ??= run().finally(() => { running = null; });
  return running;
}

async function run(): Promise<boolean> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) return true;

  const since = new Date(Date.now() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
  const { rows: pending } = await pool.query<PendingRow>(
    `SELECT id, source, title, summary, link, title_ja, summary_ja FROM announcements
     WHERE notified_at IS NULL AND created_at > $1
     ORDER BY published_at`,
    [since]
  );
  // 取得元から外したサイトの未送信分は送らない
  const rows = pending.filter(row => FEEDS.some(feed => feed.id === row.source));

  const items: PendingRow[] = [];
  for (let i = 0; i < rows.length; i += SUMMARIZE_CONCURRENCY) {
    items.push(...await Promise.all(rows.slice(i, i + SUMMARIZE_CONCURRENCY).map(addJapanese)));
  }

  const messages = buildMessages(items);
  for (const [i, { ids, embeds }] of messages.entries()) {
    // 続けて投稿してDiscordの回数制限にかからないよう、間を空ける
    if (i > 0) await new Promise(resolve => setTimeout(resolve, 1000));
    const content = i === 0 ? `**新着 ${items.length}件**` : undefined;
    if (!await post(webhookUrl, { content, embeds })) return false;
    for (const id of ids) {
      await pool.query('UPDATE announcements SET notified_at = NOW() WHERE id = $1', [id]);
    }
    console.log(`Discord: sent ${ids.length}`);
  }
  return true;
}
