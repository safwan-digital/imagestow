"use strict";
/* ImageStow — all processing runs in this page. Files are never uploaded.
   Lazy third-party libraries (loaded only when a tool needs them):
   - heic2any 0.0.4 (HEIC decode, heic-to-jpg only) — pinned CDN
   - pdf-lib 1.17.1 (images-to-pdf only) — pinned CDN
   - JSZip 3.10.1 (bulk-compress and favicon-generator ZIP downloads) — pinned CDN
   - ImageTracerJS 1.2.6 (raster → SVG tracing, the *-to-svg tools only) — vendored
     on this site at vendor/imagetracer_v1.2.6.js (public domain, Unlicense)
   Analytics: Google Analytics (G-JVKBLYBEDG) + Microsoft Clarity (zfqhjlmxb3), ImageStow's own
   properties, wired in build/generate.js — they start after load + idle and only on
   imagestow.com / imagestow.safwan.digital / safwan-digital.github.io. Visits only; images are never sent. Do NOT reuse PDFStow IDs. */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

/* ---------- theme ---------- */
(function () {
  const btn = $("#themeBtn");
  if (!btn) return;
  const label = btn.querySelector(".tb-label");
  const sync = () => {
    const dark = document.documentElement.dataset.theme === "dark";
    /* The moon/sun icons are inline SVGs switched purely by CSS ([data-theme] .ico-moon/.ico-sun).
       JS must never rewrite the button's content — that would destroy the SVGs.
       Only the text label swaps here. */
    if (label) label.textContent = dark ? "Light" : "Dark";
  };
  sync();
  btn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("imagestow-theme", next); } catch (e) {}
    sync();
  });
})();

/* ---------- small utils ---------- */
function fmtBytes(n) {
  if (n == null || isNaN(n)) return "—";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace(/\.0$/, "") + " KB";
  return (n / (1024 * 1024)).toFixed(2).replace(/\.00$/, "") + " MB";
}
function extOf(name) { const m = /\.([a-z0-9]+)$/i.exec(name || ""); return m ? m[1].toLowerCase() : ""; }
function baseOf(name) { const b = (name || "image").replace(/\.[a-z0-9]+$/i, "").replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 100).replace(/-+$/g, ""); return b || "image"; }
function outName(file, suffix, ext) { return "imagestow-" + baseOf(file && file.name) + (suffix ? "-" + baseOf(suffix) : "") + "." + ext; }
function mimeExt(mime) { return { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[mime] || "png"; }
/* Read a file's real format from its first bytes. The file's name and the type it
   claims can both be wrong; the contents cannot. Mirrors the extension's detection. */
async function sniffFormat(file) {
  try {
    const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const asc = (a, b) => Array.from(buf.slice(a, b)).map(c => String.fromCharCode(c)).join("");
    if (buf[0] === 0xFF && buf[1] === 0xD8) return "JPG";
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return "PNG";
    if (asc(0, 4) === "RIFF" && asc(8, 12) === "WEBP") return "WebP";
    if (asc(0, 3) === "GIF") return "GIF";
    if (asc(0, 2) === "BM") return "BMP";
    if (asc(4, 8) === "ftyp") {
      const brand = asc(8, 12);
      if (brand.startsWith("avif") || brand.startsWith("avis")) return "AVIF";
      if (["heic", "heix", "hevc", "mif1", "msf1", "heim", "heis"].includes(brand)) return "HEIC";
      return "HEIC or AVIF";
    }
    if ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2A && buf[3] === 0x00) || (buf[0] === 0x4D && buf[1] === 0x4D && buf[2] === 0x00 && buf[3] === 0x2A)) return "TIFF";
    const head = asc(0, 16).trimStart();
    if (head.startsWith("<svg") || head.startsWith("<?xml")) return "SVG";
    return null;
  } catch (e) { return null; }
}
function isHeicFile(file) {
  return /image\/hei[cf]/i.test((file && file.type) || "") || /\.(heic|heif)$/i.test((file && file.name) || "");
}
function loadScriptOnce(src) {
  return new Promise((res, rej) => {
    if (document.querySelector('script[src="' + src + '"]')) {
      const iv = setInterval(() => { if (scriptReady(src)) { clearInterval(iv); res(); } }, 60);
      setTimeout(() => { clearInterval(iv); res(); }, 4000);
      return;
    }
    const s = document.createElement("script");
    s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error("Could not load a needed library. Check your connection and try again."));
    if (SRI[src]) { s.integrity = SRI[src]; s.crossOrigin = "anonymous"; }
    document.head.appendChild(s);
  });
  function scriptReady(src) {
    if (src.includes("heic2any")) return !!window.heic2any;
    if (src.includes("pdf-lib")) return !!window.PDFLib;
    if (src.includes("jszip")) return !!window.JSZip;
    if (src.includes("imagetracer")) return !!window.ImageTracer;
    return true;
  }
}
const CDN = {
  heic: "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js",
  pdf: "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js",
  zip: "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js"
};
/* Vendored libraries are served from this site itself. The path is worked out from
   app.js's own address, so it resolves correctly from any tool page depth. */
function localLib(file) {
  const s = document.querySelector('script[src*="app.js"]');
  const base = s ? (s.getAttribute("src") || "").replace(/app\.js(?:\?.*)?$/, "") : "";
  return base + "vendor/" + file;
}
/* Subresource Integrity hashes (sha384) for the pinned CDN files above — verified against the live files 2026-11-18. */
const SRI = {
  "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js": "sha384-OTofQ0MEeiSgh62havBcemCIK0gqj809wX6UA0uPISNMRnR6NZyCdGzX3SbLrgwL",
  "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js": "sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI",
  "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js": "sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG"
};

/* ---------- image engine ---------- */
function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("That file could not be read as an image. Try a different image file."));
    img.src = src;
  });
}
async function fileToImage(file) {
  const url = URL.createObjectURL(file);
  try { const img = await loadImage(url); return { img, url }; }
  catch (e) { URL.revokeObjectURL(url); throw e; }
}
function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function canvasBlob(canvas, type, q) {
  return new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error("Your browser could not create that file. Try a smaller image.")), type, q));
}
/* Draw img into a fresh canvas at w×h. opts: bg (flatten colour), filter, drawExtra(ctx,w,h) */
function renderCanvas(img, w, h, opts) {
  opts = opts || {};
  const c = makeCanvas(w, h), ctx = c.getContext("2d", { willReadFrequently: !!opts.readPixels });
  if (opts.bg) { ctx.fillStyle = opts.bg; ctx.fillRect(0, 0, c.width, c.height); }
  if (opts.filter) ctx.filter = opts.filter;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  ctx.filter = "none";
  if (opts.drawExtra) opts.drawExtra(ctx, c.width, c.height);
  return c;
}
async function encodeImage(img, opts) {
  opts = opts || {};
  const w = opts.w || img.naturalWidth, h = opts.h || img.naturalHeight;
  const type = opts.type || "image/png";
  const bg = opts.bg || (type === "image/jpeg" ? "#ffffff" : undefined);
  const c = renderCanvas(img, w, h, { bg, filter: opts.filter, drawExtra: opts.drawExtra });
  return canvasBlob(c, type, opts.q);
}
function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

/* ---------- JPEG segment strip (metadata removal, lossless) ---------- */
function stripJpegMetadata(u8) {
  if (u8.length < 2 || u8[0] !== 0xFF || u8[1] !== 0xD8) throw new Error("Not a JPEG file.");
  const out = [u8[0], u8[1]];
  let i = 2;
  while (i + 4 <= u8.length) {
    if (u8[i] !== 0xFF) break;
    const marker = u8[i + 1];
    if (marker === 0xDA) { for (let j = i; j < u8.length; j++) out.push(u8[j]); return new Uint8Array(out); } // SOS: copy rest
    if (marker === 0xD9) break;
    if (marker >= 0xD0 && marker <= 0xD7 || marker === 0x01) { out.push(u8[i], u8[i + 1]); i += 2; continue; }
    const len = (u8[i + 2] << 8) + u8[i + 3];
    if (i + 2 + len > u8.length) { for (let j = i; j < u8.length; j++) out.push(u8[j]); return new Uint8Array(out); } // malformed tail: keep the rest untouched
    const isApp = marker >= 0xE0 && marker <= 0xEF;
    const keep = marker === 0xE0 || marker === 0xE2 || marker === 0xEE; // keep JFIF (APP0), ICC colour profile (APP2), Adobe (APP14)
    const drop = (isApp && !keep) || marker === 0xFE; // drop other APPn (EXIF/XMP/etc.) + comments
    if (!drop) for (let j = i; j < i + 2 + len; j++) out.push(u8[j]);
    i += 2 + len;
  }
  return new Uint8Array(out);
}

/* ---------- EXIF / TIFF parser ---------- */
function parseJpegExif(u8) {
  const out = { found: false };
  if (u8.length < 4 || u8[0] !== 0xFF || u8[1] !== 0xD8) return out;
  let i = 2;
  while (i + 4 <= u8.length) {
    if (u8[i] !== 0xFF) break;
    const marker = u8[i + 1];
    if (marker === 0xDA || marker === 0xD9) break;
    const len = (u8[i + 2] << 8) + u8[i + 3];
    if (marker === 0xE1 && i + 10 <= u8.length &&
        u8[i + 4] === 0x45 && u8[i + 5] === 0x78 && u8[i + 6] === 0x69 && u8[i + 7] === 0x66 && u8[i + 8] === 0 && u8[i + 9] === 0) {
      try { Object.assign(out, parseTiff(u8, i + 10)); out.found = true; } catch (e) { /* broken EXIF: report not found */ }
      return out;
    }
    i += 2 + len;
  }
  return out;
}
function parseTiff(u8, base) {
  const le = u8[base] === 0x49 && u8[base + 1] === 0x49;
  const u16 = o => le ? u8[base + o] + (u8[base + o + 1] << 8) : (u8[base + o] << 8) + u8[base + o + 1];
  const u32 = o => le ? (u16(o) + u16(o + 2) * 65536) >>> 0 : (u16(o) * 65536 + u16(o + 2)) >>> 0;
  const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  function readValue(type, count, rawOff) {
    const size = (typeSize[type] || 1) * count;
    const off = size <= 4 ? rawOff : u32(rawOff);
    const at = base + off;
    if (type === 2) { let s = ""; for (let k = 0; k < count; k++) { const ch = u8[at + k]; if (ch === 0) break; s += String.fromCharCode(ch); } return s.trim(); }
    if (type === 3) { const a = []; for (let k = 0; k < count; k++) a.push(u16(off + k * 2)); return count === 1 ? a[0] : a; }
    if (type === 4) { const a = []; for (let k = 0; k < count; k++) a.push(u32(off + k * 4)); return count === 1 ? a[0] : a; }
    if (type === 5 || type === 10) {
      const a = [];
      for (let k = 0; k < count; k++) {
        const n = type === 5 ? u32(off + k * 8) : (function (o) { const v = u32(o); return v > 0x7FFFFFFF ? v - 0x100000000 : v; })(off + k * 8);
        const d = type === 5 ? u32(off + k * 8 + 4) : (function (o) { const v = u32(o); return v > 0x7FFFFFFF ? v - 0x100000000 : v; })(off + k * 8 + 4);
        a.push(d === 0 ? 0 : n / d);
      }
      return a;
    }
    return undefined;
  }
  function readIFD(off) {
    const map = {};
    if (!off || base + off + 2 > u8.length) return map;
    const n = u16(off);
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12;
      if (base + e + 12 > u8.length) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      try { map[tag] = readValue(type, count, e + 8); } catch (err) {}
      if (tag === 0x8769 || tag === 0x8825 || tag === 0xA005) map["ptr_" + tag.toString(16)] = u32(e + 8);
    }
    return map;
  }
  const res = {};
  const ifd0 = readIFD(u32(4));
  if (ifd0[0x010F]) res.make = String(ifd0[0x010F]);
  if (ifd0[0x0110]) res.model = String(ifd0[0x0110]);
  if (ifd0[0x0132]) res.dateTime = String(ifd0[0x0132]);
  if (ifd0[0x0131]) res.software = String(ifd0[0x0131]);
  if (ifd0[0x013B]) res.artist = String(ifd0[0x013B]);
  const exifOff = ifd0["ptr_8769"];
  if (exifOff) {
    const ex = readIFD(exifOff);
    if (ex[0x9003]) res.dateOriginal = String(ex[0x9003]);
    if (ex[0xA002]) res.pixelWidth = ex[0xA002];
    if (ex[0xA003]) res.pixelHeight = ex[0xA003];
  }
  const gpsOff = ifd0["ptr_8825"];
  if (gpsOff) {
    const g = readIFD(gpsOff);
    const dms = a => Array.isArray(a) && a.length >= 3 ? a[0] + a[1] / 60 + a[2] / 3600 : null;
    const lat = dms(g[2]), lng = dms(g[4]);
    if (lat != null) res.gpsLat = (g[1] === "S" ? -lat : lat);
    if (lng != null) res.gpsLng = (g[3] === "W" ? -lng : lng);
  }
  return res;
}
async function readMetadata(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const meta = { fileName: file.name, fileSize: file.size, fileType: file.type || ("image/" + extOf(file.name)), exif: null };
  if (buf.length > 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    const ex = parseJpegExif(buf);
    if (ex.found) meta.exif = ex;
  } else if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    meta.pngWidth = (buf[16] << 24) + (buf[17] << 16) + (buf[18] << 8) + buf[19];
    meta.pngHeight = (buf[20] << 24) + (buf[21] << 16) + (buf[22] << 8) + buf[23];
  }
  return meta;
}
function metadataRows(meta, dims) {
  const rows = [];
  rows.push(["File name", meta.fileName]);
  rows.push(["File size", fmtBytes(meta.fileSize)]);
  rows.push(["File type", meta.fileType]);
  const w = (meta.exif && meta.exif.pixelWidth) || meta.pngWidth || (dims && dims.w);
  const h = (meta.exif && meta.exif.pixelHeight) || meta.pngHeight || (dims && dims.h);
  if (w && h) rows.push(["Image size", w + " × " + h + " pixels"]);
  if (meta.exif) {
    const e = meta.exif;
    if (e.make) rows.push(["Camera maker", e.make]);
    if (e.model) rows.push(["Camera / phone model", e.model]);
    if (e.dateOriginal || e.dateTime) rows.push(["Date taken", e.dateOriginal || e.dateTime]);
    if (e.software) rows.push(["Software", e.software]);
    if (e.artist) rows.push(["Artist", e.artist]);
    if (e.gpsLat != null && e.gpsLng != null) rows.push(["GPS location", e.gpsLat.toFixed(6) + ", " + e.gpsLng.toFixed(6)]);
  }
  return rows;
}
function hasHiddenMetadata(meta) {
  if (!meta.exif) return false;
  const e = meta.exif;
  return !!(e.make || e.model || e.dateTime || e.dateOriginal || e.software || e.artist || e.gpsLat != null);
}

