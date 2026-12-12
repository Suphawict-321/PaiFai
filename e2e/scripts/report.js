// Writes report/index.html: one section per menu, every check with its screenshots.
const fs = require("fs");
const path = require("path");

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const strip = (s) => String(s || "").replace(/\x1b\[[0-9;]*m/g, "");
const secs = (ms) => (ms / 1000).toFixed(1) + " วิ";

class Report {
  constructor(opts) { this.out = path.resolve(opts.outDir || "report"); this.rows = []; this.start = Date.now(); }
  onBegin() { fs.rmSync(this.out, { recursive: true, force: true }); fs.mkdirSync(path.join(this.out, "shots"), { recursive: true }); }
  onTestEnd(test, result) {
    const shots = result.attachments.filter((a) => a.path && a.contentType === "image/png").map((a) => {
      const name = `s${this.rows.length}-${path.basename(a.path)}`;
      fs.copyFileSync(a.path, path.join(this.out, "shots", name));
      return { name, caption: a.name === "screenshot" ? "ภาพตอนล้มเหลว" : a.name };
    });
    const group = (test.parent && test.parent.title) || "อื่นๆ";
    this.rows.push({ group, title: test.title, status: result.status, ms: result.duration, shots,
      error: result.errors.map((e) => strip(e.message).split("\n").slice(0, 8).join("\n")).join("\n\n") });
  }
  onEnd(result) {
    const groups = [];
    this.rows.forEach((r) => { let g = groups.find((x) => x.name === r.group); if (!g) groups.push(g = { name: r.group, rows: [] }); g.rows.push(r); });
    const pass = this.rows.filter((r) => r.status === "passed").length, total = this.rows.length, fail = total - pass;
    const when = new Date().toLocaleString("th-TH", { dateStyle: "long", timeStyle: "short" });
    const nav = groups.map((g, i) => {
      const bad = g.rows.some((r) => r.status !== "passed");
      return `<a href="#g${i}"><i class="${bad ? "bad" : "ok"}"></i>${esc(g.name)}<span>${g.rows.length}</span></a>`;
    }).join("");
    const body = groups.map((g, i) => `
      <section id="g${i}">
        <h2>${esc(g.name)}<small>${g.rows.filter((r) => r.status === "passed").length}/${g.rows.length} ผ่าน</small></h2>
        ${g.rows.map((r) => `
        <article class="${r.status === "passed" ? "ok" : "bad"}">
          <header><i></i><h3>${esc(r.title)}</h3><time>${secs(r.ms)}</time></header>
          ${r.error ? `<pre>${esc(r.error)}</pre>` : ""}
          ${r.shots.length ? `<div class="shots">${r.shots.map((s) => `
            <figure><button data-src="shots/${esc(s.name)}" data-cap="${esc(s.caption)}"><img loading="lazy" src="shots/${esc(s.name)}" alt=""></button>
            <figcaption>${esc(s.caption)}</figcaption></figure>`).join("")}</div>` : ""}
        </article>`).join("")}
      </section>`).join("");
    const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ผลทดสอบ PaiFai</title><link rel="stylesheet" href="fonts/fonts.css"><style>
:root{--bg:#121019;--panel:#1b1824;--line:#2b2737;--text:#ece9f3;--muted:#968fa8;--ok:#5fdca8;--bad:#ff6b85;--accent:#ff6ec7}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:400 15px/1.55 'Mitr',system-ui,sans-serif}
.top{padding:40px 48px 28px;border-bottom:1px solid var(--line)}
.top p{margin:0;color:var(--muted);font-size:14px}.top h1{margin:4px 0 22px;font-size:30px;font-weight:600;letter-spacing:-.01em}
.stats{display:flex;gap:12px;flex-wrap:wrap}.stat{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 20px;min-width:150px}
.stat b{display:block;font-size:28px;font-weight:600;line-height:1.2}.stat span{color:var(--muted);font-size:13px}
.stat.ok b{color:var(--ok)}.stat.bad b{color:${fail ? "var(--bad)" : "var(--muted)"}}
.bar{height:6px;border-radius:3px;background:var(--bad);margin-top:22px;overflow:hidden;max-width:640px}.bar div{height:100%;background:var(--ok);width:${total ? (pass / total * 100).toFixed(1) : 0}%}
.wrap{display:grid;grid-template-columns:240px 1fr;align-items:start}
nav{position:sticky;top:0;padding:24px 16px;max-height:100vh;overflow:auto}
nav a{display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:10px;color:var(--text);text-decoration:none;font-size:14px}
nav a:hover{background:var(--panel)}nav a span{margin-left:auto;color:var(--muted);font-size:12px}
i{width:8px;height:8px;border-radius:50%;flex:none;background:var(--ok)}i.bad,.bad>header i{background:var(--bad)}
main{padding:24px 48px 80px 24px;min-width:0}
section{margin-bottom:40px;scroll-margin-top:16px}
h2{font-size:20px;font-weight:600;margin:0 0 12px;display:flex;align-items:baseline;gap:12px}h2 small{color:var(--muted);font-size:13px;font-weight:400}
article{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 18px;margin-bottom:10px}
article.bad{border-color:#5a2a38}
article header{display:flex;align-items:center;gap:12px}article h3{margin:0;font-size:15px;font-weight:500;flex:1}
time{color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums}
pre{background:#1f1218;color:#ffb3c1;border-radius:10px;padding:12px;font-size:12px;white-space:pre-wrap;margin:12px 0 0}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:14px;margin-top:14px}
figure{margin:0}figure button{display:block;width:100%;padding:0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#000;cursor:zoom-in}
figure img{display:block;width:100%;height:240px;object-fit:contain}figure button:hover{border-color:var(--accent)}
figcaption{color:var(--muted);font-size:13px;margin-top:6px}
dialog{border:0;padding:0;background:transparent;max-width:94vw;max-height:94vh}dialog::backdrop{background:rgba(8,6,12,.9)}
dialog img{display:block;max-width:94vw;max-height:88vh;border-radius:10px}dialog p{color:var(--text);text-align:center;margin:10px 0 0}
@media(max-width:800px){.wrap{grid-template-columns:1fr}nav{display:none}.top,main{padding-left:20px;padding-right:20px}}
</style></head><body>
<div class="top"><p>Playwright · ${esc(when)} · รันบนสำเนาทดสอบ พอร์ต 8094</p><h1>ผลทดสอบทุกเมนู PaiFai</h1>
<div class="stats"><div class="stat ok"><b>${pass}</b><span>ผ่าน</span></div><div class="stat bad"><b>${fail}</b><span>ไม่ผ่าน</span></div>
<div class="stat"><b>${total}</b><span>รายการทดสอบ</span></div><div class="stat"><b>${groups.length}</b><span>หมวด</span></div>
<div class="stat"><b>${secs(Date.now() - this.start)}</b><span>เวลารวม</span></div></div><div class="bar"><div></div></div></div>
<div class="wrap"><nav>${nav}</nav><main>${body}</main></div>
<dialog id="big"><img alt=""><p></p></dialog>
<script>var d=document.getElementById("big");document.addEventListener("click",function(e){var b=e.target.closest("[data-src]");
if(b){d.querySelector("img").src=b.dataset.src;d.querySelector("p").textContent=b.dataset.cap;d.showModal();}else if(e.target.closest("dialog"))d.close();});</script>
</body></html>`;
    const fonts = path.join(__dirname, "..", "..", "banner", "fonts");   // the app's own Mitr, so the report reads like the app
    if (fs.existsSync(fonts)) fs.cpSync(fonts, path.join(this.out, "fonts"), { recursive: true });
    fs.writeFileSync(path.join(this.out, "index.html"), html);
    console.log(`\nรายงาน: ${path.join(this.out, "index.html")}  (ผ่าน ${pass}/${total})`);
  }
}
module.exports = Report;
