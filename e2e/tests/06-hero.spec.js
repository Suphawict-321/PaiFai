const { test, expect, openAdmin, menu, card, panelBtn, settings, publish, shot } = require("./helpers");

test.describe("จอใหญ่ ขวา", () => {
  test("จัดเองจากเทมเพลต กลางจอ + สติกเกอร์", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "จอใหญ่ ขวา");
    await expect(page.locator("#panel h2")).toHaveText("จัดฝั่งขวา (2.0 + ชื่องาน + รูป)");
    await expect(page.locator("#panel")).toContainText("ตอนนี้จอวาง 2.0 ชื่องาน");
    await panelBtn(page, "จัดเอง").click();
    await card(page, "เริ่มจากเทมเพลต").getByRole("button", { name: "กลางจอ" }).click();
    await card(page, "เพิ่มชิ้นส่วน").getByRole("button", { name: "+ สติกเกอร์" }).click();
    await page.waitForTimeout(500);
    await shot(page, info, "ตัวจัดหน้าฝั่งขวา");
    await publish(page);
    expect((await settings(page)).hero.mode).toBe("custom");
    await panelBtn(page, "แบบเดิม (อัตโนมัติ)").click();
    await publish(page);
    expect((await settings(page)).hero.mode).toBe("auto");
  });
});
