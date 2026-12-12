const { test, expect, openAdmin, menu, shot } = require("./helpers");

test.describe("มือถือ", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("ใช้หลังบ้านจากมือถือได้ (ไม่มีพรีวิว 4K)", async ({ page }, info) => {
    await openAdmin(page);
    await expect(page.locator("#preview")).toBeHidden();
    await expect(page.locator("#preview iframe")).toHaveCount(0);
    await shot(page, info, "ควบคุมสดบนมือถือ");
    await menu(page, "จอใหญ่ ซ้าย");
    await expect(page.locator("#panel")).toContainText("การจัดหน้าใช้ได้บนคอมพิวเตอร์เท่านั้น");
    await menu(page, "รูปภาพ");
    await shot(page, info, "เมนูรูปภาพบนมือถือ");
  });
});
