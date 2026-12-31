"use strict";
/* ImageStow page generator. Run: node build/generate.js
   Writes the homepage, one page per tool, static pages, sitemap, robots, llms.txt, manifest, tools-data.js. */
const fs = require("fs");
const path = require("path");
const { CATS, TOOLS } = require("./tools-data");
const ROOT = path.join(__dirname, "..");
const BASE = "https://imagestow.com";
const bySlug = Object.fromEntries(TOOLS.map(t => [t.slug, t]));

const ICONS = {
  "img-arrow": '<rect x="3" y="5" width="13" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="M3 17l4.5-4 3 3L14 12l2 2.5"/><path d="M19 8h5M22 5l3 3-3 3" transform="translate(-3 0)"/>',
  "phone": '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
  "shapes": '<rect x="4" y="4" width="9" height="9" rx="1"/><circle cx="15.5" cy="15.5" r="4.5"/><path d="M13 8h7v7"/>',
  "doc": '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 13h6M9 17h6"/>',
  "shrink": '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v6H3M15 21v-6h6"/>',
  "target": '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.5"/>',
  "stack": '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  "resize": '<rect x="4" y="6" width="13" height="12" rx="1"/><path d="M17 12h6M21 9l3 3-3 3M7 6V3M4 5l3-3 3 3" transform="translate(-1 1) scale(0.92)"/>',
  "id": '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M5.5 17c.6-1.8 1.9-2.6 3.5-2.6s2.9.8 3.5 2.6M15 9h4M15 13h4"/>',
  "sliders": '<path d="M5 7h6M15 7h4M5 12h2M11 12h8M5 17h9M18 17h1"/><circle cx="13" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="17" r="2"/>',
  "crop": '<path d="M6 2v16h16"/><path d="M2 6h16v16" transform="translate(0 0)"/><path d="M6 18H2M18 6V2" opacity="0"/>',
  "rotate": '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v4h-4"/>',
  "stamp": '<path d="M9 21h6M5 21h14"/><path d="M12 3a3 3 0 0 1 3 3c0 2-1 3-1 4h-4c0-1-1-2-1-4a3 3 0 0 1 3-3z"/><rect x="5" y="14" width="14" height="4" rx="1"/>',
  "eye-off": '<path d="M3 12s3.5-6 9-6c2 0 3.7.8 5.1 1.9M21 12s-3.5 6-9 6c-2 0-3.7-.8-5.1-1.9"/><path d="M4 4l16 16"/><circle cx="12" cy="12" r="2.6"/>',
  "frame": '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="8.5" y="8.5" width="7" height="7" rx="1"/>',
  "shield": '<path d="M12 3l7 3v6c0 4.5-3 7.4-7 9-4-1.6-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
  "eye": '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/>',
  "drop": '<path d="M12 3s6 6.6 6 11a6 6 0 1 1-12 0c0-4.4 6-11 6-11z"/>'
};
function icon(name, size) {
  return '<svg width="' + (size || 30) + '" height="' + (size || 30) + '" viewBox="0 0 24 24" fill="none" stroke="var(--accent3)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS["img-arrow"]) + "</svg>";
}

/* cspEval pages (bulk tools, HEIC tools, home) keep 'unsafe-eval':
   heic2any's libheif/Emscripten build evaluates JS strings and HEIC
   decode hangs without it (proven 2026-12-25 security suite). Every
   other page ships without it. Dropping it site-wide needs a HEIC
   decoder that does not eval. */