/* ---------- compress to a target size ---------- */
async function encodeAtScale(img, scale, type, q) {
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  return encodeImage(img, { w, h, type, q });
}
async function compressToTarget(img, targetBytes, type) {
  type = type || "image/jpeg";
  const scales = [1, 0.85, 0.7, 0.55, 0.42, 0.32, 0.24, 0.18, 0.13];
  for (const s of scales) {
    let lo = 0.05, hi = 0.92, best = null;
    const top = await encodeAtScale(img, s, type, hi);
    if (top.size <= targetBytes) return { blob: top, reached: true, quality: hi, scale: s };
    for (let i = 0; i < 7; i++) {
      const q = (lo + hi) / 2;
      const b = await encodeAtScale(img, s, type, q);
      if (b.size <= targetBytes) { best = { blob: b, quality: q }; lo = q; } else hi = q;
    }
    if (best) return { blob: best.blob, reached: true, quality: best.quality, scale: s };
  }
  const floor = await encodeAtScale(img, 0.1, type, 0.06);
  return { blob: floor, reached: floor.size <= targetBytes, quality: 0.06, scale: 0.1 };
}

/* ---------- raster → SVG tracing (ImageTracerJS, vendored) ---------- */
/* Tracing works on a copy no bigger than TRACE_MAX on its long side: tracing a
   full-size photo would take minutes and produce an enormous SVG. The tracer's
   scale option then writes the SVG in the original's pixel coordinates, and SVG
   scales cleanly anyway, so nothing about the result's size changes. */
const TRACE_MAX = 1200;
function traceImage(img, colours) {
  const ow = img.naturalWidth, oh = img.naturalHeight;
  const s = Math.min(1, TRACE_MAX / Math.max(ow, oh));
  const w = Math.max(1, Math.round(ow * s)), h = Math.max(1, Math.round(oh * s));
  const c = renderCanvas(img, w, h, { readPixels: true });
  const imgd = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h);
  return window.ImageTracer.imagedataToSVG(imgd, {
    numberofcolors: colours,
    colorsampling: 2,
    colorquantcycles: 3,
    pathomit: 8,
    roundcoords: 1,
    scale: s < 1 ? 1 / s : 1
  });
}

/* ---------- shared page state + shell wiring ---------- */
const state = { files: [], img: null, url: null, extra: {}, appendNext: false, pick: null };
/* Tools marked data-multi accept many images at once (bulk mode, v1.6.0).
   The five one-at-a-time tools (crop, blur, colour picker, view metadata,
   favicon) have no such mark — the shell keeps only the first image there
   and says so in the file bar. */
const MULTI = !!(document.body && document.body.dataset.multi === "1");
function syncFileBar(trimmed) {
  const list = state.files, f = list[0];
  const fn = $("#fileName"), fm = $("#fileMeta");
  if (!fn || !fm || !f) return;
  fn.textContent = list.length > 1 ? list.length + " images picked" : f.name;
  fm.textContent = list.length > 1
    ? "Total " + fmtBytes(list.reduce((a, b) => a + b.size, 0))
    : fmtBytes(f.size) + (f.type ? " · " + f.type : "") + (trimmed ? " · this tool works on one image at a time, so the rest were left out" : "");
}
function showError(msg) {
  const r = $("#result"); if (!r) return;
  r.classList.remove("hidden");
  const p = document.createElement("p");
  p.className = "err";
  p.setAttribute("role", "alert");
  p.textContent = msg;
  r.replaceChildren(p);
}
function resultBox(html) {
  const r = $("#result");
  r.classList.remove("hidden");
  r.innerHTML = html;
  return r;
}
/* The suggested file name is always editable (Safwan, 2026-12-10): every
   download carries a small name field the user can change first. An emptied
   field falls back to the suggested name; a name typed without an ending
   gets the real ending put back, so the file still opens. */
