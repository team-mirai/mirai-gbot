import { Fragment, ReactNode } from "react";
import { FuriganaText } from "./Furigana";

// チャット向けの軽量 Markdown レンダラー（外部依存なし・innerHTML 不使用）。
// 対応: 段落 / 改行, 見出し(太字の行として表示), 箇条書き・番号付きリスト,
// 引用, 水平線, コードブロック, インラインの **太字** *斜体* `code`,
// [テキスト](URL) と裸の URL のリンク化。

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

function Link({ href, children }: { href: string; children: ReactNode }) {
  if (!SAFE_URL.test(href)) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

// 裸の URL 末尾に付きがちな句読点・括弧はリンクに含めない
function splitTrailing(url: string): [string, string] {
  const m = url.match(/[.,;:!?。、）)」』】]+$/);
  if (!m) return [url, ""];
  // "(...)" を含む URL（Wikipedia 等）の閉じ括弧は残す
  let trail = m[0];
  let body = url.slice(0, -trail.length);
  while (trail.startsWith(")") && (body.match(/\(/g)?.length ?? 0) > (body.match(/\)/g)?.length ?? 0)) {
    body += ")";
    trail = trail.slice(1);
  }
  return [body, trail];
}

const INLINE =
  /(`[^`\n]+`)|\[([^\]\n]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)|(https?:\/\/[A-Za-z0-9\-._~:/?#@!$&*+,;=%()\[\]]+)|\*\*([^*\n]+)\*\*|(?<![\w*])\*([^*\n]+)\*(?![\w*])/g;

function renderInline(text: string, keyPrefix = ""): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const start = m.index ?? 0;
    const key = `${keyPrefix}${i++}`;
    if (start > last) out.push(<FuriganaText key={`${key}t`} text={text.slice(last, start)} />);
    if (m[1]) {
      out.push(<code key={key}>{m[1].slice(1, -1)}</code>);
    } else if (m[2] && m[3]) {
      out.push(
        <Link key={key} href={m[3]}>
          {renderInline(m[2], `${key}-`)}
        </Link>,
      );
    } else if (m[4]) {
      const [url, trail] = splitTrailing(m[4]);
      out.push(
        <Link key={key} href={url}>
          {prettyUrl(url)}
        </Link>,
      );
      if (trail) out.push(trail);
    } else if (m[5]) {
      out.push(<strong key={key}>{renderInline(m[5], `${key}-`)}</strong>);
    } else if (m[6]) {
      out.push(<em key={key}>{renderInline(m[6], `${key}-`)}</em>);
    }
    last = start + m[0].length;
  }
  if (last < text.length) out.push(<FuriganaText key={`${keyPrefix}end`} text={text.slice(last)} />);
  return out;
}

// 裸の URL は長くなりがちなのでドメイン＋短縮パスで表示する
function prettyUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const path = decodeURI(u.pathname).replace(/\/$/, "");
    const shown = host + path;
    return shown.length > 48 ? `${shown.slice(0, 47)}…` : shown;
  } catch {
    return url;
  }
}

function withBreaks(lines: string[], keyPrefix: string): ReactNode[] {
  return lines.map((l, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {renderInline(l, `${keyPrefix}${i}-`)}
    </Fragment>
  ));
}

type Block =
  | { type: "p"; lines: string[] }
  | { type: "h"; text: string }
  | ListBlock
  | { type: "quote"; lines: string[] }
  | { type: "code"; text: string }
  | { type: "hr" };

type ListBlock = { type: "ul" | "ol"; items: ListItem[]; start: number };
type ListItem = { parts: ({ type: "text"; lines: string[] } | ListBlock)[] };
type ListMarker = { type: ListBlock["type"]; indent: number; start: number; text: string };

const LIST_MARKER = /^([ \t]*)(?:[-*+]|(\d+)[.)])[ \t]+(\S.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

function indentWidth(spaces: string): number {
  let width = 0;
  for (const space of spaces) width += space === "\t" ? 4 - (width % 4) : 1;
  return width;
}

function readListMarker(line: string): ListMarker | null {
  const m = line.match(LIST_MARKER);
  if (!m) return null; // ストリーミング中のマーカーだけの行では項目を作らない
  const type = m[2] === undefined ? "ul" : "ol";
  return { type, indent: indentWidth(m[1]), start: m[2] === undefined ? 1 : Number(m[2]), text: m[3] };
}

function startsOtherBlock(line: string): boolean {
  const trimmed = line.trimStart();
  return trimmed.startsWith("```") || trimmed.startsWith(">") || HEADING.test(line) || RULE.test(line);
}