function head(o, pfx) {
  const P = pfx == null ? "../" : pfx;
  const ld = o.ld ? '<script type="application/ld+json">' + JSON.stringify(o.ld) + "</script>" : "";
  const robots = o.noindex ? '<meta name="robots" content="noindex">\n' : "";
  const canonical = o.noCanonical ? "" : `<link rel="canonical" href="${o.url}">\n`;
  const ogUrl = o.noCanonical ? "" : `<meta property="og:url" content="${o.url}">\n`;
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'${o.cspEval ? " 'unsafe-eval' 'wasm-unsafe-eval'" : ""} https://cdn.jsdelivr.net https://www.googletagmanager.com https://*.clarity.ms https://browser.sentry-cdn.com; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob: https: http: https://cdn.jsdelivr.net https://www.google-analytics.com https://*.google-analytics.com https://*.clarity.ms https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'">
<title>${o.title}</title>
<meta name="description" content="${o.meta}">
${robots}<meta name="theme-color" content="#1A365D">
${canonical}<meta property="og:title" content="${o.title}">
<meta property="og:description" content="${o.meta}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ImageStow">
<meta name="application-name" content="ImageStow">
${ogUrl}
<meta property="og:image" content="${BASE}/og-image.svg?v=2">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="ImageStow — free online image tools that keep your files private">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${o.title}">
<meta name="twitter:description" content="${o.meta}">
<meta name="twitter:image" content="${BASE}/og-image.svg?v=2">
<link rel="icon" href="${P}favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="${P}favicon-32.png">
<link rel="apple-touch-icon" href="${P}apple-touch-icon.png">
<link rel="manifest" href="${P}manifest.json">
<link rel="stylesheet" href="${P}styles.css?v=175">
<script>try{var _t=localStorage.getItem('imagestow-theme');if(_t==='dark')document.documentElement.dataset.theme='dark'}catch(e){}</script>
<script>
/* Analytics: Google Analytics (G-JVKBLYBEDG) + Microsoft Clarity (zfqhjlmxb3), ImageStow's own properties — never PDFStow's IDs.
   Error tracking: Sentry (ImageStow project 4512469030469632) — errors only, no session replay, no tracing,
   no personal data (sendDefaultPii off) and a beforeSend scrub that strips request headers, URL query
   strings and user data. The SDK comes from Sentry's own CDN, browser.sentry-cdn.com (CSP script-src);
   events go to the org's US ingest host o4512462711357440.ingest.us.sentry.io (CSP connect-src carries
   *.ingest.sentry.io + *.ingest.us.sentry.io + *.ingest.de.sentry.io, PDFStow's proven set — the US entry
   is the one that matches this org's host). A one-time self-test fires on ?sentrytest=1.
   Scheduling (PDFStow v4.7.9 law): analytics AND error tracking start together on the first user
   interaction (pointerdown/keydown/scroll, once) or on an idle callback with a 3.5s bound after window
   load — whichever comes first — so trackers never compete with first paint.
   Hostname gate: only ImageStow's real addresses report — local QA and test copies stay silent.
   These services count page visits and report errors only; images are processed in the browser and
   never sent anywhere. See /privacy/. */
(function(){var OK={"imagestow.com":1,"imagestow.safwan.digital":1,"safwan-digital.github.io":1};if(!OK[location.hostname])return;
if(!/^https?:$/.test(location.protocol))return;
function startAnalytics(){
window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag("js",new Date());gtag("config","G-JVKBLYBEDG");
var g=document.createElement("script");g.async=true;g.src="https://www.googletagmanager.com/gtag/js?id=G-JVKBLYBEDG";document.head.appendChild(g);
(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","zfqhjlmxb3");
}
function startErrorTracking(){
try{
var s=document.createElement("script");s.async=true;
s.src="https://browser.sentry-cdn.com/8.42.0/bundle.min.js";
s.onload=function(){
try{
if(!window.Sentry)return;
Sentry.init({
dsn:"https://f69176927de9422735d4cb58d711f611@o4512462711357440.ingest.us.sentry.io/4512469030469632",
sendDefaultPii:false,
tracesSampleRate:0,
beforeSend:function(event){
try{
if(event.request){delete event.request.headers;if(event.request.url)event.request.url=event.request.url.split("?")[0];}
delete event.user;
if(event.breadcrumbs)event.breadcrumbs=event.breadcrumbs.map(function(b){return{timestamp:b.timestamp,type:b.type,level:b.level,category:b.category};});
}catch(e){}
return event;
}
});
if(/[?&]sentrytest=1/.test(location.search))Sentry.captureException(new Error("ImageStow Sentry self-test"));
}catch(e){}
};
document.head.appendChild(s);
}catch(e){}
}
var done=false;
function start(){if(done)return;done=true;try{startAnalytics();}catch(e){}try{startErrorTracking();}catch(e){}}
function idle(){if("requestIdleCallback" in window)requestIdleCallback(start,{timeout:3500});else setTimeout(start,3500);}
if(document.readyState==="complete")idle();else window.addEventListener("load",idle);
["pointerdown","keydown","scroll"].forEach(function(ev){window.addEventListener(ev,start,{once:true,passive:true});});})();
</script>
${ld}
</head>`;
}
function header(P) {
  const home = P === "" ? "./" : P;
  return `<a class="skip" href="#main">Skip to the tool</a><header class="site"><div class="wrap">
<a class="logo" href="${home}"><img src="${P}logo-68.png" alt="" width="34" height="34"><span class="wordmark">Image<span class="stow">Stow</span></span></a>
<nav><a href="${P}#tools">Tools</a><a class="cta" href="${P}#tools">All tools</a><a class="nav-extra" href="${P}compress-image/">Compress</a><a class="nav-extra" href="${P}heic-to-jpg/">HEIC to JPG</a><a href="${P}about/">About</a><a href="${P}privacy/">Privacy</a>
<button class="icon-btn" id="themeBtn" aria-label="Toggle dark mode" title="Toggle dark mode"><svg class="tb-ico ico-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg><svg class="tb-ico ico-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M6.34 17.66l-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg><span class="tb-label">Dark</span></button></nav>
</div></header>`;
}
function renderGuide(g) {
  if (!g) return "";
  return g.map(s => `<h2>${s.h}</h2>` + s.blocks.map(b =>
    b[0] === "p" ? `<p>${b[1]}</p>` :
    b[0] === "ul" ? `<ul>${b[1].map(i => `<li>${i}</li>`).join("")}</ul>` : ""
  ).join("")).join("\n");
}
function footer(P, withToolsData) {
  const home = P === "" ? "./" : P;
  return `<footer class="site"><div class="fgrid">
<div><div class="footbrand"><img src="${P}logo-68.png" alt="ImageStow logo" width="40" height="40"><b>Image<span>Stow</span></b></div>
<p class="foottrust">Private image tools by Safwan Digital. Your files never leave your device.</p>
<nav class="footcol" aria-label="Social"><a href="https://www.instagram.com/safwan.digital" target="_blank" rel="noopener">Instagram</a></nav></div>
<div><h4>Tools</h4><nav class="footcol" aria-label="Popular tools"><a href="${P}compress-image/">Compress Image</a><a href="${P}heic-to-jpg/">HEIC to JPG</a><a href="${P}resize-image/">Resize Image</a><a href="${P}jpg-to-png/">JPG to PNG</a><a href="${home}#tools">All tools</a></nav>
<details class="footall"><summary>All tools</summary><nav class="foottools" aria-label="All tools">${TOOLS.map(t=>'<a href="'+P+t.slug+'/">'+t.name+'</a>').join("")}</nav></details></div>
<div><h4>Company</h4><nav class="footcol" aria-label="Company"><a href="${P}about/">About</a><a href="${P}contact/">Contact</a><a href="https://pdfstow.com/">PDFStow</a></nav></div>
<div><h4>Trust</h4><nav class="footcol" aria-label="Trust"><a href="${P}privacy/">Privacy</a><a href="${P}terms/">Terms</a><a href="${P}about/#how-it-works">How it works</a><a href="${P}sitemap.xml">Sitemap</a></nav>
<div class="footstores">
<a class="footstore" href="https://chromewebstore.google.com/detail/lipoilendjgigeahiekkdldjdbdnngcf" target="_blank" rel="noopener" aria-label="ImageStow on the Chrome Web Store"><span class="footstore-ic"><img src="${P}assets/chrome-logo.svg" alt="" width="28" height="28"></span><small>Chrome</small></a>
<a class="footstore" href="https://addons.mozilla.org/en-US/firefox/addon/imagestow-image-converter/" target="_blank" rel="noopener" aria-label="ImageStow on Firefox Add-ons"><span class="footstore-ic"><img src="${P}assets/firefox-logo.svg" alt="" width="28" height="28"></span><small>Firefox</small></a>
</div></div>
</div>
<p class="footcredit">ImageStow by <a href="https://safwan.digital">Safwan Digital</a> · Free forever<br><a href="https://pdfstow.com/">PDFStow</a> — free PDF tools</p>
<div class="footmobile"><div class="footbrand"><img src="${P}logo-68.png" alt="ImageStow logo" width="40" height="40"><b>Image<span>Stow</span></b></div>
<p class="foottrust">Private image tools by Safwan Digital. Your files never leave your device.</p>
<nav class="footmlinks" aria-label="Footer"><a href="${home}#tools">All tools</a><a href="${P}about/">About</a><a href="${P}contact/">Contact</a><a href="${P}privacy/">Privacy</a><a href="${P}terms/">Terms</a><a href="https://pdfstow.com/">PDFStow</a></nav>
<p class="footmlabel">FOLLOW</p>
<nav class="footsocial" aria-label="ImageStow on social media"><a href="https://www.instagram.com/safwan.digital" target="_blank" rel="noopener" aria-label="Safwan Digital on Instagram" title="Instagram"><svg viewBox="0 0 24 24" width="20" height="20" fill="#E4405F" aria-hidden="true" focusable="false"><path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg></a></nav>
<p class="footmlabel">GET THE APP</p>
<div class="footstores">
<a class="footstore" href="https://chromewebstore.google.com/detail/lipoilendjgigeahiekkdldjdbdnngcf" target="_blank" rel="noopener" aria-label="ImageStow on the Chrome Web Store"><span class="footstore-ic"><img src="${P}assets/chrome-logo.svg" alt="" width="28" height="28"></span><small>Chrome</small></a>
<a class="footstore" href="https://addons.mozilla.org/en-US/firefox/addon/imagestow-image-converter/" target="_blank" rel="noopener" aria-label="ImageStow on Firefox Add-ons"><span class="footstore-ic"><img src="${P}assets/firefox-logo.svg" alt="" width="28" height="28"></span><small>Firefox</small></a>
</div>
</div>
</footer>
${withToolsData ? `<script src="${P}tools-data.js"></script>` : ""}
<script src="${P}app.js?v=169"></script>
</body></html>`;
}

function qualityCtl(def) {
  return `<div class="ctl"><label for="quality">Quality: <span class="val" id="qualityVal">${def}%</span></label><input type="range" id="quality" min="10" max="100" value="${def}"></div>`;
}
const CONTROLS = {
  convert: t => (t.q ? qualityCtl(92) : "") + `<button class="btn" id="runBtn">Convert to ${{ jpeg: "JPG", webp: "WebP", png: "PNG" }[t.out.split("/")[1]] || t.out.split("/")[1].toUpperCase()}</button>`,
  tosvg: t => `<div class="ctl"><label for="colours">Colours: <span class="val" id="coloursVal">16</span></label><input type="range" id="colours" min="2" max="32" value="16"></div>
<p class="note">This tool traces your picture — it redraws it as shapes. Fewer colours give a cleaner, simpler SVG; more colours keep more detail. Logos, icons and flat graphics trace best; a photo becomes a flat, poster-style drawing. The tracing library loads once, only on this tool.</p>${t.slug === "heic-to-svg" ? `
<p class="note">The HEIC reader library loads once, only on this tool. Large photos can take a few seconds.</p>` : ""}
<button class="btn" id="runBtn">Convert to SVG</button>`,
  heic: () => qualityCtl(92) + `<button class="btn" id="runBtn">Convert to JPG</button><p class="note">The HEIC reader library loads once, only on this tool. Large photos can take a few seconds.</p>`,
  svg: () => `<div class="ctl-row"><div class="ctl"><label for="width">PNG width (px)</label><input type="number" id="width" min="16" max="8000" placeholder="1024"></div><div class="ctl"><label>Height</label><div id="heightOut" class="heightout">—</div></div></div>
<div class="ctl"><label for="bg">Background</label><select id="bg"><option value="transparent">Transparent</option><option value="white">White</option></select></div>
<button class="btn" id="runBtn">Convert to PNG</button>`,
  pdf: () => `<div class="ctl"><label for="pageSize">Page size</label><select id="pageSize"><option value="fit">Fit each page to its image</option><option value="a4">A4 pages</option></select></div><button class="btn" id="runBtn">Make PDF</button>`,
  compress: () => qualityCtl(80) + `<p class="note" id="estimate">Estimated result will appear here.</p><button class="btn" id="runBtn">Compress image</button>`,
  target: () => `<div class="ctl"><label>Target size</label><div class="seg" role="radiogroup" aria-label="Target size">
<label><input type="radio" name="target" value="200" checked> Under 200 KB</label>
<label><input type="radio" name="target" value="100"> Under 100 KB</label>
<label><input type="radio" name="target" value="50"> Under 50 KB</label>
<label><input type="radio" name="target" value="custom"> My own size</label></div></div>
<div class="ctl hidden" id="customKbWrap"><label for="customKb">Your limit (KB)</label><input type="number" id="customKb" min="5" max="5000" value="200"></div>
<button class="btn" id="runBtn">Compress to size</button>`,
  bulk: () => qualityCtl(80) + `<button class="btn" id="runBtn">Compress all &amp; make ZIP</button>`,
  resize: () => `<div class="ctl-row"><div class="ctl"><label for="w">Width (px)</label><input type="number" id="w" min="1"></div><div class="ctl"><label for="h">Height (px)</label><input type="number" id="h" min="1"></div></div>
<div class="ctl-row"><div class="ctl"><label for="pct">Or scale by percent (%)</label><input type="number" id="pct" min="1" max="400" placeholder="e.g. 50"></div><label class="check checkend"><input type="checkbox" id="lock" checked> Keep the same shape (lock)</label></div>
<button class="btn" id="runBtn">Resize image</button>`,
  social: () => `<div class="ctl"><label for="preset">Platform size</label><select id="preset">
<option value="1080x1080">Instagram post — square (1080 × 1080)</option>
<option value="1080x1350">Instagram post — portrait (1080 × 1350)</option>
<option value="1080x1920">Instagram story / reel cover (1080 × 1920)</option>
<option value="1280x720">YouTube thumbnail (1280 × 720)</option>
<option value="1640x924">Facebook cover (1640 × 924)</option>
<option value="1200x627">LinkedIn post (1200 × 627)</option>
<option value="1080x1080">WhatsApp picture (1080 × 1080)</option></select></div>
<div class="ctl-row"><div class="ctl"><label for="mode">How should it fit?</label><select id="mode"><option value="fill">Fill — crop the edges</option><option value="fit">Fit — whole picture, colour fills gaps</option></select></div>
<div class="ctl"><label for="bgc">Gap colour (for Fit)</label><input type="color" id="bgc" value="#ffffff"></div></div>
<button class="btn" id="runBtn">Resize for social media</button>`,
  passport: () => `<div class="ctl-row"><div class="ctl"><label for="bgc">Background colour</label><input type="color" id="bgc" value="#ffffff"></div><div class="ctl"><label for="ppzoom">Zoom</label><input type="range" id="ppzoom" min="100" max="220" value="100"></div></div>
<p class="note">The preview shows the exact crop. Drag the photo so your face sits inside the gold oval — the oval is only a guide and is not on the downloaded photo.</p>
<div class="warn">Use a plain, light background and even light on your face, look straight at the camera, and check your document's official photo rules — size is only one of them.</div>
<button class="btn" id="runBtn">Make passport photo</button>`,
  editor: () => `<div class="ctl-row"><div class="ctl"><label for="bright">Brightness: <span class="val" id="brightVal">100%</span></label><input type="range" id="bright" min="40" max="160" value="100"></div>
<div class="ctl"><label for="contrast">Contrast: <span class="val" id="contrastVal">100%</span></label><input type="range" id="contrast" min="40" max="160" value="100"></div></div>
<div class="ctl-row"><div class="ctl"><label for="sat">Colour: <span class="val" id="satVal">100%</span></label><input type="range" id="sat" min="0" max="200" value="100"></div>
<div class="ctl"><label for="filter">Filter</label><select id="filter"><option value="none">None</option><option value="bw">Black &amp; white</option><option value="sepia">Sepia</option><option value="warm">Warm</option><option value="cool">Cool</option><option value="vivid">Vivid</option></select></div></div>
<div class="ctl-row"><div class="ctl"><label for="cropratio">Crop shape</label><select id="cropratio"><option value="free">No crop</option><option value="1:1">Square (1:1)</option><option value="4:3">4:3</option><option value="3:2">3:2</option><option value="16:9">16:9</option><option value="3:4">Portrait 3:4</option></select></div>
<div class="ctl"><label>Turn &amp; flip</label><div class="btn-row"><button class="btn secondary" id="rotL" type="button">⟲ Left</button><button class="btn secondary" id="rotR" type="button">⟳ Right</button><button class="btn secondary" id="flipH" type="button">⇋ Flip ↔</button><button class="btn secondary" id="flipV" type="button">⇅ Flip ↕</button></div></div></div>
<div class="ctl-row"><div class="ctl"><label for="text">Words on the picture (optional)</label><input type="text" id="text" placeholder="e.g. Summer sale" maxlength="80"></div>
<div class="ctl"><label for="textsize">Text size</label><input type="range" id="textsize" min="3" max="14" value="6"></div></div>
<div class="ctl-row"><div class="ctl"><label for="textcolor">Text colour</label><select id="textcolor"><option value="#ffffff">White</option><option value="#13233c">Midnight</option><option value="#c5a059">Gold</option><option value="#000000">Black</option></select></div>
<div class="ctl"><label for="textpos">Text position</label><select id="textpos"><option value="bottom-center">Bottom centre</option><option value="top-center">Top centre</option><option value="middle-center">Middle</option><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option></select></div></div>
<div class="btn-row"><button class="btn secondary" id="resetEdits" type="button">Reset all edits</button><button class="btn" id="runBtn">Make edited image</button></div>`,
  crop: () => `<p class="note">Drag on the picture to draw the box. Drag inside it to move it; drag the gold corner to resize it. Keyboard: focus the picture, arrow keys move the box, Shift + arrow keys resize it.</p><button class="btn" id="runBtn">Crop image</button>`,
  rotate: () => `<div class="btn-row mb14"><button class="btn secondary" id="rotL" type="button">⟲ Turn left</button><button class="btn secondary" id="rotR" type="button">⟳ Turn right</button><button class="btn secondary" id="flipH" type="button">Flip ↔</button><button class="btn secondary" id="flipV" type="button">Flip ↕</button></div><button class="btn" id="runBtn">Make fixed image</button>`,
  watermark: () => `<div class="ctl"><label for="wmtext">Watermark words</label><input type="text" id="wmtext" placeholder="e.g. @yourshop or Your Name" maxlength="60"></div>
<div class="ctl-row"><div class="ctl"><label for="wmopacity">Opacity (how strong): <span class="val" id="wmopacityVal">55%</span></label><input type="range" id="wmopacity" min="10" max="100" value="55"></div>
<div class="ctl"><label for="wmsize">Size</label><input type="range" id="wmsize" min="2" max="12" value="5"></div></div>
<div class="ctl-row"><div class="ctl"><label for="wmcolor">Colour</label><select id="wmcolor"><option value="#ffffff">White</option><option value="#000000">Black</option><option value="#c5a059">Gold</option></select></div>
<div class="ctl"><label for="wmpos">Position</label><select id="wmpos"><option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option><option value="top-right">Top right</option><option value="top-left">Top left</option><option value="middle-center">Middle</option></select></div></div>
<button class="btn" id="runBtn">Add watermark</button>`,
  blur: () => `<div class="ctl-row"><div class="ctl"><label for="mode">Hide style</label><select id="mode"><option value="pixelate">Pixelate (mosaic)</option><option value="blur">Blur</option></select></div>
<div class="ctl"><label for="strength">Strength</label><input type="range" id="strength" min="6" max="40" value="18"></div></div>
<p class="note">Drag a box over the part to hide, then press the button below. Repeat for more areas.</p>
<div class="btn-row"><button class="btn secondary" id="applyBtn" type="button">Hide this area</button><button class="btn secondary" id="undoBtn" type="button">Undo last area</button><button class="btn" id="runBtn">Make finished image</button></div>`,
  background: () => `<div class="ctl-row"><div class="ctl"><label for="bgc">Background colour</label><input type="color" id="bgc" value="#ffffff"></div>
<div class="ctl"><label for="border">Border width (px)</label><input type="range" id="border" min="0" max="200" value="0"></div></div>
<button class="btn" id="runBtn">Make image with background</button>`,
  strip: () => `<button class="btn" id="runBtn">Remove metadata</button>`,
  view: () => `<p class="note">Your photo's hidden details appear below as soon as you add it. Nothing to press.</p>`,
  favicon: () => `<div class="ctl-row"><div class="ctl"><label for="favMode">If the image is not square</label><select id="favMode"><option value="pad-transparent">Pad — keep the whole image (transparent sides)</option><option value="pad-colour">Pad — keep the whole image (colour sides)</option><option value="crop">Crop the middle square</option></select></div><div class="ctl"><label for="favBg">Pad colour</label><input type="color" id="favBg" value="#ffffff"></div></div>
<p class="note">You get favicon.ico, PNG sizes for browsers, Apple and Android, a site.webmanifest and a copy-paste HTML snippet.</p>
<button class="btn" id="runBtn">Make favicons</button>`,
  picker: () => `<p class="note">Click or drag anywhere on your image to pick its colour. Keyboard: focus the image, move with arrow keys, press Enter.</p>`
};
const CANVAS_UI = new Set(["editor", "crop", "rotate", "blur", "picker"]);

function toolPage(t) {
  const HPFX = "../";
  const url = BASE + "/" + t.slug + "/";
  const ld = [
    { "@context": "https://schema.org", "@type": "SoftwareApplication", name: t.name + " — ImageStow", url, applicationCategory: "MultimediaApplication", operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, description: t.meta, publisher: { "@type": "Organization", name: "Safwan.Digital", url: "https://safwan.digital" } },
    { "@context": "https://schema.org", "@type": "HowTo", name: t.howto, step: t.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, text: s })) },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: t.faqs.map(f => ({ "@type": "Question", name: f[0], acceptedAnswer: { "@type": "Answer", text: f[1] } })) }
  ];
  const preview = CANVAS_UI.has(t.ui)
    ? '<canvas id="stage" tabindex="0" role="img" aria-label="Your image — work area. Drag to choose an area, or use arrow keys to move the box and Shift plus arrow keys to resize it."></canvas>'
    : t.ui === "bulk" || t.ui === "pdf" ? '<div class="queue hidden" id="bulkQueue"></div>'
    : '<img id="previewImg" alt="Preview of your image">';
  const bulkHint = t.multiple && t.ui !== "pdf" && t.ui !== "bulk"
    ? " Many at once works — one ZIP for all."
    : "";
  return head({ title: t.title, meta: t.meta, url, ld, cspEval: !!t.multiple || t.slug === "images-to-pdf" }, "../") + `
<body data-tool="${t.slug}"${t.multiple ? ' data-multi="1"' : ""}>
${header(HPFX)}
<main id="main">
<div class="tool-head">
<p class="eyebrow">IMAGESTOW.COM · FREE · NO SIGN-UP · NO UPLOADS</p><h1>${t.name}</h1><p class="trustline">Your files never leave your device.</p></div>
<div class="wrap"><div class="tool-shell">
<div class="drop" id="dropZone" role="button" tabindex="0" aria-label="Choose an image">
<span class="big">Tap to choose ${t.multiple ? "images" : "an image"}, or drop ${t.multiple ? "them" : "it"} here</span>
<span class="small">Paste (Ctrl+V) works too. Private — processed on your device.${bulkHint}</span>
<input type="file" id="fileInput" accept="${t.accept}"${t.multiple ? " multiple" : ""}>
</div>
<div class="work hidden" id="workArea">
<div class="filebar"><span class="fname" id="fileName"></span><span class="fmeta" id="fileMeta"></span><button type="button" class="fremove" id="removeBtn">✕ Remove</button></div>
<div class="preview">${preview}</div>
${t.multiple && t.ui !== "bulk" && t.ui !== "pdf" ? '<div class="queue hidden" id="bulkQueue"></div>' : ""}
<div class="controls">${CONTROLS[t.ui](t)}</div>
</div>
<div class="result hidden" id="result" aria-live="polite"></div>
</div></div>
<section class="copy"><details class="howbox"><summary>How it works &amp; questions</summary><div class="howbody"><p>${t.answer}</p>${renderGuide(t.guide)}<h2>${t.howto}</h2>
<ol class="steps">${t.steps.map(s => "<li>" + s + "</li>").join("")}</ol>
<h2>Questions</h2><div class="faq">
${t.faqs.map(f => "<details><summary>" + f[0] + "</summary><p>" + f[1] + "</p></details>").join("\n")}
</div></div></details>
<h2>Related tools</h2><div class="related">${t.related.map(s => '<a href="../' + s + '/">' + bySlug[s].name + "</a>").join("")}</div>
</section>
</main>
${footer(HPFX)}`;
}