function cleanDlName(v, orig) { const ext=(orig.match(/\.[^.]+$/)||[""])[0]; v=String(v||"").replace(/\.[^.]+$/,"")+ext;
  let n = String(v || "").trim().replace(/[\\/:*?"<>|]/g, "-");
  if (!n) return orig;
  if (!/\.[a-z0-9]{2,5}$/i.test(n)) {
    const dot = orig.lastIndexOf(".");
    if (dot > 0) n += orig.slice(dot);
  }
  return n;
}
function dlButton(blob, name, label, btnClass) {
  const wrap = document.createElement("span");
  wrap.className = "dlwrap";
  const input = document.createElement("input");
  input.type = "text"; input.className = "dlname"; input.value = name;
  input.setAttribute("aria-label", "File name — you can change it");
  input.title = "You can change the file name";
  const a = document.createElement("a");
  a.className = btnClass || "btn";
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.textContent = label || "Download";
  a.addEventListener("click", () => { a.download = cleanDlName(input.value, name); });
  wrap.append(input, a);
  return wrap;
}
function statsHtml(items) {
  return '<div class="stats">' + items.map(it => "<div><b>" + it[1] + "</b><span>" + it[0] + "</span></div>").join("") + "</div>";
}
function wireShell(onFiles) {
  const input = $("#fileInput"), drop = $("#dropZone");
  if (!input) return;
  const rmBtn = $("#removeBtn");
  if (rmBtn) rmBtn.addEventListener("click", () => {
    state.files = []; state.extra = {};
    if (state.url) URL.revokeObjectURL(state.url);
    state.img = null; state.url = null;
    input.value = "";
    const pv = $("#previewImg"); if (pv) pv.removeAttribute("src");
    const st = $("#stage"); if (st) { const cx = st.getContext("2d"); if (cx) cx.clearRect(0, 0, st.width, st.height); }
    const rs = $("#result"); if (rs) { rs.classList.add("hidden"); rs.innerHTML = ""; }
    const wa = $("#workArea"); if (wa) wa.classList.add("hidden");
    hideQueue();
  });
  const pick = files => {
    let list = Array.from(files || []).filter(f => f && (f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|svg)$/i.test(f.name)));
    if (!list.length) { showError("That is not an image file. Pick a JPG, PNG, WebP, GIF, SVG or HEIC image."); return; }
    if (state.appendNext && MULTI) list = state.files.concat(list);
    state.appendNext = false;
    let trimmed = false;
    if (!MULTI && list.length > 1) { list = [list[0]]; trimmed = true; }
    state.files = list;
    state.extra = {};
    $("#workArea").classList.remove("hidden");
    syncFileBar(trimmed);
    $("#result").classList.add("hidden"); $("#result").innerHTML = "";
    onFiles && onFiles(list); setTimeout(()=>{const wa=$("#workArea");if(wa)wa.scrollIntoView({behavior:"smooth",block:"start"})},80);
  };
  state.pick = pick;
  document.addEventListener("input",e=>{const rs=$("#result");if(rs&&!rs.classList.contains("hidden")&&e.target.closest&&e.target.closest(".controls,#workArea")&&!e.target.closest("#result")){rs.classList.add("hidden");rs.innerHTML="";showError("Settings changed — press the button again for a fresh result.");setTimeout(()=>{const er=$("#errorBox");if(er)er.classList.add("hidden")},4000)}});
  /* Bring an image in from anywhere: paste it (copied from any website or
     app — the clipboard carries the real picture), or drop a link dragged
     from another tab and let this page fetch that one image itself. A site
     that protects its images refuses the fetch; the message then points to
     the paste route, which always works. */
  function largestSrcsetUrl(srcset) {
    if (!srcset) return null;
    let best = null, bestW = -1;
    String(srcset).split(",").forEach(part => {
      const t = part.trim().split(/\s+/);
      if (!t[0]) return;
      const d = t[1] || "";
      const w = d.endsWith("w") ? parseFloat(d) : d.endsWith("x") ? parseFloat(d) * 1000 : 0;
      if (w > bestW) { bestW = w; best = t[0]; }
    });
    return best;
  }
  /* Candidate addresses for one image URL, best first: shops derive the
     displayed copy's name from the original's (WordPress/WooCommerce
     -<W>x<H> or -scaled, Shopify _<W>x<H> / _<W>x, Jetpack Photon ?w=), so
     the stripped address is tried first and the given address stays as the
     fallback. Converting the displayed copy would bake its small size into
     the result — the blur this guards against. */
  function upgradeUrlCandidates(url) {
    const out = [];
    try {
      const u = new URL(url);
      const file = u.pathname.split("/").pop() || "";
      const m = file.match(/^(.*?)(?:[-_]\d+x\d+|[-_]\d+x|[-_]scaled)(\.(?:jpe?g|png|webp|avif|gif))$/i);
      if (m) out.push(u.origin + u.pathname.slice(0, u.pathname.length - file.length) + m[1] + m[2]);
      if (u.search && /[?&](w|h|resize|fit)=/.test(u.search)) {
        const clean = new URL(url);
        ["w", "h", "resize", "fit"].forEach(k => clean.searchParams.delete(k));
        out.push(clean.href);
      }
    } catch (e) {}
    out.push(url);
    return [...new Set(out)];
  }
  function dropImageUrl(dt) {
    if (!dt) return null;
    try {
      const html = dt.getData("text/html");
      if (html) {
        /* The full-size original first: a link wrapping the image and
           pointing at an image file (the shop lightbox pattern), or the
           largest srcset entry. The plain src is the displayed copy. */
        const am = html.match(/<a[^>]+href=["']([^"']+\.(?:jpe?g|png|webp|avif|gif|bmp|svg)(?:[?#][^"']*)?)["']/i);
        if (am && /^https?:\/\//i.test(am[1])) return am[1];
        const tag = html.match(/<img[^>]*>/i);
        if (tag) {
          const ss = tag[0].match(/srcset=["']([^"']+)["']/i);
          if (ss) { const big = largestSrcsetUrl(ss[1]); if (big && /^https?:\/\//i.test(big)) return big; }
          const m = tag[0].match(/src=["']([^"']+)["']/i);
          if (m && /^https?:\/\//i.test(m[1])) return m[1];
        }
      }
    } catch (e) {}
    try {
      const uri = dt.getData("text/uri-list");
      if (uri) { const line = uri.split(/\r?\n/).find(l => l && !l.startsWith("#")); if (line && /^https?:\/\//i.test(line.trim())) return line.trim(); }
    } catch (e) {}
    try {
      const text = dt.getData("text/plain");
      if (text && /^https?:\/\/\S+$/i.test(text.trim())) return text.trim();
    } catch (e) {}
    return null;
  }
  async function pickFromUrl(url) {
    try {
      let blob = null, usedUrl = url;
      for (const candidate of upgradeUrlCandidates(url)) {
        try {
          const resp = await fetch(candidate);
          if (!resp.ok) continue;
          const b = await resp.blob();
          if (!b.size) continue;
          blob = b; usedUrl = candidate; break;
        } catch (e) { /* try the next candidate */ }
      }
      if (!blob) throw new Error("fetch");
      let name = "web-image";
      try { name = decodeURIComponent(new URL(usedUrl).pathname.split("/").pop()) || name; } catch (e) {}
      if (!/\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|svg)$/i.test(name) && blob.type.startsWith("image/")) name += "." + blob.type.split("/")[1].replace("jpeg", "jpg").replace("svg+xml", "svg");
      pick([new File([blob], name, { type: blob.type })]);
    } catch (e) {
      showError("That website protects its images, so this page could not fetch it. Right-click the image and choose Copy image, then paste it here (Ctrl+V) — that always works. Or save the image to your device and drop the file.");
    }
  }
  input.addEventListener("change", () => { pick(input.files); input.value = ""; });
  drop.addEventListener("click", () => input.click());
  drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  ["dragover", "dragenter"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => {
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length) { pick(dt.files); return; }
    const url = dropImageUrl(dt);
    if (url) pickFromUrl(url);
  });
  document.addEventListener("paste", e => {
    const a = document.activeElement;
    if (a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /^(text|search|url|email|password|number|tel)$/.test(a.type || "")))) return;
    const files = (e.clipboardData && e.clipboardData.files) || [];
    if (files.length) { e.preventDefault(); pick(files); }
  });
  return pick;
}
async function loadPreview(file) {
  if (state.url) URL.revokeObjectURL(state.url);
  try {
    const { img, url } = await fileToImage(file);
    state.img = img; state.url = url;
    const pv = $("#previewImg");
    if (pv) pv.src = url;
    return img;
  } catch (e) {
    /* A file that cannot be read must not leave an empty work area with live controls behind. */
    const w = $("#workArea"); if (w) w.classList.add("hidden");
    throw e;
  }
}
function busy(btn, on, label) {
  if (!btn) return;
  if (on) { if (!btn.dataset.label) btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = label || "Working…"; }
  else { btn.disabled = false; if (btn.dataset.label) { btn.textContent = btn.dataset.label; delete btn.dataset.label; } }
}

/* ---------- bulk mode: many images, same settings (v1.6.0) ----------
   Every bulk-capable tool registers a processOne(file) that returns
   { blob, name, note }. runBulk walks the queue one file at a time —
   sequential on purpose, so a phone never has to hold twenty decoded
   photos at once — and the results offer BOTH a single download per
   image AND one ZIP with everything. A file that fails is skipped with
   its reason shown; it never sinks the batch. */
function isBulk() { return state.files.length > 1; }
function syncRunLabel() {
  const btn = $("#runBtn");
  if (!btn) return;
  if (!btn.dataset.singleLabel) btn.dataset.singleLabel = btn.textContent;
  btn.textContent = isBulk() ? btn.dataset.singleLabel + " — all " + state.files.length : btn.dataset.singleLabel;
}
function hideQueue() {
  const q = $("#bulkQueue");
  if (q) { q.classList.add("hidden"); q.innerHTML = ""; }
  syncRunLabel();
}
function renderQueue(force) {
  const q = $("#bulkQueue");
  if (!q) return;
  if (!state.files.length || (!isBulk() && !force)) return hideQueue();
  q.classList.remove("hidden");
  q.innerHTML = "";
  const total = state.files.reduce((a, b) => a + b.size, 0);
  const head = document.createElement("p");
  head.className = "qhead";
  head.innerHTML = "<b>" + state.files.length + (state.files.length === 1 ? " image" : " images") + "</b> · " + fmtBytes(total) +
    (isBulk() ? " — the same settings below apply to all of them." : "") +
    (total > 150 * 1024 * 1024 ? " That is a lot of data — processing may be slow on this device." : "");
  q.appendChild(head);
  state.files.forEach((f, i) => {
    const row = document.createElement("div"); row.className = "qrow";
    const thumb = document.createElement("img");
    thumb.className = "qthumb"; thumb.alt = "";
    thumb.src = URL.createObjectURL(f);
    thumb.onerror = () => {
      const ph = document.createElement("div");
      ph.className = "qthumb noimg"; ph.textContent = extOf(f.name) || "img";
      thumb.replaceWith(ph);
    };
    const info = document.createElement("div"); info.className = "qinfo";
    const nm = document.createElement("div"); nm.className = "qname"; nm.textContent = f.name;
    const mt = document.createElement("div"); mt.className = "qmeta"; mt.textContent = fmtBytes(f.size);
    info.append(nm, mt);
    const st = document.createElement("span"); st.className = "qstatus"; st.id = "qstatus-" + i;
    const rm = document.createElement("button");
    rm.type = "button"; rm.className = "qremove"; rm.textContent = "✕";
    rm.title = "Remove " + f.name; rm.setAttribute("aria-label", "Remove " + f.name);
    rm.addEventListener("click", () => {
      state.files.splice(i, 1);
      if (!state.files.length) { const rb = $("#removeBtn"); if (rb) rb.click(); return; }
      if (state.files.length === 1 && state.pick) { state.pick(state.files); return; }
      syncFileBar(false);
      renderQueue(force);
    });
    row.append(thumb, info, st, rm);
    q.appendChild(row);
  });
  const add = document.createElement("button");
  add.type = "button"; add.className = "btn secondary addmore"; add.textContent = "+ Add more images";
  add.addEventListener("click", () => {
    state.appendNext = true;
    const input = $("#fileInput");
    if (input) { input.value = ""; input.click(); }
  });
  q.appendChild(add);
  syncRunLabel();
}
function setQueueStatus(i, text) {
  const el = document.getElementById("qstatus-" + i);
  if (el) el.textContent = text;
}
/* Decode one file for bulk work. HEIC goes through the reader library, so
   bulk works with iPhone photos on every tool, not only the HEIC tools. */
async function decodeForBulk(file) {
  if (isHeicFile(file)) {
    await loadScriptOnce(CDN.heic);
    if (!window.heic2any) throw new Error("The HEIC reader did not load. Check your connection and try again.");
    let out = await window.heic2any({ blob: file, toType: "image/jpeg", quality: 0.95 });
    if (Array.isArray(out)) out = out[0];
    return fileToImage(new File([out], "x.jpg", { type: "image/jpeg" }));
  }
  return fileToImage(file);
}
async function withDecoded(file, fn) {
  const { img, url } = await decodeForBulk(file);
  try { return await fn(img); } finally { URL.revokeObjectURL(url); }
}
/* Bulk preview: show the first image (decoded if needed) without the
   single-mode error behaviour of hiding the whole work area. */
async function previewFirst(files) {
  try {
    const { img, url } = await decodeForBulk(files[0]);
    if (state.url) URL.revokeObjectURL(state.url);
    state.img = img; state.url = url;
    const pv = $("#previewImg"); if (pv) pv.src = url;
    return img;
  } catch (e) { return null; }
}
function renderBulkResults(results, failures, zipName) {
  const before = results.reduce((a, r) => a + r.file.size, 0);
  const after = results.reduce((a, r) => a + r.blob.size, 0);
  const total = results.length + failures.length;
  const r = resultBox(statsHtml([
    ["Images done", results.length + (failures.length ? " of " + total : "")],
    ["Before (total)", fmtBytes(before)],
    ["After (total)", fmtBytes(after)]
  ]));
  const note = document.createElement("p");
  note.className = "note";
  note.textContent = "Download each one on its own, or all of them together in one ZIP.";
  r.appendChild(note);
  results.forEach(res => {
    const row = document.createElement("div"); row.className = "rrow";
    if (res.blob.type.startsWith("image/")) {
      const thumb = document.createElement("img");
      thumb.className = "qthumb"; thumb.alt = "";
      thumb.src = URL.createObjectURL(res.blob);
      thumb.onerror = () => thumb.remove();
      row.appendChild(thumb);
    } else {
      const ph = document.createElement("div");
      ph.className = "qthumb noimg"; ph.textContent = extOf(res.name) || "file";
      row.appendChild(ph);
    }
    const info = document.createElement("div"); info.className = "qinfo";
    const nm = document.createElement("input");
    nm.type = "text"; nm.className = "dlname"; nm.value = res.name;
    nm.setAttribute("aria-label", "File name — you can change it");
    nm.title = "You can change the file name";
    res.nameInput = nm;
    const mt = document.createElement("div"); mt.className = "qmeta";
    mt.textContent = fmtBytes(res.file.size) + " → " + fmtBytes(res.blob.size) + (res.note ? " · " + res.note : "");
    info.append(nm, mt);
    const dl = document.createElement("a");
    dl.className = "btn secondary";
    dl.href = URL.createObjectURL(res.blob);
    dl.download = res.name;
    dl.textContent = "Download";
    dl.addEventListener("click", () => { dl.download = cleanDlName(nm.value, res.name); });
    row.append(info, dl);
    r.appendChild(row);
  });
  if (failures.length) {
    const pre = document.createElement("pre");
    pre.className = "note";
    pre.textContent = failures.map(f => "Skipped: " + f.file.name + " — " + f.reason).join("\n");
    r.appendChild(pre);
  }
  const wrap = document.createElement("div"); wrap.className = "zipwrap";
  const zipBtn = document.createElement("button");
  zipBtn.type = "button"; zipBtn.className = "btn";
  zipBtn.textContent = "Download all " + results.length + " as ZIP";
  zipBtn.addEventListener("click", async () => {
    busy(zipBtn, true, "Zipping…");
    try {
      await loadScriptOnce(CDN.zip);
      if (!window.JSZip) throw new Error("no zip");
      const zip = new window.JSZip();
      const used = {};
      results.forEach(res => {
        let name = cleanDlName(res.nameInput ? res.nameInput.value : res.name, res.name);
        if (used[name]) {
          const dot = name.lastIndexOf(".");
          let n = 2;
          while (used[name.slice(0, dot) + "-" + n + name.slice(dot)]) n++;
          name = name.slice(0, dot) + "-" + n + name.slice(dot);
        }
        used[name] = true;
        zip.file(name, res.blob);
      });
      const zb = await zip.generateAsync({ type: "blob" });
      downloadBlob(zb, zipName);
    } catch (err) { showError("The ZIP could not be made — download the images one by one instead."); }
    busy(zipBtn, false);
  });
  wrap.appendChild(zipBtn);
  r.appendChild(wrap);
  r.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
async function runBulk(btn, processOne, opts) {
  opts = opts || {};
  if (opts.validate) { const err = opts.validate(); if (err) return showError(err); }
  if (opts.prepare) {
    busy(btn, true, opts.prepareLabel || "Loading…");
    try { await opts.prepare(); }
    catch (e) { busy(btn, false); return showError(e.message); }
  }
  const files = state.files.slice();
  const results = [], failures = [];
  for (let i = 0; i < files.length; i++) {
    busy(btn, true, (opts.verb || "Working on") + " " + (i + 1) + " of " + files.length + "…");
    setQueueStatus(i, "working…");
    try {
      const res = await processOne(files[i]);
      results.push({ file: files[i], blob: res.blob, name: res.name, note: res.note || "" });
      setQueueStatus(i, "done ✓");
    } catch (e) {
      failures.push({ file: files[i], reason: (e && e.message) || "could not be read" });
      setQueueStatus(i, "skipped");
    }
    await new Promise(r => setTimeout(r, 10)); /* let the progress label paint between files */
  }
  busy(btn, false);
  if (!results.length) return showError("None of those images could be processed. " + (failures[0] ? failures[0].reason : ""));
  renderBulkResults(results, failures, opts.zipName || "imagestow-images.zip");
}

/* ---------- region selector (crop + blur) ---------- */
function freshStage() {
  const old = $("#stage");
  if (!old) return null;
  const c = old.cloneNode(false); // clone drops old pointer listeners — each selector starts clean
  old.replaceWith(c);
  return c;
}
function makeRegionSelector(canvas, img) {
  const MAXW = 760, MAXH = 520;
  const scale = Math.min(MAXW / img.naturalWidth, MAXH / img.naturalHeight, 1);
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let rect = { x: img.naturalWidth * 0.2, y: img.naturalHeight * 0.2, w: img.naturalWidth * 0.6, h: img.naturalHeight * 0.6 };
  let drag = null;
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const x = rect.x * scale, y = rect.y * scale, w = rect.w * scale, h = rect.h * scale;
    ctx.fillStyle = "rgba(7,13,26,.45)";
    ctx.fillRect(0, 0, canvas.width, y); ctx.fillRect(0, y + h, canvas.width, canvas.height - y - h);
    ctx.fillRect(0, y, x, h); ctx.fillRect(x + w, y, canvas.width - x - w, h);
    ctx.strokeStyle = "#c5a059"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#c5a059";
    ctx.fillRect(x + w - 7, y + h - 7, 14, 14);
  }
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width) / scale, y: (e.clientY - r.top) * (canvas.height / r.height) / scale };
  }
  canvas.addEventListener("pointerdown", e => {
    const p = pos(e); canvas.setPointerCapture(e.pointerId);
    const hx = rect.x + rect.w, hy = rect.y + rect.h;
    if (Math.abs(p.x - hx) < 26 / scale && Math.abs(p.y - hy) < 26 / scale) drag = { mode: "resize" };
    else if (p.x >= rect.x && p.x <= hx && p.y >= rect.y && p.y <= hy) drag = { mode: "move", dx: p.x - rect.x, dy: p.y - rect.y };
    else drag = { mode: "new", x0: p.x, y0: p.y };
  });
  canvas.addEventListener("pointermove", e => {
    if (!drag) return;
    const p = pos(e);
    if (drag.mode === "move") {
      rect.x = Math.min(Math.max(0, p.x - drag.dx), img.naturalWidth - rect.w);
      rect.y = Math.min(Math.max(0, p.y - drag.dy), img.naturalHeight - rect.h);
    } else if (drag.mode === "resize") {
      rect.w = Math.min(Math.max(20, p.x - rect.x), img.naturalWidth - rect.x);
      rect.h = Math.min(Math.max(20, p.y - rect.y), img.naturalHeight - rect.y);
    } else {
      rect.x = Math.min(drag.x0, p.x); rect.y = Math.min(drag.y0, p.y);
      rect.w = Math.abs(p.x - drag.x0); rect.h = Math.abs(p.y - drag.y0);
    }
    draw();
  });
  canvas.addEventListener("pointerup", () => { drag = null; });
  draw();
  return { getRect: () => ({ x: Math.round(rect.x), y: Math.round(rect.y), w: Math.max(1, Math.round(rect.w)), h: Math.max(1, Math.round(rect.h)) }), redraw: draw, canvas, ctx, scale };
}

