const { test, expect, openAdmin, menu, panelBtn, settings, publish, shot, openScreen } = require("./helpers");

/* left/right of an element in main-screen pixels (3840 wide), whatever the window scale */
async function span(page, sel) {
  return page.evaluate((sel) => {
    const st = document.getElementById("stage").getBoundingClientRect(), k = 3840 / st.width;
    const b = document.querySelector(sel).getBoundingClientRect();
    return [Math.round((b.left - st.left) * k), Math.round((b.right - st.left) * k)];
  }, sel);
}
async function slide(page, px) {
  await page.locator("#split input").evaluate((i, v) => { i.value = v; i.dispatchEvent(new Event("input")); }, px);
}
const teamPages = async (page) => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem("banner-admin-draft")).team.pages));

test.describe("สัดส่วนจอใหญ่", () => {
  test("ขยับเส้นแบ่งซ้ายขวา ขึ้นจอจริง แล้วกลับค่าเดิม", async ({ page, context }, info) => {
    await openAdmin(page);
    await menu(page, "จอใหญ่ ซ้าย");
    await expect(page.locator("#split b")).toHaveText("49 : 51");
    await expect(page.locator(".ed.on")).toHaveCount(0);   // auto layout: the preview stays in view

    await slide(page, 1344);
    await expect(page.locator("#split b")).toHaveText("35 : 65");
    const pv = page.frame({ url: /screen=main&draft/ });
    await expect.poll(() => span(pv, ".team")).toEqual([90, 1352]);
    await shot(page.locator("#preview .frame").first(), info, "พรีวิว 35 : 65");
    await publish(page);
    expect((await settings(page)).split).toBe(1344);

    const scr = await openScreen(context, "main");
    expect(await span(scr, ".team")).toEqual([90, 1352]);
    const [titleL, titleR] = await span(scr, ".title");
    expect(titleL).toBeGreaterThan(1352);
    expect(titleR).toBeLessThanOrEqual(3840);
    await shot(scr, info, "จอใหญ่จริง 35 : 65");
    await scr.close();

    await panelBtn(page, "กลับค่าเดิม").click();
    await expect(page.locator("#split b")).toHaveText("49 : 51");
    await publish(page);
    expect((await settings(page)).split).toBe(1880);
  });

  test("แบบจัดเอง: ทุกชิ้นอยู่ในกรอบทุกสัดส่วน และลากกลับได้แบบเดิม", async ({ page }) => {
    await openAdmin(page);
    await menu(page, "จอใหญ่ ซ้าย");
    await panelBtn(page, "จัดเอง").click();
    await expect(page.locator(".ed.on")).toBeVisible();
    const before = await teamPages(page);
    for (const px of [2496, 1344]) {
      await slide(page, px);
      await expect(page.locator(".ed.on .ed-canvas")).toHaveCSS("width", px + "px");
      const right = await page.evaluate(() => {
        const d = JSON.parse(localStorage.getItem("banner-admin-draft"));
        return Math.max(...d.team.pages.flatMap((p) => p.elements.map((e) => e.x + e.w)));
      });
      expect(right).toBeLessThanOrEqual(px);
    }
    await slide(page, 1880);
    expect(await teamPages(page)).toBe(before);
    await page.locator("#revert").click();
  });
});
