const { test, expect, openAdmin, menu, card, panelBtn, toast, settings, publish, shot, openScreen } = require("./helpers");

test.describe("จอเล็ก", () => {
  test("ตั้งแยกทีละจอ ข้อความ คัดลอกให้ทุกจอ แล้วรวมกลับ", async ({ page, context }, info) => {
    await openAdmin(page);
    await menu(page, "จอเล็ก");
    await panelBtn(page, "ตั้งแยกทีละจอ").click();
    await expect(page.locator("#panel .subtabs button")).toHaveCount(5);
    await panelBtn(page, "จอ 3").click();
    await expect(card(page, "จอเล็ก 3")).toBeVisible();
    await panelBtn(page, "ข้อความ").click();
    await page.locator("#panel textarea").fill("Welcome\nWi-Fi: party2027");
    await page.locator("#panel .toggle", { hasText: "แสดงชื่องานด้านบน" }).locator("input").uncheck();
    await panelBtn(page, "⧉ ใช้แบบจอ 3 กับทุกจอ").click();
    await toast(page, "ทุกจอเล็กเป็นแบบจอ 3 แล้ว");
    await page.locator("#panel .field", { hasText: "จอเล็กเปลี่ยนไล่กันห่าง" }).locator("input").fill("500");
    await expect(page.locator("#panel .field", { hasText: "จอเล็กเปลี่ยนไล่กันห่าง" })).toContainText("0.50 วิ");
    await shot(page.locator("#panel"), info, "เมนูจอเล็ก แบบตั้งแยก");
    await publish(page);

    let s = await settings(page);
    expect(s.screens.same).toBe(false);
    for (const n of [1, 2, 3, 4, 5]) expect(s.screens["side" + n].mode).toBe("text");
    expect(s.timing.sideStaggerMs).toBe(500);
    const scr = await openScreen(context, "side4");
    await expect(scr.locator("#stage")).toContainText("Wi-Fi: party2027");
    await shot(scr, info, "จอเล็ก 4 โหมดข้อความ");
    await scr.close();

    await panelBtn(page, "ทุกจอเหมือนกัน").click();
    await expect(card(page, "ทุกจอเล็ก")).toBeVisible();
    for (const mode of ["สมาชิก (จอละ 2 คน)", "กำหนดการ", "สไลด์รูป"]) {
      await panelBtn(page, mode).click();
      await expect(panelBtn(page, mode)).toHaveClass(/on/);
    }
    await page.locator("#panel .toggle", { hasText: "แสดงชื่องานด้านบน" }).locator("input").check();
    await publish(page);
    s = await settings(page);
    expect(s.screens.same).toBe(true);
    expect(s.screens.all.mode).toBe("photos");
  });
});
