import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "../app/Markdown";

function assertMarkup(text: string, expected: string) {
  assert.equal(renderToStaticMarkup(<Markdown text={text} />), `<div class="md">${expected}</div>`, JSON.stringify(text));
}

test("renders flat bullet and numbered lists with inline formatting and continuations", () => {
  assertMarkup(
    "Before\n\n- **Alpha**\n+ Beta\n* Gamma\n7) Delta\n8. Epsilon\n   wrapped\n\nAfter",
    '<p>Before</p><ul><li><strong>Alpha</strong></li><li>Beta</li><li>Gamma</li></ul>' +
      '<ol start="7"><li>Delta</li><li>Epsilon<br/>wrapped</li></ol><p>After</p>',
  );
});

test("nests ordered lists with independent starts and returns to the outer list on dedent", () => {
  assertMarkup(
    "1. Outer\n   5. Inner\n      9. Deep\n   6. Inner sibling\n2. Outer sibling",
    '<ol start="1"><li>Outer<ol start="5"><li>Inner<ol start="9"><li>Deep</li></ol></li>' +
      '<li>Inner sibling</li></ol></li><li>Outer sibling</li></ol>',
  );
});

test("nests unordered lists with space or tab indentation", () => {
  assertMarkup(
    "- Parent\r\n\t* First child\r\n    + Second child\r\n- Sibling",
    "<ul><li>Parent<ul><li>First child</li><li>Second child</li></ul></li><li>Sibling</li></ul>",
  );
});

test("keeps mixed lists and same-level type changes inside the owning item", () => {
  assertMarkup(
    "- Parent A\n  3. Numbered child\n     - Grandchild\n  + Bullet child\n  8) New numbered child\n" +
      "- Parent B\n  - Child of B\n4. Top-level number\n   * Child of number\n5. Next top-level number",
    '<ul><li>Parent A<ol start="3"><li>Numbered child<ul><li>Grandchild</li></ul></li></ol>' +
      '<ul><li>Bullet child</li></ul><ol start="8"><li>New numbered child</li></ol></li>' +
      '<li>Parent B<ul><li>Child of B</li></ul></li></ul>' +
      '<ol start="4"><li>Top-level number<ul><li>Child of number</li></ul></li><li>Next top-level number</li></ol>',
  );
});

test("keeps continuation text with its item before and after a child list", () => {
  assertMarkup(
    "- Parent\n  parent wrap\n\n  - Child\n    child wrap\n  parent resumed\n- Sibling\n\nOutside",
    "<ul><li>Parent<br/>parent wrap<ul><li>Child<br/>child wrap</li></ul>parent resumed</li>" +
      "<li>Sibling</li></ul><p>Outside</p>",
  );
});

test("renders streaming prefixes without empty items or detaching completed children", () => {
  assertMarkup("1. ", "<p>1. </p>");
  assertMarkup("- Parent\n  ", "<ul><li>Parent</li></ul>");

  for (const marker of ["-", "- ", "4", "4.", "4. "]) {
    assertMarkup(`- Parent\n  ${marker}`, `<ul><li>Parent<br/>${marker.trim()}</li></ul>`);
  }

  assertMarkup("- Parent\n  - C", "<ul><li>Parent<ul><li>C</li></ul></li></ul>");
  assertMarkup(
    "- Parent\n  4. Child\n  5.",
    '<ul><li>Parent<ol start="4"><li>Child</li></ol>5.</li></ul>',
  );
  assertMarkup(
    "- Parent\n  4. Child\n  5. N",
    '<ul><li>Parent<ol start="4"><li>Child</li><li>N</li></ol></li></ul>',
  );
});
