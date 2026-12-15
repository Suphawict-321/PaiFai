const { test, expect, openAdmin, menu, card, panelBtn, settings, publish, shot } = require("./helpers");

test.describe("กำหนดการ", () => {
  test("เพิ่ม แก้ เลื่อน ลบ และตั้งรายการปัจจุบัน", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "กำหนดการ");
    const rows = page.locator("#panel .arow");
    const n = await rows.count();
    await page.locator("#panel .field", { hasText: "หัวข้อบนกรอบ" }).locator("input").fill("กำหนดการคืนนี้");

    await panelBtn(page, "+ เพิ่มรายการ").click();
    await expect(rows).toHaveCount(n + 1);
    const last = rows.nth(n);
    await last.locator('input[type="time"]').fill("23:30");
    await last.getByPlaceholder("หัวข้อ").fill("ถ่ายรูปหมู่");
    await last.getByPlaceholder("รายละเอียด (ไม่ใส่ก็ได้)").fill("หน้าเวที");
    await last.getByRole("button", { name: "↑" }).click();
    await expect(rows.nth(n - 1).getByPlaceholder("หัวข้อ")).toHaveValue("ถ่ายรูปหมู่");
    await shot(page.locator("#panel"), info, "เมนูกำหนดการ");

    await rows.nth(1).getByTitle("ตั้งเป็นรายการปัจจุบัน (ขึ้นจอทันที)").click();
    await expect.poll(async () => (await settings(page)).live.agendaCurrent).toBe(1);
    await expect(rows.nth(1)).toHaveClass(/cur/);
    await card(page, "ตอนนี้").getByRole("button", { name: "ยังไม่เริ่ม" }).click();
    await expect.poll(async () => (await settings(page)).live.agendaCurrent).toBe(-1);

    await publish(page);
    let s = await settings(page);
    expect(s.agenda.title).toBe("กำหนดการคืนนี้");
    expect(s.agenda.items).toHaveLength(n + 1);
    expect(s.agenda.items[n - 1]).toMatchObject({ time: "23:30", title: "ถ่ายรูปหมู่", note: "หน้าเวที" });

    await rows.nth(n - 1).getByRole("button", { name: "✕" }).click();
    await expect(rows).toHaveCount(n);
    await publish(page);
    s = await settings(page);
    expect(s.agenda.items.some((x) => x.title === "ถ่ายรูปหมู่")).toBe(false);
  });
});
