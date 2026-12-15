#!/usr/bin/env python3
"""PaiFai server: serves the screens and the admin, stores settings.json,
takes photo uploads, reports a settings version the screens poll, tracks
which screens are online, guards edits with an optional PIN, keeps a history
of published versions, and makes/restores full backups."""
import datetime
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import socket
import threading
import time
import urllib.parse
import zipfile
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

from importer import Importer

ROOT = os.path.dirname(os.path.abspath(__file__))
SETTINGS = os.path.join(ROOT, "settings.json")
PIN_FILE = os.path.join(ROOT, "pin.json")
BACKUPS = os.path.join(ROOT, "backups")
HISTORY = os.path.join(BACKUPS, "history")
KINDS = ("photos", "members")
EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
PORT = int(os.environ.get("PORT", "8080"))
MAX_UPLOAD = 40 * 1024 * 1024
MAX_RESTORE = 1024 * 1024 * 1024
KEEP_HISTORY = 50
PRIVATE = ("/settings.json", "/pin.json", "/backups", "/imports.json")   # never served as static files

write_lock = threading.Lock()
SCREENS = ("main", "side1", "side2", "side3", "side4", "side5")
last_seen = {}      # screen id -> time of its latest poll
reload_token = {}   # screen id -> token; a screen reloads itself when its token changes


# ---------------------------------------------------------------- settings

