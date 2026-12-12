const { test, expect, openAdmin, menu, card, panelBtn, toast, settings, revert, shot } = require("./helpers");

test.describe("ธีมสี", () => {
  test("ทุกธีมเปลี่ยนพรีวิวได้", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "ธีมสี");
    const themes = page.locator("#panel .theme");
    const n = await themes.count();
    expect(n).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < n; i++) {
      await themes.nth(i).click();
      await expect(themes.nth(i)).toHaveClass(/on/);
      await page.waitForTimeout(900);
      await shot(page.locator("#preview .frame").first(), info, "ธีม " + (await themes.nth(i).locator(".n").innerText()));
    }
    await page.locator("#panel .field", { hasText: "ความเร็วการเคลื่อนไหว" }).locator("input").fill("0");
    await expect(page.locator("#panel .field", { hasText: "ความเร็วการเคลื่อนไหว" })).toContainText("หยุดนิ่ง");
    for (const lv of ["ปิด", "น้อย", "กลาง", "มาก"]) {
      await panelBtn(page, lv).click();
      await expect(panelBtn(page, lv)).toHaveClass(/on/);
    }
    await revert(page);
  });

  test("ลุคของฉัน: บันทึก ใช้ ลบ", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "ธีมสี");
    const looks = card(page, "ลุคของฉัน");
    await looks.getByRole("button", { name: "บันทึกลุคตอนนี้" }).click();
    await toast(page, "ตั้งชื่อลุคก่อน");
    await looks.locator('input[type="text"]').fill("ปาร์ตี้ทดสอบ");
    await looks.getByRole("button", { name: "บันทึกลุคตอนนี้" }).click();
    await toast(page, "บันทึกลุค \"ปาร์ตี้ทดสอบ\" แล้ว");
    await expect(card(page, "ลุคของฉัน").locator(".look")).toHaveCount(1);
    expect((await settings(page)).looks.map((l) => l.name)).toEqual(["ปาร์ตี้ทดสอบ"]);
    await shot(card(page, "ลุคของฉัน"), info, "ลุคที่บันทึกไว้");

    await page.locator("#panel .theme").last().click();
    await card(page, "ลุคของฉัน").getByRole("button", { name: "ใช้" }).click();
    await toast(page, "ใช้ลุค \"ปาร์ตี้ทดสอบ\" แล้ว");
    await card(page, "ลุคของฉัน").getByTitle("ลบ").click();
    await expect(card(page, "ลุคของฉัน").locator(".look")).toHaveCount(0);
    await expect.poll(async () => (await settings(page)).looks.length).toBe(0);
    await revert(page);
  });
});
