/* One picture plan for the whole wall (big screen + five small ones). Every screen works
   it out from the same settings and clock, so without talking to each other they never
   show the same photo in two changing frames at once. Pictures placed by hand
   (รูปตกแต่ง "ติดรูปเดียว") are not part of the plan. */
(function () {
  "use strict";
  var PLACEHOLDERS = 12;

  function isFrame(e) { return e.type === "slot" || (e.type === "image" && e.pick === "random"); }
  function regionFrames(S, screenId, key, where, out) {
    var k = 0;
    S[key].pages.forEach(function (p) {
      p.elements.forEach(function (e) {
        if (isFrame(e)) out.push({ id: screenId + "/" + key + "/" + k++, where: where, album: e.album || "" });
      });
    });
  }
  /* every changing frame on the wall, in the order each screen builds them */
  function frames(S) {
    var BS = window.BannerSettings, out = [];
    var left = BS.LEFT_MODES[S.live.left] ? S.live.left : "team";
    if (left !== "agenda" && TeamKit.isCustom(S.team)) regionFrames(S, "main", "team", "main", out);
    if (TeamKit.isCustom(S.hero)) regionFrames(S, "main", "hero", "main", out);
    else for (var i = 0; i < 8; i++) out.push({ id: "main/classic/" + i, where: "main", album: "" });
    [1, 2, 3, 4, 5].forEach(function (n) {
      var key = S.screens.same ? "side" : "side" + n, cfg = BS.sideCfg(S, n) || {};
      if (TeamKit.isCustom(S[key])) regionFrames(S, "side" + n, key, "side", out);
      else if (!/^(members|agenda|text)$/.test(cfg.mode)) out.push({ id: "side" + n + "/classic/0", where: "side", album: "" });
    });
    return out;
  }

  function shuffle(a) {
    var seed = 20261210;
    function rnd() {
      seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  /* files a frame may show: its screen's photos, narrowed to its album. An empty album
     (link removed, nothing downloaded yet) falls back to all of them. "#n" = placeholder */
  function pool(S, where, album) {
    var visible = S.photos.filter(function (p) { return p && p.file && !p.hidden; });
    var mine = visible.filter(function (p) { return (p.where || "all") === "all" || p.where === where; });
    if (!mine.length) mine = visible;
    if (!mine.length) {
      var ph = [];
      for (var i = 0; i < PLACEHOLDERS; i++) ph.push("#" + i);
      return ph;
    }
    if (S.timing.shuffle) mine = shuffle(mine.slice());
    var own = album ? mine.filter(function (p) { return p.album === album; }) : [];
    return (own.length ? own : mine).map(function (p) { return p.file; });
  }

  /* -> { frame id: file } for one slide tick */
  function assign(S, tick) {
    var list = frames(S), groups = {}, used = {}, out = {};
    list.forEach(function (f) {
      var key = f.where + "|" + f.album;
      if (!groups[key]) groups[key] = { files: pool(S, f.where, f.album), frames: [] };
      groups[key].frames.push(f);
    });
    // the smallest pools choose first, so "any photo" frames don't use up a small album
    Object.keys(groups).sort(function (a, b) { return groups[a].files.length - groups[b].files.length || (a < b ? -1 : 1); }).forEach(function (key) {
      var g = groups[key], n = g.files.length, step = tick * g.frames.length;
      var start = step + Math.floor(step / n);   // the extra turn keeps frames moving when n divides step
      g.frames.forEach(function (f, i) {
        var best = null;
        for (var k = 0; k < n; k++) {
          var file = g.files[(((start + i + k) % n) + n) % n];
          if (best === null || (used[file] || 0) < (used[best] || 0)) best = file;
          if (!used[best]) break;
        }
        used[best] = (used[best] || 0) + 1;
        out[f.id] = best;
      });
    });
    return out;
  }

  /* how many frames are forced to repeat a photo (too few pictures) */
  function shortage(S) {
    if (!S.photos.some(function (p) { return p && p.file && !p.hidden; })) return 0;
    var a = assign(S, 0), seen = {}, extra = 0;
    Object.keys(a).forEach(function (id) { if (seen[a[id]]) extra++; seen[a[id]] = 1; });
    return extra;
  }

  window.Wall = { isFrame: isFrame, frames: frames, assign: assign, shortage: shortage };
})();
