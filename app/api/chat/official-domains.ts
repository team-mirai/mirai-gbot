// Web 検索と出典の対象にする公式サイトのドメイン。
//
// - 基本: 政府・自治体の公式ドメイン（go.jp / lg.jp）と、行政相談で頻出する法定の公的機関。
//   環境変数 SEARCH_ALLOWED_DOMAINS（カンマ区切り）で上書きできる。
// - 自治体: lg.jp 以外のドメインで公式サイトを運営している自治体（札幌市 city.sapporo.jp、
//   渋谷区 city.shibuya.tokyo.jp など）。一覧は municipal-domains.json
//   （scripts/update_municipal_domains.py で Wikidata から作り直せる）。
//   全国分を毎回検索に渡すと多すぎるため、検索には会話に出てきた自治体のぶんだけを足す。
//   出典として表示してよいかの判定には全国分を使う。
import MUNICIPALITIES from "./municipal-domains.json";

type Municipality = { code: string; name: string; prefecture: string; domain: string };

export const BASE_DOMAINS = (
  process.env.SEARCH_ALLOWED_DOMAINS ?? "go.jp,lg.jp,kyoukaikenpo.or.jp,houterasu.or.jp"
)
  .split(",")
  .map((d) => d.trim().toLowerCase().replace(/^\*\./, ""))
  .filter(Boolean);

const municipalities = MUNICIPALITIES as Municipality[];
const MUNICIPAL_DOMAINS = new Set(municipalities.map((m) => m.domain));

// 1 回の検索に足す自治体ドメインの上限
const MAX_MUNICIPAL_DOMAINS = 20;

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

// 「札幌市」「渋谷区」「神奈川県」のように正式名で書かれた自治体を見つける。
// 都道府県と政令指定都市は「神奈川」「札幌」のように省いて書かれることが多いので、
// その書き方でも見つける。ただし「中野区」の「中野」のように、すぐ後ろに別の
// 都・道・府・県・市・区・町・村が続くときは別の自治体なので数えない。
const SUFFIX_CHARS = "都道府県市区町村";

// 団体コード: 都道府県は XX000、政令指定都市は XX1X0（東京 23 区の 131XX を除く）
function isShortNameAllowed(m: Municipality): boolean {
  if (m.code.endsWith("000")) return true;
  return m.code[2] === "1" && m.code.endsWith("0") && !m.code.startsWith("13");
}

function mentionsShortName(text: string, base: string): boolean {
  for (let i = text.indexOf(base); i !== -1; i = text.indexOf(base, i + 1)) {
    const next = text[i + base.length];
    if (next === undefined || !SUFFIX_CHARS.includes(next)) return true;
  }
  return false;
}

// 会話に出てきた自治体の公式ドメイン。正式名で書かれたものを先に並べる
export function municipalDomainsIn(texts: string[]): string[] {
  const text = texts.join("\n");
  const exact: string[] = [];
  const short: string[] = [];
  for (const m of municipalities) {
    if (text.includes(m.name)) {
      exact.push(m.domain);
    } else if (isShortNameAllowed(m)) {
      const base = m.name.slice(0, -1);
      if (base.length >= 2 && mentionsShortName(text, base)) short.push(m.domain);
    }
  }
  return [...new Set([...exact, ...short])].slice(0, MAX_MUNICIPAL_DOMAINS);
}
