const { test, expect, openAdmin, menu, settings, publish, shot } = require("./helpers");

test.describe("เวลา", () => {
  test("ปรับความเร็วสไลด์ หน้าสมาชิก และสุ่มลำดับ", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "เวลา");
    const before = (await settings(page)).timing || {};
    const slide = page.locator("#panel .field", { hasText: "เปลี่ยนรูปสไลด์ทุก" });
    const member = page.locator("#panel .field", { hasText: "สลับรูปสมาชิกทุก" });
    await slide.locator("input").fill("12");
    await expect(slide).toContainText("12 วินาที");
    await member.locator("input").fill("25");
    await expect(member).toContainText("25 วินาที");
    const shuffle = page.locator("#panel .toggle", { hasText: "สุ่มลำดับรูป" }).locator("input");
    await shuffle.setChecked(!before.shuffle);
    await shot(page.locator("#panel"), info, "เมนูเวลา");
    await publish(page);
    const t = (await settings(page)).timing;
    expect(t).toMatchObject({ slideSeconds: 12, memberPageSeconds: 25, shuffle: !before.shuffle });
  });
});
