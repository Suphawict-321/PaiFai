const base = require("@playwright/test");
const path = require("path");

/* every page fails its test on an uncaught script error */
const test = base.test.extend({
  page: async ({ page }, use, info) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());       // confirm() boxes: answer yes
    await use(page);
    base.expect(errors, "script errors on the page").toEqual([]);
  }
});
const { expect } = base;
const FIX = path.join(__dirname, "..", "fixtures");
const fixture = (...names) => names.map((n) => path.join(FIX, n));

async function openAdmin(page) {
  await page.goto("/admin.html");
  await expect(page.locator("#nav button")).toHaveCount(11);
  await expect(page.locator("#panel h2").first()).toBeVisible();
}
async function menu(page, label) {
  await page.locator("#nav button", { hasText: label }).click();
  await expect(page.locator("#nav button.on")).toContainText(label);
}
const card = (page, title) => page.locator("#panel .card").filter({ has: page.locator("h3", { hasText: title }) });
const panelBtn = (page, name) => page.locator("#panel").getByRole("button", { name, exact: true });
async function toast(page, text) { await expect(page.locator("#toast")).toContainText(text); }
async function settings(page) { return (await page.request.get("/api/settings")).json(); }
async function publish(page) {
  await expect(page.locator("#publish")).toBeEnabled();
  await page.locator("#publish").click();
  await toast(page, "เผยแพร่แล้ว");
  await expect(page.locator("#status")).toHaveText("ตรงกับจอแล้ว");
}
async function revert(page) {
  if (await page.locator("#revert").isEnabled()) await page.locator("#revert").click();
  await expect(page.locator("#status")).toHaveText("ตรงกับจอแล้ว");
}
async function dirty(page) { await expect(page.locator("#status")).toHaveText("มีการแก้ไขที่ยังไม่เผยแพร่"); }

/* screenshot attached to the report under a Thai caption */
async function shot(target, info, caption, opts = {}) {
  const file = info.outputPath(`shot-${info.attachments.length + 1}.png`);
  await target.screenshot({ path: file, ...opts });
  await info.attach(caption, { path: file, contentType: "image/png" });
}
/* one real screen in its own tab, scaled to fit */
async function openScreen(context, id) {
  const p = await context.newPage();
  await p.setViewportSize(id === "main" ? { width: 1600, height: 800 } : { width: 450, height: 800 });
  await p.goto(`/?screen=${id}`);
  await expect(p.locator("#stage")).not.toBeEmpty();
  await p.waitForTimeout(1500);
  return p;
}
async function fill(page, locator, value) { await locator.fill(String(value)); }

module.exports = { test, expect, fixture, openAdmin, menu, card, panelBtn, toast, settings, publish, dirty, revert, shot, openScreen, fill };
