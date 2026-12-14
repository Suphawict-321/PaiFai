/* Free layouts for the main screen and the small screens: the element model, how each element draws,
   the two editable regions (OUR TEAM on the left, the title side on the right)
   and their starter templates. Shared by the screen (index.html) and the editor
   (admin), so both draw every element the same way. Needs settings.js first. */
(function () {
  "use strict";
  var BS = window.BannerSettings;

  /* left canvas = the whole left half of the main screen, in screen pixels
     (the hero region is defined below); IW x IH at OX,OY = the classic OUR TEAM box */
  var CW = 1880, CH = 1920, LEFT = 0, TOP = 0;
  var IW = 1720, IH = 1640, OX = 70, OY = 140;

  /* Every element: { id, type, x, y, w, h, rot, ...props of its type }.
     Array order is layer order: later elements draw on top. */
  var TYPES = {
    member:  { label: "การ์ดสมาชิก", lock: true,  props: { file: "", shape: "polaroid", showName: false } },
    text:    { label: "ข้อความ",     lock: false, props: { text: "ข้อความ", font: "Kanit", style: "whiteBold" } },
    sticker: { label: "สติกเกอร์",   lock: true,  props: { glyph: "✦", color: "#ffe066" } },
    image:   { label: "รูปตกแต่ง",   lock: false, props: { file: "", shape: "rounded", pick: "fixed", album: "" } },
    box:     { label: "กล่องพื้นหลัง", lock: false, props: { fill: "glass", radius: 40, opacity: 1 } },
    /* text from the ข้อความ menu, in that line's font and style from the ตัวอักษร menu */
    role:    { label: "ข้อความหลัก", lock: false, props: { role: "main", float: false } },
    /* a polaroid that keeps changing to the next slideshow photo */
    slot:    { label: "กรอบรูปสไลด์", lock: true,  props: { tape: "pink", album: "" } }
  };
  var ROLES = { version: "เลขเวอร์ชัน", top: "บรรทัดบน", main: "ชื่อหลัก", sub: "บรรทัดล่าง" };
  var TAPES = { pink: "rgba(255,120,200,.55)", blue: "rgba(110,210,255,.5)", gold: "rgba(255,210,90,.55)", none: "" };
  var SHAPES = { polaroid: "โพลารอยด์", circle: "วงกลม", rounded: "มุมมน", plain: "เรียบ" };
  var GLYPHS = ["✦", "★", "♥", "✿", "❀", "☾", "●", "✧", "♪", "☆"];
  var COLORS = ["#ffe066", "#ff8ee0", "#7fe3ff", "#ffffff", "#b69cff", "#5ff0c0", "#ff9a6b"];
  var FILLS = {
    panel: "กรอบไล่สี", glass: "กระจกมืด", frame: "ไล่สีธีม", dark: "ดำโปร่ง", light: "ขาวโปร่ง",
    "#ff6ec7": "ชมพู", "#ffd23c": "ทอง", "#2ad4ff": "ฟ้า", "#7b5cff": "ม่วง"
  };

  var CSS =
    ".tk{position:absolute;box-sizing:border-box}" +
    ".tk img{display:block;width:100%;height:100%;object-fit:cover}" +
    ".tk-photo{position:relative;overflow:hidden;box-sizing:border-box}" +
    ".tk-name{display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden;font-family:'Mitr',sans-serif;font-weight:500}" +
    ".tk-text{display:flex;align-items:center;justify-content:center}" +
    ".tk-sticker{display:flex;align-items:center;justify-content:center;line-height:1}" +
    ".tk-slot{background:#efe9de;box-shadow:0 30px 60px rgba(0,0,0,.6),0 0 0 1px rgba(0,0,0,.2)}" +
    ".tk-slot::before{content:'';position:absolute;z-index:1;left:50%;top:calc(var(--p)*-1.1);width:34%;height:calc(var(--p)*2.1);transform:translateX(-50%) rotate(-4deg);background:var(--tape);box-shadow:0 2px 6px rgba(0,0,0,.25)}" +
    ".tk-slot.notape::before{display:none}" +
    ".tk-cap{position:absolute;left:0;right:0;bottom:0;height:calc(var(--p)*3.2);padding:0 var(--p);box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.15;font-family:'Itim','Mitr',cursive;color:#5a2f7a;overflow:hidden}" +
    ".tk-cap span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}" +
    ".tk-empty{opacity:.35;font:italic 40px sans-serif;color:#fff}";

  function uid() { return "e" + Math.random().toString(36).slice(2, 9); }
  function hexA(hex, a) { return hex + Math.round(a * 255).toString(16).padStart(2, "0"); }

  var HUES = [320, 265, 195, 25, 165, 345, 235, 45];
  function memberPlaceholder(i) {
    var h1 = HUES[(i * 3) % HUES.length];
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' width='600' height='800'>" +
      "<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'>" +
      "<stop offset='0' stop-color='hsl(" + h1 + ",45%,62%)'/><stop offset='1' stop-color='hsl(" + h1 + ",50%,35%)'/></linearGradient></defs>" +
      "<rect width='600' height='800' fill='url(#g)'/>" +
      "<circle cx='300' cy='320' r='130' fill='rgba(255,255,255,.55)'/>" +
      "<path d='M60 800 C80 560 520 560 540 800Z' fill='rgba(255,255,255,.55)'/></svg>");
  }

  function photoPlaceholder(i) {
    var h1 = HUES[i % HUES.length], h2 = (h1 + 50) % 360;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' width='800' height='800'>" +
      "<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>" +
      "<stop offset='0' stop-color='hsl(" + h1 + ",65%,48%)'/><stop offset='1' stop-color='hsl(" + h2 + ",70%,22%)'/></linearGradient></defs>" +
      "<rect width='800' height='800' fill='url(#g)'/>" +
      "<circle cx='560' cy='250' r='90' fill='rgba(255,255,255,.25)'/>" +
      "<path d='M0 620 L250 380 L450 560 L560 470 L800 660 L800 800 L0 800Z' fill='rgba(0,0,0,.25)'/></svg>");
  }

  /* members by file; with no uploads yet, ten placeholders "#0".."#9" stand in */
  function members(list) {
    var real = (list || []).filter(function (m) { return m && m.file; });
    if (!real.length) return Array.from({ length: 10 }, function (_, i) { return { file: "#" + i, name: "สมาชิก " + (i + 1), src: memberPlaceholder(i) }; });
    return real.map(function (m) { return { file: m.file, name: m.name || "", src: "members/" + encodeURIComponent(m.file) }; });
  }

  /* ctx: { members: [..from members()], theme: THEMES[x], settings: S,
           slotSrc(e) -> preview photo (editor) | slots: [] to collect slot boxes (screen) } */
  function lookup(ctx, file) {
    for (var i = 0; i < ctx.members.length; i++) if (ctx.members[i].file === file) return ctx.members[i];
    var m = /^#(\d+)$/.exec(file || "");
    return { file: file, name: "", src: memberPlaceholder(m ? +m[1] : 0) };
  }

  function photoBox(doc, parent, src, shape, w, h, T, ring) {
    var ph = doc.createElement("div");
    ph.className = "tk-photo";
    ph.style.width = w + "px"; ph.style.height = h + "px";
    var img = doc.createElement("img");
    img.src = src; img.draggable = false;
    ph.appendChild(img);
    if (shape === "circle" || shape === "rounded") {
      var r = shape === "circle" ? "50%" : Math.min(w, h) * .12 + "px";
      ph.style.borderRadius = r;
      if (ring) {
        var f = T.frame, pad = Math.max(4, Math.min(w, h) * .035);
        ph.style.padding = pad + "px";
        ph.style.background = "linear-gradient(135deg," + f[0] + "," + f[1] + "," + f[2] + ")";
        img.style.borderRadius = shape === "circle" ? "50%" : (Math.min(w, h) * .1) + "px";
      }
      ph.style.boxShadow = "0 14px 30px rgba(0,0,0,.45)";
    } else if (shape === "plain") {
      ph.style.boxShadow = "0 14px 30px rgba(0,0,0,.45)";
    }
    parent.appendChild(ph);
    return ph;
  }

  var DRAW = {
    member: function (doc, n, e, ctx) {
      var m = lookup(ctx, e.file), T = ctx.theme;
      var nameH = e.showName ? e.h * .14 : 0;
      if (e.shape === "polaroid") {
        var p = e.w * .05, bottom = nameH || p * 2.6;
        n.style.background = "#efe9de";
        n.style.padding = p + "px " + p + "px 0";
        n.style.borderRadius = "6px";
        n.style.boxShadow = "0 16px 30px rgba(0,0,0,.5)";
        photoBox(doc, n, m.src, "polaroid", e.w - 2 * p, Math.max(10, e.h - p - bottom), T);
        if (nameH) name(doc, n, m.name, nameH, "#3b2560", "none");
      } else {
        photoBox(doc, n, m.src, e.shape, e.w, Math.max(10, e.h - nameH), T, true);
        if (nameH) name(doc, n, m.name, nameH, "#fff", "0 2px 8px rgba(0,0,0,.8)");
      }
    },
    image: function (doc, n, e, ctx) {
      var src = e.file ? "photos/" + encodeURIComponent(e.file) : memberPlaceholder(5), box;
      var random = e.pick === "random";
      if (random && ctx.slotSrc) src = ctx.slotSrc(e);
      if (e.shape === "polaroid") {
        var p = e.w * .05;
        n.style.background = "#efe9de";
        n.style.padding = p + "px " + p + "px " + p * 2.6 + "px";
        n.style.boxShadow = "0 16px 30px rgba(0,0,0,.5)";
        box = photoBox(doc, n, src, "polaroid", e.w - 2 * p, Math.max(10, e.h - p * 3.6), ctx.theme);
      } else box = photoBox(doc, n, src, e.shape, e.w, e.h, ctx.theme, false);
      if (random && ctx.slots) { box.textContent = ""; box.classList.add("ph"); ctx.slots.push(box); }   // the screen fills and changes it
      else if (random && ctx.slotSrc) {
        var badge = n.appendChild(doc.createElement("div"));
        badge.textContent = "🔀 สุ่ม";
        badge.style.cssText = "position:absolute;left:8px;top:8px;padding:4px 14px;border-radius:30px;background:rgba(0,0,0,.7);color:#fff;font-size:" + Math.max(18, e.w * .07) + "px";
      }
    },
    text: function (doc, n, e) {
      fitText(doc, n, e, { font: e.font, style: e.style }, e.text);
    },
    role: function (doc, n, e, ctx) {
      var S = ctx.settings, str = S.text[e.role] || "", cfg = S.type[e.role] || {};
      if (e.float) n.classList.add("float");
      if (!str) {
        if (ctx.slotSrc) { n.classList.add("tk-text"); n.appendChild(doc.createElement("span")).className = "tk-empty"; n.lastChild.textContent = "(" + ROLES[e.role] + " ว่างอยู่)"; }
        return;
      }
      fitText(doc, n, e, { font: cfg.font, style: cfg.style }, str);
    },
    slot: function (doc, n, e, ctx) {
      var p = e.w * .055;
      n.classList.add("tk-slot");
      if (!TAPES[e.tape]) n.classList.add("notape");
      n.style.setProperty("--p", p + "px");
      n.style.setProperty("--tape", TAPES[e.tape] || "none");
      n.style.padding = p + "px " + p + "px 0";
      var ph = doc.createElement("div");
      ph.className = "tk-photo";
      ph.style.width = (e.w - 2 * p) + "px";
      ph.style.height = Math.max(10, e.h - p * 4.2) + "px";
      n.appendChild(ph);
      var cap = doc.createElement("div");   // the photo's caption, in the bottom strip
      cap.className = "tk-cap";
      cap.style.fontSize = e.w * .072 + "px";
      cap.appendChild(doc.createElement("span"));
      n.appendChild(cap);
      if (ctx.slots) { ph.classList.add("ph"); ctx.slots.push(ph); return; }   // the screen fills and rotates it
      if (ctx.slotCap) cap.firstChild.textContent = ctx.slotCap(e);
      var img = doc.createElement("img");
      img.draggable = false;
      img.src = ctx.slotSrc ? ctx.slotSrc(e) : photoPlaceholder(0);
      ph.appendChild(img);
    },
    sticker: function (doc, n, e) {
      n.classList.add("tk-sticker");
      var s = doc.createElement("span");
      s.textContent = e.glyph;
      s.style.fontSize = Math.min(e.w, e.h) * .9 + "px";
      s.style.color = e.color;
      s.style.textShadow = "0 0 " + Math.min(e.w, e.h) * .18 + "px " + e.color;
      n.appendChild(s);
    },
    box: function (doc, n, e, ctx) {
      var f = ctx.theme.frame;
      if (e.fill === "panel") {   // the classic OUR TEAM frame: dark glass inside a theme-gradient border
        n.style.border = "9px solid transparent";
        n.style.background = "linear-gradient(rgba(16,8,40,.62),rgba(16,8,40,.62)) padding-box,linear-gradient(135deg," + f[0] + "," + f[1] + " 35%," + f[2] + " 65%," + f[3] + ") border-box";
        n.style.boxShadow = "0 0 90px " + f[1] + "73,0 0 30px " + f[0] + "59";
        n.style.borderRadius = (+e.radius || 0) + "px";
        n.style.opacity = e.opacity;
        return;
      }
      var bg = {
        glass: "rgba(16,8,40,.62)", dark: "rgba(5,2,15,.75)", light: "rgba(255,255,255,.12)",
        frame: "linear-gradient(135deg," + hexA(f[0], .55) + "," + hexA(f[1], .55) + " 50%," + hexA(f[2], .55) + ")"
      }[e.fill] || e.fill;
      n.style.background = bg;
      n.style.borderRadius = (+e.radius || 0) + "px";
      n.style.opacity = e.opacity;
      if (e.fill === "glass") n.style.boxShadow = "inset 0 0 0 4px rgba(255,255,255,.18), 0 0 60px " + hexA(f[1], .35);
    }
  };
  /* text sized by the box: font size follows its height, shrinks to fit its width */
  function fitText(doc, n, e, cfg, str) {
    n.classList.add("tk-text");
    var t = BS.makeText(doc, { font: cfg.font, style: cfg.style, scale: 1 }, str || " ", e.h / 1.35);
    n.appendChild(t);
    n._fit = function () {
      t.style.fontSize = (e.h / 1.35) + "px";
      if (t.scrollWidth > e.w) t.style.fontSize = (e.h / 1.35 * e.w / t.scrollWidth) + "px";
    };
  }
  function name(doc, parent, text, h, color, shadow) {
    var d = doc.createElement("div");
    d.className = "tk-name";
    d.textContent = text;
    d.style.height = h + "px"; d.style.fontSize = h * .5 + "px";
    d.style.color = color; d.style.textShadow = shadow;
    parent.appendChild(d);
  }

  function render(doc, e, ctx) {
    var n = doc.createElement("div");
    n.className = "tk tk-" + e.type;
    n.dataset.id = e.id;
    place(n, e);
    (DRAW[e.type] || function () {})(doc, n, e, ctx);
    return n;
  }
  function place(n, e) {
    n.style.left = e.x + "px"; n.style.top = e.y + "px";
    n.style.width = e.w + "px"; n.style.height = e.h + "px";
    n.style.transform = e.rot ? "rotate(" + e.rot + "deg)" : "";
  }
  function fitAll(root) {
    root.querySelectorAll(".tk-text").forEach(function (n) { if (n._fit) n._fit(); });
  }

  function make(type, over) {
    var e = { id: uid(), type: type, x: 0, y: 0, w: 300, h: 300, rot: 0 };
    var p = TYPES[type].props;
    for (var k in p) e[k] = p[k];
    for (var j in over || {}) e[j] = over[j];
    return e;
  }

  /* ---------------- starter templates: files (<=10) -> elements ---------------- */
  function title(text) { return make("text", { text: text || "OUR TEAM", font: "Kanit", style: "whiteBold", x: IW / 2 - 450, y: 40, w: 900, h: 150 }); }
  function rowsOf(files, counts, w, h, top, bottom, shape, jitter, areaW) {
    var out = [], i = 0, gap = 34, rows = counts.length, AW = areaW || IW;
    var rowGap = Math.min(60, (bottom - top - rows * h) / Math.max(1, rows - 1));
    var total = rows * h + (rows - 1) * rowGap, y = top + (bottom - top - total) / 2;
    counts.forEach(function (c) {
      var x = (AW - (c * w + (c - 1) * gap)) / 2;
      for (var k = 0; k < c && i < files.length; k++, i++) {
        out.push(make("member", { file: files[i], shape: shape, x: x + k * (w + gap), y: y, w: w, h: h, rot: jitter ? +((Math.sin(i * 12.9898) * 43758.5453 % 1) * 6 - 3).toFixed(1) : 0 }));
      }
      y += h + rowGap;
    });
    return out;
  }
  function split(n, maxPerRow) {
    var rows = Math.ceil(n / maxPerRow), out = [], left = n;
    for (var r = rows; r > 0; r--) { var c = Math.ceil(left / r); out.push(c); left -= c; }
    return out;
  }
  var TEMPLATES = {
    grid: {
      label: "ตาราง",
      build: function (files, label) {
        return [title(label)].concat(rowsOf(files, split(files.length, 5), 290, 400, 230, 1600, "polaroid", false));
      }
    },
    pyramid: {
      label: "ปิรามิด",
      build: function (files, label) {
        var counts = [], left = files.length, r = 1;
        while (left > 0) { counts.push(Math.min(r, left)); left -= r; r++; }
        var size = counts.length > 4 ? 220 : 270;
        return [title(label)].concat(rowsOf(files, counts, size, size * 1.15, 220, 1570, "circle", false).map(function (e) { e.showName = true; return e; }));
      }
    },
    circle: {
      label: "วงกลม",
      build: function (files, label) {
        var n = files.length, size = n > 8 ? 250 : 300, cx = IW / 2, cy = IH / 2 + 20, rx = 620, ry = 600;
        var out = [make("box", { fill: "frame", radius: 999, opacity: .5, x: cx - 330, y: cy - 330, w: 660, h: 660 })];
        files.forEach(function (f, i) {
          var a = -Math.PI / 2 + i * 2 * Math.PI / n;
          out.push(make("member", { file: f, shape: "circle", showName: true, w: size, h: size * 1.15,
            x: cx + rx * Math.cos(a) - size / 2, y: cy + ry * Math.sin(a) - size * .575 }));
        });
        out.push(make("text", { text: label || "OUR TEAM", font: "Kanit", style: "whiteBold", x: cx - 280, y: cy - 75, w: 560, h: 150 }));
        return out;
      }
    },
    free: {
      label: "เต็มซ้าย ไม่มีกรอบ", full: true,
      build: function (files, label) {
        var out = [make("text", { text: label || "OUR TEAM", font: "Kanit", style: "whiteBold", x: CW / 2 - 600, y: 90, w: 1200, h: 200 })];
        out = out.concat(rowsOf(files, split(files.length, 5), 330, 460, 330, 1830, "polaroid", false, CW));
        [[80, 110, 120, "★", "#ffe066"], [1690, 120, 110, "♥", "#ff8ee0"]].forEach(function (s) {
          out.push(make("sticker", { x: s[0], y: s[1], w: s[2], h: s[2], glyph: s[3], color: s[4] }));
        });
        return out;
      }
    },
    scatter: {
      label: "โพลารอยด์กระจาย",
      build: function (files, label) {
        var out = [title(label)].concat(rowsOf(files, split(files.length, 4), 330, 450, 230, 1600, "polaroid", true));
        out.forEach(function (e, i) { if (e.type === "member") { e.rot = ((i * 37) % 13) - 6; e.x += ((i * 53) % 40) - 20; e.y += ((i * 29) % 50) - 25; } });
        [[60, 60, 110, "★", "#ffe066"], [1560, 80, 90, "♥", "#ff8ee0"], [1590, 1490, 100, "✦", "#7fe3ff"], [40, 1500, 80, "✿", "#b69cff"]].forEach(function (s) {
          out.push(make("sticker", { x: s[0], y: s[1], w: s[2], h: s[2], glyph: s[3], color: s[4] }));
        });
        return out;
      }
    }
  };
  /* all members -> pages of up to 10, each laid out by the template; boxed
     templates sit in the classic OUR TEAM frame, which is a piece you can move */
  function paginate(name, files, label) {
    var t = TEMPLATES[name] || TEMPLATES.grid, pages = [];
    for (var i = 0; i < Math.max(1, files.length); i += 10) {
      var els = t.build(files.slice(i, i + 10), label);
      if (!t.full) {
        els.forEach(function (e) { e.x += OX; e.y += OY; });
        els.unshift(make("box", { fill: "panel", radius: 70, x: OX, y: OY, w: IW, h: IH }));
      }
      pages.push({ elements: els });
    }
    return pages;
  }

  /* ---------------- right side ("hero"): 2.0 + title + slideshow polaroids ---------------- */
  var HW = 1960, HH = 1920, HLEFT = 3840 - HW, HTOP = 0;
  var TAPE_CYCLE = ["pink", "blue", "gold"];
  function slots(list) {   // [x, y, w, rot]; polaroid with a square photo: h = w * 1.121
    return list.map(function (s, k) { return make("slot", { x: s[0], y: s[1], w: s[2], h: Math.round(s[2] * 1.121), rot: s[3], tape: TAPE_CYCLE[k % 3] }); });
  }
  function role(r, x, y, w, h, float) { return make("role", { role: r, x: x, y: y, w: w, h: h, float: !!float }); }
  var HERO_TEMPLATES = {
    classic: {
      label: "แบบเดิม",
      build: function () {
        return slots([[118, 110, 270, -5], [158, 1450, 290, 6], [650, 120, 320, -8], [1080, 60, 270, 5], [1530, 100, 340, 8],
                      [640, 1330, 350, -6], [1110, 1460, 290, 4], [1520, 1320, 370, -7]])
          .concat([role("version", 10, 670, 620, 580, true), role("top", 640, 643, 1300, 150),
                   role("main", 640, 791, 1300, 310), role("sub", 640, 1101, 1300, 202)]);
      }
    },
    center: {
      label: "กลางจอ",
      build: function () {
        return slots([[60, 120, 300, -7], [1600, 140, 300, 6], [180, 1440, 300, -6], [600, 1470, 300, 4], [1060, 1450, 300, -3], [1480, 1430, 300, 7]])
          .concat([role("version", 480, 120, 1000, 540, true), role("top", 230, 690, 1500, 150),
                   role("main", 130, 840, 1700, 330), role("sub", 230, 1170, 1500, 210)]);
      }
    },
    gallery: {
      label: "แกลเลอรี",
      build: function () {
        return slots([[90, 120, 420, -5], [560, 80, 380, 4], [1010, 130, 400, -3], [1480, 90, 400, 6],
                      [110, 1300, 380, 5], [1490, 1300, 380, -5]])
          .concat([role("version", 560, 1290, 840, 520, true), role("top", 180, 650, 1600, 140),
                   role("main", 80, 790, 1800, 320), role("sub", 180, 1110, 1600, 190)]);
      }
    }
  };

  /* ---------------- small screens (1080 x 1920): one layout shared by all five ---------------- */
  var SW = 1080, SH = 1920;
  function sticker(glyph, color, x, y, w) { return make("sticker", { glyph: glyph, color: color, x: x, y: y, w: w, h: w }); }
  var SIDE_TEMPLATES = {
    classic: {
      label: "ชื่องาน + รูปใหญ่",
      build: function () {
        return [role("version", 190, 110, 700, 330, true), role("top", 90, 450, 900, 110),
                role("main", 40, 560, 1000, 250), role("sub", 90, 810, 900, 150)]
          .concat(slots([[170, 1010, 740, -3]]), [sticker("✦", "#ffe066", 870, 960, 130), sticker("♥", "#ff8ee0", 90, 1700, 110)]);
      }
    },
    twin: {
      label: "สองรูป",
      build: function () {
        return [role("main", 40, 100, 1000, 230), role("sub", 90, 330, 900, 140)]
          .concat(slots([[80, 540, 560, -6], [440, 1180, 560, 5]]),
                  [sticker("✦", "#7fe3ff", 820, 600, 140), sticker("★", "#ffe066", 110, 1560, 120)]);
      }
    },
    gallery: {
      label: "ตารางรูป",
      build: function () {
        return [role("version", 290, 70, 500, 220, true), role("main", 40, 290, 1000, 200)]
          .concat(slots([[80, 610, 430, -4], [570, 590, 430, 5], [80, 1170, 430, 3], [570, 1190, 430, -5]]),
                  [role("sub", 90, 1730, 900, 140)]);
      }
    }
  };

  /* the editable areas; settings[key] = { mode, frame, pages } */
  var REGIONS = {
    team: {
      key: "team", title: "จัดฝั่งซ้าย (OUR TEAM)", CW: CW, CH: CH, LEFT: LEFT, TOP: TOP,
      types: ["member", "text", "sticker", "image", "box"], templates: TEMPLATES, first: "grid",
      modes: { grid: "อัตโนมัติ (ตาราง)", custom: "จัดเอง" }, paged: true, members: true,
      autoHint: "ตอนนี้จอเรียงรูปสมาชิกเป็นตารางให้อัตโนมัติ เลือก \"จัดเอง\" เพื่อเริ่มจัดจากเทมเพลต",
      build: function (name, S) { return paginate(name, members(S.members.list).map(function (m) { return m.file; }), S.text.team); }
    },
    hero: {
      key: "hero", title: "จัดฝั่งขวา (2.0 + ชื่องาน + รูป)", CW: HW, CH: HH, LEFT: HLEFT, TOP: HTOP,
      types: ["role", "slot", "text", "sticker", "image", "box"], templates: HERO_TEMPLATES, first: "classic",
      modes: { auto: "แบบเดิม (อัตโนมัติ)", custom: "จัดเอง" }, paged: false, members: false,
      autoHint: "ตอนนี้จอวาง 2.0 ชื่องาน และรูปสไลด์ตามแบบเดิม เลือก \"จัดเอง\" เพื่อย้าย ย่อ ขยาย หมุนได้ทุกชิ้น",
      build: function (name) { return [{ elements: (HERO_TEMPLATES[name] || HERO_TEMPLATES.classic).build() }]; }
    },
    side: {
      key: "side", title: "จอเล็ก", CW: SW, CH: SH, LEFT: 0, TOP: 0, where: "side",
      types: ["role", "slot", "member", "text", "sticker", "image", "box"], templates: SIDE_TEMPLATES, first: "classic",
      modes: { auto: "ตั้งค่าแบบเดิม", custom: "จัดเอง" }, paged: false, members: false,
      autoHint: "ตอนนี้จอเล็กใช้ค่าด้านล่าง เลือก \"จัดเอง\" เพื่อลาก ย่อ ขยาย หมุนชิ้นส่วนเองแบบจอใหญ่ (ทุกจอเหมือนกัน หรือตั้งแยกทีละจอก็ได้ · แต่ละจอได้รูปสไลด์คนละรูป)",
      build: function (name) { return [{ elements: (SIDE_TEMPLATES[name] || SIDE_TEMPLATES.classic).build() }]; }
    }
  };
  /* "side" is shared by all small screens; side1..side5 are used when they are set one by one */
  [1, 2, 3, 4, 5].forEach(function (n) { REGIONS["side" + n] = Object.assign({}, REGIONS.side, { key: "side" + n }); });

  /* The main screen's split: S.split is the left side's width in screen pixels. The team and
     hero regions take their size from it; the defaults above are the sizes templates are drawn at. */
  var MAIN_W = 3840, SPLIT_MIN = 1344, SPLIT_MAX = 2496;   // 35% .. 65%
  function splitOf(S) {
    var v = Math.round(+(S && S.split));
    return v ? Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, v)) : CW;
  }
  function regionBox(key, S) {
    var lw = splitOf(S), R = REGIONS[key];
    if (key === "team") return { LEFT: 0, TOP: 0, CW: lw, CH: CH };
    if (key === "hero") return { LEFT: lw, TOP: 0, CW: MAIN_W - lw, CH: HH };
    return { LEFT: R.LEFT, TOP: R.TOP, CW: R.CW, CH: R.CH };
  }
  /* Resize a free layout from a region fromW wide to toW wide, in place: one uniform scale about
     the left edge and the vertical middle, growing only while everything stays 60px inside the screen,
     and centred in any width left over. */
  function refit(pages, fromW, toW, H) {
    if (fromW === toW) return pages;
    var all = [];
    pages.forEach(function (p) { all = all.concat(p.elements); });
    var k = toW / fromW, m = H / 2;
    if (k > 1 && all.length) {
      var top = Math.min.apply(null, all.map(function (e) { return e.y; }));
      var bot = Math.max.apply(null, all.map(function (e) { return e.y + e.h; }));
      var lo = Math.min(top, 60), hi = Math.max(bot, H - 60);   // keep a margin, or whatever it already had
      if (top < m) k = Math.min(k, (m - lo) / (m - top));
      if (bot > m) k = Math.min(k, (hi - m) / (bot - m));
      k = Math.max(1, k);
    }
    var dx = (toW - fromW * k) / 2;
    function r2(v) { return Math.round(v * 100) / 100; }
    all.forEach(function (e) {
      e.x = r2(e.x * k + dx); e.y = r2(m + (e.y - m) * k); e.w = r2(e.w * k); e.h = r2(e.h * k);
      if (e.radius) e.radius = r2(e.radius * k);
    });
    return pages;
  }

  /* a region shows the free layout only when chosen and something is placed */
  function isCustom(data) {
    return data && data.mode === "custom" && data.pages.some(function (p) { return p.elements.length; });
  }

  window.TeamKit = {
    CW: CW, CH: CH, LEFT: LEFT, TOP: TOP, CSS: CSS,
    TYPES: TYPES, SHAPES: SHAPES, GLYPHS: GLYPHS, COLORS: COLORS, FILLS: FILLS, TEMPLATES: TEMPLATES,
    ROLES: ROLES, TAPES: TAPES, REGIONS: REGIONS, isCustom: isCustom,
    SPLIT_MIN: SPLIT_MIN, SPLIT_MAX: SPLIT_MAX, MAIN_W: MAIN_W, splitOf: splitOf, regionBox: regionBox, refit: refit,
    members: members, render: render, place: place, fitAll: fitAll,
    make: make, uid: uid, paginate: paginate, memberPlaceholder: memberPlaceholder, photoPlaceholder: photoPlaceholder
  };
})();
