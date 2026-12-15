// PaiFai on Cloudflare: the same /api as banner/server.py, so the screens and the admin
// run unchanged. Settings, history, PIN, screen presence and link imports live in D1;
// photos/ and members/ live in R2; every other file is a static asset from banner/.
//
// Built for the Workers Free plan: 10 ms CPU and 50 subrequests per request. So the
// PATCH merge runs inside SQLite (json_patch), presence writes are throttled, backups
// are zipped by the admin's browser, and link imports go a few pictures per step.

const SCREENS = ["main", "side1", "side2", "side3", "side4", "side5"];
const KINDS = ["photos", "members"];
const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };
const MAX_FILE = 40 * 1024 * 1024;
const KEEP_HISTORY = 50;
const SEEN_EVERY = 8000;          // ms between presence writes per screen (D1 free: 100k writes/day)
const PIN_ITER = 10000;           // PBKDF2 rounds: kept low for the CPU limit; the lockout does the real work

/* ---------------------------------------------------------------- helpers */

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" }
  });
}
const notFound = () => json({ error: "not found" }, 404);
const ext = (name) => { const m = /\.[^./]+$/.exec(name); return m ? m[0].toLowerCase() : ""; };
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => new Uint8Array(s.match(/../g).map((h) => parseInt(h, 16)));
function same(a, b) {               // constant time for equal lengths
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function body(req) {
  const t = await req.text();
  const d = JSON.parse(t || "{}");
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("expected an object");
  return d;
}

let ready = null;
function init(env) {
  ready = ready || env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS history (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', data TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS screens (id TEXT PRIMARY KEY, seen INTEGER NOT NULL DEFAULT 0, reload INTEGER NOT NULL DEFAULT 0)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, made INTEGER NOT NULL, lock INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL)"),
    env.DB.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('settings', '{}'), ('version', '0')"),
    env.DB.prepare("INSERT OR IGNORE INTO screens (id) VALUES " + SCREENS.map((s) => "('" + s + "')").join(","))
  ]).catch((e) => { ready = null; throw e; });
  return ready;
}
const getKV = async (env, k) => (await env.DB.prepare("SELECT v FROM kv WHERE k = ?").bind(k).first("v"));
const setKV = (env, k, v) => env.DB.prepare("INSERT INTO kv (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2").bind(k, v);
const bump = (env) => env.DB.prepare("UPDATE kv SET v = CAST(max(CAST(v AS INTEGER) + 1, ?) AS TEXT) WHERE k = 'version'").bind(Date.now());

/* ---------------------------------------------------------------- PIN */
// A PIN set from the admin is stored hashed in D1. ADMIN_PIN (a Worker secret) always
// works too, so a forgotten PIN is never a lockout. With neither, writes are refused:
// a fresh deploy on the open internet must not be editable by whoever finds it first.
// OPEN_ADMIN=1 turns that off (local tests only).

const memo = new Map();   // stored hash -> "salt:pin" already verified in this isolate

async function pinHash(pin, salt, iter) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(salt), iterations: iter }, key, 256));
}
// Wrong tries are counted per address, so someone guessing from outside locks out
// only themselves, never the people running the event.
const lockKey = (req) => "pinlock:" + (req.headers.get("CF-Connecting-IP") || "local");
async function pinState(env, req) {
  const lk = req ? lockKey(req) : "-";
  const rows = (await env.DB.prepare("SELECT k, v FROM kv WHERE k IN ('pin', ?)").bind(lk).all()).results;
  const get = (k) => { const r = rows.find((x) => x.k === k); return r ? JSON.parse(r.v) : null; };
  return { rec: get("pin"), lk, lock: get(lk) || { fails: 0, until: 0, level: 0 }, master: env.ADMIN_PIN || "", open: env.OPEN_ADMIN === "1" };
}
const pinRequired = (st) => !!(st.rec || st.master || !st.open);

