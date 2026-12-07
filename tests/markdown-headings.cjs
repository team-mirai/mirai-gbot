// Run with Playwright and Chromium already available.
// node tests/markdown-headings.cjs http://localhost:3000
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const headings = ["First heading", "Second heading", "Third heading"];
const reply = [
  "Intro paragraph",
  ...headings.map((text, i) => `${"#".repeat(i + 1)} ${text}`),
  "Plain paragraph",
  "**Bold paragraph**",
  "Final paragraph",
].join("\n\n");

function style(blocks, text) {
  return blocks.filter({ hasText: text }).evaluate((block) => {
    const { marginTop, marginBottom } = getComputedStyle(block);
    const { fontSize, fontWeight } = getComputedStyle(block.querySelector("strong") ?? block);
    return {
      size: parseFloat(fontSize),
      weight: Number(fontWeight),
      top: parseFloat(marginTop),
      bottom: parseFloat(marginBottom),
    };
  });
}

async function main() {
  assert.ok(process.argv[2], "Pass the running app's localhost URL.");
  const url = new URL(process.argv[2]);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Use a localhost URL.");

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route(new URL("/api/chat", url).href, (route) =>
      route.fulfill({ contentType: "text/plain; charset=utf-8", body: reply }),
    );
    await page.goto(url.href);
    await page.getByRole("textbox", { name: "相談したい内容" }).fill("How do I apply?");
    await page.getByRole("button", { name: "聞いてみる" }).click();

    const blocks = page.locator(".message.assistant .md > *");
    await blocks.first().waitFor();
    const sizes = page.getByRole("group", { name: "文字サイズ" });
    let previousSize = 0;
    for (const label of ["標準", "大", "特大"]) {
      await sizes.getByRole("button", { name: label, exact: true }).click();
      const body = await style(blocks, "Plain paragraph");
      assert.ok(body.size > previousSize, `${label}: unexpected body size`);
      previousSize = body.size;

      const bold = await style(blocks, "Bold paragraph");
      assert.deepEqual(
        [bold.size, bold.top, bold.bottom], [body.size, body.top, body.bottom],
        `${label}: normal bold paragraph changed size or spacing`,
      );
      assert.ok(bold.weight >= 700, `${label}: normal bold paragraph lost its weight`);

      for (const heading of headings) {
        const { size, weight, top, bottom } = await style(blocks, heading);
        const ratio = size / body.size;
        assert.ok(ratio >= 1.1 && ratio <= 1.3, `${label} ${heading}: size ratio ${ratio}`);
        assert.ok(weight >= 700, `${label} ${heading}: not bold`);
        assert.ok(top > 0 && bottom > 0, `${label} ${heading}: missing vertical spacing`);
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
