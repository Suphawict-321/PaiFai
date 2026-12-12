const { test, expect, openAdmin, menu, panelBtn, settings, publish, shot, openScreen } = require("./helpers");

/* which member picture sits in each OUR TEAM card right now */
const order = (scr) => scr.locator(".team .card").evaluateAll((cs) => cs.map((c) => c.querySelector(".ph")?._src || c.querySelector("img")?.src || ""));

test.describe("สมาชิกสุ่มสลับ", () => {
  test("รูปสมาชิกสุ่มสลับตำแหน่งเรื่อยๆ และปิดได้", async ({ page, context }, info) => {
    await openAdmin(page);
    await menu(page, "เวลา");
    await page.locator("#panel .field", { hasText: "สลับรูปสมาชิกทุก" }).locator("input").fill("5");
    await menu(page, "รูปภาพ");
    await panelBtn(page, "สมาชิก").click();
    const tog = page.locator("#panel .toggle", { hasText: "สุ่มสลับตำแหน่งรูปไปเรื่อยๆ" }).locator("input");
    await expect(tog).toBeChecked();                       // on by default
    await shot(page.locator("#panel"), info, "สวิตช์สุ่มสลับในเมนูสมาชิก");
    await publish(page);
    expect((await settings(page)).timing.memberPageSeconds).toBe(5);

    const scr = await openScreen(context, "main");
    const seen = new Set([JSON.stringify(await order(scr))]);
    await expect.poll(async () => { seen.add(JSON.stringify(await order(scr))); return seen.size; },
      { timeout: 40000, intervals: [2500] }).toBeGreaterThan(1);
    await shot(scr, info, "จอใหญ่หลังสลับตำแหน่ง");

    await tog.uncheck();
    await publish(page);
    await scr.reload();
    await scr.waitForTimeout(1500);
    const fixed = JSON.stringify(await order(scr));
    await scr.waitForTimeout(11000);
    expect(JSON.stringify(await order(scr)), "ปิดแล้วรูปอยู่กับที่").toBe(fixed);
    await scr.close();

    await tog.check();
    await publish(page);
  });
});
