"""自治体の公式サイトのドメイン一覧（app/api/chat/municipal-domains.json）を作り直す。

go.jp / lg.jp 以外のドメインで公式サイトを運営している自治体（札幌市 city.sapporo.jp、
渋谷区 city.shibuya.tokyo.jp など）を、Web 検索と出典の対象に加えるための一覧。

- 出典: Wikidata（CC0）の「全国地方公共団体コード」(P429) と「公式ウェブサイト」(P856)
- JPRS が地方公共団体にしか登録を認めない形のドメインだけを残す
  （pref.<都道府県>.jp / city.<政令指定都市>.jp / city|town|vill.○○.<都道府県>.jp）。
  Wikidata には観光協会や翻訳サービスの URL が公式サイトとして入っていることがあり、
  誰でも編集できるため
- 政令市の区は市と同じドメインなので入れない（東京 23 区は入れる）
- DNS で引けないドメインは外す

使い方（Python 3.9+ の標準ライブラリだけで動く）:
    python3 scripts/update_municipal_domains.py
"""
from __future__ import annotations

import concurrent.futures as cf
import json
import re
import socket
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "app" / "api" / "chat" / "municipal-domains.json"

QUERY = """
SELECT ?code ?label ?site WHERE {
  ?item wdt:P429 ?code ;
        wdt:P856 ?site ;
        rdfs:label ?label .
  FILTER(lang(?label) = "ja")
  FILTER NOT EXISTS { ?item wdt:P576 ?dissolved }
}
"""

# 地方公共団体ドメイン名の形（JPRS の地域型 JP ドメイン名の規則による）。
# pref.<都道府県>.jp、city.<政令指定都市>.jp、city|town|vill.<名前>.<都道府県>.jp。
# <都道府県>・<政令指定都市> は決まったラベルに限る（任意の汎用 JP ドメイン foo.jp の持ち主が
# 作れる city.foo.jp や、town.foo.co.jp を通さないため）。
PREF_LABELS = (
    "hokkaido aomori iwate miyagi akita yamagata fukushima ibaraki tochigi gunma saitama chiba "
    "tokyo kanagawa niigata toyama ishikawa fukui yamanashi nagano gifu shizuoka aichi mie shiga "
    "kyoto osaka hyogo nara wakayama tottori shimane okayama hiroshima yamaguchi tokushima kagawa "
    "ehime kochi fukuoka saga nagasaki kumamoto oita miyazaki kagoshima okinawa"
).split()
DESIGNATED_CITY_LABELS = (
    "sapporo sendai saitama chiba kawasaki yokohama sagamihara niigata shizuoka hamamatsu nagoya "
    "kyoto osaka sakai kobe okayama hiroshima kitakyushu fukuoka kumamoto"
).split()
LOCAL_GOV_DOMAIN = re.compile(
    rf"^(?:pref\.(?:{'|'.join(PREF_LABELS)})\.jp"
    rf"|city\.(?:{'|'.join(DESIGNATED_CITY_LABELS)})\.jp"
    rf"|(?:city|town|vill)\.[a-z0-9-]+\.(?:{'|'.join(PREF_LABELS)})\.jp)$"
)

PREFECTURES = [
    "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県",
    "埼玉県", "千葉県", "東京都", "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県",
    "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
    "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県",
    "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県",
]


def fetch_wikidata() -> list[dict]:
    url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": QUERY})
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/sparql-results+json",
            "User-Agent": "mirai-gbot-municipal-domains/1.0 (https://github.com/team-mirai/mirai-gbot)",
        },
    )
    with urllib.request.urlopen(req, timeout=120) as res:
        return json.load(res)["results"]["bindings"]


def is_designated_city_ward(code: str, name: str) -> bool:
    # 東京 23 区（131xx）以外で「区」で終わる団体は、政令市の行政区
    return name.endswith("区") and not code.startswith("131")


def resolves(host: str) -> bool:
    try:
        socket.getaddrinfo(host, 443)
        return True
    except OSError:
        return False


def main() -> None:
    entries: dict[tuple[str, str], dict] = {}
    for b in fetch_wikidata():
        code, name = b["code"]["value"], b["label"]["value"]
        host = (urllib.parse.urlparse(b["site"]["value"]).hostname or "").lower()
        if host.endswith((".go.jp", ".lg.jp")) or is_designated_city_ward(code, name):
            continue
        domain = host.removeprefix("www.")
        if not LOCAL_GOV_DOMAIN.match(domain):
            continue
        pref_no = int(code[:2])
        if not 1 <= pref_no <= 47:
            continue
        entries[(code, domain)] = {
            "code": code[:5],
            "name": name,
            "prefecture": PREFECTURES[pref_no - 1],
            "domain": domain,
            "_host": host,
        }

    with cf.ThreadPoolExecutor(32) as ex:
        ok = dict(zip(entries, ex.map(lambda k: resolves(entries[k]["_host"]), entries)))
    rows = sorted(
        ({k2: v for k2, v in e.items() if k2 != "_host"} for k, e in entries.items() if ok[k]),
        key=lambda e: (e["code"], e["domain"]),
    )
    OUT.write_text(json.dumps(rows, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(f"{len(rows)} 件を {OUT} に書きました（DNS で引けず外した: {sum(not v for v in ok.values())} 件）")


if __name__ == "__main__":
    main()