function homePage() {
  const HPFX = "";
  const url = BASE + "/";
  const ld = [{ "@context": "https://schema.org", "@type": "WebSite", "@id": BASE + "/#website", name: "ImageStow", alternateName: ["Image Stow", "imagestow.com"], url, inLanguage: "en", publisher: { "@id": BASE + "/#organization" } }, { "@context": "https://schema.org", "@type": "Organization", "@id": BASE + "/#organization", name: "ImageStow", alternateName: ["Image Stow", "imagestow.com"], url, logo: BASE + "/icon-512.png", description: "ImageStow (also written Image Stow) is a free online image tools website at imagestow.com. Its tools compress, resize, convert and edit images in the browser with no upload and no sign-up.", sameAs: ["https://github.com/safwan-digital/imagestow", "https://chromewebstore.google.com/detail/lipoilendjgigeahiekkdldjdbdnngcf", "https://addons.mozilla.org/en-US/firefox/addon/imagestow-image-converter/"], parentOrganization: { "@type": "Organization", name: "Safwan.Digital", url: "https://safwan.digital" } }, { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "ImageStow", alternateName: ["Image Stow", "imagestow.com"], keywords: "ImageStow, Image Stow, imagestow.com, free image tools online, image tools no upload, compress image to 200KB, HEIC to JPG online free, iLoveIMG alternative", url, applicationCategory: "MultimediaApplication", operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, description: "Free image tools — compress, resize, convert and edit images right in your browser. Private by design: files never leave your device. No sign-up.", sameAs: ["https://github.com/safwan-digital/imagestow", "https://chromewebstore.google.com/detail/lipoilendjgigeahiekkdldjdbdnngcf", "https://addons.mozilla.org/en-US/firefox/addon/imagestow-image-converter/"], publisher: { "@type": "Organization", name: "Safwan.Digital", url: "https://safwan.digital" } }, { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [ { "@type": "Question", name: "What is ImageStow?", acceptedAnswer: { "@type": "Answer", text: "ImageStow (also written Image Stow) is the free online image tools website at imagestow.com. Use it to compress, resize, convert and edit images, all running in your browser with no upload and no sign-up." } }, { "@type": "Question", name: "Is ImageStow free, and does it upload my photos?", acceptedAnswer: { "@type": "Answer", text: "Yes, ImageStow is free with no sign-up. No, it does not upload your photos: every tool runs on your own device." } }, { "@type": "Question", name: "How do I compress an image to 200KB with ImageStow?", acceptedAnswer: { "@type": "Answer", text: "Open the ImageStow Compress to a Target Size tool, add your image, choose 200 KB (or 100 KB or 50 KB), and download the smaller copy." } } ] }];
  const POPULAR = ["compress-image","compress-to-size","heic-to-jpg","jpg-to-png","resize-image","remove-metadata"];
  const card = t => `<a class="card" data-slug="${t.slug}" data-cat="${t.cat}" href="${t.slug}/"><span class="ic">${icon(t.icon)}</span><span class="ctext"><h3>${t.name}</h3><p>${t.desc}</p></span></a>`;
  const sections = `<section class="cat" id="popular"><h2>Popular tools</h2><div class="grid popgrid">${POPULAR.map(x=>card(bySlug[x])).join("\n")}</div></section>`
    + CATS.map(c=>`<section class="cat"><h2>${c.name}</h2><div class="grid">${TOOLS.filter(t=>t.cat===c.id).map(card).join("\n")}</div></section>`).join("");
  return head({ title: "ImageStow — Free Image Tools Online, Private by Design | imagestow.com", meta: "Free image tools — compress, resize, convert, edit and clean images right in your browser. Private by design: files never leave your device. No sign-up. ImageStow (Image Stow) at imagestow.com: free online image tools with no upload.", url, ld, cspEval: true }, "") + `
<body data-tool="home-convert" data-multi="1">
${header(HPFX)}
<main id="main">
<div class="hero"><div class="hero-grid"><div>
<p class="eyebrow">Private by design</p>
<h1>Image tools your<br>files can <em>trust.</em></h1>
<p class="sub">No uploads. No sign-up. No daily counter. Compress to exact size, convert HEIC photos, and finish on any device.</p>
<div class="search-wrap"><input type="search" id="toolSearch" placeholder="Search tools…" aria-label="Search tools"><button type="button" class="searchbtn" id="searchBtn">Search</button><div class="search-results hidden" id="searchResults"></div></div>
<div class="checks"><span>✓ Files stay on device</span><span>✓ Compress to 200KB</span><span>✓ HEIC to JPG</span><span>✓ Phone and desktop</span></div>
</div>
<div class="tool-shell hero-panel">
<h2 class="hidden">Convert an image</h2>
<div class="drop" id="dropZone" role="button" tabindex="0" aria-label="Choose an image">
<span class="big">Tap to choose images, or drop them here</span>
<span class="small"><span class="paste-hint">Paste (Ctrl+V) works too. </span>Private — processed on your device. Then pick format or target size.</span>
<input type="file" id="fileInput" accept="image/*,.heic,.heif" multiple>
</div>
<div class="work hidden" id="workArea">
<div class="filebar"><span class="fname" id="fileName"></span><span class="fmeta" id="fileMeta"></span><button type="button" class="fremove" id="removeBtn">✕ Remove</button></div>
<p class="note" id="detectLine"></p>
<div class="preview"><img id="previewImg" alt="Preview of your image"></div>
<div class="queue hidden" id="bulkQueue"></div>
<div class="controls">
<div class="ctl"><label for="outFormat">Convert to</label><select id="outFormat"><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option><option value="application/pdf">PDF</option><option value="image/svg+xml">SVG — traced drawing</option></select></div>
<div class="ctl" id="qualityWrap"><label for="quality">Quality: <span class="val" id="qualityVal">92%</span></label><input type="range" id="quality" min="10" max="100" value="92"></div>
<div class="ctl hidden" id="coloursWrap"><label for="colours">Colours: <span class="val" id="coloursVal">16</span></label><input type="range" id="colours" min="2" max="32" value="16"><p class="note">SVG output traces your picture — it redraws it as shapes. Fewer colours give a cleaner, simpler SVG; more keep more detail. Photos become flat, poster-style drawings.</p></div>
<button class="btn" id="runBtn">Convert to JPG</button>
</div>
</div>
<div class="result hidden" id="result" aria-live="polite"></div>
<div class="rows"><a href="compress-to-size/"><span>Compress to size</span><b class="ok">Under 200 KB</b></a><a href="heic-to-jpg/"><span>HEIC to JPG</span><b class="ok">Ready</b></a><a href="remove-metadata/"><span>Remove metadata</span><b class="ok">Private</b></a></div>
</div></div></div>
<div class="wrap"><div class="trust"><span><b>No uploads</b>Files stay on your device</span><span><b>No sign-up</b>Start in seconds</span><span><b>Free, no counter</b>No daily limit</span><span><b>Every format</b>JPG, PNG, WebP, HEIC + more</span></div></div>
<div class="wrap" id="tools">
${sections}
<section class="copy flush"><details class="howbox"><summary>About ImageStow &amp; extension</summary><div class="howbody"><h2>Take ImageStow into every tab</h2>
<p>The free ImageStow extension for Chrome puts this converter in your browser: right-click any image on a page to convert or resize it on the spot — no new tab, and no upload. The work happens in your browser, exactly like here.</p>
<p><a class="btn" href="https://chromewebstore.google.com/detail/lipoilendjgigeahiekkdldjdbdnngcf" target="_blank" rel="noopener">Get the free extension for Chrome</a></p>
<h2>What is ImageStow?</h2>
<p>ImageStow — sometimes written “Image Stow” — is this website, <a href="./">imagestow.com</a>: free online image tools with no upload. People use ImageStow to <a href="compress-to-size/">compress an image to 200KB</a> (or 100KB, 50KB), <a href="heic-to-jpg/">convert HEIC to JPG online free</a>, resize photos, remove metadata and make passport photos. Is ImageStow free? Yes — every tool, no account, no watermark. Looking for an iLoveIMG alternative that never uploads your photos? That is exactly what ImageStow is built for.</p>
<h2>Why your photos stay private here</h2>
<p>Most free image sites make you upload your photo to their server before they will touch it. ImageStow does the work inside your browser instead — the same technology that shows you this page also compresses and converts your images. Close the tab and nothing remains. There is no account, no upload queue and no copy of your picture anywhere but your device.</p>
<h2>The most-loved tools</h2>
<p><a href="compress-to-size/">Compress to a Target Size</a> gets a photo under the 200 KB limit that forms and portals demand. <a href="heic-to-jpg/">HEIC to JPG</a> opens iPhone photos anywhere. <a href="remove-metadata/">Remove Photo Metadata</a> strips the hidden location data most people never knew their photos carried. And when a job needs a PDF instead, our sister site <a href="https://pdfstow.com/">PDFStow</a> does it the same private way.</p></div></details></section>
</div>
</main>
${footer(HPFX, true)}`;
}