async function checkPin(env, req, pin) {   // -> "ok" | "wrong" | "locked" | "unset"
  const st = await pinState(env, req);
  if (!st.rec && !st.master) return st.open ? "ok" : "unset";
  const L = st.lock;
  if (Date.now() < L.until) return "locked";
  let ok = false;
  if (pin && st.master && same(pin, st.master)) ok = true;
  else if (pin && st.rec) {
    const tag = st.rec.salt + ":" + pin;
    if (memo.get(st.rec.hash) === tag) ok = true;
    else if (same(await pinHash(pin, st.rec.salt, st.rec.iter || PIN_ITER), st.rec.hash)) { memo.set(st.rec.hash, tag); ok = true; }
  }
  if (ok) {
    if (L.fails || L.level) await env.DB.prepare("DELETE FROM kv WHERE k = ?").bind(st.lk).run();
    return "ok";
  }
  L.fails += 1;
  if (L.fails >= 5) {   // 30 s, then 1, 2, 4 ... minutes, up to about an hour
    L.until = Date.now() + 30000 * 2 ** Math.min(L.level, 7);
    L.level += 1;
    L.fails = 0;
  }
  await setKV(env, st.lk, JSON.stringify(L)).run();
  return "wrong";
}
async function lockWait(env, req) {
  const st = await pinState(env, req);
  return Math.max(1, Math.ceil((st.lock.until - Date.now()) / 1000));
}
async function authed(req, env) {     // -> null when allowed, else the refusal
  const r = await checkPin(env, req, req.headers.get("X-PIN") || "");
  if (r === "ok") return null;
  if (r === "unset") return json({ error: "ยังไม่ได้ตั้ง ADMIN_PIN ใน Cloudflare (Worker → Settings → Variables and Secrets)" }, 503);
  if (r === "wrong") return json({ error: "ต้องใส่ PIN", pin: true }, 401);
  return json({ error: "ใส่ PIN ผิดหลายครั้ง รอ " + (await lockWait(env, req)) + " วินาที", pin: true }, 429);
}

/* ---------------------------------------------------------------- files (R2) */

