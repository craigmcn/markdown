import { test, expect } from "@playwright/test";

test("converts typed Markdown into HTML and rich text", async ({ page }) => {
  await page.goto("/");

  await page.locator("#markdown-editor").click();
  await page.keyboard.type("# Hello\n\nThis is **bold**.");

  await expect(page.locator("#html-editor .ace_content")).toContainText(
    "<h1>Hello</h1>",
  );
  await expect(page.locator("#rich-text-editor h1")).toHaveText("Hello");
  await expect(page.locator("#rich-text-editor strong")).toHaveText("bold");
});

test("converts typed HTML into Markdown", async ({ page }) => {
  await page.goto("/");

  await page.locator("#html-editor").click();
  await page.keyboard.type("<h1>Hi</h1>");

  await expect(page.locator("#markdown-editor .ace_content")).toContainText(
    "Hi",
  );
  await expect(page.locator("#rich-text-editor h1")).toHaveText("Hi");
});

test("converts pasted rich text into Markdown and HTML", async ({ page }) => {
  await page.goto("/");

  const editor = page.locator("#rich-text-editor .ql-editor");
  await editor.click();
  // Synthesize the paste: Playwright can't write text/html to the OS clipboard.
  await editor.evaluate((el) => {
    const data = new DataTransfer();
    data.setData(
      "text/html",
      '<h2 style="color:red">Pasted</h2><p>Some <b>bold</b> and <a href="https://example.com">a link</a>.</p><ul><li>one</li><li>two</li></ul>',
    );
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });

  const markdown = page.locator("#markdown-editor .ace_content");
  await expect(markdown).toContainText("## Pasted");
  await expect(markdown).toContainText(
    "Some **bold** and [a link](https://example.com).",
  );
  await expect(markdown).toContainText("one");

  const html = page.locator("#html-editor .ace_content");
  await expect(html).toContainText("<h2>Pasted</h2>");
  await expect(html).toContainText("<ul>");
  await expect(html).not.toContainText("color:red");
});

test("converts typed rich text into Markdown and HTML", async ({ page }) => {
  await page.goto("/");

  await page.locator("#rich-text-editor .ql-editor").click();
  await page.keyboard.type("Hello rich world");

  // Spaces must stay spaces, not Quill's &nbsp; entities.
  await expect(page.locator("#html-editor .ace_content")).toContainText(
    "<p>Hello rich world</p>",
  );
  await expect(page.locator("#markdown-editor .ace_content")).toContainText(
    "Hello rich world",
  );
});

test("undo in rich text doesn't revert changes made in Markdown", async ({
  page,
}) => {
  await page.goto("/");

  await page.locator("#markdown-editor").click();
  await page.keyboard.type("Typed in Markdown");
  await expect(page.locator("#rich-text-editor p")).toHaveText(
    "Typed in Markdown",
  );

  await page.locator("#rich-text-editor .ql-editor").click();
  await page.keyboard.press("ControlOrMeta+z");

  await expect(page.locator("#markdown-editor .ace_content")).toContainText(
    "Typed in Markdown",
  );
});

test("undo in rich text reverts only the rich-text edit", async ({ page }) => {
  await page.goto("/");

  await page.locator("#markdown-editor").click();
  await page.keyboard.type("Typed in Markdown");
  await expect(page.locator("#rich-text-editor p")).toHaveText(
    "Typed in Markdown",
  );

  await page.locator("#rich-text-editor .ql-editor").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" and rich text");
  await expect(page.locator("#markdown-editor .ace_content")).toContainText(
    "Typed in Markdown and rich text",
  );

  await page.keyboard.press("ControlOrMeta+z");

  await expect(page.locator("#rich-text-editor p")).toHaveText(
    "Typed in Markdown",
  );
  await expect(page.locator("#markdown-editor .ace_content")).toHaveText(
    "Typed in Markdown",
  );
  await expect(page.locator("#html-editor .ace_content")).toHaveText(
    "<p>Typed in Markdown</p>",
  );
});

test("undo in rich text doesn't restore text deleted before a Markdown edit", async ({
  page,
}) => {
  await page.goto("/");

  await page.locator("#markdown-editor").click();
  await page.keyboard.type("Hello world");
  await expect(page.locator("#rich-text-editor p")).toHaveText("Hello world");

  await page.locator("#rich-text-editor .ql-editor").click();
  await page.keyboard.press("ControlOrMeta+End");
  for (let i = 0; i < "world".length; i++) {
    await page.keyboard.press("Backspace");
  }
  await expect(page.locator("#markdown-editor .ace_content")).toHaveText(
    "Hello",
  );

  // Ace's text input sits off-screen; clicking the panel and moving to the end
  // appends to the existing text.
  await page.locator("#markdown-editor").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" there");
  await expect(page.locator("#rich-text-editor p")).toHaveText("Hello there");

  await page.locator("#rich-text-editor .ql-editor").click();
  await page.keyboard.press("ControlOrMeta+z");

  await expect(page.locator("#rich-text-editor p")).toHaveText("Hello there");
  await expect(page.locator("#markdown-editor .ace_content")).toHaveText(
    "Hello there",
  );
});
