/* Shared by the screens (index.html) and the admin (admin.html):
   the settings shape, its defaults, and the font / text-style / theme registries. */
(function () {
  "use strict";

  /* one small screen: mode = key of SIDE_MODES, head = event name on top,
     caption = polaroid text for photos without their own */
  function side() { return { mode: "photos", text: "", head: true, caption: "Happy Journey 2.0" }; }

  var DEFAULTS = {
    text: {
      version: "2.0",
      top: "ตัวป๊ะงพี่",
      main: "หนึ่งทองเอ้",
      sub: "& Happy Journey",
      team: "OUR TEAM"
    },
    type: {
      version: { font: "Kanit", scale: 1, style: "glowWhite" },
      top:     { font: "Mitr", scale: 1, style: "pinkOutline" },
      main:    { font: "Mitr", scale: 1, style: "gold" },
      sub:     { font: "Pacifico", scale: 1, style: "neonPink" }
    },
    theme: "night",
    split: 1880,                                // width of the main screen's left side, of 3840 (TeamKit.splitOf)
    display: { brightness: 0.85, motion: 1, sparkle: 2, sparkShapes: ["star4"], sparkStyle: "classic" },
    timing: { slideSeconds: 6, memberPageSeconds: 12, sideStaggerMs: 350, shuffle: true },
    members: { showNames: false, shuffle: true, list: [] },   // list: [{ file, name }]; shuffle: cards swap places at random
    /* OUR TEAM area: "grid" = automatic, "custom" = laid out in the editor (see team.js) */
    /* free layouts of the main screen's left half (team) and right half (hero) */
    team: { mode: "grid", area: "left", pages: [] },
    hero: { mode: "auto", pages: [] },
    side: { mode: "auto", pages: [] },   // free layout shared by the five small screens (screens.same)
    side1: { mode: "auto", pages: [] }, side2: { mode: "auto", pages: [] }, side3: { mode: "auto", pages: [] },
    side4: { mode: "auto", pages: [] }, side5: { mode: "auto", pages: [] },   // one each when set separately
    photos: [],                                 // [{ file, where: "all" | "main" | "side", hidden }]
    /* small screens: same = all five follow "all"; otherwise each its own sideN */
    screens: {
      same:  true,
      all:   side(),
      side1: side(), side2: side(), side3: side(), side4: side(), side5: side()
    },
    agenda: {
      title: "กำหนดการ",
      items: [                                  // [{ time: "HH:MM", title, note }]
        { time: "18:00", title: "ลงทะเบียน", note: "รับของที่ระลึกหน้างาน" },
        { time: "18:30", title: "เปิดงาน", note: "" },
        { time: "19:00", title: "ทานอาหารเย็น", note: "" },
        { time: "20:00", title: "มอบรางวัล", note: "" },
        { time: "21:00", title: "ปาร์ตี้ & ดนตรี", note: "" },
        { time: "22:30", title: "ปิดงาน", note: "" }
      ]
    },
    /* saved looks: [{ name, theme, type, motion, sparkle, sparkShapes, sparkStyle }]; saved at once, like live */
    looks: [],
    /* Google Drive picker (admin only): OAuth client ID + browser API key from Google Cloud; saved at once */
    google: { clientId: "", apiKey: "" },
    /* live: changes reach the screens at once, with no draft/publish step */
    /* left: what the big screen's left half shows (LEFT_MODES key), set only from the live panel */
    live: { mode: "normal", message: "", sub: "", photo: "", agendaCurrent: -1, left: "team", leftSeconds: 20 }
  };

  var LIVE_MODES = {
    normal:   { label: "ปกติ",          icon: "▶" },
    pause:    { label: "หยุดสไลด์",      icon: "❚❚" },
    pin:      { label: "ปักรูปเดียว",     icon: "▣" },
    announce: { label: "ข้อความประกาศ", icon: "📣" },
    black:    { label: "จอดำ",          icon: "■" }
  };
  var LEFT_MODES = {
    team:   { label: "รูปสมาชิก" },
    agenda: { label: "กำหนดการ" },
    both:   { label: "สลับกัน" }
  };
  var SIDE_MODES = {
    photos:  { label: "สไลด์รูป" },
    members: { label: "สมาชิก (จอละ 2 คน)" },
    agenda:  { label: "กำหนดการ" },
    text:    { label: "ข้อความ" }
  };
  /* What the background sparkles look like (svg drawn in a 100×100 box, coloured by
     currentColor) and how they move (the .sp-<key> classes in index.html). */
  var petals = [[50, 24], [74.7, 42], [65.3, 71], [34.7, 71], [25.3, 42]];
  var SPARK_SHAPES = {
    star4:    { label: "ประกาย", svg: "<path d='M50 0C54 34 66 46 100 50C66 54 54 66 50 100C46 66 34 54 0 50C34 46 46 34 50 0Z'/>" },
    star5:    { label: "ดาว", svg: "<path d='M50 4L61.8 37.6 97.6 38.2 69 59.8 79.4 94 50 73.6 20.6 94 31 59.8 2.4 38.2 38.2 37.6Z'/>" },
    heart:    { label: "หัวใจ", svg: "<path d='M50 90C20 68 4 50 4 30 4 14 16 4 30 4 40 4 47 10 50 18 53 10 60 4 70 4 84 4 96 14 96 30 96 50 80 68 50 90Z'/>" },
    flower:   { label: "ดอกไม้", svg: petals.map(function (p) { return "<circle cx='" + p[0] + "' cy='" + p[1] + "' r='20'/>"; }).join("") +
                "<circle cx='50' cy='50' r='12' fill='#fff' opacity='.75'/>" },
    snow:     { label: "เกล็ดหิมะ", svg: "<g stroke='currentColor' stroke-width='7' stroke-linecap='round' fill='none'>" +
                [0, 60, 120].map(function (a) { return "<path transform='rotate(" + a + " 50 50)' d='M50 6V94M38 16L50 28 62 16M38 84L50 72 62 84'/>"; }).join("") + "</g>" },
    gem:      { label: "เพชร", svg: "<path d='M50 2L90 50 50 98 10 50Z'/><path d='M50 2L50 98M10 50H90' stroke='#fff' stroke-opacity='.45' stroke-width='3'/>" },
    note:     { label: "โน้ตเพลง", svg: "<ellipse cx='40' cy='76' rx='20' ry='14' transform='rotate(-20 40 76)'/><rect x='52' y='8' width='9' height='68'/>" +
                "<path d='M52 8C70 12 88 24 84 48 78 34 68 30 61 30Z'/>" },
    moon:     { label: "พระจันทร์", svg: "<path d='M66 6A46 46 0 1 0 94 72 38 38 0 1 1 66 6Z'/>" },
    confetti: { label: "กระดาษสี", svg: "<rect x='32' y='8' width='36' height='84' rx='6'/>" }
  };
  var SPARK_STYLES = {
    classic: { label: "วิบวับ (เดิม)" },
    pulse:   { label: "เต้นตุบๆ" },
    spin:    { label: "หมุน" },
    float:   { label: "ลอยขึ้น" },
    fall:    { label: "โปรยลง" },
    mix:     { label: "ผสมทุกแบบ" }
  };
  var SCREEN_IDS = ["main", "side1", "side2", "side3", "side4", "side5"];

  /* Agenda times are "HH:MM"; an item earlier than the one before it is taken
     as after midnight, so a schedule may run 18:00 -> 01:00. */
  function toMin(t) {
    var m = /^(\d{1,2})[:.](\d{2})/.exec(t || "");
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }
  function timeline(items) {
    var prev = -1, add = 0;
    return items.map(function (it) {
      var m = toMin(it.time);
      if (m == null) return null;
      if (prev >= 0 && m + add < prev) add += 1440;
      prev = m + add;
      return prev;
    });
  }
  function agendaState(S, now) {
    var items = S.agenda.items, mins = timeline(items);
    var d = now || new Date();
    var nowMin = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
    var last = Math.max.apply(null, mins.filter(function (x) { return x != null; }).concat([-1]));
    if (last >= 1440 && nowMin + 1440 <= last + 180) nowMin += 1440;
    var auto = -1;
    mins.forEach(function (m, i) { if (m != null && m <= nowMin) auto = i; });
    var forced = +S.live.agendaCurrent;
    var cur = forced >= 0 && forced < items.length ? forced : auto;
    var next = cur + 1 < items.length ? cur + 1 : -1;
    var toNext = next >= 0 && mins[next] != null ? Math.ceil(mins[next] - nowMin) : null;
    return { cur: cur, next: next, auto: auto, toNext: toNext > 0 ? toNext : null, manual: forced >= 0 };
  }

  var ROLES = [
    { key: "version", label: "เลข 2.0" },
    { key: "top",     label: "บรรทัดบน" },
    { key: "main",    label: "ชื่องาน" },
    { key: "sub",     label: "บรรทัดตัวเขียน" }
  ];

  var FONTS = [
    { family: "Mitr",         weight: 700, label: "Mitr · มน หนา" },
    { family: "Kanit",        weight: 800, label: "Kanit · หนาพิเศษ" },
    { family: "Prompt",       weight: 800, label: "Prompt · ทันสมัย" },
    { family: "Bai Jamjuree", weight: 700, label: "Bai Jamjuree · เหลี่ยม" },
    { family: "Chonburi",     weight: 400, label: "Chonburi · หัวโค้งคลาสสิก" },
    { family: "Mali",         weight: 700, label: "Mali · น่ารัก" },
    { family: "Itim",         weight: 400, label: "Itim · ลายมือกลม" },
    { family: "Sriracha",     weight: 400, label: "Sriracha · ลายมือ" },
    { family: "Charm",        weight: 700, label: "Charm · ตัวเขียนไทย" },
    { family: "Pacifico",     weight: 400, label: "Pacifico · ตัวเขียน (อังกฤษเท่านั้น)" },
    { family: "Fredoka",      weight: 700, label: "Fredoka · กลมป่อง (อังกฤษ/ตัวเลข)" },
    { family: "Baloo 2",      weight: 800, label: "Baloo · ป่องหนา (อังกฤษ/ตัวเลข)" },
    { family: "Lilita One",   weight: 400, label: "Lilita · การ์ตูนหนา (อังกฤษ/ตัวเลข)" }
  ];

  var SHADOW = "drop-shadow(0 .06em 0 rgba(0,0,0,.45))";
  /* letter colours for the candy styles: each letter (with its Thai marks) takes the next one */
  var CANDY = ["#ff2f92", "#ff8a1d", "#ffc21a", "#2fc84a", "#9b4dff", "#1f7bff", "#ff3b4f", "#00b7e8"];
  var STYLES = {
    gold:        { label: "ทองไล่สี",     fill: "linear-gradient(180deg,#fff6b0 0%,#ffd23c 40%,#ff8a1c 75%,#ff5a2a 100%)", stroke: "#3b0d5c", sw: .11, fx: SHADOW },
    sunset:      { label: "พระอาทิตย์ตก", fill: "linear-gradient(180deg,#ffe08a 0%,#ff7a59 55%,#ff3d8b 100%)", stroke: "#3b0d5c", sw: .11, fx: SHADOW },
    ice:         { label: "ฟ้าน้ำแข็ง",    fill: "linear-gradient(180deg,#f0feff 0%,#7fe3ff 50%,#3a7bff 100%)", stroke: "#10204f", sw: .11, fx: SHADOW },
    rainbow:     { label: "สายรุ้ง",       fill: "linear-gradient(90deg,#ff5fb8,#ffd23c 25%,#5ff0c0 50%,#6ab8ff 75%,#b07bff)", stroke: "#2a0b4a", sw: .11, fx: SHADOW },
    whiteBold:   { label: "ขาวขอบหนา",    fill: "#ffffff", stroke: "#2a0b4a", sw: .1, fx: SHADOW },
    pinkOutline: { label: "ชมพูขอบเข้ม",  fill: "#ff8ee0", stroke: "#3b0d5c", sw: .08, fx: "drop-shadow(0 0 .2em rgba(255,120,220,.6))" },
    candy:       { label: "ลูกกวาดสีรุ้ง", letters: CANDY, stroke: "#ffffff", sw: .12,
                   fx: "drop-shadow(0 .05em .03em rgba(60,0,80,.55)) drop-shadow(0 0 .12em rgba(255,255,255,.35))" },
    candyDark:   { label: "ลูกกวาดขอบเข้ม", letters: CANDY, stroke: "#2a0b4a", sw: .1, fx: SHADOW },
    neonPink:    { label: "นีออนชมพู",     fill: "#ff6ec7", stroke: "#4a0f5c", sw: .05, fx: "drop-shadow(0 0 .02em #fff) drop-shadow(0 0 .25em rgba(255,110,200,.85))" },
    neonCyan:    { label: "นีออนฟ้า",      fill: "#7fe8ff", stroke: "#0c2a5c", sw: .05, fx: "drop-shadow(0 0 .02em #fff) drop-shadow(0 0 .25em rgba(90,210,255,.85))" },
    glowWhite:   { label: "ขาวเรืองแสง",   fill: "#ffffff", stroke: "#ffffff", sw: 0,   fx: "drop-shadow(.025em .035em 0 rgba(60,20,110,.75)) drop-shadow(0 0 .18em rgba(170,110,255,.9))" }
  };

  var THEMES = {
    night: {
      label: "Night Neon", base: "#0b0620",
      blobs: ["rgba(190,20,140,.75)", "rgba(80,35,215,.8)", "rgba(10,140,190,.6)", "rgba(225,90,30,.6)", "rgba(130,30,170,.7)", "rgba(255,70,170,.45)"],
      swirl: ["rgba(255,90,210,.35)", "rgba(90,200,255,.28)", "rgba(255,160,70,.28)", "rgba(160,110,255,.32)"],
      frame: ["#ff4fd8", "#7b5cff", "#2ad4ff", "#ffb347"],
      sparks: ["#ffe066", "#ff8ee0", "#7fe3ff", "#ffffff", "#b69cff"]
    },
    sunset: {
      label: "Sunset Party", base: "#170610",
      blobs: ["rgba(230,70,40,.7)", "rgba(200,30,110,.75)", "rgba(255,150,40,.5)", "rgba(150,30,160,.7)", "rgba(255,90,90,.55)", "rgba(255,180,60,.4)"],
      swirl: ["rgba(255,140,60,.35)", "rgba(255,80,150,.3)", "rgba(255,210,90,.25)", "rgba(190,90,255,.28)"],
      frame: ["#ffb347", "#ff4f7b", "#c04fff", "#ffd23c"],
      sparks: ["#ffe066", "#ff9a6b", "#ff8ee0", "#ffffff", "#ffd0a0"]
    },
    ocean: {
      label: "Deep Ocean", base: "#030d1c",
      blobs: ["rgba(20,90,200,.75)", "rgba(10,170,190,.6)", "rgba(70,50,200,.7)", "rgba(20,200,170,.45)", "rgba(40,120,255,.55)", "rgba(120,80,255,.45)"],
      swirl: ["rgba(90,200,255,.35)", "rgba(60,255,210,.25)", "rgba(120,140,255,.3)", "rgba(200,240,255,.2)"],
      frame: ["#2ad4ff", "#3a7bff", "#7b5cff", "#5ff0c0"],
      sparks: ["#7fe3ff", "#ffffff", "#9fffe0", "#b6c8ff", "#ffe066"]
    },
    aurora: {
      label: "Aurora", base: "#04100f",
      blobs: ["rgba(20,190,130,.6)", "rgba(30,140,200,.6)", "rgba(130,60,220,.7)", "rgba(230,60,160,.5)", "rgba(40,220,190,.45)", "rgba(100,80,255,.5)"],
      swirl: ["rgba(80,255,180,.3)", "rgba(80,200,255,.28)", "rgba(200,110,255,.3)", "rgba(255,110,200,.25)"],
      frame: ["#5ff0c0", "#2ad4ff", "#b07bff", "#ff6ec7"],
      sparks: ["#9fffe0", "#7fe3ff", "#d6b0ff", "#ffffff", "#ff9ad5"]
    },
    candy: {
      label: "Candy Night", base: "#140a1c",
      blobs: ["rgba(255,110,190,.55)", "rgba(170,130,255,.55)", "rgba(110,230,200,.4)", "rgba(255,180,120,.4)", "rgba(200,90,220,.5)", "rgba(255,150,220,.35)"],
      swirl: ["rgba(255,160,220,.3)", "rgba(170,240,220,.25)", "rgba(200,170,255,.3)", "rgba(255,210,160,.25)"],
      frame: ["#ff9ad5", "#b9a0ff", "#8ff0d8", "#ffd59a"],
      sparks: ["#ffd59a", "#ff9ad5", "#8ff0d8", "#ffffff", "#c9b5ff"]
    }
  };

  function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }
  function merge(base, over) {
    var out = {};
    Object.keys(base).forEach(function (k) {
      var b = base[k], o = over && over[k];
      if (isObj(b)) out[k] = merge(b, isObj(o) ? o : {});
      else out[k] = o === undefined ? JSON.parse(JSON.stringify(b)) : o;
    });
    return out;
  }
  /* Layouts saved before the left editor covered the whole left half used the
     OUR TEAM box (at 70,140) as their canvas and drew its frame from a toggle:
     move them onto the new canvas and turn the frame into a piece. */
  function upgrade(raw) {
    return upgradeLeft(upgradeSides(upgradeTeam(raw)));
  }
  /* The left-half choice used to be saved in screens.main and only overridden
     from the live panel (live.left ""= follow it). It now lives in live alone. */
  function upgradeLeft(raw) {
    var main = isObj(raw.screens) && isObj(raw.screens.main) ? raw.screens.main : null;
    var live = isObj(raw.live) ? raw.live : {};
    if (LEFT_MODES[live.left] && (!main || live.leftSeconds !== undefined)) return raw;
    var out = Object.assign({}, raw, { live: Object.assign({}, live) });
    if (!LEFT_MODES[live.left]) out.live.left = main && LEFT_MODES[main.left] ? main.left : "team";
    if (live.leftSeconds === undefined && main && main.leftSeconds !== undefined) out.live.leftSeconds = main.leftSeconds;
    return out;
  }
  /* Before the small-screen menu: the polaroid caption was text.caption and each
     side screen had its own mode. Same mode and text everywhere -> "same". */
  function upgradeSides(raw) {
    var sc = raw.screens;
    if (!isObj(sc) || sc.same !== undefined) return raw;
    var cap = isObj(raw.text) && typeof raw.text.caption === "string" ? raw.text.caption : side().caption;
    var out = Object.assign({}, raw, { screens: Object.assign({}, sc) });
    var list = SCREEN_IDS.slice(1).map(function (id) {
      return out.screens[id] = Object.assign(side(), isObj(sc[id]) ? sc[id] : {}, { caption: cap });
    });
    out.screens.same = list.every(function (c) { return c.mode === list[0].mode && c.text === list[0].text; });
    out.screens.all = Object.assign({}, list[0]);
    return out;
  }
  function upgradeTeam(raw) {
    var t = raw.team;
    if (!isObj(t) || t.area === "left" || !Array.isArray(t.pages)) return raw;
    var out = Object.assign({}, raw);
    out.team = Object.assign({}, t, { area: "left", pages: t.pages.map(function (p, i) {
      var els = (p.elements || []).map(function (e) { return Object.assign({}, e, { x: e.x + 70, y: e.y + 140 }); });
      if (t.frame !== false) els.unshift({ id: "eframe" + i, type: "box", x: 70, y: 140, w: 1720, h: 1640, rot: 0, fill: "panel", radius: 70, opacity: 1 });
      return { elements: els };
    }) });
    return out;
  }
  function font(family) {
    for (var i = 0; i < FONTS.length; i++) if (FONTS[i].family === family) return FONTS[i];
    return FONTS[0];
  }

  /* a letter = a base character with its combining marks (Thai vowels and tones) */
  function letters(text) {
    var out = [];
    Array.from(text).forEach(function (ch) {
      if (out.length && /\p{M}/u.test(ch)) out[out.length - 1] += ch; else out.push(ch);
    });
    return out;
  }
  function shade(hex, k) {   // k > 0 toward white, k < 0 toward black
    var n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
    return "rgb(" + c.map(function (v) { return Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)); }).join(",") + ")";
  }
  /* candy: both layers split into the same letters so they line up; each fill
     letter is a glossy gradient of its colour */
  function fillLetters(doc, stroke, fill, text, palette) {
    var k = 0;
    letters(text).forEach(function (g) {
      var a = doc.createElement("span"), b = doc.createElement("span");
      a.className = b.className = "g";
      a.textContent = b.textContent = g;
      if (/\S/.test(g)) {
        var c = palette[k++ % palette.length];
        b.style.backgroundImage = "linear-gradient(180deg," + shade(c, .55) + " 18%," + c + " 52%," + shade(c, -.28) + " 92%)";
      }
      stroke.appendChild(a); fill.appendChild(b);
    });
  }

  /* Text built the same way everywhere: a stroke/glow layer under a fill layer,
     so any style works on any line. */
  function makeText(doc, cfg, text, px) {
    var st = STYLES[cfg.style] || STYLES.gold, f = font(cfg.font);
    var e = doc.createElement("div");
    e.className = "txt";
    e.style.fontFamily = "'" + f.family + "', 'Mitr', sans-serif";
    e.style.fontWeight = f.weight;
    e.style.fontSize = (px * (+cfg.scale || 1)) + "px";
    var gradient = /gradient/.test(st.fill || "");
    var s = doc.createElement("span");
    s.className = "stroke";
    if (st.letters) {
      var lf = doc.createElement("span");
      lf.className = "fill letters";
      s.style.color = st.stroke;
      s.style.webkitTextStroke = st.sw + "em " + st.stroke;
      s.style.filter = st.fx || "none";
      fillLetters(doc, s, lf, text, st.letters);
      e.appendChild(s); e.appendChild(lf);
      return e;
    }
    s.textContent = text;
    s.style.color = st.sw ? st.stroke : (gradient ? "#fff" : st.fill);
    s.style.webkitTextStroke = st.sw ? (st.sw + "em " + st.stroke) : "0";
    s.style.filter = st.fx || "none";
    var fl = doc.createElement("span");
    fl.className = "fill" + (gradient ? " clip" : "");
    fl.textContent = text;
    if (gradient) fl.style.backgroundImage = st.fill; else fl.style.color = st.fill;
    e.appendChild(s); e.appendChild(fl);
    return e;
  }

  var TEXT_CSS =
    ".txt{position:relative;line-height:1.3;white-space:nowrap}" +
    ".txt>span{display:block}" +
    ".txt .g{display:inline}" +
    ".txt .letters .g{color:transparent;-webkit-background-clip:text;background-clip:text;padding:.35em .25em;margin:0 -.25em}" +
    ".txt .fill{position:absolute;inset:0}" +
    ".txt .fill.clip{color:transparent;-webkit-background-clip:text;background-clip:text}";

  window.BannerSettings = {
    DEFAULTS: DEFAULTS, ROLES: ROLES, FONTS: FONTS, STYLES: STYLES, THEMES: THEMES,
    SPARK_SHAPES: SPARK_SHAPES, SPARK_STYLES: SPARK_STYLES, LIVE_MODES: LIVE_MODES, LEFT_MODES: LEFT_MODES, SIDE_MODES: SIDE_MODES, SCREEN_IDS: SCREEN_IDS,
    agendaState: agendaState,
    sideCfg: function (S, n) { return S.screens.same ? S.screens.all : S.screens["side" + n]; },
    merge: function (raw) { return merge(DEFAULTS, upgrade(raw || {})); },
    font: font, makeText: makeText, TEXT_CSS: TEXT_CSS
  };
})();