function safeBase(name) {
  const file = String(name).split(/[\\/]/).pop();
  const e = ext(file);
  if (!TYPES[e]) return null;
  let base = file.slice(0, file.length - e.length).replace(/[\\/:*?"<>|#%&{}$!'@`=+;]/g, "_").replace(/^[ .]+|[ .]+$/g, "") || "image";
  return [base.slice(0, 80), e];
}
async function listNames(env, kind) {
  const out = [];
  let cursor;
  do {
    const page = await env.FILES.list({ prefix: kind + "/", cursor });
    page.objects.forEach((o) => {
      const n = o.key.slice(kind.length + 1);
      if (n && !n.includes("/") && !n.startsWith(".") && TYPES[ext(n)]) out.push(n);
    });
    cursor = page.truncated ? page.cursor : null;
  } while (cursor);
  return out.sort();
}
function uniqueName(name, taken) {    // taken: Set of names already in that folder
  const parts = safeBase(name);
  if (!parts) return null;
  const [base, e] = parts;
  let c = base + e, n = 2;
  while (taken.has(c)) c = base + "-" + n++ + e;
  return c;
}
// A stored picture with this name (extension and case ignored), so it is not stored
// twice. "image" is what phones and nameless links call everything, so it never counts.
function sameName(name, taken) {
  const stem = (n) => n.slice(0, n.length - ext(n).length).toLowerCase();
  const parts = safeBase(name);
  if (!parts || parts[0].toLowerCase() === "image") return null;
  return [...taken].sort().find((n) => stem(n) === parts[0].toLowerCase()) || null;
}
async function serveFile(req, env, key) {
  const obj = await env.FILES.get(key, { onlyIf: req.headers });
  if (!obj) return new Response("not found", { status: 404 });
  const h = new Headers({ "Content-Type": TYPES[ext(key)] || "application/octet-stream", "Cache-Control": "public, max-age=86400", ETag: obj.httpEtag });
  if (!("body" in obj) || !obj.body) return new Response(null, { status: 304, headers: h });
  return new Response(obj.body, { headers: h });
}

/* ---------------------------------------------------------------- settings */

async function publish(env, data) {
  const now = new Date();
  const id = now.toISOString().replace(/[-:]/g, "").replace("T", "-").replace(/\.(\d+)Z$/, "-$1") + Math.random().toString(16).slice(2, 5);
  const text = JSON.stringify(data);
  await env.DB.batch([
    env.DB.prepare("UPDATE kv SET v = ? WHERE k = 'settings'").bind(text),
    bump(env),
    env.DB.prepare("INSERT INTO history (id, title, data) VALUES (?, ?, ?)").bind(id, String((data.text || {}).main || ""), text),
    env.DB.prepare("DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT " + KEEP_HISTORY + ")")
  ]);
}
const historyTime = (id) => id.slice(0, 4) + "-" + id.slice(4, 6) + "-" + id.slice(6, 8) + "T" + id.slice(9, 11) + ":" + id.slice(11, 13) + ":" + id.slice(13, 15) + "Z";

function memberName(file) {
  return file.replace(/\.[^.]+$/, "").replace(/^\d+[\s._-]*/, "").replace(/[_-]+/g, " ").trim();
}
async function addImported(env, kind, names, album) {   // new files from an import go straight onto the lists
  const s = JSON.parse((await getKV(env, "settings")) || "{}");
  if (kind === "photos") {
    const lst = (s.photos = Array.isArray(s.photos) ? s.photos : []);
    const have = new Set(lst.map((p) => p && p.file));
    names.forEach((n) => { if (!have.has(n)) lst.push({ file: n, where: "all", hidden: false, caption: "", album }); });
  } else {
    s.members = s.members || {};
    const lst = (s.members.list = Array.isArray(s.members.list) ? s.members.list : []);
    const have = new Set(lst.map((m) => m && m.file));
    names.forEach((n) => { if (!have.has(n)) lst.push({ file: n, name: memberName(n) }); });
  }
  await env.DB.batch([env.DB.prepare("UPDATE kv SET v = ? WHERE k = 'settings'").bind(JSON.stringify(s)), bump(env)]);
}

// pictures imported before albums existed get their link's id, from what each link remembers taking
async function tagAlbums(env, sources) {
  const by = {};
  sources.forEach((src) => { if (src.kind === "photos") Object.values(src.seen || {}).forEach((n) => { if (n) by[n] = src.id; }); });
  const s = JSON.parse((await getKV(env, "settings")) || "{}");
  const hit = (Array.isArray(s.photos) ? s.photos : []).filter((p) => p && !p.album && by[p.file]);
  if (!hit.length) return;
  hit.forEach((p) => { p.album = by[p.file]; });
  await env.DB.batch([env.DB.prepare("UPDATE kv SET v = ? WHERE k = 'settings'").bind(JSON.stringify(s)), bump(env)]);
}

/* ---------------------------------------------------------------- imports from links */
// Same sources as importer.py (Drive folder, Drive file, web page), but a run is cut into
// steps of a few downloads: a step runs after the admin asks, while the admin watches
// (it polls /api/imports), and every minute from the cron trigger.

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
const MAX_PER_RUN = 200, MIN_WEB_SIDE = 500, MAX_DEPTH = 4, MAX_FOLDERS = 60;
const STEP_FETCHES = 12;      // downloads + page loads per step, well under the 50 subrequest cap
const STEP_LEASE = 25000;     // a step that died lets another take over after this long
const IMG_EXT = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"];
const DRIVE_FOLDER = /drive\.google\.com\/.*?(?:folders\/|folderview\?(?:.*&)?id=)([\w-]{10,})/;
const DRIVE_FILE = /(?:drive|docs)\.google\.com\/.*?(?:\/file\/d\/|[?&]id=)([\w-]{10,})/;

const describe = (url) => (DRIVE_FOLDER.test(url) ? "drive-folder" : DRIVE_FILE.test(url) ? "drive-file" : "web");
const driveItem = (fid, name) => ({ key: "drive:" + fid, url: "https://drive.google.com/uc?export=download&id=" + fid, name: name || fid });
function unescape(s) {
  return s.replace(/&(#x?[\da-f]+|amp|lt|gt|quot|apos|#39);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k[0] === "#") return String.fromCodePoint(k[1] === "x" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[k] || m;
  });
}
async function fetchText(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow" });
  const t = await r.text();
  return { code: r.status, ctype: (r.headers.get("Content-Type") || "").toLowerCase(), page: t.slice(0, 1024 * 1024) };
}
async function driveEntries(fid) {    // one Drive folder page -> [[id, name, isFolder]]
  const { code, page } = await fetchText("https://drive.google.com/embeddedfolderview?id=" + fid);
  const out = [];
  page.split(/(?=<div class="flip-entry")/).slice(1).forEach((block) => {
    const eid = /id="entry-([\w-]+)"/.exec(block);
    if (!eid) return;
    const title = /class="flip-entry-title">([\s\S]*?)<\/div>/.exec(block);
    const href = /href="([^"]+)"/.exec(block);
    out.push([eid[1], title ? unescape(title[1]).trim() : "", !!(href && href[1].includes("/folders/"))]);
  });
  if (code !== 200 || (!out.length && !page.includes("flip-entries"))) throw new Error('เปิดโฟลเดอร์ไม่ได้ ตั้งแชร์เป็น "ทุกคนที่มีลิงก์" แล้วลองใหม่');
  return out;
}
async function webItems(url) {
  const { code, ctype, page } = await fetchText(url);
  if (code >= 400) throw new Error("เปิดลิงก์ไม่ได้ (HTTP " + code + ")");
  if (ctype.startsWith("image/")) return [{ key: url, url, name: new URL(url).pathname.split("/").pop() }];
  const found = [];
  for (const m of page.matchAll(/<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)/gi)) found.push(m[1]);
  for (const m of page.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image/gi)) found.push(m[1]);
  for (const [tag] of page.matchAll(/<img\b[^>]*>/gi)) {
    const srcset = /\bsrcset=["']([^"']+)/i.exec(tag);
    if (srcset) found.push(srcset[1].split(",").pop().trim().split(" ")[0]);
    const s = /\bdata-src=["']([^"']+)/i.exec(tag) || /\bsrc=["']([^"']+)/i.exec(tag);
    if (s) found.push(s[1]);
  }
  const items = [], seen = new Set();
  for (const f of found) {
    let full;
    try { full = new URL(unescape(f.trim()), url).href; } catch (e) { continue; }
    const path = new URL(full).pathname.toLowerCase();
    if (!/^https?:/.test(full) || seen.has(full) || /\.(svg|ico)$/.test(path)) continue;
    seen.add(full);
    items.push({ key: full, url: full, name: path.split("/").pop(), web: true });
  }
  if (!items.length) throw new Error("ไม่พบรูปในหน้านี้");
  return items;
}

function kindOfBytes(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ".jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ".png";
  const s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (s(0, 4) === "GIF8") return ".gif";
  if (s(0, 4) === "RIFF" && s(8, 4) === "WEBP") return ".webp";
  if (s(4, 4) === "ftyp" && ["heic", "heix", "mif1", "msf1", "hevc"].includes(s(8, 4))) return ".heic";
  return null;
}
function imageSize(b, e) {            // [w, h] from the file header, [0, 0] when unknown
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (e === ".png") return [v.getUint32(16), v.getUint32(20)];
    if (e === ".gif") return [v.getUint16(6, true), v.getUint16(8, true)];
    if (e === ".webp") {
      const t = String.fromCharCode(b[12], b[13], b[14], b[15]);
      if (t === "VP8 ") return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
      if (t === "VP8L") { const x = v.getUint32(21, true); return [(x & 0x3fff) + 1, ((x >> 14) & 0x3fff) + 1]; }
      if (t === "VP8X") return [1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16))];
    }
    if (e === ".jpg") {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
        i += 2 + v.getUint16(i + 2);
      }
    }
  } catch (err) { /* a short or odd header: size unknown */ }
  return [0, 0];
}

