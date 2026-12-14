const { test, expect, openAdmin, menu, card, panelBtn, settings, publish, shot, openScreen } = require("./helpers");

/* the picture showing in every changing frame of a screen */
const showing = (scr) => scr.locator("#stage .ph").evaluateAll((list) => list
  .filter((ph) => !ph.closest(".card") && ph._src).map((ph) => ph._src));

async function patch(page, data) {
  expect((await page.request.patch("/api/settings", { data })).ok()).toBe(true);
}

test.describe("อัลบั้มและรูปไม่ซ้ำ", () => {
  let original;
  test.beforeAll(async ({ request }) => { original = await (await request.get("/api/settings")).json(); });
  test.afterAll(async ({ request }) => { await request.put("/api/settings", { data: original }); });

  test("ทุกจอรวมกันไม่ขึ้นรูปเดียวกันพร้อมกัน แม้หลังเปลี่ยนสไลด์", async ({ page, context }) => {
    const photos = Array.from({ length: 30 }, (_, i) => ({ file: `p${i}.png`, where: "all", hidden: false }));
    await openAdmin(page);
    await patch(page, { photos, timing: { slideSeconds: 2, sideStaggerMs: 0 }, hero: { mode: "auto", pages: [] },
      team: { mode: "grid", pages: [] }, screens: { same: true, all: { mode: "photos" } } });
    for (const k of ["side", "side1", "side2", "side3", "side4", "side5"]) await patch(page, { [k]: { mode: "auto", pages: [] } });

    const screens = [];
    for (const id of ["main", "side1", "side2", "side3", "side4", "side5"]) screens.push(await openScreen(context, id));
    for (let round = 0; round < 3; round++) {
      // read just after the main screen's last staggered swap, before the next tick
      await page.waitForTimeout(2000 - (Date.now() % 2000) + 1990);
      const all = (await Promise.all(screens.map(showing))).flat();
      expect(all.length).toBe(13);
      expect(new Set(all).size, all.join(" ")).toBe(13);
    }
  });

  test("การ์ดรูปฝั่งซ้าย: สุ่มจากอัลบั้ม หรือติดรูปเดียว", async ({ page, context }, info) => {
    const photos = Array.from({ length: 20 }, (_, i) => ({ file: `p${i}.png`, where: "all", hidden: false, album: i < 4 ? "abc" : undefined }));
    const img = (id, x, extra) => Object.assign({ id, type: "image", x, y: 500, w: 500, h: 500, rot: 0, shape: "rounded", file: "p9.png" }, extra);
    await openAdmin(page);
    await patch(page, { photos, team: { mode: "custom", area: "left", pages: [{ elements: [
      img("a", 100, { pick: "random", album: "abc" }), img("b", 700, { pick: "random", album: "abc" }), img("c", 1300, { pick: "fixed" })] }] } });

    const main = await openScreen(context, "main");
    const shown = await showing(main);                       // two random team cards + the hero polaroids
    expect(shown.slice(0, 2).every((s) => /p[0-3]\.png$/.test(s)), shown.join(" ")).toBe(true);
    expect(new Set(shown).size).toBe(shown.length);
    await expect(main.locator('#stage img[src$="p9.png"]').first()).toBeAttached();
    await shot(main, info, "การ์ดสุ่มจากอัลบั้ม");

    await page.evaluate(() => localStorage.clear());        // this tab opened before the settings above
    await page.reload();
    await menu(page, "จอใหญ่ ซ้าย");
    await page.locator(".ed.on .tk-image").first().click();
    await expect(panelBtn(page, "สุ่มจากอัลบั้ม")).toHaveClass(/on/);
    await panelBtn(page, "ติดรูปเดียว").click();
    await publish(page);
    expect((await settings(page)).team.pages[0].elements[0].pick).toBe("fixed");
  });
});
