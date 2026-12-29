import { parseSummary, summarizeInJapanese } from '../src/summarize';

describe('日本語の要約', () => {
  it('1行目を見出し、残りを要約に分ける', () => {
    expect(parseSummary('見出し\n\n要約1。\n要約2。\n')).toEqual({ title: '見出し', summary: '要約1。\n要約2。' });
  });

  it('要約がない応答はエラーにする', () => {
    expect(() => parseSummary('見出しだけ')).toThrow();
  });

  it('本文のない記事は見出しだけでよい', () => {
    expect(parseSummary('見出しだけ', false)).toEqual({ title: '見出しだけ', summary: '' });
  });

  it('モデルの指定がなければ要約しない', async () => {
    delete process.env.BEDROCK_MODEL_ID;
    expect(await summarizeInJapanese('title', 'body')).toBeNull();
  });
});
