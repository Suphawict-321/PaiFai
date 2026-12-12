const { test, expect, openAdmin, menu, card, panelBtn, settings, publish, dirty, shot, openScreen } = require("./helpers");

test.describe("จอใหญ่ ซ้าย", () => {
  test("ไม่มีตัวเลือกฝั่งซ้ายแสดงแล้ว (ย้ายไปควบคุมสด)", async ({ page }) => {
    await openAdmin(page);
    await menu(page, "จอใหญ่ ซ้าย");
    await expect(page.locator("#panel .field", { hasText: "ฝั่งซ้ายแสดง" })).toHaveCount(0);
  });

  test("จัดเองด้วยเทมเพลต เพิ่มชิ้นส่วน แล้วขึ้นจอ", async ({ page, context }, info) => {
    await openAdmin(page);
    await menu(page, "จอใหญ่ ซ้าย");
    await expect(page.locator("#panel h2")).toHaveText("จัดฝั่งซ้าย (OUR TEAM)");
    await panelBtn(page, "จัดเอง").click();
    await expect(page.locator(".ed.on")).toBeVisible();
    await expect(card(page, "เริ่มจากเทมเพลต")).toBeVisible();
    await card(page, "เริ่มจากเทมเพลต").getByRole("button", { name: "ปิรามิด" }).click();
    await card(page, "เพิ่มชิ้นส่วน").getByRole("button", { name: "+ ข้อความ" }).click();
    await card(page, "เพิ่มชิ้นส่วน").getByRole("button", { name: "+ สติกเกอร์" }).click();
    await page.waitForTimeout(500);
    await shot(page, info, "ตัวจัดหน้าฝั่งซ้าย");
    await publish(page);
    const s = await settings(page);
    expect(s.team.mode).toBe("custom");
    expect(s.team.pages[0].elements.length).toBeGreaterThanOrEqual(5);
    const scr = await openScreen(context, "main");
    await shot(scr, info, "จอใหญ่หลังจัดฝั่งซ้ายเอง");
    await scr.close();

    await panelBtn(page, "อัตโนมัติ (ตาราง)").click();
    await publish(page);
    expect((await settings(page)).team.mode).toBe("grid");
  });
});