/* ================= TOOL IMPLEMENTATIONS ================= */
const SLUG = document.body.dataset.tool || "";
const val = id => { const el = $(id); return el ? el.value : ""; };
const num = (id, d) => { const v = parseFloat(val(id)); return isNaN(v) ? d : v; };
const checked = id => { const el = $(id); return !!(el && el.checked); };

function simpleConvert(outMime) {
  const processOne = file => withDecoded(file, async img => {
    const q = $("#quality") ? num("#quality", 92) / 100 : undefined;
    const blob = await encodeImage(img, { type: outMime, q, bg: outMime === "image/jpeg" ? "#ffffff" : undefined });
    return { blob, name: outName(file, "", mimeExt(outMime)), note: img.naturalWidth + " × " + img.naturalHeight };
  });
  wireShell(async files => {
    if (isBulk()) { await previewFirst(files); renderQueue(); return; }
    hideQueue();
    try { await loadPreview(files[0]); } catch (e) { showError(e.message); }
  });
  const btn = $("#runBtn");
  if (btn) btn.addEventListener("click", async () => {
    if (isBulk()) return runBulk(btn, processOne, { verb: "Converting", zipName: "imagestow-converted-images.zip" });
    if (!state.img) return showError("Pick an image first.");
    busy(btn, true);
    try {
      const q = $("#quality") ? num("#quality", 92) / 100 : undefined;
      const blob = await encodeImage(state.img, { type: outMime, q, bg: outMime === "image/jpeg" ? "#ffffff" : undefined });
      const name = outName(state.files[0], "", mimeExt(outMime));
      const r = resultBox(statsHtml([["Before", fmtBytes(state.files[0].size)], ["After", fmtBytes(blob.size)], ["New size", state.img.naturalWidth + " × " + state.img.naturalHeight]]));
      r.appendChild(dlButton(blob, name));
    } catch (e) { showError(e.message); }
    busy(btn, false);
  });
  const q = $("#quality"), qv = $("#qualityVal");
  if (q && qv) q.addEventListener("input", () => qv.textContent = q.value + "%");
}

function traceConvert() {
  const processOne = file => withDecoded(file, async img => {
    const colours = Math.min(32, Math.max(2, Math.round(num("#colours", 16))));
    const svg = traceImage(img, colours);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    return { blob, name: outName(file, "", "svg"), note: ((svg.match(/<path/g) || []).length) + " shapes · " + colours + " colours" };
  });
  wireShell(async files => {
    if (isBulk()) {
      if (SLUG !== "heic-to-svg") await previewFirst(files);
      renderQueue();
      return;
    }
    hideQueue();
    if (SLUG === "heic-to-svg") {
      /* Same pattern as heic-to-jpg: a browser cannot read HEIC on its own, so the
         photo is decoded by the reader library when Convert is pressed, not on pick. */
      state.img = null;
      if (state.url) { URL.revokeObjectURL(state.url); state.url = null; }
      const pv = $("#previewImg"); if (pv) pv.removeAttribute("src");
      resultBox('<p class="note">HEIC file picked: <b>' + escapeHtml(files[0].name) + "</b> (" + fmtBytes(files[0].size) + '). Press the button to trace it.</p>');
      return;
    }
    try { await loadPreview(files[0]); } catch (e) { showError(e.message); }
  });
  const cEl = $("#colours"), cv = $("#coloursVal");
  if (cEl && cv) cEl.addEventListener("input", () => cv.textContent = cEl.value);
  const btn = $("#runBtn");
  if (btn) btn.addEventListener("click", async () => {
    if (isBulk()) return runBulk(btn, processOne, {
      verb: "Tracing", zipName: "imagestow-svg-images.zip",
      prepareLabel: "Loading the tracing library…",
      prepare: async () => {
        await loadScriptOnce(localLib("imagetracer_v1.2.6.js"));
        if (!window.ImageTracer) throw new Error("The tracing library did not load. Reload the page and try again.");
      }
    });
    if (SLUG === "heic-to-svg" && !state.img) {
      if (!state.files.length) return showError("Pick a HEIC photo first.");
      busy(btn, true, "Loading HEIC reader…");
      try {
        await loadScriptOnce(CDN.heic);
        if (!window.heic2any) throw new Error("The HEIC reader did not load.");
        busy(btn, true, "Reading your HEIC photo… big photos can take a few seconds.");
        let out = await window.heic2any({ blob: state.files[0], toType: "image/jpeg", quality: 0.92 });
        if (Array.isArray(out)) out = out[0];
        const got = await fileToImage(new File([out], "x.jpg", { type: "image/jpeg" }));
        state.img = got.img; state.url = got.url;
        const pv = $("#previewImg"); if (pv) pv.src = got.url;
      } catch (err) {
        busy(btn, false);
        return showError("We could not read this HEIC photo in your browser. Some HEIC photos (like Live Photos) cannot be read here, or the extra code this tool needs did not download. Check your connection and try again, try a different photo, or save the photo as JPG in your phone's Photos app and use JPG to SVG instead.");
      }
    }
    if (!state.img) return showError("Pick an image first.");
    busy(btn, true, "Loading the tracing library…");
    try {
      await loadScriptOnce(localLib("imagetracer_v1.2.6.js"));
      if (!window.ImageTracer) throw new Error("The tracing library did not load. Reload the page and try again.");
      busy(btn, true, "Tracing… big pictures can take a few seconds.");
      await new Promise(r => setTimeout(r, 40)); // let the busy label paint before the tracer takes the thread
      const colours = Math.min(32, Math.max(2, Math.round(num("#colours", 16))));
      const svg = traceImage(state.img, colours);
      const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const paths = (svg.match(/<path/g) || []).length;
      const name = outName(state.files[0], "", "svg");
      const r = resultBox(statsHtml([["Before", fmtBytes(state.files[0].size)], ["SVG file", fmtBytes(blob.size)], ["Shapes drawn", String(paths)], ["Colours", String(colours)]]));
      const pv = document.createElement("div"); pv.className = "preview";
      const im = document.createElement("img");
      im.alt = "Preview of your traced SVG";
      im.src = URL.createObjectURL(blob);
      pv.appendChild(im); r.appendChild(pv);
      const note = document.createElement("p");
      note.className = "note";
      note.textContent = "The picture above is the SVG itself, shown as a preview. Download it to get the real vector file.";
      r.appendChild(note);
      r.appendChild(dlButton(blob, name));
    } catch (e) { showError("We could not trace this image in your browser. Try a smaller image, or a simpler picture — a logo or flat graphic traces best."); }
    busy(btn, false);
  });
}