async function download(env, it, kind, taken) {   // -> stored name, or null when not wanted
  const base = (it.name || "").replace(/\.[^.]*$/, "") || "image";
  if (sameName(base + ".jpg", taken)) return null;
  const r = await fetch(it.url, { headers: { "User-Agent": UA }, redirect: "follow" });
  if (r.status >= 400) throw new Error("ดาวน์โหลดไม่ได้ (HTTP " + r.status + ")");
  if (+r.headers.get("Content-Length") > MAX_FILE) throw new Error("ไฟล์ใหญ่เกินไป");
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > MAX_FILE) throw new Error("ไฟล์ใหญ่เกินไป");
  const e = kindOfBytes(bytes.subarray(0, 16));
  if (!e) {
    if (it.key.startsWith("drive:")) throw new Error('ไฟล์ในไดรฟ์ยังไม่ได้แชร์แบบ "ทุกคนที่มีลิงก์" หรือไม่ใช่รูป');
    return null;
  }
  if (e === ".heic") throw new Error("รูป HEIC ใช้บนคลาวด์ไม่ได้ แปลงเป็น JPG ก่อน");
  if (it.web) {
    const [w, h] = imageSize(bytes, e);
    if (Math.max(w, h) > 0 && Math.max(w, h) < MIN_WEB_SIDE) return null;
  }
  const name = uniqueName(base + e, taken);
  if (!name) return null;
  taken.add(name);
  await env.FILES.put(kind + "/" + name, bytes, { httpMetadata: { contentType: TYPES[e] } });
  return name;
}