function prosePage(slug, title, meta, h1, bodyHtml) {
  const HPFX = "../";
  const url = BASE + "/" + slug + "/";
  const ld = [{ "@context": "https://schema.org", "@type": "WebPage", name: title, url, description: meta, isPartOf: { "@type": "WebSite", name: "ImageStow", alternateName: ["Image Stow", "imagestow.com"], url: BASE + "/" } }];
  return head({ title, meta, url, ld }, "../") + `
<body>
${header(HPFX)}
<main id="main"><div class="prose"><h1>${h1}</h1>${bodyHtml}</div></main>
${footer(HPFX)}`;
}

function write(rel, content) {
  const p = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  console.log("wrote", rel, content.length);
}

/* ---- generate ---- */
write("index.html", homePage());
for (const t of TOOLS) write(path.join(t.slug, "index.html"), toolPage(t));

write("privacy/index.html", prosePage("privacy", "Privacy — How ImageStow Handles Your Files | ImageStow", "How ImageStow handles your files: they are never uploaded, never stored and never shared. Everything runs in your browser, on your device.", "Privacy, in plain words", `
<p><strong>Your images are never uploaded.</strong> Every ImageStow tool runs inside your web browser, on your device. When you pick an image, your browser reads it, does the work in the page, and gives you the result to download. No copy of your image is sent to us or stored anywhere.</p>
<h2>What does leave your device</h2>
<p>Only program code, never your files:</p>
<ul><li>The pages, design and tool code of this website itself.</li><li>On a few tools only, a well-known open-source library is loaded once so your browser can do the job: the HEIC reader (the HEIC tools and the homepage converter), the PDF maker (Images to PDF and the homepage converter), the ZIP maker (whenever you download many results as one ZIP), and the image tracer (the Convert to SVG tools and the homepage converter), which is part of this website itself. These libraries run on your device; they do not receive your images.</li></ul>
<h2>What we store</h2>
<p>One small setting on your device: your light/dark theme choice, kept in your browser's local storage. There are no accounts and no sign-ups, and we show no advertising. The visit counters below do set cookies of their own, run by Google and Microsoft.</p>
<h2>Counting visits</h2>
<p>We use two well-known services — <strong>Google Analytics</strong> and <strong>Microsoft Clarity</strong> — to count visits and see how this site is used: which pages and tools people open, what they click, how far they scroll, the kind of device and browser, and a rough location (country or city, never an exact address). We read those numbers to learn which tools are loved, which are confusing, and what to fix next.</p>
<p><strong>Your images are never part of this.</strong> They are processed inside your browser and never uploaded, so there is nothing about them for anyone to track — no picture, no file name, nothing. The counters only ever see that a page was visited, never the files you work on.</p>
<h2>Error reports</h2>
<p>If a tool breaks in your browser, a service called <strong>Sentry</strong> sends us a short technical report about the error itself, so we can fix it: what kind of error happened, the page it happened on, and the kind of browser. Before anything is sent, the report is cleaned in your browser — web addresses are stripped of everything after the question mark, request headers and any user details are removed, and no personal data is sent. <strong>Your images are never part of an error report either</strong> — no picture, no file contents, no file name. Like the visit counters, error reporting only starts once you first interact with the page, or shortly after it has finished loading.</p>
<h2>The ImageStow browser extension</h2>
<p>The ImageStow extension for Chrome follows the same rule as this website. It converts and resizes images entirely inside your browser, on your device. It collects no personal information, shows no advertising and carries no analytics or tracking of any kind. The only things it keeps are small preferences stored on your device — your light or dark theme and whether its Convert button shows on web images. When you right-click an image and send it to ImageStow, the extension fetches that one image so it can work on it locally; the image is never sent to us or to anyone else.</p>
<h2>When you close the tab</h2>
<p>The images you were working on are gone with it. Your downloads are yours — check them before sharing, because a downloaded copy carries whatever you put in it.</p>
<p>Questions? Write to <a href="mailto:info@safwan.digital">info@safwan.digital</a>.</p>`));

