# AWS・AIニュース通知

企業の技術ブログを中心に、AWS・AI・インフラ関連の新着記事を集めて、1日3回Discordに通知するサーバーです。

```
各サイトのRSSフィード（server/src/feeds.ts）
      ↓ 30分ごとに取得し、PostgreSQLに保存
サーバー（Node.js / TypeScript）
      ↓ 英語の記事はAmazon Bedrockで日本語の見出しと要約を作成
Discord（朝8時・昼12時・夜19時に、取得元ごとの一覧で通知）
```

## 動作

- 送信に失敗した記事は、30分後に送り直す（取得から3日以内のもの）
- 1つの取得元が失敗しても、ほかの取得元は続ける
- 取得元を追加した直後に取り込んだ分と、公開から7日より古い記事は通知しない
- 要約に失敗した記事は英語のまま送る。本文が200字以下の記事は、要約せず直訳する

## 使い方

```bash
git clone git@github.com:ShoIwase/aws-news-notifier.git
cd aws-news-notifier
cp .env.example .env   # 下の表を見て編集
docker compose up -d
```

更新するときは`git pull`のあとに`docker compose up -d --build`を実行します。ログは`docker compose logs -f server`で見られます。

### 環境変数（.env）

| 変数名 | 必須 | 説明 |
|--------|------|------|
| `DB_PASSWORD` | ○ | PostgreSQLのパスワード |
| `DISCORD_WEBHOOK_URL` | ○ | 通知先のWebhook URL（Discordのチャンネル設定 → 連携サービス → ウェブフック）。空なら通知しない |
| `INTERNAL_SECRET` | | 手動実行用APIの認証キー（`openssl rand -hex 32`で生成）。空なら手動実行はできない |
| `NOTIFY_CRON` | | 通知する時刻（cron形式、日本時間）。既定は`0 8,12,19 * * *` |
| `BEDROCK_MODEL_ID` | | 要約に使うモデル（例: `jp.anthropic.claude-haiku-4-5-20251001-v1:0`）。空なら要約しない |
| `AWS_REGION` | | 既定は`ap-northeast-1` |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | | Bedrockの呼び出しに使う。必要な権限は`bedrock:InvokeModel`のみ |

### 取得元を変える

`server/src/feeds.ts`の一覧を編集します。並び順がそのまま通知の順になります。

## API

`POST`は`x-internal-secret`ヘッダーに`INTERNAL_SECRET`の値が必要です。

| メソッド | パス | 説明 |
|----------|------|------|
| `GET` | `/announcements` | 保存した記事の一覧（`?limit=50`で件数指定） |
| `POST` | `/fetch` | すぐに取得する |
| `POST` | `/notify` | 未送信の記事をすぐ通知する |

## 開発

```bash
cd server
npm install
npm test        # 実際のRSSフィードにもアクセスする
npm run build
```

サーバーを手元で動かすときは、`server/.env.example`にある変数を設定し、PostgreSQLを用意して`npm run dev`を実行します。