async function sourceRows(env) {
  return (await env.DB.prepare("SELECT id, lock, data FROM sources ORDER BY made DESC").all()).results
    .map((r) => Object.assign(JSON.parse(r.data), { _lock: r.lock }));
}
const saveSource = (env, s) => {
  const { _lock, ...data } = s;
  return env.DB.prepare("UPDATE sources SET data = ? WHERE id = ?").bind(JSON.stringify(data), s.id).run();
};
function beginRun(s) {
  s.status = "running";
  s.phase = "resolve";
  s.queue = s.type === "drive-folder" ? [[DRIVE_FOLDER.exec(s.url)[1], 0]] : [];
  s.folders = s.queue.map((q) => q[0]);
  s.pending = [];
  s.runAdded = 0;
  s.runError = "";
}

// One step of one source; budget = { left: fetches still allowed in this request }
async function step(env, sid, budget) {
  const now = Date.now();
  const claim = await env.DB.prepare("UPDATE sources SET lock = ?1 WHERE id = ?2 AND lock < ?3").bind(now, sid, now - STEP_LEASE).run();
  if (!claim.meta.changes) return;
  const row = await env.DB.prepare("SELECT data FROM sources WHERE id = ?").bind(sid).first("data");
  if (!row) return;
  const s = JSON.parse(row);
  s.seen = s.seen || {};
  try {
    if (s.status !== "running") return;
    if (s.phase === "resolve") {
      try {
        if (s.type === "drive-folder") {
          while (s.queue.length && budget.left > 0) {
            const [fid, depth] = s.queue.shift();
            budget.left--;
            let entries;
            try { entries = await driveEntries(fid); }
            catch (e) { if (fid === s.folders[0]) throw e; continue; }   // a subfolder shared differently: skip it
            for (const [eid, name, isFolder] of entries) {
              if (isFolder) {
                if (depth < MAX_DEPTH && !s.folders.includes(eid) && s.folders.length < MAX_FOLDERS) { s.folders.push(eid); s.queue.push([eid, depth + 1]); }
              } else if (!name || IMG_EXT.includes(ext(name))) s.pending.push(driveItem(eid, name));
            }
          }
          if (!s.queue.length) s.phase = "download";
        } else if (s.type === "drive-file") {
          s.pending = [driveItem(DRIVE_FILE.exec(s.url)[1])];
          s.phase = "download";
        } else if (budget.left > 0) {
          budget.left--;
          s.pending = await webItems(s.url);
          s.phase = "download";
        }
        if (s.phase === "download") s.pending = s.pending.filter((i) => !(i.key in s.seen)).slice(0, MAX_PER_RUN);
      } catch (e) {
        s.runError = String(e.message || e);
        s.pending = [];
        s.phase = "download";
      }
    }
    if (s.phase === "download") {
      const taken = new Set(await listNames(env, s.kind));
      const fresh = [];
      while (s.pending.length && budget.left > 0) {
        const it = s.pending.shift();
        budget.left--;
        try {
          const name = await download(env, it, s.kind, taken);
          s.seen[it.key] = name || "";
          if (name) fresh.push(name);
        } catch (e) { s.runError = String(e.message || e); }
      }
      if (fresh.length) { await addImported(env, s.kind, fresh, s.id); s.runAdded += fresh.length; }
      if (!s.pending.length) {
        s.added = (s.added || 0) + s.runAdded;
        s.lastAdded = s.runAdded;
        s.last = Date.now() / 1000;
        s.error = s.runAdded ? "" : s.runError;      // some came through: a failed one is not the headline
        s.status = s.error && !s.runAdded ? "error" : "done";
        delete s.phase; delete s.queue; delete s.folders; delete s.pending; delete s.runAdded; delete s.runError;
      }
    }
  } finally {
    await env.DB.batch([
      env.DB.prepare("UPDATE sources SET data = ?, lock = 0 WHERE id = ?").bind(JSON.stringify(s), sid)
    ]);
  }
}
const publicSource = (s) => {
  const { seen, queue, folders, pending, phase, runAdded, runError, _lock, ...rest } = s;
  return Object.assign(rest, { taken: Object.keys(seen || {}).length });
};

