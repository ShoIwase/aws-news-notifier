"""README の構成図を生成する。

AWS 公式アイコンや各サービスのアイコンを同梱した `diagrams` ライブラリを使う。
graphviz が必要（macOS: `brew install graphviz`）。

    python3 -m venv /tmp/diagrams && /tmp/diagrams/bin/pip install diagrams
    /tmp/diagrams/bin/python docs/architecture/architecture.py

出力: docs/architecture/architecture.png
"""

from pathlib import Path

from diagrams import Cluster, Diagram, Edge
from diagrams.aws.general import InternetAlt1
from diagrams.aws.ml import Bedrock
from diagrams.onprem.database import PostgreSQL
from diagrams.programming.language import NodeJS
from diagrams.saas.chat import Discord

FONT = "Hiragino Sans"
OUT = Path(__file__).with_name("architecture")

graph_attr = {
    "fontname": FONT,
    "fontsize": "22",
    "pad": "0.4",
    "nodesep": "0.8",
    "ranksep": "1.1",
    "splines": "spline",
    "bgcolor": "white",
}
node_attr = {"fontname": FONT, "fontsize": "13"}
edge_attr = {"fontname": FONT, "fontsize": "11"}
cluster_attr = {"fontname": FONT, "fontsize": "15", "margin": "20"}

# 色覚に頼らないよう、線は色を変えずラベルと線種で区別する
# 実線: 記事の流れ / 点線: 英語の記事だけが通る処理
english_only = {"style": "dashed"}

with Diagram(
    "aws-news-notifier",
    filename=str(OUT),
    outformat="png",
    show=False,
    direction="LR",
    graph_attr=graph_attr,
    node_attr=node_attr,
    edge_attr=edge_attr,
):
    feeds = InternetAlt1("企業の技術ブログなど\n12 サイトの RSS")

    with Cluster("自宅サーバー（Docker Compose）", graph_attr=cluster_attr):
        fetch = NodeJS("取得\n30 分ごと")
        db = PostgreSQL("記事と\n通知済みの記録")
        digest = NodeJS("まとめ通知\n8 時・12 時・19 時")

    with Cluster("AWS（ap-northeast-1）", graph_attr=cluster_attr):
        bedrock = Bedrock("Bedrock\nClaude Haiku 4.5\n日本語の見出しと要約")

    discord = Discord("Discord\n取得元ごとの一覧")

    feeds >> Edge(label="新着") >> fetch >> Edge(label="保存") >> db
    db >> Edge(label="未送信の記事") >> digest
    digest >> Edge(label="Webhook") >> discord
    digest >> Edge(label="英語の記事だけ", dir="both", **english_only) >> bedrock
