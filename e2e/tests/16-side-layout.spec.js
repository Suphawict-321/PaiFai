const { test, expect, openAdmin, menu, card, panelBtn, settings, publish, shot, openScreen } = require("./helpers");

/* the photos showing in the slideshow frames of a screen */
const slotPhotos = (scr) => scr.locator(".tk-slot img.now").evaluateAll((im) => im.map((i) => i.getAttribute("src")));

test.describe("จอเล็ก จัดเอง", () => {
  test("ลากวางแบบจอใหญ่: เทมเพลต เพิ่มชิ้นส่วน ขึ้นทุกจอเล็ก แล้วกลับแบบเดิม", async ({ page, context }, info) => {
    await openAdmin(page);
    await menu(page, "จอเล็ก");
    await expect(page.locator("#panel h2")).toHaveText("จอเล็ก");
    await expect(panelBtn(page, "ตั้งค่าแบบเดิม")).toHaveClass(/on/);
    await expect(panelBtn(page, "ตั้งแยกทีละจอ")).toBeVisible();   // classic settings still below
    await expect(page.locator(".ed.on")).toHaveCount(0);

    await panelBtn(page, "จัดเอง").click();
    await expect(page.locator(".ed.on")).toBeVisible();
    await expect(card(page, "ทุกจอเล็ก")).toHaveCount(0);   // classic settings hide; the same/separate choice stays
    for (const t of ["ชื่องาน + รูปใหญ่", "สองรูป", "ตารางรูป"])
      await expect(card(page, "เริ่มจากเทมเพลต").getByRole("button", { name: t })).toBeVisible();
    await card(page, "เริ่มจากเทมเพลต").getByRole("button", { name: "ตารางรูป" }).click();
    await card(page, "เพิ่มชิ้นส่วน").getByRole("button", { name: "+ สติกเกอร์" }).click();
    await page.waitForTimeout(600);
    await shot(page, info, "ตัวจัดหน้าจอเล็ก");
    await publish(page);

    const s = await settings(page);
    expect(s.side.mode).toBe("custom");
    expect(s.side.pages[0].elements.filter((e) => e.type === "slot")).toHaveLength(4);

    const one = await openScreen(context, "side1"), two = await openScreen(context, "side2");
    await expect(one.locator(".tk-slot")).toHaveCount(4);
    await expect(two.locator(".tk-slot")).toHaveCount(4);
    const a = await slotPhotos(one), b = await slotPhotos(two);
    expect(a.length).toBe(4);
    expect(a, "แต่ละจอได้รูปสไลด์คนละชุด").not.toEqual(b);
    await shot(one, info, "จอเล็ก 1 แบบจัดเอง");
    await shot(two, info, "จอเล็ก 2 แบบจัดเอง (รูปต่างจากจอ 1)");

    await panelBtn(page, "ตั้งค่าแบบเดิม").click();
    await expect(page.locator(".ed.on")).toHaveCount(0);
    await expect(panelBtn(page, "ตั้งแยกทีละจอ")).toBeVisible();
    await publish(page);
    expect((await settings(page)).side.mode).toBe("auto");
    await expect(one.locator(".tk-slot")).toHaveCount(0, { timeout: 15000 });
    await one.close(); await two.close();
  });
});
