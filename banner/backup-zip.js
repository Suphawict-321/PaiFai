/* Backups made in the browser, for PaiFai on Cloudflare (a Worker has too little CPU time
   to zip photos). Same .zip layout as server.py makes: settings.json + photos/ + members/,
   so a backup moves freely between the Mac version and the cloud version. */
(function () {
  "use strict";
  var CRC = [];
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC[n] = c >>> 0;
  }
  function crc32(u8) {
    var c = -1;
    for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }

  // entries: [{ name, data: Uint8Array }] -> Blob, stored (photos are compressed already)
  function zip(entries) {
    var te = new TextEncoder(), parts = [], central = [], off = 0;
    entries.forEach(function (e) {
      var nm = te.encode(e.name), crc = crc32(e.data), len = e.data.length;
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);   // 0x0800: UTF-8 names
      h.setUint16(12, 0x21, true);                                                                // 1980-01-01
      h.setUint32(14, crc, true); h.setUint32(18, len, true); h.setUint32(22, len, true); h.setUint16(26, nm.length, true);
      parts.push(h.buffer, nm, e.data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(14, 0x21, true);
      c.setUint32(16, crc, true); c.setUint32(20, len, true); c.setUint32(24, len, true); c.setUint16(28, nm.length, true);
      c.setUint32(42, off, true);
      central.push(c.buffer, nm);
      off += 30 + nm.length + len;
    });
    var size = central.reduce(function (s, p) { return s + p.byteLength; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, size, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(central, [end.buffer]), { type: "application/zip" });
  }

  // ArrayBuffer -> Promise<[{ name, data: Uint8Array }]>; stored and deflated entries
  function unzip(buf) {
    var v = new DataView(buf), u8 = new Uint8Array(buf), at = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { at = i; break; }
    }
    if (at < 0) return Promise.reject(new Error("ไม่ใช่ไฟล์สำรอง (.zip) ที่ถูกต้อง"));
    var count = v.getUint16(at + 10, true), p = v.getUint32(at + 16, true), td = new TextDecoder(), out = [];
    for (var e = 0; e < count; e++) {
      if (v.getUint32(p, true) !== 0x02014b50) return Promise.reject(new Error("ไฟล์สำรองเสียหาย"));
      var method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
      var nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
      var local = v.getUint32(p + 42, true);
      var name = td.decode(u8.subarray(p + 46, p + 46 + nlen));
      var start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      out.push({ name: name, method: method, raw: u8.subarray(start, start + csize) });
      p += 46 + nlen + xlen + clen;
    }
    return Promise.all(out.map(function (x) {
      if (x.method === 0) return { name: x.name, data: x.raw };
      if (x.method !== 8) return null;
      var s = new Blob([x.raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(s).arrayBuffer().then(function (b) { return { name: x.name, data: new Uint8Array(b) }; });
    })).then(function (list) { return list.filter(Boolean); });
  }

  function stamp() {
    var d = new Date(), z = function (x) { return (x < 10 ? "0" : "") + x; };
    return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes());
  }
  function bytes(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("โหลด " + url + " ไม่ได้");
      return r.arrayBuffer();
    }).then(function (b) { return new Uint8Array(b); });
  }

  window.BackupZip = {
    make: function () {
      return Promise.all([
        fetch("/api/settings", { cache: "no-store" }).then(function (r) { return r.text(); }),
        fetch("/api/files", { cache: "no-store" }).then(function (r) { return r.json(); })
      ]).then(function (got) {
        var settings = JSON.stringify(JSON.parse(got[0]), null, 2), files = got[1], jobs = [];
        ["photos", "members"].forEach(function (kind) {
          (files[kind] || []).forEach(function (n) {
            jobs.push(bytes(kind + "/" + encodeURIComponent(n)).then(function (d) { return { name: kind + "/" + n, data: d }; }));
          });
        });
        return Promise.all(jobs).then(function (imgs) {
          var entries = [{ name: "settings.json", data: new TextEncoder().encode(settings) }].concat(imgs);
          return { blob: zip(entries), name: "paifai-backup-" + stamp() + ".zip" };
        });
      });
    },

    // uploads the pictures (same names), then hands back the settings to publish
    restore: function (file, pinHeader) {
      return file.arrayBuffer().then(unzip).then(function (entries) {
        var s = entries.filter(function (x) { return x.name === "settings.json"; })[0];
        if (!s) throw new Error("ไม่พบ settings.json ในไฟล์สำรอง");
        var settings = JSON.parse(new TextDecoder().decode(s.data));
        if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("settings.json ในไฟล์สำรองไม่ถูกต้อง");
        var imgs = entries.filter(function (x) { return /^(photos|members)\/[^/.][^/]*\.(jpe?g|png|webp|gif)$/i.test(x.name); });
        var count = { photos: 0, members: 0 };
        return imgs.reduce(function (chain, x) {
          return chain.then(function () {
            var kind = x.name.split("/")[0], name = x.name.slice(kind.length + 1);
            return fetch("/api/upload?replace=1&kind=" + kind + "&name=" + encodeURIComponent(name), { method: "POST", body: x.data, headers: pinHeader() })
              .then(function (r) {
                if (!r.ok) return r.json().then(function (j) { throw new Error(j.error || r.status); });
                count[kind]++;
              });
          });
        }, Promise.resolve()).then(function () {
          return { settings: settings, photos: count.photos, members: count.members };
        });
      });
    }
  };
})();
