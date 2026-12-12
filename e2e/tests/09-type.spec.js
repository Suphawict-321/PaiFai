const { test, expect, openAdmin, menu, dirty, shot } = require("./helpers");

test.describe("ตัวอักษร", () => {
  test("เปลี่ยนฟอนต์ สไตล์ และขนาด ทุกบรรทัด", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "ตัวอักษร");
    const cards = page.locator("#panel .card");
    const n = await cards.count();
    expect(n).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < n; i++) {
      const c = cards.nth(i);
      const opts = await c.locator("select option").evaluateAll((o) => o.map((x) => x.value));
      await c.locator("select").selectOption(opts[(i + 1) % opts.length]);
      await cards.nth(i).locator(".chip").nth(2).click();
      await expect(cards.nth(i).locator(".chip").nth(2)).toHaveClass(/on/);
      await cards.nth(i).locator('input[type="range"]').fill("1.2");
      await expect(cards.nth(i).locator(".rangeRow b")).toHaveText("120%");
    }
    await dirty(page);
    await page.waitForTimeout(800);
    await shot(page, info, "เมนูตัวอักษรหลังปรับ");
    await page.locator("#revert").click();
    await expect(page.locator("#status")).toHaveText("ตรงกับจอแล้ว");
  });
});
