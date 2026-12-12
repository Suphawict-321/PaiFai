const fs = require("fs");
const { test, expect, openAdmin, menu, card, toast, settings, revert, shot } = require("./helpers");

test.describe("ตั้งค่า", () => {
  test("ประวัติการเผยแพร่: โหลดเวอร์ชันเก่าเป็นร่าง", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "ตั้งค่า");
    const hist = card(page, "ประวัติการเผยแพร่");
    await expect(hist.locator(".hrow").first()).toBeVisible();
    await expect(hist.locator(".hrow").first()).toContainText("(ล่าสุด)");
    await shot(page.locator("#panel"), info, "เมนูตั้งค่า");
    await hist.locator(".hrow").nth(1).getByRole("button", { name: "โหลดเป็นร่าง" }).click();
    await toast(page, "โหลดเวอร์ชันนี้เป็นร่างแล้ว");
    await revert(page);
  });

  test("สำรองข้อมูลเป็น .zip แล้วนำเข้ากลับ", async ({ page }) => {
    await openAdmin(page);
    await menu(page, "ตั้งค่า");
    const box = card(page, "สำรองข้อมูล");
    const dl = page.waitForEvent("download");
    await box.getByRole("button", { name: "⬇ ดาวน์โหลดไฟล์สำรอง" }).click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/^paifai-backup-\d{8}-\d{4}\.zip$/);
    const zip = test.info().outputPath(d.suggestedFilename());
    await d.saveAs(zip);
    expect(fs.readFileSync(zip).subarray(0, 2).toString()).toBe("PK");
    const before = await settings(page);

    const chooser = page.waitForEvent("filechooser");
    await box.getByRole("button", { name: "⬆ นำเข้าไฟล์สำรอง" }).click();
    await (await chooser).setFiles(zip);
    await toast(page, "นำเข้าแล้ว: รูปสไลด์ " + before.photos.length + " รูป");
    await page.waitForEvent("load");
    await expect(page.locator("#nav button")).toHaveCount(11);
    const after = await settings(page);
    expect(after.text).toEqual(before.text);
    expect(after.photos.length).toBe(before.photos.length);
  });

  test("PIN: ตั้ง ล็อก ใส่ผิด ใส่ถูก แล้วเอาออก", async ({ page, browser }, info) => {
    await openAdmin(page);
    await menu(page, "ตั้งค่า");
    const pin = card(page, "รหัส PIN หลังบ้าน");
    await expect(pin.locator("h3 small")).toHaveText("ยังไม่ได้ตั้ง");
    await pin.getByPlaceholder("PIN ใหม่ 4-12 หลัก").fill("12");
    await pin.getByRole("button", { name: "ตั้ง PIN" }).click();
    await toast(page, "PIN ต้องเป็นตัวเลข 4-12 หลัก");
    await pin.getByPlaceholder("PIN ใหม่ 4-12 หลัก").fill("2468");
    await pin.getByPlaceholder("พิมพ์ซ้ำ").fill("2469");
    await pin.getByRole("button", { name: "ตั้ง PIN" }).click();
    await toast(page, "PIN สองช่องไม่ตรงกัน");
    await pin.getByPlaceholder("พิมพ์ซ้ำ").fill("2468");
    await pin.getByRole("button", { name: "ตั้ง PIN" }).click();
    await toast(page, "ตั้ง PIN แล้ว");
    await expect(card(page, "รหัส PIN หลังบ้าน").locator("h3 small")).toHaveText("เปิดใช้อยู่");

    // writes without the PIN are refused; the screens still read freely
    const ctx = await browser.newContext({ baseURL: "http://localhost:8094", channel: "chrome" });
    const anon = await ctx.newPage();
    expect((await anon.request.patch("/api/settings", { data: { display: { brightness: 0.5 } } })).ok()).toBe(false);
    expect((await anon.request.get("/api/settings")).ok()).toBe(true);

    await anon.goto("/admin.html");
    await expect(anon.locator("#lock")).toHaveClass(/on/);
    await shot(anon, info, "หน้าล็อก PIN");
    await anon.locator("#lockPin").fill("1111");
    await anon.locator("#lockForm button").click();
    await expect(anon.locator("#lockErr")).not.toBeEmpty();
    await anon.locator("#lockPin").fill("2468");
    await anon.locator("#lockForm button").click();
    await expect(anon.locator("#lock")).not.toHaveClass(/on/);
    await expect(anon.locator("#nav button")).toHaveCount(11);
    await ctx.close();

    await card(page, "รหัส PIN หลังบ้าน").getByRole("button", { name: "เอา PIN ออก" }).click();
    await toast(page, "เอา PIN ออกแล้ว");
    expect((await (await page.request.get("/api/auth")).json()).required).toBe(false);
  });
});
