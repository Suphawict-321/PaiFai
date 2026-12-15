"""Pull images from links into photos/ or members/.

A source is one link: a Google Drive folder, a Google Drive file, a direct image
link, or a web page (its og:image and <img> pictures). Each run downloads what
it has not taken before and hands the new file names to `on_added`. Sources
marked auto run again every few minutes, so a Drive folder guests upload to
keeps flowing onto the screens. Downloads go through curl: python.org builds of
Python on macOS often fail SSL verification, curl uses the system trust store.
On a Mac, sips turns HEIC phone photos into JPEG and shrinks big pictures."""
import html
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import uuid

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
MAX_FILE = 40 * 1024 * 1024
MAX_PER_RUN = 200
MAX_SIDE = 2000            # same size the admin shrinks uploads to
MIN_WEB_SIDE = 500         # pictures from web pages smaller than this are icons/logos
IMG_EXT = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif")
SIPS = shutil.which("sips")


def kind_of_bytes(head):
    if head[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if head[:4] == b"GIF8":
        return ".gif"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return ".webp"
    if head[4:8] == b"ftyp" and head[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"hevc"):
        return ".heic"
    return None


def curl(url, out):
    """Download url to the file out. -> (http status, content type)."""
    r = subprocess.run(
        ["curl", "-sSL", "--max-time", "60", "--max-filesize", str(MAX_FILE), "-A", UA,
         "-o", out, "-w", "%{http_code} %{content_type}", "--", url],
        capture_output=True, text=True, timeout=90)
    if r.returncode != 0:
        raise IOError((r.stderr or "ดาวน์โหลดไม่สำเร็จ").strip().splitlines()[-1][:160])
    code, _, ctype = r.stdout.partition(" ")
    return int(code or 0), ctype.strip().lower()


def fetch_text(url):
    fd, tmp = tempfile.mkstemp()
    os.close(fd)
    try:
        code, ctype = curl(url, tmp)
        with open(tmp, "rb") as f:
            return code, ctype, f.read(4 * 1024 * 1024).decode("utf-8", "replace")
    finally:
        os.remove(tmp)


def sips_size(path):
    r = subprocess.run([SIPS, "-g", "pixelWidth", "-g", "pixelHeight", path], capture_output=True, text=True)
    nums = re.findall(r"pixel(?:Width|Height):\s*(\d+)", r.stdout)
    return (int(nums[0]), int(nums[1])) if len(nums) == 2 else (0, 0)


# ---------------------------------------------------------------- links -> items

DRIVE_FOLDER = re.compile(r"drive\.google\.com/.*?(?:folders/|folderview\?(?:.*&)?id=)([\w-]{10,})")
DRIVE_FILE = re.compile(r"(?:drive|docs)\.google\.com/.*?(?:/file/d/|[?&]id=)([\w-]{10,})")


def drive_item(fid, name=""):
    return {"key": "drive:" + fid, "url": "https://drive.google.com/uc?export=download&id=" + fid, "name": name or fid}


def describe(url):
    if DRIVE_FOLDER.search(url):
        return "drive-folder"
    if DRIVE_FILE.search(url):
        return "drive-file"
    return "web"


MAX_DEPTH = 4          # folder > subfolder > ... how deep a Drive folder is followed
MAX_FOLDERS = 60


def drive_entries(fid):
    """One Drive folder page -> [(id, name, is_folder)]."""
    code, _, page = fetch_text("https://drive.google.com/embeddedfolderview?id=" + fid)
    out = []
    for block in re.split(r'(?=<div class="flip-entry")', page)[1:]:
        eid = re.search(r'id="entry-([\w-]+)"', block)
        if not eid:
            continue
        title = re.search(r'class="flip-entry-title">(.*?)</div>', block, re.S)
        href = re.search(r'href="([^"]+)"', block)
        is_folder = bool(href and "/folders/" in href.group(1))
        out.append((eid.group(1), html.unescape(title.group(1)).strip() if title else "", is_folder))
    if code != 200 or (not out and "flip-entries" not in page):
        raise IOError("เปิดโฟลเดอร์ไม่ได้ ตั้งแชร์เป็น \"ทุกคนที่มีลิงก์\" แล้วลองใหม่")
    return out


def drive_folder(root):
    """All images in a Drive folder and its subfolders (breadth first)."""
    items, queue, seen = [], [(root, 0)], {root}
    while queue and len(seen) <= MAX_FOLDERS:
        fid, depth = queue.pop(0)
        try:
            entries = drive_entries(fid)
        except IOError:
            if fid == root:
                raise
            continue      # a subfolder shared differently: skip it, keep the rest
        for eid, name, is_folder in entries:
            if is_folder:
                if depth < MAX_DEPTH and eid not in seen:
                    seen.add(eid)
                    queue.append((eid, depth + 1))
            elif not name or os.path.splitext(name)[1].lower() in IMG_EXT:
                items.append(drive_item(eid, name))
    return items


def resolve(url):
    """A link -> list of {key, url, name} to download (key says "taken already")."""
    m = DRIVE_FOLDER.search(url)
    if m:
        return drive_folder(m.group(1))
    m = DRIVE_FILE.search(url)
    if m:
        return [drive_item(m.group(1))]

    code, ctype, page = fetch_text(url)
    if code >= 400:
        raise IOError("เปิดลิงก์ไม่ได้ (HTTP %d)" % code)
    if ctype.startswith("image/"):
        return [{"key": url, "url": url, "name": os.path.basename(urllib.parse.urlparse(url).path)}]
    found = re.findall(r'<meta[^>]+property=["\']og:image(?::url)?["\'][^>]+content=["\']([^"\']+)', page, re.I)
    found += re.findall(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image', page, re.I)
    for tag in re.findall(r"<img\b[^>]*>", page, re.I):
        srcset = re.search(r'\bsrcset=["\']([^"\']+)', tag, re.I)
        if srcset:   # the largest candidate of a srcset
            found.append(srcset.group(1).split(",")[-1].strip().split(" ")[0])
        for attr in ("data-src", "src"):
            s = re.search(r'\b%s=["\']([^"\']+)' % attr, tag, re.I)
            if s:
                found.append(s.group(1))
                break
    items, seen = [], set()
    for f in found:
        full = urllib.parse.urljoin(url, html.unescape(f.strip()))
        path = urllib.parse.urlparse(full).path.lower()
        if not full.startswith(("http://", "https://")) or full in seen or path.endswith((".svg", ".ico")):
            continue
        seen.add(full)
        items.append({"key": full, "url": full, "name": os.path.basename(path), "web": True})
    if not items:
        raise IOError("ไม่พบรูปในหน้านี้")
    return items


# ---------------------------------------------------------------- the importer

class Importer:
    def __init__(self, root, unique_name, on_added, same_name):
        self.root = root
        self.state_file = os.path.join(root, "imports.json")
        self.unique_name = unique_name      # (kind, wanted name) -> free file name or None
        self.same_name = same_name          # (kind, wanted name) -> file already stored under it or None
        self.on_added = on_added            # (kind, [file names], source id) -> None
        self.lock = threading.Lock()
        self.running = set()
        try:
            with open(self.state_file, encoding="utf-8") as f:
                self.sources = json.load(f).get("sources", [])
        except (OSError, ValueError):
            self.sources = []
        for s in self.sources:
            s["status"] = "idle" if s.get("status") == "running" else s.get("status", "idle")

    def save(self):
        tmp = self.state_file + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"sources": self.sources}, f, ensure_ascii=False, indent=2)
        os.replace(tmp, self.state_file)

    def public(self):
        with self.lock:
            return [dict({k: v for k, v in s.items() if k != "seen"}, taken=len(s.get("seen", {}))) for s in self.sources]

    def find(self, sid):
        return next((s for s in self.sources if s["id"] == sid), None)

    # ----- commands from the admin -----
    def add(self, url, kind, auto, minutes):
        src = {"id": uuid.uuid4().hex[:8], "url": url, "kind": kind, "type": describe(url),
               "auto": bool(auto), "minutes": max(1, min(120, int(minutes or 2))),
               "status": "idle", "last": 0, "added": 0, "error": "", "seen": {}}
        with self.lock:
            self.sources.insert(0, src)
            self.save()
        self.start(src["id"])
        return src["id"]

    def update(self, sid, auto=None, minutes=None, name=None):
        with self.lock:
            s = self.find(sid)
            if s:
                if auto is not None:
                    s["auto"] = bool(auto)
                if minutes is not None:
                    s["minutes"] = max(1, min(120, int(minutes)))
                if name is not None:
                    s["name"] = str(name).strip()[:60]
                self.save()
            return bool(s)

    def remove(self, sid):
        with self.lock:
            self.sources = [s for s in self.sources if s["id"] != sid]
            self.save()

    def start(self, sid):
        with self.lock:
            if sid in self.running or not self.find(sid):
                return False
            self.running.add(sid)
            self.find(sid)["status"] = "running"
        threading.Thread(target=self.run, args=(sid,), daemon=True).start()
        return True

    # ----- one run of one source -----
    def run(self, sid):
        with self.lock:
            src = dict(self.find(sid) or {})
            src["seen"] = dict(src.get("seen", {}))
        new, error = [], ""
        try:
            items = [i for i in resolve(src["url"]) if i["key"] not in src["seen"]][:MAX_PER_RUN]
            skipped = 0
            for it in items:
                try:
                    name = self.download(it, src["kind"])
                except IOError as e:
                    error = str(e)
                    continue
                src["seen"][it["key"]] = name or ""
                if name:
                    new.append(name)
                else:
                    skipped += 1
            if new:
                self.on_added(src["kind"], new, sid)
                error = ""      # some came through: a failed one is not the headline
        except (IOError, subprocess.SubprocessError) as e:
            error = str(e)
        with self.lock:
            s = self.find(sid)
            if s:
                s["seen"] = src["seen"]
                s["added"] = s.get("added", 0) + len(new)
                s["last"] = time.time()
                s["lastAdded"] = len(new)
                s["error"] = error
                s["status"] = "error" if error and not new else "done"
                self.save()
            self.running.discard(sid)

    def download(self, it, kind):
        """-> file name kept in kind/, or None when the picture is not wanted (too small, or already there)."""
        if it.get("name") and self.same_name(kind, os.path.splitext(it["name"])[0] + ".jpg"):
            return None
        tmpdir = tempfile.mkdtemp()
        try:
            raw = os.path.join(tmpdir, "raw")
            code, ctype = curl(it["url"], raw)
            if code >= 400:
                raise IOError("ดาวน์โหลดไม่ได้ (HTTP %d)" % code)
            with open(raw, "rb") as f:
                ext = kind_of_bytes(f.read(16))
            if not ext:
                if it["key"].startswith("drive:"):
                    raise IOError("ไฟล์ในไดรฟ์ยังไม่ได้แชร์แบบ \"ทุกคนที่มีลิงก์\" หรือไม่ใช่รูป")
                return None
            path = raw + ext
            os.rename(raw, path)
            if SIPS:
                if ext == ".heic":
                    out = os.path.join(tmpdir, "conv.jpg")
                    subprocess.run([SIPS, "-s", "format", "jpeg", path, "--out", out], capture_output=True)
                    if not os.path.exists(out):
                        raise IOError("แปลงรูป HEIC ไม่สำเร็จ")
                    path, ext = out, ".jpg"
                w, h = sips_size(path)
                if it.get("web") and 0 < max(w, h) < MIN_WEB_SIDE:
                    return None
                if max(w, h) > MAX_SIDE and ext != ".gif":
                    subprocess.run([SIPS, "-Z", str(MAX_SIDE), path], capture_output=True)
            elif ext == ".heic":
                raise IOError("รูป HEIC ใช้ได้เฉพาะเครื่อง Mac")
            base = os.path.splitext(it.get("name") or "")[0] or "image"
            name = self.unique_name(kind, base + ext)
            if not name:
                return None
            shutil.move(path, os.path.join(self.root, kind, name))
            return name
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)

    # ----- auto sources -----
    def loop(self):
        while True:
            time.sleep(20)
            now = time.time()
            with self.lock:
                due = [s["id"] for s in self.sources
                       if s.get("auto") and now - s.get("last", 0) >= s.get("minutes", 2) * 60 and s["id"] not in self.running]
            for sid in due:
                self.start(sid)

    def start_loop(self):
        threading.Thread(target=self.loop, daemon=True).start()
