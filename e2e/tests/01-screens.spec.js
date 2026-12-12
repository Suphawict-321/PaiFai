const { test, expect, shot } = require("./helpers");

test.describe("จอแสดงผลจริง", () => {
  const SCREENS = [["main", "จอใหญ่", 1600, 800], ["side1", "จอเล็ก 1", 450, 800], ["side3", "จอเล็ก 3", 450, 800], ["side5", "จอเล็ก 5", 450, 800]];
  for (const [id, name, w, h] of SCREENS) {
    test(`${name} เปิดได้ วาดครบ ไม่มี error`, async ({ page }, info) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`/?screen=${id}`);
      await expect(page.locator("#stage")).not.toBeEmpty();
      await page.waitForTimeout(1500);
      const v = await (await page.request.get("/api/status")).json();
      expect(v[id], "จอส่งสัญญาณออนไลน์ถึงโปรแกรม").not.toBeNull();
      await shot(page, info, name);
    });
  }
  test("หน้ารวมทุกจอ (เปิดจอจริงทั้งหมด)", async ({ page }, info) => {
    await page.goto("/");
    await page.waitForTimeout(2000);
    await expect(page.locator("body")).not.toBeEmpty();
    await shot(page, info, "หน้ารวมทุกจอ");
  });
  test("ไฟล์ตั้งค่าและไฟล์ลับเปิดจากเว็บตรงๆ ไม่ได้", async ({ page }) => {
    for (const p of ["/settings.json", "/pin.json", "/imports.json", "/backups/"]) {
      expect((await page.request.get(p)).status(), p).toBe(404);
    }
  });
});