/* ---------------------------------------------------------------- routes */

async function api(req, env, ctx, url) {
  const path = url.pathname, q = url.searchParams, m = req.method;
  const pollMs = Math.max(1000, +env.POLL_MS || 3000);

  if (m === "GET") {
    if (path === "/api/settings") {
      return new Response(await getKV(env, "settings"), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache" } });
    }
    if (path === "/api/version") {
      const screen = SCREENS.includes(q.get("screen")) ? q.get("screen") : null;
      const now = Date.now();
      const stmts = [env.DB.prepare("SELECT v FROM kv WHERE k = 'version'")];
      if (screen) {
        stmts.push(env.DB.prepare("SELECT reload FROM screens WHERE id = ?").bind(screen));
        stmts.push(env.DB.prepare("UPDATE screens SET seen = ?1 WHERE id = ?2 AND seen < ?3").bind(now, screen, now - SEEN_EVERY));
      }
      const res = await env.DB.batch(stmts);
      return json({ version: +res[0].results[0].v, reload: screen ? res[1].results[0].reload : 0, poll: pollMs });
    }
    if (path === "/api/status") {
      const now = Date.now(), out = {};
      (await env.DB.prepare("SELECT id, seen FROM screens").all()).results.forEach((r) => {
        if (SCREENS.includes(r.id)) out[r.id] = r.seen ? Math.round((now - r.seen) / 100) / 10 : null;
      });
      out._online = (pollMs + SEEN_EVERY) / 1000 + 4;   // presence is only written every few seconds
      out._poll = Math.max(2000, pollMs);
      return json(out);
    }
    if (path === "/api/files") {
      const [photos, members] = await Promise.all(KINDS.map((k) => listNames(env, k)));
      return json({ photos, members });
    }
    if (path === "/api/auth") {
      const st = await pinState(env);
      return json({ required: pinRequired(st), cloud: true, master: !!st.master, ready: !!(st.rec || st.master || st.open) });
    }
    if (path === "/api/history") {
      const rows = (await env.DB.prepare("SELECT id, title FROM history ORDER BY id DESC").all()).results;
      return json(rows.map((r) => ({ id: r.id, time: historyTime(r.id), title: r.title })));
    }
    const h = /^\/api\/history\/([\w-]+)$/.exec(path);
    if (h) {
      const data = await env.DB.prepare("SELECT data FROM history WHERE id = ?").bind(h[1]).first("data");
      return data ? new Response(data, { headers: { "Content-Type": "application/json; charset=utf-8" } }) : notFound();
    }
    if (path === "/api/imports") {
      const rows = await sourceRows(env);
      const stale = Date.now() - STEP_LEASE;
      const busy = rows.filter((s) => s.status === "running" && s._lock < stale);
      if (busy.length) ctx.waitUntil(runSteps(env, busy.map((s) => s.id)));   // the admin watching moves runs along
      else if (!rows.some((s) => s.status === "running")) ctx.waitUntil(tagAlbums(env, rows));   // never while an import writes settings
      return json({ sources: rows.map(publicSource), sips: false });
    }
    return notFound();
  }

  if (m === "POST" && path === "/api/auth") {   // checking a PIN is the one write anyone may try
    let pin = "";
    try { pin = String((await body(req)).pin || ""); } catch (e) { /* empty */ }
    const r = await checkPin(env, req, pin);
    if (r === "ok") return json({ ok: true });
    if (r === "unset") return json({ error: "ยังไม่ได้ตั้ง ADMIN_PIN ใน Cloudflare" }, 503);
    if (r === "wrong") return json({ error: "PIN ไม่ถูกต้อง" }, 401);
    return json({ error: "ใส่ผิดหลายครั้ง รอ " + (await lockWait(env, req)) + " วินาที" }, 429);
  }

  const refused = await authed(req, env);
  if (refused) return refused;

  if (path === "/api/settings" && (m === "PUT" || m === "PATCH")) {
    let data;
    try { data = await body(req); } catch (e) { return json({ error: String(e.message || e) }, 400); }
    if (m === "PUT") await publish(env, data);
    else await env.DB.batch([env.DB.prepare("UPDATE kv SET v = json_patch(v, ?) WHERE k = 'settings'").bind(JSON.stringify(data)), bump(env)]);
    return json({ ok: true });
  }
  if (m !== "POST") return notFound();

  if (path === "/api/pin") {
    let pin;
    try { pin = String((await body(req)).pin || ""); } catch (e) { return json({ error: "bad request" }, 400); }
    if (pin && !/^\d{4,12}$/.test(pin)) return json({ error: "PIN ต้องเป็นตัวเลข 4-12 หลัก" }, 400);
    if (pin) {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      await setKV(env, "pin", JSON.stringify({ salt, iter: PIN_ITER, hash: await pinHash(pin, salt, PIN_ITER) })).run();
    } else {
      await env.DB.prepare("DELETE FROM kv WHERE k = 'pin'").run();
    }
    return json({ ok: true, required: pinRequired(await pinState(env)) });
  }
  if (path === "/api/reload") {
    const target = q.get("screen") || "all";
    const ids = (target === "all" ? SCREENS : [target]).filter((k) => SCREENS.includes(k));
    const now = Date.now();
    await env.DB.batch(ids.map((k) => env.DB.prepare("UPDATE screens SET reload = ? WHERE id = ?").bind(now, k)));
    return json({ ok: true });
  }
  if (path === "/api/upload") {
    const kind = q.get("kind");
    if (!KINDS.includes(kind) || !safeBase(q.get("name") || "")) return json({ error: "รองรับเฉพาะไฟล์ jpg, png, webp, gif" }, 400);
    if (+req.headers.get("Content-Length") > MAX_FILE) return json({ error: "ไฟล์ใหญ่เกินไป" }, 413);
    // replace=1 keeps the name (a backup being restored); otherwise never overwrite
    const replace = q.get("replace") === "1";
    const taken = new Set(replace ? [] : await listNames(env, kind));
    const same = !replace && sameName(q.get("name"), taken);
    if (same) return json({ file: same, duplicate: true });
    const name = replace ? safeBase(q.get("name")).join("") : uniqueName(q.get("name"), taken);
    const data = await req.arrayBuffer();
    if (data.byteLength > MAX_FILE) return json({ error: "ไฟล์ใหญ่เกินไป" }, 413);
    await env.FILES.put(kind + "/" + name, data, { httpMetadata: { contentType: TYPES[ext(name)] } });
    return json({ file: name });
  }
  if (path.startsWith("/api/imports")) {
    let b;
    try { b = await body(req); } catch (e) { return json({ error: "bad request" }, 400); }
    const minutes = (v) => Math.max(1, Math.min(120, parseInt(v, 10) || 2));
    if (path === "/api/imports") {
      const u = String(b.url || "").trim();
      if (!/^https?:\/\//.test(u)) return json({ error: "ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://" }, 400);
      const s = { id: crypto.randomUUID().replace(/-/g, "").slice(0, 8), url: u, kind: KINDS.includes(b.kind) ? b.kind : "photos",
        type: describe(u), auto: !!b.auto, minutes: minutes(b.minutes), status: "idle", last: 0, added: 0, error: "", seen: {} };
      beginRun(s);
      await env.DB.prepare("INSERT INTO sources (id, made, data) VALUES (?, ?, ?)").bind(s.id, Date.now(), JSON.stringify(s)).run();
      ctx.waitUntil(runSteps(env, [s.id]));
      return json({ id: s.id });
    }
    const sid = String(b.id || "");
    const row = await env.DB.prepare("SELECT data FROM sources WHERE id = ?").bind(sid).first("data");
    if (path === "/api/imports/remove") {
      await env.DB.prepare("DELETE FROM sources WHERE id = ?").bind(sid).run();
      return json({ ok: true });
    }
    if (!row) return json({ ok: false });
    const s = JSON.parse(row);
    if (path === "/api/imports/run") {
      if (s.status === "running") return json({ ok: false });
      beginRun(s);
      await saveSource(env, s);
      ctx.waitUntil(runSteps(env, [sid]));
      return json({ ok: true });
    }
    if (path === "/api/imports/update") {
      if (b.auto != null) s.auto = !!b.auto;
      if (b.minutes != null) s.minutes = minutes(b.minutes);
      // only the two fields change: a step may be writing the rest right now
      await env.DB.prepare("UPDATE sources SET data = json_set(data, '$.auto', json(?), '$.minutes', ?) WHERE id = ?")
        .bind(s.auto ? "true" : "false", s.minutes, sid).run();
      if (b.name != null) await env.DB.prepare("UPDATE sources SET data = json_set(data, '$.name', ?) WHERE id = ?").bind(String(b.name).trim().slice(0, 60), sid).run();
      return json({ ok: true });
    }
    return notFound();
  }
  return notFound();
}

async function runSteps(env, ids) {
  const budget = { left: STEP_FETCHES };
  for (const id of ids) {
    if (budget.left <= 0) break;
    try { await step(env, id, budget); } catch (e) { console.log("import step", id, e && e.stack); }
  }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      await init(env);
      if (path.startsWith("/api/")) return await api(req, env, ctx, url);
      const f = /^\/(photos|members)\/([^/]+)$/.exec(path);
      if (f && (req.method === "GET" || req.method === "HEAD")) return await serveFile(req, env, f[1] + "/" + decodeURIComponent(f[2]));
      return notFound();
    } catch (e) {
      console.log(e && e.stack);
      return json({ error: "server error: " + (e && e.message) }, 500);
    }
  },

  // every minute: keep runs going and start auto sources that are due
  async scheduled(event, env, ctx) {
    await init(env);
    const now = Date.now();
    const rows = await sourceRows(env);
    for (const s of rows) {
      if (s.status !== "running" && s.auto && now / 1000 - (s.last || 0) >= (s.minutes || 2) * 60) {
        beginRun(s);
        await saveSource(env, s);
      }
    }
    const due = (await sourceRows(env)).filter((s) => s.status === "running" && s._lock < now - STEP_LEASE).map((s) => s.id);
    if (due.length) await runSteps(env, due);
  }
};
