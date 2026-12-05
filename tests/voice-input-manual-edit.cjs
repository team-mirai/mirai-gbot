// Run from the repo root against an already-running local app with Playwright
// and its Chromium available externally. No microphone or chat API key is needed.
// NODE_PATH=/path/to/node_modules node tests/voice-input-manual-edit.cjs http://localhost:3000

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function emit(page, index, event, ...args) {
  await page.evaluate(async ({ index, event, args }) => {
    window.mockRecognitions[index].events[event](...args);
    // Let React commit state updates scheduled by the speech callback.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, { index, event, args });
}

async function checkField(page, selector) {
  const input = page.locator(selector);
  const start = page.getByRole("button", { name: "音声で入力", exact: true });
  const stop = page.getByRole("button", { name: "音声入力を停止", exact: true });

  await input.fill("seed ");
  await start.click();
  await emit(page, 0, "result", "first interim", false);
  assert.equal(await input.inputValue(), "seed first interim");

  await input.fill("manual ");
  await emit(page, 0, "result", "stale interim", false);
  assert.equal(await input.inputValue(), "manual ", `${selector}: stale interim erased manual edit`);
  assert.equal(await page.evaluate(() => window.mockRecognitions[0].aborted), true);

  // Restart without waiting for the first recognition's end event.
  await start.click();
  await stop.waitFor();
  await emit(page, 0, "result", "stale final", true);
  assert.equal(await input.inputValue(), "manual ", `${selector}: stale final erased manual edit`);
  await emit(page, 0, "error", "network");
  assert.equal(await page.locator(".voice-error").count(), 0, `${selector}: stale error was displayed`);
  await emit(page, 0, "end");
  assert.equal(await stop.isVisible(), true, `${selector}: stale end stopped the new recognition`);

  await emit(page, 1, "result", "second interim", false);
  assert.equal(await input.inputValue(), "manual second interim");
  await stop.click();
  assert.equal(await page.evaluate(() => {
    const recognition = window.mockRecognitions[1];
    return recognition.stopped && !recognition.aborted;
  }), true, `${selector}: explicit stop should not abort recognition`);
  await emit(page, 1, "result", "second final", true);
  assert.equal(await input.inputValue(), "manual second final");
  await emit(page, 1, "end");
  await start.waitFor();
}

async function main() {
  const appUrl = new URL(process.argv[2] ?? "http://localhost:3000");
  if (
    !["http:", "https:"].includes(appUrl.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(appUrl.hostname)
  ) {
    throw new Error("Use a local app URL");
  }

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== appUrl.origin) return route.abort();
      if (url.pathname === "/api/chat") {
        return route.fulfill({ contentType: "text/plain; charset=utf-8", body: "Mock reply" });
      }
      if (url.pathname.startsWith("/api/")) return route.abort();
      return route.continue();
    });
    await context.addInitScript(() => {
      window.mockRecognitions = [];
      class MockRecognition {
        start() {
          window.mockRecognitions.push(this);
          // Keep callbacks even if the app detaches them, as with already-queued events.
          const { onresult, onerror, onend } = this;
          this.events = {
            result: (transcript, isFinal) => onresult({
              resultIndex: 0,
              results: [{ 0: { transcript }, length: 1, isFinal }],
            }),
            error: (error) => onerror({ error }),
            end: () => onend(),
          };
        }
        stop() { this.stopped = true; }
        abort() { this.aborted = true; }
      }
      window.SpeechRecognition = window.webkitSpeechRecognition = MockRecognition;
    });

    for (const selector of ["#ask-input", "#message-input"]) {
      const page = await context.newPage();
      await page.goto(appUrl.href);
      await page.getByRole("button", { name: "音声で入力", exact: true }).waitFor();
      if (selector === "#message-input") {
        await page.locator("#ask-input").fill("Open the chat");
        await page.getByRole("button", { name: "聞いてみる", exact: true }).click();
      }
      await checkField(page, selector);
      await page.close();
    }
    console.log("Voice input manual-edit regression passed in both fields");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
