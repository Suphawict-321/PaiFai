#!/bin/bash
# Fresh copy of the banner in .sandbox on port 8094: the real one on 8080 is never touched.
set -e
cd "$(dirname "$0")/.."
python3 scripts/make-fixtures.py fixtures >/dev/null
rm -rf .sandbox && mkdir .sandbox
rsync -a --exclude backups --exclude imports.json --exclude pin.json --exclude __pycache__ \
  --exclude 'photos/*' --exclude 'members/*' ../banner/ .sandbox/
python3 - <<'PY'
import json, os
p = ".sandbox/settings.json"
s = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else {}
s["live"] = {"mode": "normal", "message": "", "sub": "", "photo": "", "agendaCurrent": -1, "left": ""}
s["photos"] = []; s.setdefault("members", {})["list"] = []; s["looks"] = []
json.dump(s, open(p, "w", encoding="utf-8"), ensure_ascii=False)
PY
mkdir -p .sandbox/fixtures && cp fixtures/web-*.png fixtures/tiny.png fixtures/gallery.html .sandbox/fixtures/
if [ "$TARGET" = "cloud" ]; then   # the Cloudflare Worker, run locally by wrangler
  rm -rf .wrangler-state
  exec ../node_modules/.bin/wrangler dev -c wrangler.e2e.jsonc --port 8094 --persist-to .wrangler-state --show-interactive-dev-session=false
fi
cd .sandbox && exec env PORT=8094 python3 server.py
