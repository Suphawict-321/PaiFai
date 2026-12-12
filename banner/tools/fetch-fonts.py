#!/usr/bin/env python3
"""Download the curated Google Fonts (Thai + Latin subsets) into fonts/ so the
banner works with no internet at the venue. Rerun after adding a font to settings.js."""
import os, re, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "fonts")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
KEEP = {"thai", "latin", "latin-ext"}

src = open(os.path.join(ROOT, "settings.js"), encoding="utf-8").read()
fonts = re.findall(r'family: "([^"]+)",\s*weight: (\d+)', src)
fonts.append(("Mitr", "500"))  # admin UI text

def get(url):
    # curl uses the macOS certificate store; python.org builds often lack one
    return subprocess.run(["curl", "-fsSL", "-A", UA, url], check=True, capture_output=True).stdout

os.makedirs(OUT, exist_ok=True)
css_out = []
for family, weight in sorted(set(fonts)):
    css = get("https://fonts.googleapis.com/css2?family=%s:wght@%s&display=swap" % (family.replace(" ", "+"), weight)).decode()
    for subset, block in re.findall(r"/\* ([\w-]+) \*/\s*(@font-face \{.*?\})", css, re.S):
        if subset not in KEEP:
            continue
        url = re.search(r"url\((https://[^)]+\.woff2)\)", block).group(1)
        name = "%s-%s-%s.woff2" % (family.replace(" ", ""), weight, subset)
        with open(os.path.join(OUT, name), "wb") as f:
            f.write(get(url))
        css_out.append(block.replace(url, name))
    print("ok", family, weight)

with open(os.path.join(OUT, "fonts.css"), "w", encoding="utf-8") as f:
    f.write("\n".join(css_out) + "\n")
print("wrote", len(css_out), "faces")
