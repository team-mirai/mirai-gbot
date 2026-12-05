import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "../app/Markdown";

function render(text: string) {
  return renderToStaticMarkup(<Markdown text={text} />);
}

test("links a Japanese path and query without swallowing prose after 。", () => {
  assert.equal(
    render("申請は https://example.go.jp/手続き/住民票?種類=写し&地域=東京。次へ進む"),
    '<div class="md"><p>申請は <a href="https://example.go.jp/手続き/住民票?種類=写し&amp;地域=東京" target="_blank" rel="noopener noreferrer">example.go.jp/手続き/住民票</a>。次へ進む</p></div>',
  );
});

test("links a Japanese query without a path and stops at 、 and closing punctuation", () => {
  assert.equal(
    render("http://example.go.jp?検索=ひらがな、または「http://example.go.jp/案内」！"),
    '<div class="md"><p><a href="http://example.go.jp?検索=ひらがな" target="_blank" rel="noopener noreferrer">example.go.jp</a>、または「<a href="http://example.go.jp/案内" target="_blank" rel="noopener noreferrer">example.go.jp/案内</a>」！</p></div>',
  );
});

test("preserves balanced URL parentheses and percent encoding, excluding Western punctuation", () => {
  assert.equal(
    render("(https://example.org/wiki/Example_(sample)), https://example.org/%E4%BD%8F%E6%B0%91%E7%A5%A8?q=a%2Bb!"),
    '<div class="md"><p>(<a href="https://example.org/wiki/Example_(sample)" target="_blank" rel="noopener noreferrer">example.org/wiki/Example_(sample)</a>), <a href="https://example.org/%E4%BD%8F%E6%B0%91%E7%A5%A8?q=a%2Bb" target="_blank" rel="noopener noreferrer">example.org/住民票</a>!</p></div>',
  );
});

test("preserves explicit Markdown links with Japanese URLs", () => {
  assert.equal(
    render("[**案内**](https://example.go.jp/手続き(詳細)?地域=東京)"),
    '<div class="md"><p><a href="https://example.go.jp/手続き(詳細)?地域=東京" target="_blank" rel="noopener noreferrer"><strong>案内</strong></a></p></div>',
  );
});

test("does not link non-HTTP(S) URLs", () => {
  assert.doesNotMatch(render("ftp://example.org/案内 [案内](javascript:alert(1))"), /<a\b/);
});
