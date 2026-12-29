import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';

const SYSTEM_PROMPT = `あなたはAWSとAIのニュースを日本のエンジニア向けに紹介する編集者です。渡された英語の記事を読み、日本語の見出しと要約を書いてください。

- 1行目は見出し。何が起きたか、何ができるようになったかを40字程度で書く
- 2行目は要約。見出しの繰り返しは避け、1〜2文、80字程度で要点を書く
- 渡された文章に書かれていることだけを使う。効果や意義、背景を推測して足さない。本文が短いときは、要約もその内容だけの短い1文にする。
- リージョン名や提供状況（プレビュー、一般提供）は、重要なら含める
- サービス名、製品名、機能名、型番や規格名は英語の表記を一字も変えずに書く
- 文は「です・ます」で終える
- 見出しと要約の本文だけを出力する。前置き、ラベル、Markdownの記号は付けない`;

// 本文が1〜2文しかない記事を要約させると、書かれていない効果や意義を足してしまうため、直訳だけさせる
const SHORT_BODY = 200;
const TRANSLATE_PROMPT = `渡された英語の文を、行ごとにそのまま日本語に訳してください。

- 1行目は記事の見出し。見出しらしく体言止めなどで簡潔に訳す
- 2行目があれば「です・ます」の文で訳す。2行目がなければ1行だけ出力する
- 書かれていないことを足さない。説明や注釈も付けない
- サービス名、製品名、機能名、型番は英語の表記を一字も変えずに書く
- 訳文だけを出力する。ラベルやMarkdownの記号は付けない`;

export type JapaneseSummary = { title: string; summary: string };

let client: BedrockRuntimeClient | undefined;

export function parseSummary(text: string, needsSummary = true): JapaneseSummary {
  const [title, ...rest] = text.split('\n').map(line => line.trim()).filter(Boolean);
  if (!title || (needsSummary && rest.length === 0)) throw new Error('見出しと要約の形になっていません');
  return { title, summary: rest.join('\n') };
}

// BEDROCK_MODEL_ID が空なら要約しない。失敗したときも null を返し、呼び出し側は英語のまま送る。
export async function summarizeInJapanese(title: string, body: string): Promise<JapaneseSummary | null> {
  const modelId = process.env.BEDROCK_MODEL_ID;
  if (!modelId) return null;

  const text = body.replace(/\s+/g, ' ').trim();
  const isShort = text.length <= SHORT_BODY;

  try {
    client ??= new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'ap-northeast-1' });
    const res = await client.send(
      new ConverseCommand({
        modelId,
        system: [{ text: isShort ? TRANSLATE_PROMPT : SYSTEM_PROMPT }],
        messages: [{ role: 'user', content: [{ text: isShort ? `${title}\n${text}`.trim() : `<title>${title}</title>\n<body>${body}</body>` }] }],
        inferenceConfig: { maxTokens: 1000, temperature: 0 },
      }),
      { abortSignal: AbortSignal.timeout(30000) }
    );
    if (res.stopReason !== 'end_turn') throw new Error(`stopReason: ${res.stopReason}`);
    const output = res.output?.message?.content?.map(c => c.text ?? '').join('') ?? '';
    const ja = parseSummary(output, text !== '');
    // 本文がない記事は見出しだけにする
    return text ? ja : { ...ja, summary: '' };
  } catch (err) {
    console.error(`Summarize failed: ${title}:`, err);
    return null;
  }
}