const IMPL = {
  /* ----- homepage universal converter ----- */
  "home-convert": () => {
    const fmtSel = $("#outFormat"), btn = $("#runBtn");
    wireShell(async files => {
      const f = files[0];
      const line = $("#detectLine");
      if (isBulk()) {
        if (line) line.textContent = files.length + " images picked — each file's real format is read from the file itself, and all of them convert to the format you choose below.";
        await previewFirst(files);
        renderQueue();
        return;
      }
      hideQueue();
      const fmt = await sniffFormat(f);
      if (isHeicFile(f)) {
        try {
          if (line) line.textContent = "Real format: HEIC — reading it with the HEIC reader…";
          await loadScriptOnce(CDN.heic);
          if (!window.heic2any) throw new Error("The HEIC reader did not load.");
          let out = await window.heic2any({ blob: f, toType: "image/jpeg", quality: 0.92 });
          if (Array.isArray(out)) out = out[0];
          const got = await fileToImage(new File([out], "x.jpg", { type: "image/jpeg" }));
          if (state.url) URL.revokeObjectURL(state.url);
          state.img = got.img; state.url = got.url;
          const pv = $("#previewImg"); if (pv) pv.src = got.url;
          if (line) line.textContent = "Real format: HEIC · " + got.img.naturalWidth + " × " + got.img.naturalHeight + " pixels · " + fmtBytes(f.size);
        } catch (e) {
          const w = $("#workArea"); if (w) w.classList.add("hidden");
          showError("We could not read this HEIC photo in your browser. Some HEIC photos (like Live Photos) cannot be read here. Save the photo as JPG in your phone's Photos app and convert that instead.");
        }
        return;
      }
      try {
        const img = await loadPreview(f);
        if (line) line.textContent = (fmt ? "Real format: " + fmt : "Format: " + (f.type || "image")) + " · " + img.naturalWidth + " × " + img.naturalHeight + " pixels · " + fmtBytes(f.size);
      } catch (e) { showError(e.message); }
    });
    function syncCtls() {
      const v = fmtSel.value;
      $("#qualityWrap").classList.toggle("hidden", !(v === "image/jpeg" || v === "image/webp"));
      $("#coloursWrap").classList.toggle("hidden", v !== "image/svg+xml");
      btn.textContent = "Convert to " + fmtSel.selectedOptions[0].textContent.replace(/ — .*$/, "");
    }
    fmtSel.addEventListener("change", syncCtls); syncCtls();
    const q = $("#quality"), qv = $("#qualityVal");
    if (q && qv) q.addEventListener("input", () => qv.textContent = q.value + "%");
    const cEl = $("#colours"), cv = $("#coloursVal");
    if (cEl && cv) cEl.addEventListener("input", () => cv.textContent = cEl.value);
    async function prepareLib() {
      const fmt = fmtSel.value;
      if (fmt === "image/svg+xml") {
        await loadScriptOnce(localLib("imagetracer_v1.2.6.js"));
        if (!window.ImageTracer) throw new Error("The tracing library did not load. Reload the page and try again.");
      } else if (fmt === "application/pdf") {
        await loadScriptOnce(CDN.pdf);
        if (!window.PDFLib) throw new Error("The PDF library did not load. Check your connection and try again.");
      }
    }
    async function processOne(f) {
      const fmt = fmtSel.value;
      const label = fmtSel.selectedOptions[0].textContent.replace(/ — .*$/, "");
      const items = [["Before", fmtBytes(f.size)]];
      let blob, name, note = "";
      if (fmt === "image/svg+xml") {
        const colours = Math.min(32, Math.max(2, Math.round(num("#colours", 16))));
        const svg = await withDecoded(f, async img => traceImage(img, colours));
        blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
        name = outName(f, "", "svg");
        const shapes = (svg.match(/<path/g) || []).length;
        note = shapes + " shapes · " + colours + " colours";
        items.push(["SVG file", fmtBytes(blob.size)], ["Shapes drawn", String(shapes)], ["Colours", String(colours)]);
      } else if (fmt === "application/pdf") {
        const { PDFDocument } = window.PDFLib;
        const doc = await PDFDocument.create();
        let emb, dims;
        if (f.type === "image/png" && !isHeicFile(f)) {
          emb = await doc.embedPng(new Uint8Array(await f.arrayBuffer())); dims = emb.scale(1);
        } else {
          const jb = await withDecoded(f, img => encodeImage(img, { type: "image/jpeg", q: 0.92 }));
          emb = await doc.embedJpg(new Uint8Array(await jb.arrayBuffer())); dims = emb.scale(1);
        }
        const page = doc.addPage([dims.width * 0.75, dims.height * 0.75]);
        page.drawImage(emb, { x: 0, y: 0, width: dims.width * 0.75, height: dims.height * 0.75 });
        blob = new Blob([await doc.save()], { type: "application/pdf" });
        name = outName(f, "", "pdf");
        note = "1 page PDF";
        items.push(["PDF file", fmtBytes(blob.size)], ["Pages", "1"]);
      } else {
        let dims = "";
        blob = await withDecoded(f, async img => {
          dims = img.naturalWidth + " × " + img.naturalHeight;
          return encodeImage(img, { type: fmt, q: num("#quality", 92) / 100, bg: fmt === "image/jpeg" ? "#ffffff" : undefined });
        });
        name = outName(f, "", mimeExt(fmt));
        note = label + " · " + dims;
        items.push(["After (" + label + ")", fmtBytes(blob.size)], ["Size", dims]);
      }
      return { blob, name, note, items };
    }
    btn.addEventListener("click", async () => {
      if (isBulk()) return runBulk(btn, processOne, {
        verb: "Converting", zipName: "imagestow-converted-images.zip",
        prepareLabel: "Loading…", prepare: prepareLib
      });
      if (!state.img) return showError("Pick an image first.");
      const fmt = fmtSel.value;
      busy(btn, true, fmt === "image/svg+xml" ? "Tracing… big pictures can take a few seconds." : fmt === "application/pdf" ? "Making your PDF…" : undefined);
      try {
        await prepareLib();
        await new Promise(r => setTimeout(r, 40)); // let the busy label paint before heavy work takes the thread
        const res = await processOne(state.files[0]);
        const r = resultBox(statsHtml(res.items));
        r.appendChild(dlButton(res.blob, res.name));
      } catch (e) { showError(e.message || "Something went wrong converting that image."); }
      busy(btn, false);
    });
  },

  /* ----- convert family ----- */
  "jpg-to-png": () => simpleConvert("image/png"),
  "png-to-jpg": () => simpleConvert("image/jpeg"),
  "jpg-to-webp": () => simpleConvert("image/webp"),
  "png-to-webp": () => simpleConvert("image/webp"),
  "webp-to-jpg": () => simpleConvert("image/jpeg"),
  "webp-to-png": () => simpleConvert("image/png"),
  "webp-to-svg": () => traceConvert(),
  "png-to-svg": () => traceConvert(),
  "jpg-to-svg": () => traceConvert(),
  "heic-to-svg": () => traceConvert(),
  "gif-to-svg": () => traceConvert(),
  "bmp-to-svg": () => traceConvert(),
  "avif-to-svg": () => traceConvert(),

  "heic-to-jpg": () => {
    const processOne = async file => {
      const q = num("#quality", 92) / 100;
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("This photo took too long to read — it may be a Live Photo, which browsers cannot convert here.")), 120000));
      let out = await Promise.race([window.heic2any({ blob: file, toType: "image/jpeg", quality: q }), timeout]);
      if (Array.isArray(out)) out = out[0];
      return { blob: out, name: outName(file, "", "jpg"), note: "JPG" };
    };
    wireShell(async files => {
      if (isBulk()) { renderQueue(); return; }
      hideQueue();
      const pv = $("#previewImg"); if (pv) pv.removeAttribute("src");
      resultBox('<p class="note">HEIC file picked: <b>' + escapeHtml(files[0].name) + "</b> (" + fmtBytes(files[0].size) + '). Press the button to convert it.</p>');
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (!state.files.length) return showError("Pick a HEIC photo first.");
      if (isBulk()) return runBulk(btn, processOne, {
        verb: "Converting", zipName: "imagestow-jpg-photos.zip",
        prepareLabel: "Loading HEIC reader…",
        prepare: async () => {
          await loadScriptOnce(CDN.heic);
          if (!window.heic2any) throw new Error("The HEIC reader did not load. Check your connection and try again.");
        }
      });
      busy(btn, true, "Loading HEIC reader…");
      try {
        await loadScriptOnce(CDN.heic);
        if (!window.heic2any) throw new Error("The HEIC reader did not load.");
        busy(btn, true, "Converting… big photos can take a few seconds.");
        const q = num("#quality", 92) / 100;
        const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("Timed out")), 120000));
        let out = await Promise.race([window.heic2any({ blob: state.files[0], toType: "image/jpeg", quality: q }), timeout]);
        if (Array.isArray(out)) out = out[0];
        const { img, url } = await fileToImage(new File([out], "x.jpg", { type: "image/jpeg" }));
        state.img = img; state.url = url;
        const pv = $("#previewImg"); if (pv) pv.src = url;
        const name = outName(state.files[0], "", "jpg");
        const r = resultBox(statsHtml([["Before", fmtBytes(state.files[0].size)], ["After (JPG)", fmtBytes(out.size)], ["Size", img.naturalWidth + " × " + img.naturalHeight]]));
        r.appendChild(dlButton(out, name));
      } catch (err) {
        showError("We could not convert this HEIC photo in your browser. Some HEIC photos (like Live Photos) cannot be read here, or the extra code this tool needs did not download. Check your connection and try again, try a different photo, or save the photo as JPG in your phone's Photos app first.");
      }
      busy(btn, false);
    });
    const q = $("#quality"), qv = $("#qualityVal");
    if (q && qv) q.addEventListener("input", () => qv.textContent = q.value + "%");
  },

  "svg-to-png": () => {
    let svgText = "", ratio = 1, vbW = 0, vbH = 0;
    function parseSvgSize(text) {
      const m = /viewBox\s*=\s*"([\d.\s-]+)"/.exec(text);
      const wm = /width\s*=\s*"(\d+(?:\.\d+)?)"/.exec(text), hm = /height\s*=\s*"(\d+(?:\.\d+)?)"/.exec(text);
      let w = 0, h = 0;
      if (m) { const p = m[1].trim().split(/\s+/).map(Number); w = p[2]; h = p[3]; }
      else if (wm && hm) { w = Number(wm[1]); h = Number(hm[1]); }
      if (!w || !h) throw new Error("This SVG file does not say how big it is, so we cannot size the PNG. Open it in an SVG editor, set its size (the viewBox setting), save it and try again.");
      return { w, h, ratio: h / w };
    }
    const processOne = async file => {
      const text = await file.text();
      const size = parseSvgSize(text);
      const w = Math.max(16, num("#width", 0) || Math.round(size.w) || 1024);
      const h = Math.round(w * size.ratio);
      const blobUrl = URL.createObjectURL(new Blob([text], { type: "image/svg+xml;charset=utf-8" }));
      try {
        const img = await loadImage(blobUrl);
        const bg = val("#bg") === "white" ? "#ffffff" : undefined;
        const blob = await encodeImage(img, { w, h, type: "image/png", bg });
        return { blob, name: outName(file, "", "png"), note: w + " × " + h };
      } finally { URL.revokeObjectURL(blobUrl); }
    };
    wireShell(async files => {
      if (isBulk()) { await previewFirst(files); renderQueue(); return; }
      hideQueue();
      try {
        svgText = await files[0].text();
        const size = parseSvgSize(svgText);
        vbW = size.w; vbH = size.h; ratio = size.ratio;
        const wEl = $("#width"); if (wEl && !wEl.value) wEl.value = Math.round(vbW) || 1024;
        await loadPreview(files[0]);
        updateH();
      } catch (e) { showError(e.message); }
    });
    function updateH() { const w = num("#width", 1024); const el = $("#heightOut"); if (el) el.textContent = Math.round(w * ratio) + " px tall"; }
    const wEl = $("#width"); if (wEl) wEl.addEventListener("input", updateH);
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Converting", zipName: "imagestow-png-images.zip" });
      if (!svgText) return showError("Pick an SVG file first.");
      busy(btn, true);
      try {
        const w = Math.max(16, num("#width", 1024));
        const h = Math.round(w * ratio);
        const blobUrl = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }));
        const img = await loadImage(blobUrl);
        const bg = val("#bg") === "white" ? "#ffffff" : undefined;
        const out = await encodeImage(img, { w, h, type: "image/png", bg });
        URL.revokeObjectURL(blobUrl);
        const r = resultBox(statsHtml([["PNG size", w + " × " + h], ["File size", fmtBytes(out.size)]]));
        r.appendChild(dlButton(out, outName(state.files[0], "", "png")));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "images-to-pdf": () => {
    wireShell(files => { renderQueue(true); });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (!state.files.length) return showError("Pick at least one image first.");
      busy(btn, true, "Loading PDF maker…");
      try {
        await loadScriptOnce(CDN.pdf);
        if (!window.PDFLib) throw new Error("The PDF library did not load. Check your connection and try again.");
        busy(btn, true, "Making your PDF…");
        const { PDFDocument } = window.PDFLib;
        const doc = await PDFDocument.create();
        const a4 = val("#pageSize") === "a4";
        for (const f of state.files) {
          const bytes = new Uint8Array(await f.arrayBuffer());
          let emb, dims;
          if (f.type === "image/png" || extOf(f.name) === "png") { emb = await doc.embedPng(bytes); dims = emb.scale(1); }
          else {
            const { img } = await fileToImage(f);
            const jb = await encodeImage(img, { type: "image/jpeg", q: 0.92 });
            emb = await doc.embedJpg(new Uint8Array(await jb.arrayBuffer())); dims = emb.scale(1);
          }
          if (a4) {
            const page = doc.addPage([595.28, 841.89]);
            const s = Math.min((595.28 - 56) / dims.width, (841.89 - 56) / dims.height, 1);
            page.drawImage(emb, { x: (595.28 - dims.width * s) / 2, y: (841.89 - dims.height * s) / 2, width: dims.width * s, height: dims.height * s });
          } else {
            const page = doc.addPage([dims.width * 0.75, dims.height * 0.75]);
            page.drawImage(emb, { x: 0, y: 0, width: dims.width * 0.75, height: dims.height * 0.75 });
          }
        }
        const pdfBytes = await doc.save();
        const blob = new Blob([pdfBytes], { type: "application/pdf" });
        const r = resultBox(statsHtml([["Pages", String(state.files.length)], ["PDF size", fmtBytes(blob.size)]]));
        r.appendChild(dlButton(blob, "imagestow-images.pdf", "Download PDF"));
      } catch (err) { showError(err.message || "Something went wrong making the PDF."); }
      busy(btn, false);
    });
  },

  /* ----- compress / resize ----- */
  "compress-image": () => {
    let estimateTimer = null;
    const processOne = file => withDecoded(file, async img => {
      const type = file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg";
      const blob = await encodeImage(img, { type, q: num("#quality", 80) / 100 });
      const pct = Math.max(0, Math.round((1 - blob.size / file.size) * 100));
      return { blob, name: outName(file, "compressed", mimeExt(type)), note: pct > 0 ? pct + "% smaller" : "not smaller than the original" };
    });
    wireShell(async files => {
      if (isBulk()) {
        await previewFirst(files);
        const el = $("#estimate");
        if (el) el.textContent = "Bulk mode: the quality above applies to every image.";
        renderQueue();
        return;
      }
      hideQueue();
      try { await loadPreview(files[0]); estimate(); } catch (e) { showError(e.message); }
    });
    function outType() {
      const f = state.files[0];
      const t = f && f.type;
      return t === "image/png" || t === "image/webp" ? t : "image/jpeg";
    }
    async function estimate() {
      if (!state.img || isBulk()) return;
      const q = num("#quality", 80) / 100;
      try {
        const b = await encodeImage(state.img, { type: outType(), q });
        const el = $("#estimate");
        if (el) el.textContent = "Estimated result: " + fmtBytes(b.size) + " (from " + fmtBytes(state.files[0].size) + ")";
        state.extra.lastBlob = b;
      } catch (e) {}
    }
    const q = $("#quality"), qv = $("#qualityVal");
    if (q) q.addEventListener("input", () => { qv.textContent = q.value + "%"; clearTimeout(estimateTimer); estimateTimer = setTimeout(estimate, 220); });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Compressing", zipName: "imagestow-compressed-images.zip" });
      if (!state.img) return showError("Pick an image first.");
      busy(btn, true);
      try {
        const blob = await encodeImage(state.img, { type: outType(), q: num("#quality", 80) / 100 });
        const before = state.files[0].size;
        const pct = Math.max(0, Math.round((1 - blob.size / before) * 100));
        const name = outName(state.files[0], "compressed", mimeExt(outType()));
        const r = resultBox(statsHtml([["Before", fmtBytes(before)], ["After", fmtBytes(blob.size)], ["Saved", pct + "%"]]));
        if (blob.size >= before) { const w = document.createElement("p"); w.className = "note"; w.textContent = outType() === "image/png" ? "This copy is not smaller than the original. PNG has no quality setting to lower — for a smaller file, convert the image to JPG or WebP instead." : "This copy is not smaller than the original — the original was already well compressed. Try a lower quality setting."; r.appendChild(w); }
        r.appendChild(dlButton(blob, name));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "compress-to-size": () => {
    function targetKb() {
      const sel = document.querySelector('input[name="target"]:checked');
      const kb = sel && sel.value === "custom" ? num("#customKb", 200) : num("input[name=target]:checked", NaN) || parseFloat(sel ? sel.value : "200");
      return Math.max(5, kb);
    }
    const processOne = file => withDecoded(file, async img => {
      const kb = targetKb();
      const res = await compressToTarget(img, kb * 1024, "image/jpeg");
      return {
        blob: res.blob,
        name: outName(file, "under-" + Math.round(kb) + "kb", "jpg"),
        note: res.reached ? "under " + kb + " KB ✓" : "smallest good copy we could make"
      };
    });
    wireShell(async files => {
      if (isBulk()) { await previewFirst(files); renderQueue(); return; }
      hideQueue();
      try { await loadPreview(files[0]); } catch (e) { showError(e.message); }
    });
    $$('input[name="target"]').forEach(r => r.addEventListener("change", () => {
      const custom = document.querySelector('input[name="target"]:checked');
      $("#customKbWrap").classList.toggle("hidden", !(custom && custom.value === "custom"));
    }));
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Squeezing", zipName: "imagestow-compressed-images.zip" });
      if (!state.img) return showError("Pick an image first.");
      const kb = targetKb();
      const target = kb * 1024;
      busy(btn, true, "Squeezing to under " + kb + " KB…");
      try {
        const res = await compressToTarget(state.img, target, "image/jpeg");
        const name = outName(state.files[0], "under-" + Math.round(kb) + "kb", "jpg");
        const items = [["Target", "under " + kb + " KB"], ["Result", fmtBytes(res.blob.size)], ["Before", fmtBytes(state.files[0].size)]];
        if (res.scale < 1) items.push(["Image size", Math.round(state.img.naturalWidth * res.scale) + " × " + Math.round(state.img.naturalHeight * res.scale)]);
        const r = resultBox(statsHtml(items));
        if (!res.reached) { const w = document.createElement("p"); w.className = "warn"; w.textContent = "We could not get this image under " + kb + " KB without making it tiny and blurry. This is the smallest good-quality copy we could make (" + fmtBytes(res.blob.size) + "). Try a higher target, or resize the image first."; r.appendChild(w); }
        else { const ok = document.createElement("p"); ok.className = "saved"; ok.textContent = "Done — your copy is under " + kb + " KB."; r.appendChild(ok); }
        r.appendChild(dlButton(res.blob, name));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "bulk-compress": () => {
    const processOne = file => withDecoded(file, async img => {
      const type = file.type === "image/webp" ? "image/webp" : file.type === "image/png" ? "image/png" : "image/jpeg";
      const blob = await encodeImage(img, { type, q: num("#quality", 80) / 100 });
      const pct = Math.max(0, Math.round((1 - blob.size / file.size) * 100));
      return { blob, name: outName(file, "compressed", mimeExt(type)), note: pct > 0 ? pct + "% smaller" : "not smaller than the original" };
    });
    wireShell(files => { renderQueue(true); });
    const q = $("#quality"), qv = $("#qualityVal");
    if (q && qv) q.addEventListener("input", () => qv.textContent = q.value + "%");
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (!state.files.length) return showError("Pick at least one image first.");
      return runBulk(btn, processOne, { verb: "Compressing", zipName: "imagestow-compressed-images.zip" });
    });
  },

  "resize-image": () => {
    const processOne = file => withDecoded(file, async img => {
      let w = Math.max(1, num("#w", img.naturalWidth)), h = Math.max(1, num("#h", img.naturalHeight));
      if (isBulk()) { const sc = Math.min(w / img.naturalWidth, h / img.naturalHeight); w = Math.max(1, Math.round(img.naturalWidth * sc)); h = Math.max(1, Math.round(img.naturalHeight * sc)); }
      const type = file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg";
      const blob = await encodeImage(img, { w, h, type, q: 0.92 });
      return { blob, name: outName(file, w + "x" + h, mimeExt(type)), note: w + " × " + h };
    });
    wireShell(async files => {
      if (isBulk()) {
        const img = await previewFirst(files);
        if (img) {
          $("#w").value = img.naturalWidth; $("#h").value = img.naturalHeight;
          state.extra.ratio = img.naturalWidth / img.naturalHeight;
        }
        renderQueue();
        return;
      }
      hideQueue();
      try {
        const img = await loadPreview(files[0]);
        $("#w").value = img.naturalWidth; $("#h").value = img.naturalHeight;
        state.extra.ratio = img.naturalWidth / img.naturalHeight;
      } catch (e) { showError(e.message); }
    });
    function syncFrom(changed) {
      if (!state.img) return;
      const ratio = state.extra.ratio || 1;
      if (changed === "pct") {
        const p = num("#pct", 100) / 100;
        $("#w").value = Math.max(1, Math.round(state.img.naturalWidth * p));
        $("#h").value = Math.max(1, Math.round(state.img.naturalHeight * p));
        return;
      }
      if (!checked("#lock")) return;
      if (changed === "w") $("#h").value = Math.max(1, Math.round(num("#w", 1) / ratio));
      else $("#w").value = Math.max(1, Math.round(num("#h", 1) * ratio));
    }
    ["w", "h", "pct"].forEach(id => { const el = $("#" + id); if (el) el.addEventListener("input", () => syncFrom(id)); });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Resizing", zipName: "imagestow-resized-images.zip" });
      if (!state.img) return showError("Pick an image first.");
      busy(btn, true);
      try {
        const w = Math.min(8000, Math.max(1, num("#w", state.img.naturalWidth))), h = Math.min(8000, Math.max(1, num("#h", state.img.naturalHeight))); if(w>=8000||h>=8000)showError("Size capped at 8000px — bigger sizes freeze most phones.");
        const f = state.files[0];
        const type = f.type === "image/png" || f.type === "image/webp" ? f.type : "image/jpeg";
        const blob = await encodeImage(state.img, { w, h, type, q: 0.92 });
        const r = resultBox(statsHtml([["New size", w + " × " + h], ["File size", fmtBytes(blob.size)]]));
        r.appendChild(dlButton(blob, outName(f, w + "x" + h, mimeExt(type))));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "resize-social": () => {
    function renderSocial(img) {
      const [tw, th] = val("#preset").split("x").map(Number);
      const mode = val("#mode");
      let canvas;
      if (mode === "fit") {
        canvas = makeCanvas(tw, th);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = val("#bgc") || "#ffffff"; ctx.fillRect(0, 0, tw, th);
        const s = Math.min(tw / img.naturalWidth, th / img.naturalHeight);
        ctx.drawImage(img, (tw - img.naturalWidth * s) / 2, (th - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
      } else {
        const s = Math.max(tw / img.naturalWidth, th / img.naturalHeight);
        const sw = tw / s, sh = th / s;
        canvas = makeCanvas(tw, th);
        canvas.getContext("2d").drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, tw, th);
      }
      return { canvas, tw, th };
    }
    const processOne = file => withDecoded(file, async img => {
      const { canvas, tw, th } = renderSocial(img);
      const blob = await canvasBlob(canvas, "image/jpeg", 0.92);
      const label = $("#preset").selectedOptions[0].textContent.replace(/\s+/g, "-").toLowerCase();
      return { blob, name: outName(file, label, "jpg"), note: tw + " × " + th };
    });
    wireShell(async files => {
      if (isBulk()) { await previewFirst(files); renderQueue(); return; }
      hideQueue();
      try { await loadPreview(files[0]); } catch (e) { showError(e.message); }
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Resizing", zipName: "imagestow-social-images.zip" });
      if (!state.img) return showError("Pick an image first.");
      busy(btn, true);
      try {
        const res = await processOne(state.files[0]);
        const [tw, th] = val("#preset").split("x").map(Number);
        const r = resultBox(statsHtml([["New size", tw + " × " + th], ["File size", fmtBytes(res.blob.size)]]));
        r.appendChild(dlButton(res.blob, res.name));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "passport-photo": () => {
    const processOne = file => withDecoded(file, async img => {
      const TW = 413, TH = 531;
      const s = Math.max(TW / img.naturalWidth, TH / img.naturalHeight);
      const sw = TW / s, sh = TH / s;
      const canvas = makeCanvas(TW, TH);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = val("#bgc") || "#ffffff"; ctx.fillRect(0, 0, TW, TH);
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, Math.max(0, (img.naturalHeight - sh) / 2 - img.naturalHeight * 0.08), sw, sh, 0, 0, TW, TH);
      const blob = await canvasBlob(canvas, "image/jpeg", 0.95);
      return { blob, name: outName(file, "passport-35x45mm", "jpg"), note: "35 × 45 mm · check the face is fully inside" };
    });
    wireShell(async files => {
      if (isBulk()) { await previewFirst(files); renderQueue(); return; }
      hideQueue();
      try { await loadPreview(files[0]); } catch (e) { showError(e.message); }
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Making passport photos —", zipName: "imagestow-passport-photos.zip" });
      if (!state.img) return showError("Pick a photo first.");
      busy(btn, true);
      try {
        const res = await processOne(state.files[0]);
        const r = resultBox(statsHtml([["Print size", "35 × 45 mm"], ["Pixels", "413 × 531 (300 dpi)"], ["File size", fmtBytes(res.blob.size)]]));
        const n = document.createElement("p"); n.className = "note"; n.textContent = "The photo is centre-cropped to the passport ratio, with the crop lifted slightly so heads are not cut. Check your face is fully inside before you print or upload it."; r.appendChild(n);
        r.appendChild(dlButton(res.blob, res.name));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  /* ----- edit ----- */
  "image-editor": () => {
    const ed = { angle: 0, flipH: false, flipV: false };
    wireShell(async files => {
      if (isBulk()) { await previewFirst(files); drawPreview(); renderQueue(); return; }
      hideQueue();
      try { await loadPreview(files[0]); drawPreview(); } catch (e) { showError(e.message); }
    });
    function filterStr() {
      const b = num("#bright", 100), c = num("#contrast", 100), s = num("#sat", 100);
      let f = "brightness(" + b + "%) contrast(" + c + "%) saturate(" + s + "%)";
      const p = val("#filter");
      if (p === "bw") f += " grayscale(100%)";
      else if (p === "sepia") f += " sepia(55%)";
      else if (p === "warm") f += " sepia(28%) saturate(115%)";
      else if (p === "cool") f += " hue-rotate(12deg) saturate(92%)";
      else if (p === "vivid") f += " saturate(135%) contrast(108%)";
      return f;
    }
    function cropRect(W, H) {
      const r = val("#cropratio");
      if (r === "free") return { x: 0, y: 0, w: W, h: H };
      const [rw, rh] = r.split(":").map(Number);
      let w = W, h = W * rh / rw;
      if (h > H) { h = H; w = H * rw / rh; }
      return { x: (W - w) / 2, y: (H - h) / 2, w, h };
    }
    function render(img, targetW) {
      const rot = ((ed.angle % 180) + 180) % 180 !== 0;
      const SW = rot ? img.naturalHeight : img.naturalWidth;
      const SH = rot ? img.naturalWidth : img.naturalHeight;
      const base = makeCanvas(SW, SH);
      const bctx = base.getContext("2d", { willReadFrequently: true });
      bctx.translate(SW / 2, SH / 2);
      bctx.rotate(ed.angle * Math.PI / 180);
      bctx.scale(ed.flipH ? -1 : 1, ed.flipV ? -1 : 1);
      bctx.filter = filterStr();
      bctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      const cr = cropRect(SW, SH);
      const out = makeCanvas(cr.w, cr.h);
      const octx = out.getContext("2d", { willReadFrequently: true });
      octx.drawImage(base, cr.x, cr.y, cr.w, cr.h, 0, 0, cr.w, cr.h);
      const txt = val("#text").trim();
      if (txt) {
        const fs = Math.max(14, out.width * num("#textsize", 6) / 100);
        octx.font = "700 " + fs + "px Arial, sans-serif";
        octx.fillStyle = val("#textcolor") || "#ffffff";
        octx.strokeStyle = "rgba(0,0,0,.45)"; octx.lineWidth = Math.max(2, fs / 12);
        const pos = val("#textpos");
        const tw = octx.measureText(txt).width;
        const x = pos.includes("left") ? fs * 0.5 : pos.includes("right") ? out.width - tw - fs * 0.5 : (out.width - tw) / 2;
        const y = pos.startsWith("top") ? fs * 1.4 : pos.startsWith("middle") ? out.height / 2 : out.height - fs * 0.5;
        octx.strokeText(txt, x, y); octx.fillText(txt, x, y);
      }
      if (targetW && out.width > targetW) {
        const pv = makeCanvas(targetW, Math.round(out.height * targetW / out.width));
        pv.getContext("2d").drawImage(out, 0, 0, pv.width, pv.height);
        return pv;
      }
      return out;
    }
    function drawPreview() {
      if (!state.img) return;
      const stage = $("#stage");
      const pv = render(state.img, 760);
      stage.width = pv.width; stage.height = pv.height;
      stage.getContext("2d").drawImage(pv, 0, 0);
    }
    ["bright", "contrast", "sat"].forEach(id => { const el = $("#" + id); if (el) el.addEventListener("input", () => { $("#" + id + "Val").textContent = el.value + "%"; drawPreview(); }); });
    ["filter", "cropratio", "textcolor", "textpos"].forEach(id => { const el = $("#" + id); if (el) el.addEventListener("change", drawPreview); });
    ["text", "textsize"].forEach(id => { const el = $("#" + id); if (el) el.addEventListener("input", drawPreview); });
    $("#rotL").addEventListener("click", () => { ed.angle -= 90; drawPreview(); });
    $("#rotR").addEventListener("click", () => { ed.angle += 90; drawPreview(); });
    $("#flipH").addEventListener("click", () => { ed.flipH = !ed.flipH; drawPreview(); });
    $("#flipV").addEventListener("click", () => { ed.flipV = !ed.flipV; drawPreview(); });
    const resetEditsBtn = $("#resetEdits");
    if (resetEditsBtn) resetEditsBtn.addEventListener("click", () => {
      ed.angle = 0; ed.flipH = false; ed.flipV = false;
      [["bright", "100"], ["contrast", "100"], ["sat", "100"]].forEach(([id, v]) => { const el = $("#" + id); if (el) { el.value = v; const lab = $("#" + id + "Val"); if (lab) lab.textContent = v + "%"; } });
      const setV = (sel, v) => { const el = $(sel); if (el) el.value = v; };
      setV("#filter", "none"); setV("#cropratio", "free"); setV("#text", ""); setV("#textsize", "6"); setV("#textcolor", "#ffffff"); setV("#textpos", "bottom-center");
      drawPreview();
    });
    const processOne = file => withDecoded(file, async img => {
      const out = render(img, 0);
      const blob = await canvasBlob(out, "image/jpeg", 0.92);
      return { blob, name: outName(file, "edited", "jpg"), note: out.width + " × " + out.height };
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Editing", zipName: "imagestow-edited-images.zip" });
      if (!state.img) return showError("Pick an image first.");
      busy(btn, true);
      try {
        const out = render(state.img, 0);
        const blob = await canvasBlob(out, "image/jpeg", 0.92);
        const r = resultBox(statsHtml([["New size", out.width + " × " + out.height], ["File size", fmtBytes(blob.size)]]));
        r.appendChild(dlButton(blob, outName(state.files[0], "edited", "jpg")));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "crop-image": () => {
    let sel = null;
    wireShell(async files => {
      try {
        const img = await loadPreview(files[0]);
        sel = makeRegionSelector(freshStage(), img);
      } catch (e) { showError(e.message); }
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (!state.img || !sel) return showError("Pick an image first.");
      busy(btn, true);
      try {
        const r = sel.getRect();
        const c = makeCanvas(r.w, r.h);
        c.getContext("2d").drawImage(state.img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        const f = state.files[0];
        const type = f.type === "image/png" || f.type === "image/webp" ? f.type : "image/jpeg";
        const blob = await canvasBlob(c, type, 0.92);
        const box = resultBox(statsHtml([["Cropped size", r.w + " × " + r.h], ["File size", fmtBytes(blob.size)]]));
        box.appendChild(dlButton(blob, outName(f, "cropped", mimeExt(type))));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "rotate-flip": () => {
    const st = { angle: 0, flipH: false, flipV: false };
    wireShell(async files => {
      if (isBulk()) { await previewFirst(files); draw(); renderQueue(); return; }
      hideQueue();
      try { await loadPreview(files[0]); draw(); } catch (e) { showError(e.message); }
    });
    function render(img) {
      const rot = ((st.angle % 180) + 180) % 180 !== 0;
      const W = rot ? img.naturalHeight : img.naturalWidth, H = rot ? img.naturalWidth : img.naturalHeight;
      const c = makeCanvas(W, H), ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.translate(W / 2, H / 2); ctx.rotate(st.angle * Math.PI / 180);
      ctx.scale(st.flipH ? -1 : 1, st.flipV ? -1 : 1);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      return c;
    }
    function draw() {
      if (!state.img) return;
      const stage = $("#stage");
      const c = render(state.img);
      const s = Math.min(760 / c.width, 520 / c.height, 1);
      stage.width = Math.round(c.width * s); stage.height = Math.round(c.height * s);
      stage.getContext("2d").drawImage(c, 0, 0, stage.width, stage.height);
    }
    $("#rotL").addEventListener("click", () => { st.angle -= 90; draw(); });
    $("#rotR").addEventListener("click", () => { st.angle += 90; draw(); });
    $("#flipH").addEventListener("click", () => { st.flipH = !st.flipH; draw(); });
    $("#flipV").addEventListener("click", () => { st.flipV = !st.flipV; draw(); });
    const processOne = file => withDecoded(file, async img => {
      const c = render(img);
      const type = file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg";
      const blob = await canvasBlob(c, type, 0.92);
      return { blob, name: outName(file, "rotated", mimeExt(type)), note: c.width + " × " + c.height };
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Fixing", zipName: "imagestow-rotated-images.zip" });
      if (!state.img) return showError("Pick an image first.");
      busy(btn, true);
      try {
        const res = await processOne(state.files[0]);
        const c = render(state.img);
        const r = resultBox(statsHtml([["New size", c.width + " × " + c.height], ["File size", fmtBytes(res.blob.size)]]));
        r.appendChild(dlButton(res.blob, res.name));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "add-watermark": () => {
    const processOne = file => withDecoded(file, async img => {
      const txt = val("#wmtext").trim();
      const fs = Math.max(12, img.naturalWidth * num("#wmsize", 5) / 100);
      const blob = await encodeImage(img, {
        type: "image/jpeg", q: 0.92,
        drawExtra(ctx, W, H) {
          ctx.font = "700 " + fs + "px Arial, sans-serif";
          ctx.globalAlpha = num("#wmopacity", 55) / 100;
          ctx.fillStyle = val("#wmcolor") || "#ffffff";
          const tw = ctx.measureText(txt).width, m = fs * 0.6;
          const pos = val("#wmpos");
          const x = pos.includes("left") ? m : pos.includes("right") ? W - tw - m : (W - tw) / 2;
          const y = pos.startsWith("top") ? m + fs : pos.startsWith("middle") ? H / 2 : H - m;
          ctx.fillText(txt, x, y);
          ctx.globalAlpha = 1;
        }
      });
      return { blob, name: outName(file, "watermarked", "jpg"), note: "watermark added" };
    });
    wireShell(async files => {
      if (isBulk()) { await previewFirst(files); renderQueue(); return; }
      hideQueue();
      try { await loadPreview(files[0]); } catch (e) { showError(e.message); }
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, {
        verb: "Watermarking", zipName: "imagestow-watermarked-images.zip",
        validate: () => val("#wmtext").trim() ? null : "Type the watermark words first."
      });
      if (!state.img) return showError("Pick an image first.");
      const txt = val("#wmtext").trim();
      if (!txt) return showError("Type the watermark words first.");
      busy(btn, true);
      try {
        const res = await processOne(state.files[0]);
        const r = resultBox(statsHtml([["File size", fmtBytes(res.blob.size)]]));
        r.appendChild(dlButton(res.blob, res.name));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
    const o = $("#wmopacity"), ov = $("#wmopacityVal");
    if (o && ov) o.addEventListener("input", () => ov.textContent = o.value + "%");
  },

  "blur-part": () => {
    let sel = null;
    const applied = [];
    wireShell(async files => {
      try {
        const img = await loadPreview(files[0]);
        applied.length = 0;
        sel = makeRegionSelector(freshStage(), img);
        state.extra.baseCanvas = renderCanvas(img, img.naturalWidth, img.naturalHeight, {});
      } catch (e) { showError(e.message); }
    });
    $("#applyBtn").addEventListener("click", async () => {
      if (!sel || !state.img) return showError("Pick an image first.");
      const r = sel.getRect();
      const base = state.extra.baseCanvas, ctx = base.getContext("2d", { willReadFrequently: true });
      const mode = val("#mode"), strength = num("#strength", 18);
      if (mode === "pixelate") {
        const px = Math.max(6, strength);
        const tw = Math.max(1, Math.round(r.w / px)), th = Math.max(1, Math.round(r.h / px));
        const tmp = makeCanvas(tw, th);
        tmp.getContext("2d").drawImage(base, r.x, r.y, r.w, r.h, 0, 0, tw, th);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tmp, 0, 0, tw, th, r.x, r.y, r.w, r.h);
        ctx.imageSmoothingEnabled = true;
      } else {
        // blur an expanded patch and copy only the middle back, so the edges of the hidden area are fully blurred, not see-through
        const pad = strength;
        const sx = Math.max(0, r.x - pad), sy = Math.max(0, r.y - pad);
        const sw = Math.min(base.width - sx, r.w + pad * 2), sh = Math.min(base.height - sy, r.h + pad * 2);
        const tmp = makeCanvas(sw, sh);
        const tctx = tmp.getContext("2d", { willReadFrequently: true });
        tctx.filter = "blur(" + strength + "px)";
        tctx.drawImage(base, sx, sy, sw, sh, 0, 0, sw, sh);
        ctx.drawImage(tmp, r.x - sx, r.y - sy, r.w, r.h, r.x, r.y, r.w, r.h);
      }
      applied.push(r);
      // refresh the selector with a snapshot of the updated image, so the next box is picked on what you see
      try {
        const snap = await loadImage(base.toDataURL("image/png"));
        sel = makeRegionSelector(freshStage(), snap);
      } catch (e) {}
      resultBox('<p class="saved">' + applied.length + " area" + (applied.length > 1 ? "s" : "") + ' hidden. Drag another box to hide more, or download.</p>');
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (!state.img) return showError("Pick an image first.");
      if (!applied.length) return showError("Drag a box over the part to hide, then press “Hide this area” first.");
      busy(btn, true);
      try {
        const blob = await canvasBlob(state.extra.baseCanvas, "image/jpeg", 0.92);
        const r = resultBox(statsHtml([["Areas hidden", String(applied.length)], ["File size", fmtBytes(blob.size)]]));
        r.appendChild(dlButton(blob, outName(state.files[0], "hidden", "jpg")));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "add-background": () => {
    function render(img) {
      const bw = num("#border", 0);
      const c = makeCanvas(img.naturalWidth + bw * 2, img.naturalHeight + bw * 2);
      const ctx = c.getContext("2d");
      ctx.fillStyle = val("#bgc") || "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, bw, bw);
      return c;
    }
    const processOne = file => withDecoded(file, async img => {
      const c = render(img);
      const blob = await canvasBlob(c, "image/png");
      return { blob, name: outName(file, "background", "png"), note: c.width + " × " + c.height };
    });
    wireShell(async files => {
      if (isBulk()) { await previewFirst(files); draw(); renderQueue(); return; }
      hideQueue();
      try { await loadPreview(files[0]); draw(); } catch (e) { showError(e.message); }
    });
    function draw() {
      if (!state.img) return;
      const pv = $("#previewImg");
      if (pv) pv.src = render(state.img).toDataURL("image/png");
    }
    ["bgc", "border"].forEach(id => { const el = $("#" + id); if (el) el.addEventListener("input", draw); });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (isBulk()) return runBulk(btn, processOne, { verb: "Adding backgrounds —", zipName: "imagestow-background-images.zip" });
      if (!state.img) return showError("Pick an image first.");
      busy(btn, true);
      try {
        const res = await processOne(state.files[0]);
        const c = render(state.img);
        const r = resultBox(statsHtml([["New size", c.width + " × " + c.height], ["File size", fmtBytes(res.blob.size)]]));
        r.appendChild(dlButton(res.blob, res.name));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  /* ----- privacy & utility ----- */
  "remove-metadata": () => {
    const processOne = async file => {
      const buf = new Uint8Array(await file.arrayBuffer());
      let blob, note;
      if (buf[0] === 0xFF && buf[1] === 0xD8) {
        const clean = stripJpegMetadata(buf);
        const check = parseJpegExif(clean);
        if (check.found) throw new Error("The hidden details could not be fully removed from this file.");
        blob = new Blob([clean], { type: "image/jpeg" });
        note = "lossless — pixels untouched";
      } else {
        blob = await withDecoded(file, img => {
          const type = file.type === "image/webp" ? "image/webp" : "image/png";
          return encodeImage(img, { type, q: 0.95 });
        });
        note = "fresh clean copy";
      }
      return { blob, name: outName(file, "clean", mimeExt(blob.type)), note };
    };
    wireShell(async files => {
      if (isBulk()) {
        await previewFirst(files);
        renderQueue();
        resultBox('<p class="note">' + files.length + ' photos picked. Press the button to remove the hidden camera, date and GPS details from every one of them.</p>');
        return;
      }
      hideQueue();
      try {
        try { await loadPreview(files[0]); } catch (e) {}
        const meta = await readMetadata(files[0]);
        state.extra.meta = meta;
        const rows = metadataRows(meta, null);
        let html = '<table class="meta">' + rows.map(r => "<tr><td>" + escapeHtml(r[0]) + "</td><td>" + escapeHtml(String(r[1])) + "</td></tr>").join("") + "</table>";
        html += hasHiddenMetadata(meta)
          ? '<p class="warn">This photo carries hidden details (see above). Press the button to get a clean copy with them removed.</p>'
          : '<p class="note">We found no camera, date or GPS details hidden in this file. You can still download a freshly made clean copy.</p>';
        resultBox(html);
      } catch (e) { showError("We could not read that file. Try a different photo."); }
    });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      const f = state.files[0];
      if (!f) return showError("Pick a photo first.");
      if (isBulk()) return runBulk(btn, processOne, { verb: "Cleaning", zipName: "imagestow-clean-photos.zip" });
      busy(btn, true);
      try {
        const buf = new Uint8Array(await f.arrayBuffer());
        let blob, note;
        if (buf[0] === 0xFF && buf[1] === 0xD8) {
          const clean = stripJpegMetadata(buf);
          const check = parseJpegExif(clean);
          if (check.found) throw new Error("The hidden details could not be fully removed from this file. Try a different copy of the photo.");
          blob = new Blob([clean], { type: "image/jpeg" });
          note = "Done the lossless way: the photo pixels were not touched at all — only the hidden detail blocks were cut out of the file.";
        } else {
          const { img } = await fileToImage(f);
          const type = f.type === "image/webp" ? "image/webp" : "image/png";
          blob = await encodeImage(img, { type, q: 0.95 });
          note = "Done by making a fresh copy of the picture — a new file carries none of the old hidden details.";
        }
        const r = resultBox(statsHtml([["Before", fmtBytes(f.size)], ["Clean copy", fmtBytes(blob.size)]]) + '<p class="saved">Hidden details removed.</p><p class="note">' + note + "</p>");
        r.appendChild(dlButton(blob, outName(f, "clean", mimeExt(blob.type)), "Download clean copy"));
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "view-metadata": () => {
    wireShell(async files => {
      try {
        const meta = await readMetadata(files[0]);
        let dims = null;
        try { const got = await fileToImage(files[0]); dims = { w: got.img.naturalWidth, h: got.img.naturalHeight }; const pv = $("#previewImg"); if (pv) pv.src = got.url; state.img = got.img; state.url = got.url; } catch (e) {}
        const rows = metadataRows(meta, dims);
        let html = '<table class="meta">' + rows.map(r => "<tr><td>" + escapeHtml(r[0]) + "</td><td>" + escapeHtml(String(r[1])) + "</td></tr>").join("") + "</table>";
        if (meta.exif && meta.exif.gpsLat != null) html += '<p class="warn">This photo reveals exactly where it was taken. Use Remove Photo Metadata before you share it.</p>';
        else if (!hasHiddenMetadata(meta)) html += '<p class="note">No hidden camera, date or GPS details were found in this file — only the basic file facts above.</p>';
        resultBox(html);
      } catch (e) { showError("We could not read that file. Try a different photo."); }
    });
  },

  "favicon-generator": () => {
    wireShell(async files => { try { await loadPreview(files[0]); } catch (e) { showError(e.message); } });
    $("#runBtn").addEventListener("click", async e => {
      const btn = e.currentTarget;
      if (!state.img) return showError("Pick an image or logo first.");
      busy(btn, true, "Making icons…");
      try {
        const sizes = [16, 32, 48, 180, 192, 512];
        const img = state.img;
        const s = Math.min(img.naturalWidth, img.naturalHeight);
        const blobs = {};
        for (const sz of sizes) {
          const c = makeCanvas(sz, sz);
          c.getContext("2d").drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, sz, sz);
          blobs[sz] = await canvasBlob(c, "image/png");
        }
        state.extra.favicons = blobs;
        const r = resultBox('<p class="saved">Your icons are ready.</p><div class="dl-list" id="favList"></div>');
        const list = $("#favList", r);
        if (s < 512) { const n = document.createElement("p"); n.className = "note"; n.textContent = "Your image is " + img.naturalWidth + " × " + img.naturalHeight + " px, so the bigger icons are enlarged copies and may look soft. For crisp icons, start from an image at least 512 × 512 px."; r.appendChild(n); }
        sizes.forEach(sz => { list.appendChild(dlButton(blobs[sz], "imagestow-favicon-" + sz + ".png", "Download " + sz + " × " + sz, "btn secondary")); });
        const zipBtn = document.createElement("button");
        zipBtn.className = "btn"; zipBtn.textContent = "Download all as ZIP";
        zipBtn.addEventListener("click", async () => {
          busy(zipBtn, true, "Zipping…");
          try {
            await loadScriptOnce(CDN.zip);
            if (!window.JSZip) throw new Error("no zip");
            const zip = new window.JSZip();
            sizes.forEach(sz => zip.file("favicon-" + sz + ".png", blobs[sz]));
            const zb = await zip.generateAsync({ type: "blob" });
            downloadBlob(zb, "imagestow-favicons.zip");
          } catch (err) { showError("The ZIP could not be made — download the sizes one by one instead."); }
          busy(zipBtn, false);
        });
        r.appendChild(zipBtn);
      } catch (err) { showError(err.message); }
      busy(btn, false);
    });
  },

  "colour-picker": () => {
    let stage = null;
    wireShell(async files => {
      try {
        const img = await loadPreview(files[0]);
        stage = $("#stage");
        const sc = Math.min(760 / img.naturalWidth, 520 / img.naturalHeight, 1);
        stage.width = Math.round(img.naturalWidth * sc); stage.height = Math.round(img.naturalHeight * sc);
        stage.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, stage.width, stage.height);
        resultBox('<p class="note">Now click anywhere on your image to pick a colour.</p>');
      } catch (e) { showError(e.message); }
    });
    document.addEventListener("click", e => {
      if (!stage || e.target !== stage || !state.img) return;
      const r = stage.getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left) * (stage.width / r.width));
      const y = Math.floor((e.clientY - r.top) * (stage.height / r.height));
      const d = stage.getContext("2d", { willReadFrequently: true }).getImageData(x, y, 1, 1).data;
      const hex = "#" + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();
      const rgb = "rgb(" + d[0] + ", " + d[1] + ", " + d[2] + ")";
      const box = resultBox('<p style="font-size:18px"><span class="swatch" style="background:' + hex + '"></span><b>' + hex + "</b> &nbsp; " + rgb + '</p><p class="note">Picked at ' + Math.round(x * state.img.naturalWidth / stage.width) + ", " + Math.round(y * state.img.naturalHeight / stage.height) + " in the full-size image.</p>");
      const cp = document.createElement("button");
      cp.className = "btn small"; cp.textContent = "Copy HEX";
      cp.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(hex); cp.textContent = "Copied " + hex; }
        catch (err) { cp.textContent = hex + " — copy it by hand"; }
      });
      box.appendChild(cp);
    });
  }
};
function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

/* ---------- homepage search ---------- */
(function () {
  const input = $("#toolSearch");
  if (!input || !window.ISTOOLS) return;
  const box = $("#searchResults");
  const cards = $$(".card[data-slug]");
  function norm(s) { return (s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim(); }
  function matches(tool, q) {
    const hay = norm(tool.name + " " + tool.slug.replace(/-/g, " ") + " " + (tool.keys || ""));
    if (hay.includes(q)) return true;
    return q.split(" ").every(w => !w || hay.includes(w));
  }
  input.addEventListener("input", () => {
    const q = norm(input.value);
    let shown = 0;
    cards.forEach(c => {
      const t = window.ISTOOLS.find(x => x.slug === c.dataset.slug);
      const ok = !q || (t && matches(t, q));
      c.classList.toggle("hide", !ok);
      if (ok) shown++;
    });
    $$(".cat").forEach(cat => {
      const any = $$(".card:not(.hide)", cat).length > 0;
      cat.classList.toggle("hidden", !any);
    });
    if (box) {
      if (!q) { box.classList.add("hidden"); box.innerHTML = ""; return; }
      const hits = window.ISTOOLS.filter(t => matches(t, q)).slice(0, 6);
      const appScript = document.querySelector('script[src*="app.js"]');
      const base = appScript ? (appScript.getAttribute("src") || "").replace(/app\.js(?:\?.*)?$/, "") : "";
      box.innerHTML = hits.length ? hits.map(t => '<a href="' + base + t.slug + '/">' + t.name + "</a>").join("") : '<div class="none">No tool matches that yet. Try “compress”, “resize” or “convert”.</div>';
      box.classList.remove("hidden");
    }
  });
  document.addEventListener("click", e => { if (box && !e.target.closest(".search-wrap")) box.classList.add("hidden"); });
})();

/* ---------- init ---------- */
if (SLUG && IMPL[SLUG]) {
  try { IMPL[SLUG](); } catch (e) { showError("This tool hit a problem starting up. Reload the page and try again."); }
}

/* Test/QA surface — the same real functions the tools use. */
window.IS = {
  version: "1.0.0",
  parseJpegExif, stripJpegMetadata, readMetadata, metadataRows, hasHiddenMetadata,
  loadImage, fileToImage, encodeImage, encodeAtScale, compressToTarget, canvasBlob, makeCanvas, fmtBytes,
  traceImage, localLib, sniffFormat, isHeicFile
};
