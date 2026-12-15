const { test, expect, fixture, openAdmin, menu, panelBtn, toast, settings, publish, shot } = require("./helpers");

async function upload(page, files) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#panel .drop").click();
  await (await chooser).setFiles(files);
}

test.describe("รูปภาพ", () => {
  test("รูปสไลด์: อัปโหลด ใส่ข้อความ เลือกจอ ซ่อน เอาออก เพิ่มกลับ", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "รูปภาพ");
    await expect(page.locator("#panel .seg.subtabs button.on")).toHaveText("รูปสไลด์");
    await upload(page, fixture("slide-1.png", "slide-2.png", "slide-3.png", "slide-4.png"));
    await toast(page, "อัปโหลดแล้ว 4 รูป");
    const cards = page.locator("#panel .pcard");
    await expect(cards).toHaveCount(4);

    await cards.nth(0).locator(".capin").fill("ทริปเชียงใหม่");
    await cards.nth(1).locator("select").selectOption("main");
    await cards.nth(2).getByTitle("ซ่อนชั่วคราว").click();
    await expect(cards.nth(2)).toHaveClass(/hidden/);
    await expect(page.locator("#panel h2")).toHaveText("รูปสไลด์ (โพลารอยด์)");
    await expect(page.locator("#panel .lead")).toHaveText("ทั้งหมด 4 รูป · แสดงอยู่ 3 รูป");

    await cards.nth(3).getByTitle("เอาออกจากสไลด์").click();
    await expect(cards).toHaveCount(3);
    await expect(page.locator("#panel .notice")).toContainText("มี 1 รูปในโฟลเดอร์ photos ที่ยังไม่ได้ใช้");
    await page.locator("#panel .notice button").click();
    await expect(cards).toHaveCount(4);
    await shot(page, info, "เมนูรูปสไลด์หลังอัปโหลด");

    await cards.nth(2).getByTitle("แสดง").click();
    await publish(page);
    const s = await settings(page);
    expect(s.photos).toHaveLength(4);
    expect(s.photos[0].caption).toBe("ทริปเชียงใหม่");
    expect(s.photos[1].where).toBe("main");
    const files = await (await page.request.get("/api/files")).json();
    expect(files.photos).toHaveLength(4);

    await upload(page, fixture("slide-1.png", "slide-2.png"));      // same names again
    await toast(page, "ข้ามรูปชื่อซ้ำ 2 รูป");
    await expect(cards).toHaveCount(4);
    expect((await (await page.request.get("/api/files")).json()).photos, "ไม่มีไฟล์ซ้ำ").toHaveLength(4);
  });

  test("ไฟล์ที่ไม่ใช่รูปถูกปฏิเสธ", async ({ page }) => {
    await openAdmin(page);
    await menu(page, "รูปภาพ");
    await upload(page, fixture("gallery.html"));
    await toast(page, "ไม่พบไฟล์รูป");
  });

  test("สมาชิก: อัปโหลด ตั้งชื่อจากชื่อไฟล์ แก้ชื่อ เรียงลำดับ", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "รูปภาพ");
    await panelBtn(page, "สมาชิก").click();
    await upload(page, fixture("01_มะลิ.png", "02_ต้นกล้า.png", "03_ใบเตย.png"));
    await toast(page, "อัปโหลดแล้ว 3 รูป");
    const rows = page.locator("#panel .mrow");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).locator("input")).toHaveValue("มะลิ");     // "01_" is dropped from the file name

    await rows.nth(2).locator("input").fill("ใบเตย หัวหน้าทีม");
    await rows.nth(0).getByTitle("เลื่อนลง").click();
    await expect(rows.nth(0).locator("input")).toHaveValue("ต้นกล้า");
    await page.locator("#panel .toggle", { hasText: "แสดงชื่อใต้รูป" }).locator("input").check();
    await shot(page, info, "เมนูสมาชิก");
    await publish(page);

    const s = await settings(page);
    expect(s.members.list.map((m) => m.name)).toEqual(["ต้นกล้า", "มะลิ", "ใบเตย หัวหน้าทีม"]);
    expect(s.members.showNames).toBe(true);
  });

  test("ดึงรูปจากลิงก์เว็บ (ข้ามรูปเล็กแบบไอคอน)", async ({ page }, info) => {
    await openAdmin(page);
    await menu(page, "รูปภาพ");
    await panelBtn(page, "ดึงจากลิงก์").click();
    await panelBtn(page, "⬇ ดึงรูป").click();
    await toast(page, "วางลิงก์ที่ขึ้นต้นด้วย https://");

    await page.locator('#panel input[type="url"]').fill("http://localhost:8094/fixtures/gallery.html");
    await panelBtn(page, "⬇ ดึงรูป").click();
    await toast(page, "เริ่มดึงรูปแล้ว");
    const src = page.locator("#panel .src");
    await expect(src).toHaveCount(1);
    await expect(src).toContainText("🌐 เว็บ → รูปสไลด์");
    await expect(src.locator(".st")).toContainText("ได้รูปใหม่ 3 รูป", { timeout: 45000 });
    await shot(page, info, "ลิงก์ที่ดึงอยู่");
    await expect.poll(async () => (await settings(page)).photos.length, { timeout: 15000 }).toBe(7);

    expect((await settings(page)).photos.filter((p) => p.album).length, "รูปจากลิงก์ติดป้ายอัลบั้ม").toBe(3);

    await src.getByRole("button", { name: "ลบลิงก์" }).click();
    await expect(page.locator("#panel")).toContainText("ยังไม่มีลิงก์");
    expect((await settings(page)).photos.length, "รูปที่ดึงมาแล้วยังอยู่").toBe(7);

    await page.locator('#panel input[type="url"]').fill("http://localhost:8094/fixtures/gallery.html");   // the same link, added afresh
    await panelBtn(page, "⬇ ดึงรูป").click();
    await expect(src.locator(".st")).not.toContainText("กำลัง", { timeout: 45000 });
    await expect.poll(async () => (await (await page.request.get("/api/imports")).json()).sources[0].status, { timeout: 45000 }).toBe("done");
    expect((await (await page.request.get("/api/files")).json()).photos, "ลิงก์เดิมไม่ได้ไฟล์ซ้ำ").toHaveLength(7);
    await src.getByRole("button", { name: "ลบลิงก์" }).click();
  });
});
