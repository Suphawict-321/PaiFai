/* Layout editor for admin.html: a canvas to move, resize and rotate elements,
   plus the side panel (templates, pages, add, properties). One editor per region
   of the main screen (TeamKit.REGIONS): create("team") and create("hero").
   Edits draft[region] in place; the admin owns draft, publishing and the panel host. */
(function () {
  "use strict";
  var TK = window.TeamKit, BS = window.BannerSettings, SNAP = 10, styled = false;

  var CSS = `
  .ed { display: none; }
  .ed.on { display: block; }
  .ed-bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 10px; }
  .ed-bar .sep { width: 1px; height: 22px; background: var(--line); margin: 0 4px; }
  .ed-bar button { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; height: 32px; min-width: 34px; padding: 0 9px; font-size: 13px; }
  .ed-bar button:disabled { opacity: .3; cursor: default; }
  .ed-bar button:not(:disabled):hover { border-color: var(--accent); }
  .ed-bar .info { color: var(--muted); font-size: 12px; margin-left: auto; }
  .ed-stage { position: relative; overflow: hidden; border-radius: 10px; margin: 0 auto; touch-action: none; user-select: none; }
  .ed-canvas { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
  .ed-canvas .tk { cursor: move; }
  .ed-sel { position: absolute; box-sizing: border-box; pointer-events: none; outline: var(--b) solid #ff6ec7; }
  .ed-sel.multi { outline-style: dashed; }
  .ed-h { position: absolute; width: var(--hs); height: var(--hs); background: #fff; border: var(--b) solid #ff6ec7; border-radius: 3px; box-sizing: border-box; pointer-events: auto; transform: translate(-50%,-50%); }
  .ed-h.rot { border-radius: 50%; cursor: grab; }
  .ed-stem { position: absolute; left: 50%; width: var(--b); background: #ff6ec7; }
  .ed-guide { position: absolute; background: #2ad4ff; pointer-events: none; }
  .ed-safe { position: absolute; inset: 0; outline: 2px dashed rgba(255,255,255,.18); pointer-events: none; }
  .tray { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
  .tray button { padding: 0; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: #0d0b12; }
  .tray img { width: 100%; aspect-ratio: 3/4; object-fit: cover; display: block; }
  .tray small { display: block; font-size: 10px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 2px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .grid4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .grid2 .btn, .grid4 .btn { padding: 7px 4px; font-size: 13px; }
  .nums { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 12px; }
  .nums label { font-size: 11px; color: var(--muted); }
  .nums input { width: 100%; background: #0d0b12; border: 1px solid var(--line); border-radius: 8px; padding: 5px 6px; font-size: 13px; }
  .glyphs { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 10px; }
  .glyphs button { background: #0d0b12; border: 2px solid transparent; border-radius: 8px; font-size: 22px; height: 40px; }
  .glyphs button.on, .swatch.on { border-color: var(--accent); }
  .swatches { display: flex; gap: 6px; flex-wrap: wrap; }
  .swatch { width: 30px; height: 30px; border-radius: 50%; border: 3px solid transparent; padding: 0; }
  .pages { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .pages .pg { min-width: 36px; }
  .pages .pg.on { border-color: var(--accent); background: #2a1730; }
  .keys { font-size: 12px; color: var(--muted); line-height: 1.8; }
  .keys kbd { background: #0d0b12; border: 1px solid var(--line); border-radius: 4px; padding: 0 5px; font: inherit; }
  `;

  function create(regionKey) {
  var R = TK.REGIONS[regionKey], CW = R.CW, CH = R.CH;
  var o;                               // host api from admin: getDraft, changed, refresh, toast, files, el
  var wrap, stageBox, canvas, bgLayer, layer, overlay, guides, tools, s = 1;
  var active = false, page = 0, sel = [], undo = [], redo = [], drag = null;

  /* ================= model access ================= */
  function D() { return o.getDraft(); }
  function team() { return D()[R.key]; }
  function pg() {
    var t = team();
    if (!t.pages.length) return { elements: [] };   // looking must not create a page
    page = Math.max(0, Math.min(page, t.pages.length - 1));
    return t.pages[page];
  }
  function els() { return pg().elements; }
  function byId(id) { return els().find(function (e) { return e.id === id; }); }
  function selected() { return sel.map(byId).filter(Boolean); }
  function theme() { return BS.THEMES[D().theme] || BS.THEMES.night; }
  function photoList() {
    var not = R.where === "side" ? "main" : "side";   // photos meant for the other kind of screen
    return (D().photos || []).filter(function (p) { return p && p.file && !p.hidden && p.where !== not; });
  }
  function ctx() {
    var photos = photoList();
    // preview: what the wall plan would show first (each changing frame a different photo)
    var frames = [], plan = Wall.assign(D(), 0);
    team().pages.forEach(function (p) { frames = frames.concat(p.elements.filter(Wall.isFrame)); });
    var prefix = (R.where === "side" ? (R.key === "side" ? "side1" : R.key) : "main") + "/" + R.key + "/";
    function slotNo(e) { return Math.max(0, frames.indexOf(e)); }
    function pick(e) {
      var file = plan[prefix + slotNo(e)];
      return photos.find(function (p) { return p.file === file; }) || (photos.length ? photos[slotNo(e) % photos.length] : null);
    }
    return { members: TK.members(D().members.list), theme: theme(), settings: D(),
      slotSrc: function (e) { var p = pick(e); return p ? "photos/" + encodeURIComponent(p.file) : TK.photoPlaceholder(slotNo(e)); },
      slotCap: function (e) { var p = pick(e); return (p && p.caption) || ""; } };
  }
  function allFiles() { return TK.members(D().members.list).map(function (m) { return m.file; }); }
  function usedFiles() {
    var u = {};
    team().pages.forEach(function (p) { p.elements.forEach(function (e) { if (e.type === "member") u[e.file] = 1; }); });
    return u;
  }

  /* ================= history ================= */
  function snap() { return JSON.stringify(team()); }
  function commit(before) {
    if (before !== snap()) { undo.push(before); if (undo.length > 100) undo.shift(); redo = []; }
    o.changed(); bar();
  }
  function edit(fn) { var b = snap(); fn(); commit(b); draw(); o.refresh(); }
  function restore(from, to) {
    if (!from.length) return;
    to.push(snap());
    D()[R.key] = JSON.parse(from.pop());
    sel = sel.filter(byId);
    o.changed(); draw(); o.refresh();
  }

  /* ================= drawing ================= */
  /* the team/hero canvas follows the main screen's split; returns true when it changed */
  function size() {
    var b = TK.regionBox(R.key, D());
    if (b.CW === CW) return false;
    CW = b.CW;
    canvas.style.width = CW + "px";
    return true;
  }
  function layout() {
    if (!active) return;
    size();
    var w = wrap.clientWidth, h = innerHeight - wrap.getBoundingClientRect().top - 80;
    s = Math.max(.15, Math.min(w / CW, h / CH));
    stageBox.style.width = CW * s + "px"; stageBox.style.height = CH * s + "px";
    canvas.style.transform = "scale(" + s + ")";
    canvas.style.setProperty("--b", 2 / s + "px");
    canvas.style.setProperty("--hs", 16 / s + "px");
    drawSel();
  }
  function draw() {
    if (!active) return;
    if (size()) layout();
    var T = theme();
    stageBox.style.background =
      "radial-gradient(circle at 15% 20%," + T.blobs[0] + ",transparent 55%)," +
      "radial-gradient(circle at 85% 30%," + T.blobs[1] + ",transparent 55%)," +
      "radial-gradient(circle at 50% 95%," + T.blobs[2] + ",transparent 55%)," + T.base;
    var dim = "brightness(" + (+D().display.brightness || 1) + ")";   // look as dim as the real screen
    bgLayer.style.filter = dim; layer.style.filter = dim;
    bgLayer.innerHTML = "";
    layer.innerHTML = "";
    var c = ctx();
    els().forEach(function (e) { layer.appendChild(TK.render(document, e, c)); });
    TK.fitAll(layer);
    drawSel();
    bar();
  }
  function redrawNode(e, c) {
    var old = layer.querySelector('[data-id="' + e.id + '"]');
    var n = TK.render(document, e, c || ctx());
    if (old) old.replaceWith(n); else layer.appendChild(n);
    if (n._fit) n._fit();
  }
  function moveNode(e) {
    var n = layer.querySelector('[data-id="' + e.id + '"]');
    if (n) TK.place(n, e);
  }

  function box(e, cls) {
    var b = o.el("div", { className: "ed-sel " + (cls || "") });
    TK.place(b, e);
    overlay.appendChild(b);
    return b;
  }
  function drawSel() {
    overlay.innerHTML = "";
    var list = selected();
    if (list.length === 1) {
      var b = box(list[0]);
      [["nw", 0, 0], ["n", 50, 0], ["ne", 100, 0], ["e", 100, 50], ["se", 100, 100], ["s", 50, 100], ["sw", 0, 100], ["w", 0, 50]].forEach(function (h) {
        var d = o.el("div", { className: "ed-h", style: "left:" + h[1] + "%;top:" + h[2] + "%;cursor:" + h[0] + "-resize" });
        d.dataset.h = h[0];
        b.appendChild(d);
      });
      b.appendChild(o.el("div", { className: "ed-stem", style: "top:" + (-34 / s) + "px;height:" + (34 / s) + "px" }));
      var r = o.el("div", { className: "ed-h rot", style: "left:50%;top:" + (-34 / s) + "px" });
      r.dataset.h = "rot";
      b.appendChild(r);
    } else list.forEach(function (e) { box(e, "multi"); });
  }
  function drawGuides(gx, gy) {
    guides.innerHTML = "";
    if (gx != null) guides.appendChild(o.el("div", { className: "ed-guide", style: "left:" + (gx - 1 / s) + "px;top:0;width:" + 2 / s + "px;height:" + CH + "px" }));
    if (gy != null) guides.appendChild(o.el("div", { className: "ed-guide", style: "top:" + (gy - 1 / s) + "px;left:0;height:" + 2 / s + "px;width:" + CW + "px" }));
  }

  /* ================= pointer: move / resize / rotate ================= */
  function pt(ev) {
    var r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / s, y: (ev.clientY - r.top) / s };
  }
  function bbox(list) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    list.forEach(function (e) { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.w); y1 = Math.max(y1, e.y + e.h); });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /* snap the moving box's edges/centre to the canvas and to other elements */
  function snapAxis(start, size, d, lines) {
    var best = null;
    [0, size / 2, size].forEach(function (off) {
      lines.forEach(function (l) {
        var dist = l - (start + d + off);
        if (Math.abs(dist) <= SNAP && (!best || Math.abs(dist) < Math.abs(best.adj))) best = { adj: dist, line: l };
      });
    });
    return best;
  }

  function onDown(ev) {
    if (ev.button !== 0) return;
    var p = pt(ev), h = ev.target.closest("[data-h]");
    if (h && sel.length === 1) {
      var e = byId(sel[0]);
      drag = { kind: h.dataset.h === "rot" ? "rot" : "resize", h: h.dataset.h, start: p, before: snap(), orig: Object.assign({}, e), ctx: ctx() };
    } else {
      var n = ev.target.closest(".tk[data-id]");
      if (!n || !layer.contains(n)) { sel = []; drawSel(); o.refresh(); return; }
      var id = n.dataset.id;
      if (ev.shiftKey) sel = sel.indexOf(id) >= 0 ? sel.filter(function (x) { return x !== id; }) : sel.concat(id);
      else if (sel.indexOf(id) < 0) sel = [id];
      var orig = {};
      selected().forEach(function (e) { orig[e.id] = { x: e.x, y: e.y }; });
      drag = { kind: "move", start: p, before: snap(), orig: orig, box: bbox(selected()) };
      drawSel(); o.refresh();
    }
    canvas.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  }

  function onMove(ev) {
    if (!drag) return;
    var p = pt(ev), dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    if (drag.kind === "move") {
      var gx = null, gy = null;
      if (!ev.altKey) {   // hold Alt/Option to move without snapping
        var others = els().filter(function (e) { return sel.indexOf(e.id) < 0; });
        var xs = [0, CW / 2, CW], ys = [0, CH / 2, CH];
        others.forEach(function (e) { xs.push(e.x, e.x + e.w / 2, e.x + e.w); ys.push(e.y, e.y + e.h / 2, e.y + e.h); });
        var sx = snapAxis(drag.box.x, drag.box.w, dx, xs), sy = snapAxis(drag.box.y, drag.box.h, dy, ys);
        if (sx) { dx += sx.adj; gx = sx.line; }
        if (sy) { dy += sy.adj; gy = sy.line; }
      }
      selected().forEach(function (e) {
        e.x = Math.round(drag.orig[e.id].x + dx); e.y = Math.round(drag.orig[e.id].y + dy);
        moveNode(e);
      });
      drawGuides(gx, gy);
    } else if (drag.kind === "resize") {
      resize(byId(sel[0]), drag.orig, drag.h, dx, dy, ev.shiftKey);
      redrawNode(byId(sel[0]), drag.ctx);
    } else {
      var e = byId(sel[0]), cx = e.x + e.w / 2, cy = e.y + e.h / 2;
      var a = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90;
      a = ((a % 360) + 540) % 360 - 180;
      var near = Math.round(a / 15) * 15;
      if (!ev.shiftKey && Math.abs(a - near) < 4) a = near;   // settle on 15° steps
      e.rot = Math.round(a * 10) / 10;
      moveNode(e);
    }
    drawSel();
  }

  /* resize in the element's own (rotated) frame; the opposite side stays put */
  function resize(e, o0, h, dx, dy, invertLock) {
    var r = (o0.rot || 0) * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
    var lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
    var sx = /e/.test(h) ? 1 : /w/.test(h) ? -1 : 0, sy = /s/.test(h) ? 1 : /n/.test(h) ? -1 : 0;
    var w = o0.w + sx * lx, hh = o0.h + sy * ly;
    var lock = TK.TYPES[e.type].lock !== !!invertLock;
    if (lock && sx && sy) { var k = Math.max(w / o0.w, hh / o0.h); w = o0.w * k; hh = o0.h * k; }
    else if (lock && sx) { hh = o0.h * w / o0.w; }
    else if (lock && sy) { w = o0.w * hh / o0.h; }
    w = Math.max(30, w); hh = Math.max(30, hh);
    var ox = (w - o0.w) / 2 * sx, oy = (hh - o0.h) / 2 * sy;
    var cx = o0.x + o0.w / 2 + ox * cos - oy * sin, cy = o0.y + o0.h / 2 + ox * sin + oy * cos;
    e.w = Math.round(w); e.h = Math.round(hh);
    e.x = Math.round(cx - w / 2); e.y = Math.round(cy - hh / 2);
  }

  function onUp() {
    if (!drag) return;
    var b = drag.before;
    drag = null;
    drawGuides();
    commit(b);
    o.refresh();
  }

  /* ================= actions ================= */
  function add(type, over) {
    var size = { member: [290, 400], text: [700, 140], sticker: [130, 130], image: [420, 320], box: [700, 500], role: [1200, 300], slot: [320, 359] }[type];
    var e = TK.make(type, Object.assign({ w: size[0], h: size[1], x: CW / 2 - size[0] / 2, y: CH / 2 - size[1] / 2 }, over || {}));
    if (type === "text") e.text = "ข้อความใหม่";
    if (type === "member" && !e.file) {
      var used = usedFiles(), free = allFiles().filter(function (f) { return !used[f]; });
      e.file = free[0] || allFiles()[0];
    }
    if (type === "image" && !e.file) e.file = (o.files().photos || [])[0] || "";
    edit(function () {
      if (!team().pages.length) team().pages.push({ elements: [] });
      if (type === "box") els().unshift(e); else els().push(e);
      sel = [e.id];
    });
  }
  function remove() { if (!sel.length) return; edit(function () { pg().elements = els().filter(function (e) { return sel.indexOf(e.id) < 0; }); sel = []; }); }
  function duplicate() {
    if (!sel.length) return;
    edit(function () {
      var copies = selected().map(function (e) { var c = JSON.parse(JSON.stringify(e)); c.id = TK.uid(); c.x += 30; c.y += 30; return c; });
      copies.forEach(function (c) { els().push(c); });
      sel = copies.map(function (c) { return c.id; });
    });
  }
  function nudge(dx, dy) { edit(function () { selected().forEach(function (e) { e.x += dx; e.y += dy; }); }); }
  /* layer order = array order */
  function layerMove(where) {
    if (sel.length !== 1) return;
    edit(function () {
      var a = els(), i = a.findIndex(function (e) { return e.id === sel[0]; }), e = a.splice(i, 1)[0];
      var j = where === "front" ? a.length : where === "back" ? 0 : Math.max(0, Math.min(a.length, i + (where === "up" ? 1 : -1)));
      a.splice(j, 0, e);
    });
  }
  /* align: one element -> to the canvas; several -> to their combined box */
  function align(how) {
    var list = selected();
    if (!list.length) return;
    var b = list.length === 1 ? { x: 0, y: 0, w: CW, h: CH } : bbox(list);
    edit(function () {
      list.forEach(function (e) {
        if (how === "left") e.x = b.x;
        if (how === "hcenter") e.x = Math.round(b.x + b.w / 2 - e.w / 2);
        if (how === "right") e.x = b.x + b.w - e.w;
        if (how === "top") e.y = b.y;
        if (how === "vcenter") e.y = Math.round(b.y + b.h / 2 - e.h / 2);
        if (how === "bottom") e.y = b.y + b.h - e.h;
      });
    });
  }
  function distribute(axis) {
    var list = selected();
    if (list.length < 3) return;
    var X = axis === "h" ? "x" : "y", W = axis === "h" ? "w" : "h";
    list.sort(function (a, b) { return a[X] - b[X]; });
    var first = list[0], last = list[list.length - 1];
    var total = list.reduce(function (t, e) { return t + e[W]; }, 0);
    var gap = (last[X] + last[W] - first[X] - total) / (list.length - 1);
    edit(function () { var at = first[X]; list.forEach(function (e) { e[X] = Math.round(at); at += e[W] + gap; }); });
  }
  function applyTemplate(name) {
    var t = team();
    if (t.mode === "custom" && t.pages.some(function (p) { return p.elements.length; }) &&
        !confirm("ใช้เทมเพลต \"" + R.templates[name].label + "\" แทนที่ที่จัดไว้? (กดย้อนกลับได้)")) return;
    edit(function () {
      t.mode = "custom";
      size();
      t.pages = TK.refit(R.build(name, D()), R.CW, CW, CH);   // templates are drawn at the classic width
      page = 0; sel = [];
    });
  }

  function onKey(ev) {
    if (!active || /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    var mod = ev.metaKey || ev.ctrlKey, k = ev.key, step = ev.shiftKey ? 10 : 1;
    if (mod && k.toLowerCase() === "z") { ev.preventDefault(); ev.shiftKey ? restore(redo, undo) : restore(undo, redo); }
    else if (mod && k.toLowerCase() === "y") { ev.preventDefault(); restore(redo, undo); }
    else if (mod && k.toLowerCase() === "d") { ev.preventDefault(); duplicate(); }
    else if (mod && k.toLowerCase() === "a") { ev.preventDefault(); sel = els().map(function (e) { return e.id; }); drawSel(); o.refresh(); }
    else if (!sel.length) return;
    else if (k === "Delete" || k === "Backspace") { ev.preventDefault(); remove(); }
    else if (k === "Escape") { sel = []; drawSel(); o.refresh(); }
    else if (k === "ArrowLeft") { ev.preventDefault(); nudge(-step, 0); }
    else if (k === "ArrowRight") { ev.preventDefault(); nudge(step, 0); }
    else if (k === "ArrowUp") { ev.preventDefault(); nudge(0, -step); }
    else if (k === "ArrowDown") { ev.preventDefault(); nudge(0, step); }
    else if (k === "]") layerMove("up");
    else if (k === "[") layerMove("down");
  }

  /* ================= toolbar above the canvas ================= */
  function bar() {
    if (!tools) return;
    var n = sel.length, el = o.el;
    tools.innerHTML = "";
    function b(label, title, fn, on) { tools.appendChild(el("button", { title: title, disabled: !on, on: { click: fn } }, [label])); }
    function sep() { tools.appendChild(el("span", { className: "sep" })); }
    b("↶", "ย้อนกลับ (⌘Z)", function () { restore(undo, redo); }, undo.length);
    b("↷", "ทำซ้ำ (⌘⇧Z)", function () { restore(redo, undo); }, redo.length);
    sep();
    b("⇤", "ชิดซ้าย", function () { align("left"); }, n);
    b("↔", "กึ่งกลางแนวนอน", function () { align("hcenter"); }, n);
    b("⇥", "ชิดขวา", function () { align("right"); }, n);
    b("⤒", "ชิดบน", function () { align("top"); }, n);
    b("↕", "กึ่งกลางแนวตั้ง", function () { align("vcenter"); }, n);
    b("⤓", "ชิดล่าง", function () { align("bottom"); }, n);
    sep();
    b("⋯ เว้นแนวนอน", "เว้นระยะเท่ากันแนวนอน (เลือก 3 ชิ้นขึ้นไป)", function () { distribute("h"); }, n >= 3);
    b("⋮ เว้นแนวตั้ง", "เว้นระยะเท่ากันแนวตั้ง (เลือก 3 ชิ้นขึ้นไป)", function () { distribute("v"); }, n >= 3);
    sep();
    b("⧉", "ทำสำเนา (⌘D)", duplicate, n);
    b("🗑", "ลบ (Delete)", remove, n);
    tools.appendChild(el("span", { className: "info" }, [n ? "เลือกอยู่ " + n + " ชิ้น" : "คลิกเพื่อเลือก · Shift+คลิก เลือกหลายชิ้น"]));
  }

  /* ================= side panel ================= */
  function heading(t, lead) { return [o.el("h2", {}, [t]), lead ? o.el("p", { className: "lead" }, [lead]) : null]; }
  function card(title, kids, small) {
    return o.el("div", { className: "card" }, [o.el("h3", {}, [title, small ? o.el("small", {}, [small]) : null])].concat(kids));
  }
  function btn(label, fn, cls) { return o.el("button", { className: "btn " + (cls || ""), on: { click: fn } }, [label]); }
  function seg(options, value, fn) {
    return o.el("div", { className: "seg" }, Object.keys(options).map(function (k) {
      return o.el("button", { className: value === k ? "on" : "", on: { click: function () { fn(k); } } }, [options[k]]);
    }));
  }
  function setProp(e, k, v) { edit(function () { e[k] = v; }); }
  function albumField(e) {
    var list = o.albums(), known = list.some(function (a) { return a.id === e.album; });
    var opts = [{ id: "", label: "รูปทั้งหมด" }].concat(list);
    if (e.album && !known) opts.push({ id: e.album, label: "อัลบั้มของลิงก์ที่ลบแล้ว" });
    return field("อัลบั้ม (ลิงก์ที่เมนูรูปภาพ → ดึงจากลิงก์)", o.el("select", { on: { change: function () { setProp(e, "album", this.value); } } },
      opts.map(function (a) {
        var n = (D().photos || []).filter(function (p) { return p && p.file && !p.hidden && (!a.id || p.album === a.id); }).length;
        return o.el("option", { value: a.id, selected: a.id === (e.album || "") }, [a.label + " (" + n + " รูป)"]);
      })));
  }
  function framesHint() {
    var short = Wall.shortage(D());
    return o.el("p", { className: "hint" }, ["เปลี่ยนรูปทุก " + D().timing.slideSeconds + " วินาที และไม่ซ้ำกับกรอบอื่นบนทุกจอในเวลาเดียวกัน" +
      (short ? " · ⚠ ตอนนี้รูปไม่พอ ต้องเพิ่มอีกอย่างน้อย " + short + " รูป" : "")]);
  }

  function propsPanel() {
    var list = selected(), el = o.el;
    if (!list.length) return null;
    if (list.length > 1) {
      return card("เลือกอยู่ " + list.length + " ชิ้น", [
        el("p", { className: "hint" }, ["ใช้ปุ่มจัดแนวด้านบนพื้นที่วาด หรือลากเพื่อย้ายพร้อมกัน"]),
        el("div", { className: "grid2" }, [btn("⧉ ทำสำเนา", duplicate), btn("🗑 ลบทั้งหมด", remove)])
      ]);
    }
    var e = list[0], kids = [];
    function num(k, label) {
      return el("div", {}, [el("label", {}, [label]), el("input", { type: "number", value: Math.round(e[k] * 10) / 10,
        on: { change: function () { setProp(e, k, +this.value || 0); } } })]);
    }
    kids.push(el("div", { className: "nums" }, [num("x", "X"), num("y", "Y"), num("w", "กว้าง"), num("h", "สูง"), num("rot", "หมุน°")]));
    kids.push(el("div", { className: "grid4", style: "margin-bottom:12px" }, [
      btn("หน้าสุด", function () { layerMove("front"); }), btn("ขึ้น", function () { layerMove("up"); }),
      btn("ลง", function () { layerMove("down"); }), btn("หลังสุด", function () { layerMove("back"); })
    ]));

    if (e.type === "member") {
      var ms = TK.members(D().members.list);
      kids.push(field("สมาชิก", el("select", { on: { change: function () { setProp(e, "file", this.value); } } },
        ms.map(function (m) { return el("option", { value: m.file, selected: m.file === e.file }, [m.name || m.file]); }))));
      kids.push(field("ทรง", seg(TK.SHAPES, e.shape, function (k) { setProp(e, "shape", k); })));
      kids.push(el("label", { className: "toggle" }, [el("input", { type: "checkbox", checked: !!e.showName, on: { change: function () { setProp(e, "showName", this.checked); } } }), "แสดงชื่อ"]));
    }
    if (e.type === "image") {
      var ph = o.files().photos || [];
      kids.push(field("เลือกรูปแบบไหน", seg({ fixed: "ติดรูปเดียว", random: "สุ่มจากอัลบั้ม" }, e.pick === "random" ? "random" : "fixed", function (k) { setProp(e, "pick", k); })));
      if (e.pick === "random") kids.push(albumField(e), framesHint());
      else kids.push(field("รูป (จากโฟลเดอร์ photos)", ph.length
        ? el("select", { on: { change: function () { setProp(e, "file", this.value); } } }, ph.map(function (f) { return el("option", { value: f, selected: f === e.file }, [f]); }))
        : el("p", { className: "hint" }, ["ยังไม่มีรูป อัปโหลดที่เมนูรูปภาพก่อน"])));
      kids.push(field("ทรง", seg(TK.SHAPES, e.shape, function (k) { setProp(e, "shape", k); })));
    }
    if (e.type === "text") {
      var before = null;
      kids.push(field("ข้อความ", el("input", { type: "text", value: e.text, on: {
        focus: function () { before = snap(); },
        input: function () { e.text = this.value; redrawNode(e); drawSel(); o.changed(); },
        blur: function () { if (before) commit(before); before = null; }
      } })));
      kids.push(field("ฟอนต์", el("select", { on: { change: function () { setProp(e, "font", this.value); } } },
        BS.FONTS.map(function (f) { return el("option", { value: f.family, selected: f.family === e.font }, [f.label]); }))));
      kids.push(field("สไตล์", el("div", { className: "chips" }, Object.keys(BS.STYLES).map(function (k) {
        return el("button", { className: "chip" + (e.style === k ? " on" : ""), on: { click: function () { setProp(e, "style", k); } } },
          [BS.makeText(document, { font: e.font, scale: 1, style: k }, "ก Aa", 24), el("em", {}, [BS.STYLES[k].label])]);
      }))));
      kids.push(el("p", { className: "hint" }, ["ขนาดตัวอักษรเปลี่ยนตามความสูงของกล่อง"]));
    }
    if (e.type === "sticker") {
      kids.push(field("รูปแบบ", el("div", { className: "glyphs" }, TK.GLYPHS.map(function (g) {
        return el("button", { className: e.glyph === g ? "on" : "", style: "color:" + e.color, on: { click: function () { setProp(e, "glyph", g); } } }, [g]);
      }))));
      kids.push(field("สี", el("div", { className: "swatches" }, TK.COLORS.map(function (c) {
        return el("button", { className: "swatch" + (e.color === c ? " on" : ""), style: "background:" + c, on: { click: function () { setProp(e, "color", c); } } });
      }))));
    }
    if (e.type === "role") {
      var S = D();
      kids.push(field("แสดงบรรทัด", seg(TK.ROLES, e.role, function (k) { setProp(e, "role", k); })));
      kids.push(field("ข้อความ (เหมือนเมนูข้อความ)", el("input", { type: "text", value: S.text[e.role] || "", on: {
        input: function () { S.text[e.role] = this.value; redrawNode(e); drawSel(); o.changed(); }
      } })));
      kids.push(el("label", { className: "toggle" }, [el("input", { type: "checkbox", checked: !!e.float, on: { change: function () { setProp(e, "float", this.checked); } } }), "ลอยขึ้นลงช้าๆ"]));
      kids.push(el("p", { className: "hint" }, ["ฟอนต์และสไตล์มาจากเมนูตัวอักษร · ขนาดเปลี่ยนตามความสูงของกล่อง"]));
    }
    if (e.type === "slot") {
      kids.push(field("เทปด้านบน", seg({ pink: "ชมพู", blue: "ฟ้า", gold: "ทอง", none: "ไม่มี" }, e.tape, function (k) { setProp(e, "tape", k); })));
      kids.push(albumField(e), framesHint());
    }
    if (e.type === "box") {
      kids.push(field("สีพื้น", seg(TK.FILLS, e.fill, function (k) { setProp(e, "fill", k); })));
      kids.push(field("ความมนของมุม", range(e, "radius", 0, 400, 5, function (v) { return v + "px"; })));
      kids.push(field("ความทึบ", range(e, "opacity", .1, 1, .05, function (v) { return Math.round(v * 100) + "%"; })));
    }
    kids.push(el("div", { className: "grid2" }, [btn("⧉ ทำสำเนา", duplicate), btn("🗑 ลบ", remove)]));
    return card(TK.TYPES[e.type].label, kids, "ที่เลือกอยู่");
  }
  function field(label, input) { return o.el("div", { className: "field" }, [o.el("label", {}, [label]), input]); }
  function range(e, k, min, max, step, fmt) {
    var out = o.el("b", {}, [fmt(e[k])]), before = null;
    var inp = o.el("input", { type: "range", min: min, max: max, step: step, value: e[k], on: {
      pointerdown: function () { before = snap(); },
      input: function () { e[k] = +this.value; out.textContent = fmt(e[k]); redrawNode(e); o.changed(); },
      change: function () { if (before) commit(before); before = null; }
    } });
    return o.el("div", { className: "rangeRow" }, [inp, out]);
  }

  function panel() {
    var t = team(), el = o.el;
    var out = heading(R.title, "ลากเพื่อย้าย ดึงมุมเพื่อย่อ/ขยาย ดึงจุดกลมด้านบนเพื่อหมุน");
    if (innerWidth < 900) return out.concat([el("p", { className: "hint" }, ["การจัดหน้าใช้ได้บนคอมพิวเตอร์เท่านั้น"])]);
    out.push(field("รูปแบบ", seg(R.modes, t.mode, function (k) {
      var empty = !t.pages.some(function (p) { return p.elements.length; });
      if (k === "custom" && empty) return applyTemplate(R.first);
      edit(function () { t.mode = k; });
    })));
    if (t.mode !== "custom") {
      out.push(el("p", { className: "hint" }, [R.autoHint]));
      return out;
    }
    out.push(card("เริ่มจากเทมเพลต", [el("div", { className: "grid2" }, Object.keys(R.templates).map(function (k) {
      return btn(R.templates[k].label, function () { applyTemplate(k); });
    }))], R.members ? "จัดสมาชิกทุกคนใหม่" : "วางใหม่ทั้งหมด"));

    var pages = el("div", { className: "pages" }, t.pages.map(function (p, i) {
      return btn(String(i + 1), function () { page = i; sel = []; draw(); o.refresh(); }, "small pg" + (i === page ? " on" : ""));
    }).concat([
      btn("+ หน้า", function () { edit(function () { t.pages.push({ elements: [] }); page = t.pages.length - 1; sel = []; }); }, "small"),
      t.pages.length > 1 ? btn("ลบหน้านี้", function () { if (confirm("ลบหน้า " + (page + 1) + "?")) edit(function () { t.pages.splice(page, 1); sel = []; }); }, "small") : null
    ].filter(Boolean)));
    if (R.paged) out.push(card("หน้า", [pages, t.pages.length > 1 ? el("p", { className: "hint" }, ["จอจะสลับหน้าทุก " + D().timing.memberPageSeconds + " วินาที (ตั้งได้ที่เมนูเวลา)"]) : null]));


    out.push(card("เพิ่มชิ้นส่วน", [el("div", { className: "grid2" }, R.types.map(function (k) {
      return btn("+ " + TK.TYPES[k].label, function () { add(k); });
    }))]));

    var used = usedFiles(), free = TK.members(D().members.list).filter(function (m) { return !used[m.file]; });
    if (R.members && free.length) out.push(card("ยังไม่ได้วาง (" + free.length + ")", [el("div", { className: "tray" }, free.map(function (m) {
      return el("button", { title: "คลิกเพื่อวางในหน้านี้", on: { click: function () { add("member", { file: m.file }); } } }, [el("img", { src: m.src }), el("small", {}, [m.name || m.file])]);
    }))], "คลิกเพื่อวาง"));

    out.push(propsPanel());
    out.push(el("div", { className: "keys" }, [
      el("kbd", {}, ["Shift"]), " ค้างตอนดึงมุม = ไม่ล็อกสัดส่วน/หมุนอิสระ · ", el("kbd", {}, ["Alt"]), " ค้างตอนลาก = ไม่ดูดเส้นไกด์ · ",
      el("kbd", {}, ["←↑→↓"]), " เลื่อนทีละนิด · ", el("kbd", {}, ["⌘Z"]), " ย้อนกลับ · ", el("kbd", {}, ["⌘D"]), " ทำสำเนา · ",
      el("kbd", {}, ["["]), el("kbd", {}, ["]"]), " เลื่อนชั้น"
    ]));
    return out;
  }

  /* ================= mount / show ================= */
  function mount(api) {
    o = api;
    if (!styled) { styled = true; document.head.appendChild(document.createElement("style")).textContent = CSS; }
    wrap = o.el("div", { className: "ed" });
    tools = o.el("div", { className: "ed-bar" });
    stageBox = o.el("div", { className: "ed-stage" });
    canvas = o.el("div", { className: "ed-canvas", style: "width:" + CW + "px;height:" + CH + "px" });
    bgLayer = o.el("div", { style: "position:absolute;inset:0;pointer-events:none" });
    layer = o.el("div", { style: "position:absolute;inset:0" });
    overlay = o.el("div", { style: "position:absolute;inset:0;pointer-events:none" });
    guides = o.el("div", { style: "position:absolute;inset:0;pointer-events:none" });
    [bgLayer, layer, overlay, guides].forEach(function (n) { canvas.appendChild(n); });
    stageBox.appendChild(canvas);
    wrap.appendChild(tools);
    wrap.appendChild(stageBox);
    o.host.appendChild(wrap);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    addEventListener("keydown", onKey);
    addEventListener("resize", layout);
    if (document.fonts) document.fonts.addEventListener("loadingdone", function () { if (active) TK.fitAll(layer); });
  }
  function show(on) {
    if (!wrap) return;
    var was = active;
    active = on;
    wrap.classList.toggle("on", on);
    var any = !!o.host.querySelector(".ed.on");   // the preview hides while any editor is open
    Array.prototype.forEach.call(o.host.children, function (c) { if (!c.classList.contains("ed")) c.style.display = any ? "none" : ""; });
    if (on && !was) { layout(); draw(); }   // panel refreshes call show() too; redraw only on entry
  }
  function reset() { sel = []; undo = []; redo = []; page = 0; if (active) draw(); }

  return { mount: mount, show: show, panel: panel, reset: reset };
  }

  window.TeamEditor = { create: create };
})();
