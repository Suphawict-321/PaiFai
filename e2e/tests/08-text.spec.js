const { test, expect, openAdmin, menu, settings, publish, dirty, shot, openScreen } = require("./helpers");

test.describe("ข้อความ", () => {
  test("แก้ชื่องาน เห็นในพรีวิว แล้วขึ้นจอจริง", async ({ page, context }, info) => {
    await openAdmin(page);
    await menu(page, "ข้อความ");
    for (const label of ["เลขใหญ่ตรงกลาง", "บรรทัดบน (ตัวเล็ก)", "ชื่องาน (ตัวใหญ่)", "บรรทัดตัวเขียน", "ป้ายบนกรอบสมาชิก"])
      await expect(page.locator("#panel .field", { hasText: label })).toBeVisible();
    const name = page.locator("#panel .field", { hasText: "ชื่องาน (ตัวใหญ่)" }).locator("input");
    const was = await name.inputValue();
    await name.fill("ทดสอบ Playwright");
    await dirty(page);
    await expect(page.frameLocator("#preview iframe").first().locator("#stage")).toContainText("ทดสอบ Playwright");
    await shot(page, info, "พรีวิวหลังแก้ชื่องาน");
    await publish(page);
    expect((await settings(page)).text.main).toBe("ทดสอบ Playwright");
    const scr = await openScreen(context, "main");
    await expect(scr.locator("#stage")).toContainText("ทดสอบ Playwright");
    await shot(scr, info, "จอใหญ่จริงหลังเผยแพร่");
    await scr.close();
    await name.fill(was);
    await publish(page);
  });
});
