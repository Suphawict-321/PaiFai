const { test, expect, openAdmin, menu, card, panelBtn, toast, settings, publish, shot, openScreen } = require("./helpers");

async function layout(page, screenNo, template) {
  await panelBtn(page, "จอ " + screenNo).click();
  await panelBtn(page, "จัดเอง").click();
  await card(page, "เริ่มจากเทมเพลต").getByRole("button", { name: template }).click();
  await expect(page.locator(".ed.on")).toBeVisible();
}

test.describe("จอเล็ก จัดเองแยกทีละจอ", () => {
  test("จอ 2 กับจอ 4 จัดคนละแบบ จอ 1 ใช้แบบเดิม แล้วคัดลอกให้ทุกจอ", async ({ page, context }, info) => {
    await openAdmin(page);
    await menu(page, "จอเล็ก");
    await panelBtn(page, "ตั้งแยกทีละจอ").click();
    await expect(page.locator("#panel .subtabs button")).toHaveCount(5);

    await layout(page, 2, "สองรูป");
    await layout(page, 4, "ตารางรูป");
    await shot(page, info, "จัดจอ 4 แยกจากจออื่น");
    await panelBtn(page, "จอ 1").click();                       // จอ 1 still uses the classic settings
    await expect(page.locator(".ed.on")).toHaveCount(0);
    await expect(panelBtn(page, "ตั้งค่าแบบเดิม")).toHaveClass(/on/);
    await expect(card(page, "จอเล็ก 1")).toBeVisible();
    await panelBtn(page, "จอ 2").click();
    await expect(page.locator(".ed.on")).toBeVisible();
    await publish(page);

    const s = await settings(page);
    expect(s.screens.same).toBe(false);
    expect([s.side1.mode, s.side2.mode, s.side4.mode]).toEqual(["auto", "custom", "custom"]);
    const scr = {};
    for (const n of [1, 2, 4]) scr[n] = await openScreen(context, "side" + n);
    await expect(scr[1].locator(".tk-slot")).toHaveCount(0);
    await expect(scr[2].locator(".tk-slot")).toHaveCount(2);
    await expect(scr[4].locator(".tk-slot")).toHaveCount(4);
    for (const n of [1, 2, 4]) await shot(scr[n], info, `จอเล็ก ${n}` + (n === 1 ? " (แบบเดิม)" : " (จัดเอง)"));

    await panelBtn(page, "⧉ ใช้แบบจอ 2 กับทุกจอ").click();
    await toast(page, "ทุกจอเล็กเป็นแบบจอ 2 แล้ว");
    await publish(page);
    await expect(scr[4].locator(".tk-slot")).toHaveCount(2, { timeout: 15000 });
    await expect(scr[1].locator(".tk-slot")).toHaveCount(2, { timeout: 15000 });

    await panelBtn(page, "ทุกจอเหมือนกัน").click();             // back to one shared layout, taken from จอ 2
    await expect(page.locator("#panel .subtabs")).toHaveCount(0);
    await expect(page.locator(".ed.on")).toBeVisible();
    await publish(page);
    expect((await settings(page)).side.mode).toBe("custom");
    await panelBtn(page, "ตั้งค่าแบบเดิม").click();
    await publish(page);
    await expect(scr[2].locator(".tk-slot")).toHaveCount(0, { timeout: 15000 });
    for (const n of [1, 2, 4]) await scr[n].close();
  });
});
