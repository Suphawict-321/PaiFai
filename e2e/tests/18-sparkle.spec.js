const { test, expect, openAdmin, menu, panelBtn, toast, settings, publish, shot, openScreen } = require("./helpers");

const HEART = "M50 90C20 68";   // start of the heart's svg path in settings.js
const chip = (page, shape) => page.locator(`#panel [data-shape="${shape}"]`);

test.describe("ประกาย", () => {
  test("เลือกลายและแบบการประกาย แล้วขึ้นจอจริง", async ({ page, context }, info) => {
    await openAdmin(page);
    await menu(page, "ธีมสี");
    await expect(page.locator("#panel [data-shape]")).toHaveCount(9);
    await expect(chip(page, "star4")).toHaveClass(/on/);

    await chip(page, "heart").click();
    await chip(page, "star4").click();
    await expect(chip(page, "heart")).toHaveClass(/on/);
    await expect(chip(page, "star4")).not.toHaveClass(/on/);
    await chip(page, "heart").click();
    await toast(page, "ต้องเหลืออย่างน้อย 1 ลาย");
    await expect(chip(page, "heart")).toHaveClass(/on/);

    await panelBtn(page, "โปรยลง").click();
    await expect(panelBtn(page, "โปรยลง")).toHaveClass(/on/);
    await publish(page);
    const d = (await settings(page)).display;
    expect(d.sparkShapes).toEqual(["heart"]);
    expect(d.sparkStyle).toBe("fall");

    const scr = await openScreen(context, "main");
    const sparks = scr.locator("#stage svg.spk");
    expect(await sparks.count()).toBeGreaterThan(0);
    expect(await sparks.evaluateAll((els) => els.every((e) => e.classList.contains("sp-fall")))).toBe(true);
    expect(await sparks.evaluateAll((els, h) => els.every((e) => e.innerHTML.includes(h)), HEART)).toBe(true);
    await shot(scr, info, "จอใหญ่: หัวใจโปรยลง");

    // picture quality is per machine: Q cycles it and the stars thin out
    const stars = await scr.locator("#stage .star").count();
    await scr.keyboard.press("q");
    await expect(scr.locator("body")).toContainText("โหมดภาพ: เบา");
    expect(await scr.locator("#stage .star").count()).toBeLessThan(stars / 3);
    await scr.keyboard.press("q");
    await scr.keyboard.press("q");
    await expect(scr.locator("body")).toContainText("โหมดภาพ: สูงสุด");
    await scr.close();

    await chip(page, "star4").click();
    await chip(page, "heart").click();
    await panelBtn(page, "วิบวับ (เดิม)").click();
    await publish(page);
    expect((await settings(page)).display).toMatchObject({ sparkShapes: ["star4"], sparkStyle: "classic" });
  });
});
