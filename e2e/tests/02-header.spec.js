const { test, expect, openAdmin, menu, settings, dirty, shot, openScreen } = require("./helpers");

test.describe("แถบด้านบน", () => {
  test("หน้าหลังบ้านเปิดได้ พร้อมพรีวิว 6 จอ", async ({ page }, info) => {
    await openAdmin(page);
    await expect(page.locator("#preview iframe")).toHaveCount(6);
    await expect(page.locator("#status")).toHaveText("ตรงกับจอแล้ว");
    await expect(page.locator("#publish")).toBeDisabled();
    await page.waitForTimeout(2500);
    await shot(page, info, "หน้าแรกของหลังบ้าน");
  });

  test("นับจอออนไลน์เมื่อเปิดจอจริง", async ({ page, context }) => {
    await openAdmin(page);
    const scr = await openScreen(context, "main");
    await expect(page.locator("#online")).toContainText(/จอออนไลน์ [1-6]\/6/, { timeout: 15000 });
    await expect(page.locator('[data-screen="main"]')).toHaveClass("on");
    await scr.close();
  });

  test("ความสว่างขึ้นจอทันทีโดยไม่ต้องเผยแพร่", async ({ page }) => {
    await openAdmin(page);
    await page.locator("#bright").fill("0.6");
    await expect(page.locator("#brightVal")).toHaveText("60%");
    await expect.poll(async () => (await settings(page)).display?.brightness).toBe(0.6);
    await expect(page.locator("#status")).toHaveText("ตรงกับจอแล้ว");
    await page.locator("#bright").fill("0.85");
    await expect.poll(async () => (await settings(page)).display?.brightness).toBe(0.85);
  });

  test("ยกเลิกการแก้ ทิ้งร่างกลับไปเท่าจอ", async ({ page }) => {
    await openAdmin(page);
    await menu(page, "ข้อความ");
    const f = page.locator("#panel .field", { hasText: "ชื่องาน (ตัวใหญ่)" }).locator("input");
    const was = await f.inputValue();
    await f.fill(was + " (ร่าง)");
    await dirty(page);
    await expect(page.locator("#publish")).toBeEnabled();
    await page.locator("#revert").click();
    await expect(page.locator("#status")).toHaveText("ตรงกับจอแล้ว");
    await expect(f).toHaveValue(was);
  });

  test("ร่างที่ค้างไว้ยังอยู่หลังรีเฟรชหน้า", async ({ page }) => {
    await openAdmin(page);
    await menu(page, "ข้อความ");
    const f = () => page.locator("#panel .field", { hasText: "บรรทัดบน" }).locator("input");
    await f().fill("ร่างค้างไว้");
    await page.reload();
    await expect(page.locator("#toast")).toContainText("โหลดการแก้ไขที่ค้างไว้");
    await dirty(page);
    await menu(page, "ข้อความ");
    await expect(f()).toHaveValue("ร่างค้างไว้");
    await page.locator("#revert").click();
  });
});