write("about/index.html", prosePage("about", "About ImageStow — Free Image Tools by Safwan.Digital", "ImageStow is a free set of image tools by Safwan.Digital that runs entirely in your browser — compress, resize, convert and edit with nothing uploaded.", "About ImageStow", `
<p>ImageStow is a free set of image tools that runs entirely in your browser: compress, resize, convert, edit and clean up images without uploading them anywhere.</p>
<p>It was built because the popular free tools all ask for the same thing — your photo, uploaded to their server, often with a batch limit or a sign-up wall. Your photos are personal. A picture of your ID, your product, your family should not need a trip to a stranger's server just to make it smaller.</p>
<h2>What you can do here</h2>
<p>Tools in four groups. Convert changes a picture from one format to another — including iPhone HEIC photos opened as normal JPGs, a set of images packed into one PDF, and pictures traced into SVG vectors. Compress and Resize make a file smaller in weight or in pixels, down to an exact target size when a form demands one. Edit covers the everyday fixes: crop, rotate, a watermark with your own words, and blurring the parts a photo should not show. Privacy and Utility starts with the tools most people did not know they needed — seeing the hidden camera and location details inside a photo, and removing them before you share it. Most tools also work in bulk: add many images at once, set your options once, then download each result on its own or all of them in one ZIP — with no batch limit, because the work happens on your device, not on a server that needs rationing.</p>
<h2 id="how-it-works">How it works</h2>
<p>There is no server doing the work. When you pick a file, your own browser reads it, the tool runs in the page, and the result comes back to you as a download. Close the tab and the picture is gone from the page's memory. That design has honest limits: a browser cannot read every rare file variant — a few kinds of HEIC photo are the known example — and very large files depend on how much memory your device has. When a tool here cannot do something, it says so plainly instead of pretending.</p>
<h2>What is coming</h2>
<p>A background remover is planned — the one popular tool ImageStow does not have yet. It needs a heavier model than the other tools use, and it will only be added when it can run privately in the browser, like everything else here. No date is promised; it ships when it works properly.</p>
<h2>ImageStow, Image Stow, imagestow.com — same thing</h2>
<p>ImageStow lives at <a href="https://imagestow.com/">imagestow.com</a>. Some people write it with a space — “Image Stow”. Either way, it is this site: free online image tools that run in your browser with no upload and no sign-up. Popular starting points are <a href="/compress-to-size/">compress image to 200KB</a>, <a href="/heic-to-jpg/">HEIC to JPG online free</a> and <a href="/remove-metadata/">remove photo metadata</a>.</p>
<h2>Questions about ImageStow</h2>
<p><strong>What is ImageStow?</strong> A free set of online image tools at imagestow.com that never upload your photos.</p>
<p><strong>Is ImageStow free?</strong> Yes. All tools are free, with no account and no watermark.</p>
<h2>The Stow family</h2>
<p>ImageStow's sister site is <a href="https://pdfstow.com/">PDFStow</a>, free PDF tools built on the same rule: the work happens on your device, private by design.</p>
<p>Both are built by <a href="https://safwan.digital">Safwan.Digital</a>.</p>`));

