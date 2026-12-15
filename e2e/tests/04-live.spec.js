const { test, expect, openAdmin, card, panelBtn, toast, settings, shot, openScreen } = require("./helpers");
const live = async (page) => (await settings(page)).live;

test.describe("ควบคุมสด", () => {
  test.beforeEach(async ({ page }) => { await openAdmin(page); });   // ควบคุมสด is the first menu

  test("สถานะ 6 จอ และปุ่มรีเฟรช", async ({ page, context }, info) => {
    const scr = await openScreen(context, "side2");
    await expect(page.locator("#panel .scr > div")).toHaveCount(6);
    await expect(page.locator('#panel [data-screen="side2"]')).toHaveClass("on", { timeout: 15000 });
    await page.locator("#panel .scr > div", { hasText: "จอเล็ก 2" }).getByTitle("รีเฟรชจอนี้").click();
    await toast(page, "สั่งรีเฟรชจอเล็ก 2แล้ว");
    await panelBtn(page, "↻ รีเฟรชทุกจอ").click();
    await toast(page, "สั่งรีเฟรชทุกจอแล้ว");
    await shot(page.locator("#panel"), info, "แผงควบคุมสด");
    await scr.close();
  });

  test("หยุดสไลด์ / จอดำ / กลับปกติ", async ({ page }) => {
    for (const [cls, mode] of [["pause", "pause"], ["black", "black"], ["normal", "normal"]]) {
      await page.locator(`#panel .lives button.${cls}`).click();
      await expect(page.locator(`#panel .lives button.${cls}`)).toHaveClass(/on/);
      await expect.poll(async () => (await live(page)).mode).toBe(mode);
    }
  });

  test("ประกาศข้อความขึ้นจอจริง", async ({ page, context }, info) => {
    await page.locator("#panel .lives button.announce").click();
    await toast(page, "พิมพ์ข้อความประกาศด้านล่างก่อน");
    const box = card(page, "ข้อความประกาศ");
    await box.getByRole("button", { name: "ขอบคุณที่มาร่วมงาน" }).click();
    await expect(box.locator("textarea")).toHaveValue("ขอบคุณที่มาร่วมงาน");
    await box.locator('input[type="text"]').fill("แล้วพบกันปีหน้า");
    await box.getByRole("button", { name: "📣 แสดงประกาศขึ้นจอ" }).click();
    await expect.poll(async () => (await live(page)).mode).toBe("announce");
    expect((await live(page)).sub).toBe("แล้วพบกันปีหน้า");

    const scr = await openScreen(context, "main");
    await expect(scr.locator("#stage")).toContainText("ขอบคุณที่มาร่วมงาน");
    await shot(scr, info, "จอใหญ่ตอนประกาศ");
    await page.locator("#panel .lives button.normal").click();
    await expect(scr.locator("#stage")).not.toContainText("แล้วพบกันปีหน้า", { timeout: 15000 });
    await scr.close();
  });

  test("ปักรูปเดียวทุกจอ", async ({ page, context }, info) => {
    const pick = card(page, "ปักรูปเดียวทุกจอ").locator(".pick button");
    await expect(pick.first()).toBeVisible();
    await pick.nth(1).click();
    await expect(pick.nth(1)).toHaveClass(/on/);
    const L = await live(page);
    expect(L.mode).toBe("pin");
    expect(L.photo).toBeTruthy();
    const scr = await openScreen(context, "side1");
    await shot(scr, info, "จอเล็ก 1 ตอนปักรูป");
    await scr.close();
    await page.locator("#panel .lives button.normal").click();
  });

  test("สลับจอใหญ่ฝั่งซ้ายสดๆ (ค่อยๆ เฟด)", async ({ page, context }, info) => {
    const scr = await openScreen(context, "main");
    await expect(scr.locator(".lp").first()).toBeAttached();
    const box = card(page, "จอใหญ่ฝั่งซ้าย");
    await box.getByRole("button", { name: "สมาชิก" }).click();
    await expect.poll(async () => (await live(page)).left).toBe("team");
    await expect(scr.locator(".lp-out")).toHaveCount(0, { timeout: 5000 });

    await box.getByRole("button", { name: "กำหนดการ" }).click();
    await expect.poll(async () => (await live(page)).left).toBe("agenda");
    await expect(box.locator(".hint")).toContainText("แก้รายการได้ที่เมนูกำหนดการ");
    // old team panel stays and fades out on top of the new agenda panel
    await expect(scr.locator(".lp-out")).toHaveCount(1, { timeout: 4000 });
    await scr.waitForTimeout(500);
    const mid = await scr.locator(".lp-out").evaluate((e) => +getComputedStyle(e).opacity);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    await shot(scr, info, "จอใหญ่ระหว่างเฟดจากสมาชิกไปกำหนดการ");
    await expect(scr.locator(".lp-out")).toHaveCount(0, { timeout: 3000 });
    await expect(scr.locator(".lp")).toHaveCount(1);
    await shot(scr, info, "เฟดเสร็จ เหลือแต่กำหนดการ");
    await scr.close();

    await box.getByRole("button", { name: "สลับกัน" }).click();
    await expect.poll(async () => (await live(page)).left).toBe("both");
    const slider = box.locator(".field", { hasText: "สลับทุก" }).locator("input[type=range]");
    await slider.fill("30");
    await expect.poll(async () => (await live(page)).leftSeconds).toBe(30);
    await expect(page.locator("#status")).toHaveText("ตรงกับจอแล้ว");

    await box.getByRole("button", { name: "รูปสมาชิก" }).click();
    await expect.poll(async () => (await live(page)).left).toBe("team");
  });

  test("เลื่อนกำหนดการ ก่อนหน้า/ถัดไป/ยังไม่เริ่ม ขึ้นจอจริง", async ({ page, context }, info) => {
    await card(page, "จอใหญ่ฝั่งซ้าย").getByRole("button", { name: "กำหนดการ" }).click();
    await expect.poll(async () => (await live(page)).left).toBe("agenda");
    const scr = await openScreen(context, "main");
    const now = scr.locator(".ag-row.now");
    const box = card(page, "กำหนดการ").last();
    // only the operator moves the schedule, never the clock: it starts at "not started"
    const reset = box.getByRole("button", { name: "ยังไม่เริ่ม" });
    if (await reset.isEnabled()) await reset.click();
    await expect.poll(async () => (await live(page)).agendaCurrent).toBe(-1);
    await expect(box.locator(".now b")).toHaveText("ยังไม่เริ่ม");
    await expect(scr.locator(".ag-row").first()).toBeVisible();
    await expect(now).toHaveCount(0);

    await box.getByRole("button", { name: "ถัดไป ▶" }).click();
    await box.getByRole("button", { name: "ถัดไป ▶" }).click();
    await expect.poll(async () => (await live(page)).agendaCurrent).toBe(1);
    await expect(now).toHaveCount(1);
    await expect(now.locator(".ag-badge")).toHaveText("ตอนนี้");
    await expect(scr.locator(".ag-badge.next")).toHaveText("ถัดไป");
    await expect(scr.locator(".agenda")).not.toContainText("อีก");
    await expect(box.locator(".now")).not.toContainText("อีก");
    await shot(scr, info, "กำหนดการบนจอใหญ่ ไฮไลต์รายการที่กดถึง");
    const second = await now.locator(".ag-title").textContent();

    await box.getByRole("button", { name: "◀ ก่อนหน้า" }).click();
    await expect.poll(async () => (await live(page)).agendaCurrent).toBe(0);
    await expect(now.locator(".ag-title")).not.toHaveText(second);
    await reset.click();
    await expect.poll(async () => (await live(page)).agendaCurrent).toBe(-1);
    await expect(now).toHaveCount(0);
    await scr.close();
    await card(page, "จอใหญ่ฝั่งซ้าย").getByRole("button", { name: "รูปสมาชิก" }).click();
  });
});