def read_settings():
    try:
        with open(SETTINGS, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def settings_version():
    try:
        return os.stat(SETTINGS).st_mtime_ns
    except FileNotFoundError:
        return 0


def write_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def publish(data):
    """A publish from the admin: write it and keep a copy in the history."""
    write_json(SETTINGS, data)
    os.makedirs(HISTORY, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    write_json(os.path.join(HISTORY, stamp + ".json"), data)
    for old in sorted(os.listdir(HISTORY))[:-KEEP_HISTORY]:
        os.remove(os.path.join(HISTORY, old))


def deep_merge(a, b):
    for k, v in b.items():
        if isinstance(v, dict) and isinstance(a.get(k), dict):
            deep_merge(a[k], v)
        else:
            a[k] = v
    return a


def list_images(kind):
    folder = os.path.join(ROOT, kind)
    return sorted(
        n for n in os.listdir(folder)
        if not n.startswith(".") and os.path.splitext(n)[1].lower() in EXTS
    )


def safe_base(name):
    base, ext = os.path.splitext(os.path.basename(name))
    ext = ext.lower()
    if ext not in EXTS:
        return None
    base = re.sub(r'[\\/:*?"<>|#%&{}$!\'@`=+;]', "_", base).strip(" .") or "image"
    return base[:80], ext


def same_name(kind, name):
    """A picture already in kind/ with this name (extension and case ignored), so
    it is not stored twice. "image" is what phones and nameless links call
    everything, so it never counts."""
    parts = safe_base(name)
    if not parts or parts[0].casefold() == "image":
        return None
    for f in sorted(os.listdir(os.path.join(ROOT, kind))):
        base, ext = os.path.splitext(f)
        if ext.lower() in EXTS and base.casefold() == parts[0].casefold():
            return f
    return None


def unique_name(kind, name):
    parts = safe_base(name)
    if not parts:
        return None
    base, ext = parts
    candidate, n = base + ext, 2
    while os.path.exists(os.path.join(ROOT, kind, candidate)):
        candidate = "%s-%d%s" % (base, n, ext)
        n += 1
    return candidate


def member_name(file):
    n = os.path.splitext(file)[0]
    n = re.sub(r"^\d+[\s._-]*", "", n)
    return re.sub(r"[_-]+", " ", n).strip()


def tag_album(album, names):
    """Pictures a link brought in carry its id, so frames can draw from that album only."""
    with write_lock:
        s = read_settings()
        hit = [p for p in s.get("photos", []) if isinstance(p, dict) and p.get("file") in names and not p.get("album")]
        for p in hit:
            p["album"] = album
        if hit:
            write_json(SETTINGS, s)


def add_imported(kind, names, album):
    """New files from an import go straight onto the screens' lists."""
    with write_lock:
        s = read_settings()
        if kind == "photos":
            lst = s.setdefault("photos", [])
            have = {p.get("file") for p in lst if isinstance(p, dict)}
            lst.extend({"file": n, "where": "all", "hidden": False, "caption": "", "album": album} for n in names if n not in have)
        else:
            lst = s.setdefault("members", {}).setdefault("list", [])
            have = {m.get("file") for m in lst if isinstance(m, dict)}
            lst.extend({"file": n, "name": member_name(n)} for n in names if n not in have)
        write_json(SETTINGS, s)


importer = Importer(ROOT, unique_name, add_imported, same_name)


# ---------------------------------------------------------------- PIN

class Pin:
    """Optional PIN for every write. Five wrong tries lock it for 30 seconds."""
    fails = 0
    locked_until = 0.0
    lock = threading.Lock()

    @staticmethod
    def stored():
        try:
            with open(PIN_FILE, encoding="utf-8") as f:
                return json.load(f)
        except FileNotFoundError:
            return None

    @staticmethod
    def digest(pin, salt):
        return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 100000).hex()

    @classmethod
    def check(cls, pin):
        """-> "ok" | "wrong" | "locked"; with no PIN set everything is "ok"."""
        rec = cls.stored()
        if not rec:
            return "ok"
        with cls.lock:
            if time.time() < cls.locked_until:
                return "locked"
            if pin and hmac.compare_digest(cls.digest(pin, rec["salt"]), rec["hash"]):
                cls.fails = 0
                return "ok"
            cls.fails += 1
            if cls.fails >= 5:
                cls.fails, cls.locked_until = 0, time.time() + 30
            return "wrong"

    @staticmethod
    def set(pin):
        if not pin:
            if os.path.exists(PIN_FILE):
                os.remove(PIN_FILE)
            return
        salt = secrets.token_hex(16)
        write_json(PIN_FILE, {"salt": salt, "hash": Pin.digest(pin, salt)})


# ---------------------------------------------------------------- backups

def make_backup():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("settings.json", json.dumps(read_settings(), ensure_ascii=False, indent=2), zipfile.ZIP_DEFLATED)
        for kind in KINDS:
            for n in list_images(kind):
                z.write(os.path.join(ROOT, kind, n), kind + "/" + n, zipfile.ZIP_STORED)
    return buf.getvalue()


def restore_backup(data):
    """Bring back settings + photos from a backup zip. Files already here and not
    in the backup stay; the state before the restore is saved to backups/ first."""
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ValueError("ไม่ใช่ไฟล์สำรอง (.zip) ที่ถูกต้อง")
    names = z.namelist()
    if "settings.json" not in names:
        raise ValueError("ไม่พบ settings.json ในไฟล์สำรอง")
    if sum(i.file_size for i in z.infolist()) > 4 * MAX_RESTORE:
        raise ValueError("ไฟล์สำรองใหญ่เกินไป")
    settings = json.loads(z.read("settings.json").decode("utf-8"))
    if not isinstance(settings, dict):
        raise ValueError("settings.json ในไฟล์สำรองไม่ถูกต้อง")
    images = []
    for n in names:
        m = re.fullmatch(r"(photos|members)/([^/]+)", n)
        if m and safe_base(m.group(2)) and m.group(2) == os.path.basename(m.group(2)) and not m.group(2).startswith("."):
            images.append((m.group(1), m.group(2), n))

    os.makedirs(BACKUPS, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    with open(os.path.join(BACKUPS, "before-restore-%s.zip" % stamp), "wb") as f:
        f.write(make_backup())
    for kind, name, entry in images:
        with open(os.path.join(ROOT, kind, name), "wb") as f:
            f.write(z.read(entry))
    publish(settings)
    return {"photos": sum(1 for i in images if i[0] == "photos"), "members": sum(1 for i in images if i[0] == "members")}


def history_list():
    if not os.path.isdir(HISTORY):
        return []
    out = []
    for n in sorted(os.listdir(HISTORY), reverse=True):
        if not n.endswith(".json"):
            continue
        try:
            with open(os.path.join(HISTORY, n), encoding="utf-8") as f:
                title = (json.load(f).get("text") or {}).get("main", "")
        except (OSError, ValueError):
            continue
        t = datetime.datetime.strptime(n[:15], "%Y%m%d-%H%M%S")
        out.append({"id": n[:-5], "time": t.isoformat(), "title": title})
    return out


# ---------------------------------------------------------------- http

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, data, ctype, filename):
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Content-Disposition", 'attachment; filename="%s"' % filename)
        self.end_headers()
        self.wfile.write(data)

    def body(self, limit=MAX_UPLOAD):
        n = int(self.headers.get("Content-Length") or 0)
        if n > limit:
            raise ValueError("ไฟล์ใหญ่เกินไป")
        return self.rfile.read(n)

    def json_body(self):
        data = json.loads(self.body() or b"{}")
        if not isinstance(data, dict):
            raise ValueError("expected an object")
        return data

    def authed(self):
        result = Pin.check(self.headers.get("X-PIN", ""))
        if result == "ok":
            return True
        self.send_json({"error": "ต้องใส่ PIN" if result == "wrong" else "ใส่ PIN ผิดหลายครั้ง รอ 30 วินาที", "pin": True},
                       401 if result == "wrong" else 429)
        return False

    def route(self):
        u = urllib.parse.urlparse(self.path)
        return u.path, urllib.parse.parse_qs(u.query)

    # ----- reads (open to the screens) -----
    def do_GET(self):
        path, q = self.route()
        if path == "/api/settings":
            return self.send_json(read_settings())
        if path == "/api/files":
            return self.send_json({k: list_images(k) for k in KINDS})
        if path == "/api/version":
            screen = (q.get("screen") or [""])[0]
            if screen in SCREENS:
                last_seen[screen] = time.time()
            return self.send_json({"version": settings_version(), "reload": reload_token.get(screen, 0)})
        if path == "/api/status":
            now = time.time()
            return self.send_json({k: round(now - last_seen[k], 1) if k in last_seen else None for k in SCREENS})
        if path == "/api/auth":
            return self.send_json({"required": Pin.stored() is not None})
        if path == "/api/history":
            return self.send_json(history_list())
        if path == "/api/imports":
            return self.send_json({"sources": importer.public(), "sips": bool(__import__("importer").SIPS)})
        m = re.fullmatch(r"/api/history/([\d-]+)", path)
        if m:
            f = os.path.join(HISTORY, m.group(1) + ".json")
            if not os.path.isfile(f):
                return self.send_error(404)
            with open(f, encoding="utf-8") as fh:
                return self.send_json(json.load(fh))
        if path == "/api/backup":
            if not self.authed():
                return
            name = "paifai-backup-%s.zip" % datetime.datetime.now().strftime("%Y%m%d-%H%M")
            return self.send_bytes(make_backup(), "application/zip", name)
        if path.startswith(PRIVATE):
            return self.send_error(404)
        return super().do_GET()

    # ----- writes (need the PIN when one is set) -----
    def do_PUT(self):
        path, _ = self.route()
        if path != "/api/settings":
            return self.send_error(404)
        if not self.authed():
            return
        try:
            data = self.json_body()
        except ValueError as e:
            return self.send_json({"error": str(e)}, 400)
        with write_lock:
            publish(data)
        self.send_json({"ok": True})

    def do_PATCH(self):
        path, _ = self.route()
        if path != "/api/settings":
            return self.send_error(404)
        if not self.authed():
            return
        try:
            patch = self.json_body()
        except ValueError as e:
            return self.send_json({"error": str(e)}, 400)
        with write_lock:
            write_json(SETTINGS, deep_merge(read_settings(), patch))
        self.send_json({"ok": True})

    def do_POST(self):
        path, q = self.route()
        if path == "/api/auth":   # checking a PIN is the one write anyone may try
            try:
                pin = str(self.json_body().get("pin", ""))
            except ValueError:
                pin = ""
            result = Pin.check(pin)
            if result == "ok":
                return self.send_json({"ok": True})
            return self.send_json({"error": "PIN ไม่ถูกต้อง" if result == "wrong" else "ใส่ผิดหลายครั้ง รอ 30 วินาที"},
                                  401 if result == "wrong" else 429)
        if not self.authed():
            return
        if path == "/api/pin":
            try:
                pin = str(self.json_body().get("pin", ""))
            except ValueError:
                return self.send_json({"error": "bad request"}, 400)
            if pin and not re.fullmatch(r"\d{4,12}", pin):
                return self.send_json({"error": "PIN ต้องเป็นตัวเลข 4-12 หลัก"}, 400)
            Pin.set(pin)
            return self.send_json({"ok": True, "required": bool(pin)})
        if path.startswith("/api/imports"):
            try:
                b = self.json_body()
            except ValueError:
                return self.send_json({"error": "bad request"}, 400)
            if path == "/api/imports":
                url = str(b.get("url", "")).strip()
                if not re.match(r"https?://", url):
                    return self.send_json({"error": "ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://"}, 400)
                kind = b.get("kind") if b.get("kind") in KINDS else "photos"
                return self.send_json({"id": importer.add(url, kind, b.get("auto"), b.get("minutes"))})
            sid = str(b.get("id", ""))
            if path == "/api/imports/run":
                return self.send_json({"ok": importer.start(sid)})
            if path == "/api/imports/update":
                return self.send_json({"ok": importer.update(sid, b.get("auto"), b.get("minutes"), b.get("name"))})
            if path == "/api/imports/remove":
                importer.remove(sid)
                return self.send_json({"ok": True})
            return self.send_error(404)
        if path == "/api/reload":
            target = (q.get("screen") or ["all"])[0]
            for k in (SCREENS if target == "all" else [target]):
                if k in SCREENS:
                    reload_token[k] = time.time()
            return self.send_json({"ok": True})
        if path == "/api/restore":
            try:
                with write_lock:
                    result = restore_backup(self.body(MAX_RESTORE))
            except ValueError as e:
                return self.send_json({"error": str(e)}, 400)
            return self.send_json(result)
        if path == "/api/upload":
            kind = (q.get("kind") or [""])[0]
            name = unique_name(kind, (q.get("name") or [""])[0]) if kind in KINDS else None
            if not name:
                return self.send_json({"error": "รองรับเฉพาะไฟล์ jpg, png, webp, gif"}, 400)
            try:
                data = self.body()
            except ValueError as e:
                return self.send_json({"error": str(e)}, 413)
            same = same_name(kind, (q.get("name") or [""])[0])
            if same:
                return self.send_json({"file": same, "duplicate": True})
            with open(os.path.join(ROOT, kind, name), "wb") as f:
                f.write(data)
            return self.send_json({"file": name})
        return self.send_error(404)


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


def main():
    for k in KINDS:
        os.makedirs(os.path.join(ROOT, k), exist_ok=True)
    server = ThreadingHTTPServer(("", PORT), Handler)
    for src in importer.sources:        # pictures imported before albums existed
        if src.get("kind") == "photos":
            tag_album(src["id"], set(filter(None, src.get("seen", {}).values())))
    importer.start_loop()
    ip = lan_ip()
    print("PaiFai พร้อมแล้ว (ปิดหน้าต่างนี้ = ปิดระบบ)")
    print("  หลังบ้าน     : http://localhost:%d/admin.html" % PORT)
    print("  พรีวิวทุกจอ  : http://localhost:%d/" % PORT)
    print("  จอใหญ่       : http://localhost:%d/?screen=main" % PORT)
    print("  จอเล็ก 1-5   : http://localhost:%d/?screen=side1  ...  side5" % PORT)
    if ip:
        print("  จากเครื่องอื่นใน Wi-Fi เดียวกัน ใช้ http://%s:%d/ แทน localhost" % (ip, PORT))
    if Pin.stored():
        print("  หลังบ้านล็อกด้วย PIN อยู่ (ลืม PIN: ลบไฟล์ pin.json ในโฟลเดอร์ banner)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