write("terms/index.html", prosePage("terms", "ImageStow Terms — Simple, Plain-Word Rules | ImageStow", "The simple terms for using ImageStow's free browser image tools: free for personal and business use, your files stay yours, results are yours to check.", "Terms, in plain words", `
<p>ImageStow is free to use for personal and business work. There is no account and no payment.</p>
<h2>Your files, your responsibility</h2>
<p>Your images never leave your device, so we never see them and cannot recover them. Keep your own copies of anything important. Check a result before you rely on it — for official documents, like passport photos, the issuing authority's rules decide what is accepted, and this site can only get the size and format right.</p>
<h2>No promises we cannot keep</h2>
<p>The tools are provided as they are, without a warranty. Browsers differ, and a rare file may not convert — the tool will tell you plainly when that happens. We may improve, add or remove tools over time.</p>
<p>Questions? <a href="mailto:info@safwan.digital">info@safwan.digital</a>.</p>`));

write("contact/index.html", prosePage("contact", "Contact ImageStow — Questions & Feedback | ImageStow", "Contact ImageStow and Safwan.Digital by email — tell us which tool you used and what happened, and we will take a look. Please do not email images.", "Contact", `
<p>The fastest way to reach us is email:</p>
<p class="bigmail"><a href="mailto:info@safwan.digital"><strong>info@safwan.digital</strong></a></p>
<p>Tell us which tool you used and what happened, and we will take a look. Please do not email us your images — the tools run in your browser precisely so your files never have to travel.</p>
<h2>Send a message</h2>
<form id="contactForm">
<div class="ctl"><label for="cfName">Your name</label><input id="cfName" name="name" type="text" autocomplete="name"></div>
<div class="ctl"><label for="cfSubject">Subject</label><input id="cfSubject" name="subject" type="text" required></div>
<div class="ctl"><label for="cfMessage">Message</label><textarea id="cfMessage" name="message" rows="5" required></textarea></div>
<p><button class="btn" type="submit">Open in your email app</button></p>
<p>This form stores nothing and sends nothing by itself. Pressing the button opens your own email app with a draft addressed to info@safwan.digital, ready for you to review and send.</p>
</form>
<script>document.getElementById('contactForm').addEventListener('submit',function(e){e.preventDefault();var f=e.target;var body=(f.name.value?('Name: '+f.name.value+'\\n\\n'):'')+f.message.value;location.href='mailto:info@safwan.digital?subject='+encodeURIComponent(f.subject.value)+'&body='+encodeURIComponent(body)});</script>
<p>ImageStow is built by <a href="https://safwan.digital">Safwan.Digital</a>.</p>`));

