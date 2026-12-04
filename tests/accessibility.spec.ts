import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const firstTurn = { prompt: "Synthetic test question", reply: "Synthetic test reply" };
const followUp = { prompt: "Synthetic follow-up", reply: "Synthetic follow-up reply" };
const topLabel = "相談したい内容";
const chatLabel = "メッセージ";

test.beforeEach(async ({ context, baseURL }) => {
  // Intercept every app API request and block external HTTP(S) traffic.
  await context.route(
    (url) => /^https?:$/.test(url.protocol) &&
      (url.origin !== baseURL || /^\/api(?:\/|$)/.test(url.pathname)),
    async (route) => {
      const request = route.request();
      const { origin, pathname } = new URL(request.url());
      if (origin === baseURL && request.method() === "POST") {
        if (pathname === "/api/chat") {
          const { messages } = request.postDataJSON();
          const turn = [firstTurn, followUp].find(({ prompt }) => prompt === messages?.at(-1)?.content);
          if (turn) {
            return route.fulfill({ contentType: "text/plain; charset=utf-8", body: turn.reply });
          }
        } else if (pathname === "/api/furigana") {
          const { texts } = request.postDataJSON() as { texts: string[] };
          return route.fulfill({ json: { results: texts.map((text) => [[text]]) } });
        }
      }
      await route.abort();
    },
  );
});

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.filter(({ impact }) => impact === "serious" || impact === "critical");
}

test("top has a named input and no serious or critical axe violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#ask-input")).toHaveAccessibleName(topLabel);
  expect(await seriousViolations(page)).toEqual([]);
});

test("Tab reaches the inputs, Enter sends, and focus returns in chat", async ({ page }) => {
  await page.goto("/");
  const topInput = page.getByRole("textbox", { name: topLabel, exact: true });
  await expect(topInput).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("checkbox", { name: "やさしい日本語" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(topInput).toBeFocused();
  await page.keyboard.type(firstTurn.prompt);
  await page.keyboard.press("Enter");

  const conversation = page.getByRole("main", { name: "会話" });
  await expect(conversation.getByText(firstTurn.prompt, { exact: true })).toBeVisible();
  await expect(conversation.getByText(firstTurn.reply, { exact: true })).toBeVisible();

  const chatInput = page.getByRole("textbox", { name: chatLabel, exact: true });
  await expect(chatInput).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(chatInput).not.toBeFocused();
  await page.keyboard.press("Tab");
  await expect(chatInput).toBeFocused();
  await page.keyboard.type(followUp.prompt);
  await page.keyboard.press("Enter");
  await expect(conversation.getByText(followUp.prompt, { exact: true })).toBeVisible();
  await expect(conversation.getByText(followUp.reply, { exact: true })).toBeVisible();
  await expect(chatInput).toHaveValue("");
  await expect(chatInput).toBeFocused();
  expect(await seriousViolations(page)).toEqual([]);
});

test("removing the input label is detectable", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#ask-input");
  await expect(input).toHaveAccessibleName(topLabel);
  // Filling the input stops the rotation of the example placeholder.
  await input.fill("Synthetic label fixture");
  await page.locator('label[for="ask-input"]').evaluate((label) => label.remove());
  await expect(input).not.toHaveAccessibleName(topLabel);

  // Axe accepts a non-empty placeholder as a fallback. Remove it only in this negative control.
  await input.evaluate((element) => element.removeAttribute("placeholder"));
  const labelViolation = (await seriousViolations(page)).find(({ id }) => id === "label");
  expect(labelViolation?.nodes.map(({ target }) => target)).toContainEqual(["#ask-input"]);
});
