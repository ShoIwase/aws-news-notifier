# aws-news-notifier

企業の技術ブログを中心に、AWS・AI・インフラ関連の新着記事を集めて1日3回 Discord に通知するサーバー。自宅サーバーの Docker Compose で動く。

## 構成

![構成図](docs/architecture/architecture.png)

- 実線は記事の流れ、点線は英語の記事だけが通る処理
- 図は [diagrams](https://diagrams.mingrammer.com/) で生成している。構成を変えたら
  [`docs/architecture/architecture.py`](docs/architecture/architecture.py) を直して再生成する（手順はスクリプト冒頭）

| 場所 | 中身 |
|---|---|
| `server/src/feeds.ts` | 取得元の一覧と RSS の取得 |
| `server/src/rss.ts` | 新着の判定と保存 |
| `server/src/summarize.ts` | 日本語の見出しと要約（Amazon Bedrock） |
| `server/src/discord.ts` | 未送信の記事をまとめて Discord に送る |
| `server/src/index.ts` / `app.ts` | 定期実行 / 手動実行用の API |
| `server/src/db.ts` | PostgreSQL への接続とテーブル定義 |

## 仕組み

1. 起動時と30分ごとに全サイトの RSS を取得し、新着を PostgreSQL に保存する
2. 8時・12時・19時（JST）に、未送信の記事を取得元ごとの一覧にして Discord に送る
3. 英語の記事には、送る直前に Claude Haiku で日本語の見出しと要約を付ける

- 送信に失敗した記事は30分後に送り直す（取得から3日以内のもの）
- 1つのサイトの取得に失敗しても、ほかのサイトは続ける
- 取得元を足した直後に取り込んだ分と、公開から7日より古い記事は通知しない
- 要約に失敗した記事は英語のまま送る。本文が200字以下の記事は、要約させると書かれていないことを足すため直訳する

### 取得元

| サイト | 主な内容 |
|---|---|
| AWS News Blog（英語） | AWS 公式の大きな発表 |
| Publickey | 国内のクラウド・開発ニュース |
| サーバーワークス、NRIネットコム | AWS・クラウドの構築と運用 |
| スリーシェイク | SRE、Kubernetes |
| IIJ Engineers Blog、IIJ Security Diary、wizSafe | インフラ、セキュリティ |
| NTTドコモビジネス | ネットワーク、セキュリティ |
| サイバーエージェント、カミナシ | AI、開発基盤 |
| DevelopersIO | AWS の検証、新機能の解説 |

変えるときは `server/src/feeds.ts` の一覧を編集する。並び順がそのまま通知の順になる。

## セットアップ

```bash
cp .env.example .env   # 値を設定する
docker compose up -d
```

### 環境変数

| 変数 | 説明 |
|---|---|
| `DB_PASSWORD` | PostgreSQL のパスワード（必須） |
| `DISCORD_WEBHOOK_URL` | 通知先の Webhook URL。空なら通知しない |
| `INTERNAL_SECRET` | 手動実行用 API の認証キー（`openssl rand -hex 32` で生成）。空なら手動実行はできない |
| `NOTIFY_CRON` | 通知する時刻（cron 形式、JST）。既定は `0 8,12,19 * * *` |
| `BEDROCK_MODEL_ID` | 要約に使うモデル（例: `jp.anthropic.claude-haiku-4-5-20251001-v1:0`）。空なら要約しない |
| `AWS_REGION` | Bedrock を呼び出すリージョン（既定 `ap-northeast-1`） |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | Bedrock の呼び出しに使う IAM ユーザーのキー。必要な権限は `bedrock:InvokeModel` だけ |

## デプロイ

ローカルで編集 → commit → push → サーバーで次を実行する。

```bash
git pull && docker compose up -d --build
docker compose logs -f server   # 「Discord: sent」が出れば送信できている
```

IAM ユーザーは [bar504-infra](https://github.com/Bar504/bar504-infra) の Terraform で管理し、アクセスキーだけ Terraform の外で発行する。

## API

`POST` は `x-internal-secret` ヘッダーに `INTERNAL_SECRET` の値を付ける。

| メソッド | パス | 説明 |
|---|---|---|
| `GET` | `/announcements` | 保存した記事の一覧（`?limit=50` で件数を指定） |
| `POST` | `/fetch` | すぐに取得する |
| `POST` | `/notify` | 未送信の記事をすぐ通知する |

## 開発

```bash
cd server
npm install
npm test        # 実際の RSS にもアクセスする
npm run build   # 型チェック＋dist 生成
```

手元で動かすときは `server/.env.example` を `server/.env` にコピーして値を設定し、PostgreSQL を用意して `npm run dev` を実行する。

GitHub Actions（`ci.yml`）が push と PR で同じテストを実行する。