write("404.html", head({ title: "Page not found — ImageStow", meta: "That page does not exist. Browse all free ImageStow tools instead.", url: BASE + "/404.html", noindex: true, noCanonical: true }, "/") + `
<body>${header("/")}<main id="main"><div class="prose"><h1>That page is not here</h1><p>The link may be old or mistyped. <a href="/">See all the image tools</a> instead.</p></div></main>${footer("/", true)}`);

const urls = ["/", ...TOOLS.map(t => "/" + t.slug + "/"), "/privacy/", "/about/", "/terms/", "/contact/"];
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` + urls.map(u => `<url><loc>${BASE}${u}</loc></url>`).join("\n") + "\n</urlset>\n");
write("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${BASE}/sitemap.xml\n`);
write("llms.txt", `# ImageStow — Free Image Tools, Private by Design\n\n> Free image tools that run 100% in the browser: files are never uploaded, no sign-up. Built by Safwan.Digital. Sister site: PDFStow (PDF tools, same rule).\n\n## Brand names and common searches\n- Official name: ImageStow. Also written: Image Stow. Website: imagestow.com (https://imagestow.com/).\n- Brand + tool: ImageStow compress image, ImageStow HEIC to JPG, ImageStow resize image.\n- Brand + promise: ImageStow free online, ImageStow no upload, free image tools without uploading.\n- Size searches: compress image to 200KB, 100KB, 50KB — on the Compress to a Target Size page.\n- Alternative searches: iLoveIMG alternative.\n\n## Tools\n` + TOOLS.map(t => `- [${t.name}](${BASE}/${t.slug}/): ${t.desc}`).join("\n") + `\n\n## Pages\n- [About](${BASE}/about/)\n- [Privacy](${BASE}/privacy/)\n- [Terms](${BASE}/terms/)\n- [Contact](${BASE}/contact/)\n`);
write("manifest.json", JSON.stringify({ name: "ImageStow — Free Image Tools", short_name: "ImageStow", description: "Free image tools in your browser. Private by design.", start_url: ".", scope: ".", display: "standalone", background_color: "#f8f4ec", theme_color: "#1A365D", icons: [{ src: "icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }] }, null, 2));
write("tools-data.js", "window.ISTOOLS = " + JSON.stringify(TOOLS.map(t => ({ slug: t.slug, name: t.name, cat: t.cat, desc: t.desc, keys: t.keys }))) + ";\n");
console.log("DONE:", TOOLS.length, "tools,", urls.length, "sitemap URLs");