function parseLists(lines: string[], i: number) {
  const lists: ListBlock[] = [];
  const stack: { indent: number; list: ListBlock; item: ListItem }[] = [];
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      while (i < lines.length && !lines[i].trim()) i++;
      if (i === lines.length || !readListMarker(lines[i])) break;
      continue;
    }
    if (startsOtherBlock(line)) break;

    const marker = readListMarker(line);
    if (marker) {
      // 深いマーカーは直前の li の子。同じ深さで種類が変われば別のリストを作る。
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (top.indent < marker.indent || (top.indent === marker.indent && top.list.type === marker.type)) break;
        stack.pop();
      }
      const frame = stack.at(-1);
      const item: ListItem = { parts: [{ type: "text", lines: [marker.text] }] };
      if (frame?.indent === marker.indent) {
        frame.list.items.push(item);
        frame.item = item;
      } else {
        const list: ListBlock = { type: marker.type, start: marker.start, items: [item] };
        if (frame) frame.item.parts.push(list);
        else lists.push(list);
        stack.push({ indent: marker.indent, list, item });
      }
    } else {
      // 継続行のインデントが戻ったら、親の本文に戻す。
      const indent = indentWidth(line.match(/^[ \t]*/)?.[0] ?? "");
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
      const { parts } = stack[stack.length - 1].item;
      const last = parts.at(-1);
      if (last?.type === "text") last.lines.push(line.trim());
      else parts.push({ type: "text", lines: [line.trim()] });
    }
    i++;
  }
  return { lists, next: i };
}

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.trimStart().startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) body.push(lines[i++]);
      i++; // 閉じフェンス（ストリーミング途中で未到達でも可）
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }
    const h = line.match(HEADING);
    if (h) {
      blocks.push({ type: "h", text: h[1].replace(/\s+#+\s*$/, "") });
      i++;
      continue;
    }
    if (line.trimStart().startsWith(">")) {
      const body: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith(">"))
        body.push(lines[i++].trimStart().replace(/^>\s?/, ""));
      blocks.push({ type: "quote", lines: body });
      continue;
    }
    if (readListMarker(line)) {
      const { lists, next } = parseLists(lines, i);
      for (const list of lists) blocks.push(list);
      i = next;
      continue;
    }
    const body: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !readListMarker(lines[i]) &&
      !startsOtherBlock(lines[i])
    )
      body.push(lines[i++]);
    blocks.push({ type: "p", lines: body });
  }
  return blocks;
}

function MarkdownList({ list }: { list: ListBlock }) {
  const items = list.items.map((item, i) => (
    <li key={i}>
      {item.parts.map((part, j) =>
        part.type === "text" ? (
          <Fragment key={j}>{withBreaks(part.lines, "")}</Fragment>
        ) : (
          <MarkdownList key={j} list={part} />
        ),
      )}
    </li>
  ));
  return list.type === "ol" ? <ol start={list.start}>{items}</ol> : <ul>{items}</ul>;
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      {parseBlocks(text).map((b, i) => {
        const k = `${i}-`;
        switch (b.type) {
          case "p":
            return <p key={i}>{withBreaks(b.lines, k)}</p>;
          case "h":
            return (
              <p key={i}>
                <strong>{renderInline(b.text, k)}</strong>
              </p>
            );
          case "ul":
          case "ol":
            return <MarkdownList key={i} list={b} />;
          case "quote":
            return <blockquote key={i}>{withBreaks(b.lines, k)}</blockquote>;
          case "code":
            return (
              <pre key={i}>
                <code>{b.text}</code>
              </pre>
            );
          case "hr":
            return <hr key={i} />;
        }
      })}
    </div>
  );
}
