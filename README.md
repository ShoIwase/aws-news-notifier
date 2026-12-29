# AWS・AIニュース通知

AWSとAIの新着記事を集めて、1日3回Discordに通知するサーバーです。一覧を見るためのスマートフォンアプリ（任意）も付いています。

## 概要

AWS公式、OpenAI、Google DeepMind、Publickey、ITmedia AI+、DevelopersIO、IIJ、ZennなどのRSSフィードを定期的に取得し、朝8時・昼12時・夜19時（日本時間）に新着をまとめてDiscordのWebhookに送ります。英語の記事には日本語の見出しと要約を付けます。取得元の一覧は`server/src/feeds.ts`にあります。

```
各サイトのRSSフィード
      ↓ 30分ごとに自動取得
バックエンドサーバー（自宅サーバー）
      ↓ 1日3回、新着をまとめて
Discord
```

---

## 構成

```
.
├── app/       # スマートフォンアプリ（任意、Expo / React Native）
├── server/    # バックエンドサーバー（Node.js）
└── docker-compose.yml
```

---

## アプリ (app/)

Discordで受け取るだけなら不要です。プッシュ通知は実機での動作を確認していません。

**技術:** Expo SDK 56 / React Native / TypeScript

### 画面

| 画面 | 内容 |
|------|------|
| フィード | AWS新機能の一覧。タップするとAWSの詳細ページをブラウザで開く |
| 設定 | 通知を受け取りたいサービスをオン/オフで選択 |

### セットアップ

```bash
cd app
cp .env.example .env
# .env の EXPO_PUBLIC_API_URL にサーバーのURLを設定

npm install
npx expo start
```

### 環境変数

| 変数名 | 説明 | 例 |
|--------|------|----|
| `EXPO_PUBLIC_API_URL` | バックエンドサーバーのURL | `http://192.168.1.56:3000` |

---

## バックエンド (server/)

**技術:** Node.js / TypeScript / Express / PostgreSQL / node-cron

### 動作

- 起動時と30分ごとに全フィードを取得し、新着記事をDBに保存
- 1日3回、未送信の記事を取得元ごとにまとめてDiscordに送信。失敗した分は30分後に送り直す（3日以内のものに限る）
- 英語の記事はAmazon Bedrock（Claude）で日本語の見出しと要約を作成（任意）。失敗した記事は英語のまま送る
- 取得元を追加した直後に取り込んだ分は通知しない
- アプリから登録されたデバイスがあれば、AWSの新機能だけExpo経由でプッシュ通知も送信

### APIエンドポイント

| メソッド | パス | 説明 |
|----------|------|------|
| `GET` | `/announcements` | アナウンス一覧。`?service=Lambda` でフィルタ、`?limit=50` で件数指定 |
| `GET` | `/services` | DBに存在するAWSサービス名の一覧 |
| `POST` | `/devices` | デバイストークンの登録・購読サービスの更新 |
| `POST` | `/fetch` | RSS取得を手動で実行（要認証） |
| `POST` | `/notify` | 未送信の記事をすぐ通知（要認証） |

#### POST /devices リクエスト例

```json
{
  "token": "ExponentPushToken[xxxxxx]",
  "subscribedServices": ["Lambda", "S3", "Bedrock"]
}
```

#### POST /fetch、POST /notify の認証

`x-internal-secret` ヘッダーに `INTERNAL_SECRET` 環境変数の値を指定します。

```bash
curl -X POST http://localhost:3000/fetch \
  -H "x-internal-secret: your_secret_here"
```

### 検出対応AWSサービス

Lambda, EC2, S3, RDS, DynamoDB, CloudFront, ECS, EKS, Bedrock, SageMaker, CloudWatch, IAM, VPC, Route 53, SNS, SQS, API Gateway, Amplify, CodePipeline, CodeBuild

### セットアップ（ローカル開発）

```bash
cd server
cp .env.example .env
# .env を編集

npm install
npm run dev
```

### 環境変数

| 変数名 | 説明 |
|--------|------|
| `DATABASE_URL` | PostgreSQL接続文字列 |
| `PORT` | サーバーポート（デフォルト: 3000） |
| `NODE_ENV` | 実行環境（development / production） |
| `INTERNAL_SECRET` | `/fetch` エンドポイントの認証キー |
| `DISCORD_WEBHOOK_URL` | 通知先のDiscord Webhook URL。空なら通知しない |
| `NOTIFY_CRON` | 通知する時刻（cron形式、日本時間）。既定は `0 8,12,19 * * *` |
| `BEDROCK_MODEL_ID` | 日本語の要約に使うモデル（例: `jp.anthropic.claude-haiku-4-5-20251001-v1:0`）。空なら要約しない |
| `AWS_REGION` / `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | Bedrockの呼び出しに使う。必要な権限は `bedrock:InvokeModel` のみ |
| `DB_SSL` | `true` にするとPostgreSQLのSSL接続を有効化（外部DBサービス利用時） |

### テスト

```bash
cd server
npm test
```

| テストファイル | 内容 |
|----------------|------|
| `discord.test.ts` | 新着の保存とDiscord通知（再送・重複防止・分割） |
| `summarize.test.ts` | 日本語の要約の整形 |
| `extractServices.test.ts` | AWSサービス名の抽出ロジック |
| `rss.test.ts` | 全RSSフィードへの実HTTPリクエスト |
| `api.test.ts` | 全APIエンドポイント（インメモリDBを使用） |

---

## デプロイ

Docker ComposeでバックエンドとDBをまとめて起動します。

### 初回セットアップ

```bash
git clone git@github.com:ShoIwase/aws-news-notifier.git
cd aws-news-notifier

cp .env.example .env
# .env を編集（DB_PASSWORD、INTERNAL_SECRET、DISCORD_WEBHOOK_URL を設定）

docker compose up -d
```

### 更新

```bash
git pull
docker compose up -d --build
```

### 状態確認

```bash
docker compose ps           # コンテナの状態
docker compose logs -f server  # サーバーのログ
```

### .env の設定値

```env
DB_PASSWORD=（任意の強力なパスワード）
INTERNAL_SECRET=（任意のランダムな文字列、openssl rand -hex 32 で生成）
DISCORD_WEBHOOK_URL=（Discordのチャンネル設定 → 連携サービス → ウェブフックで発行したURL）
```
