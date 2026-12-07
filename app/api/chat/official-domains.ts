// Web 検索と出典の対象にする公式サイトのドメイン。
//
// - 基本: 政府・自治体の公式ドメイン（go.jp / lg.jp）と、行政相談で頻出する法定の公的機関。
//   環境変数 SEARCH_ALLOWED_DOMAINS（カンマ区切り）で上書きできる。
// - 自治体: lg.jp 以外のドメインで公式サイトを運営している自治体（札幌市 city.sapporo.jp、
//   渋谷区 city.shibuya.tokyo.jp など）。一覧は municipal-domains.json
//   （scripts/update_municipal_domains.py で Wikidata から作り直せる）。
//   会話からどの自治体かを読み取るのは住所の表記ゆれや同名の自治体で間違えやすいため、
//   全国分を毎回そのまま検索の対象に渡し、どの自治体のサイトを調べるかはモデルに任せる。
import MUNICIPALITIES from "./municipal-domains.json";

type Municipality = { code: string; name: string; prefecture: string; domain: string };

export const BASE_DOMAINS = (
  process.env.SEARCH_ALLOWED_DOMAINS ?? "go.jp,lg.jp,kyoukaikenpo.or.jp,houterasu.or.jp"
)
  .split(",")
  .map((d) => d.trim().toLowerCase().replace(/^\*\./, ""))
  .filter(Boolean);

const MUNICIPAL_DOMAINS = new Set((MUNICIPALITIES as Municipality[]).map((m) => m.domain));

// Web 検索の対象にするドメイン（基本のドメイン＋全国の自治体の公式ドメイン）
export const SEARCH_DOMAINS = [...BASE_DOMAINS, ...MUNICIPAL_DOMAINS];

function hostMatches(host: string, domains: Iterable<string>): boolean {
  for (const d of domains) {
    if (host === d || host.endsWith(`.${d}`)) return true;
  }
  return false;
}

// URL が公式サイト（基本のドメインか、一覧にある自治体のドメイン）かどうか
export function isOfficialUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (hostMatches(host, BASE_DOMAINS)) return true;
  // www.city.sapporo.jp → city.sapporo.jp → sapporo.jp と親ドメインをたどって一覧と照合する
  const labels = host.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    if (MUNICIPAL_DOMAINS.has(labels.slice(i).join("."))) return true;
  }
  return false;
}
