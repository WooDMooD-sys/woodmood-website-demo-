// Builds the password-protected demo of the NEW WooDMooD site (the ".dc.html" pages) into docs/.
//
//   node build-nouveau-site.mjs      (or double-click publier.cmd, which also pushes to GitHub)
//
// Source: the new site's pages, by default <home folder>\Downloads\woodmood-site\source
// (override with the NOUVEAU_SITE environment variable). Kept on the laptop only: never sent to GitHub.
// Password: mot-de-passe.txt (same as build.mjs, same salt/iterations/storage key, so visitors who
// already typed the password are not asked again).
//
// How it works:
// - Every page is encrypted (AES-256-GCM, PBKDF2 key) and replaced by the same password screen as build.mjs.
// - The shared parts that pages load while they run (Header, Footer, Accordeon…) are encrypted too, as small
//   JSON files; a few lines added to each decrypted page decrypt them on the fly.
// - Draft pages (with a "Brouillon à relire" banner) and internal files (name starting with "_") are left
//   out; links to a left-out article go to the Blog page instead, and the build stops if any other draft
//   sign is left in a published page.
// - Only the images/videos that a page uses are published (not encrypted, like build.mjs).
import fs from "node:fs";
import path from "node:path";
import { webcrypto as crypto } from "node:crypto";
import { fileURLToPath } from "node:url";
import os from "node:os";

const ITERATIONS = 600000;
const SALT = "d29vZG1vb2QtZGVtby1zaXRlLXNhbHQtdjE="; // same as build.mjs
const STORE = "woodmood-demo-key";                     // same as build.mjs
const HOME = "Accueil.dc.html";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.NOUVEAU_SITE || path.join(os.homedir(), "Downloads", "woodmood-site", "source");
const OUT = path.join(here, "docs");
const PASSWORD_FILE = path.join(here, "mot-de-passe.txt");

if (!fs.existsSync(path.join(SRC, HOME))) { console.error("Site introuvable : " + SRC); process.exit(1); }
const password = (process.env.DEMO_PASSWORD || (fs.existsSync(PASSWORD_FILE) ? fs.readFileSync(PASSWORD_FILE, "utf8") : "")).replace(/^\uFEFF/, "").trim();
if (!password) { console.error("Aucun mot de passe (mot-de-passe.txt) : rien n'a été construit."); process.exit(1); }

function list(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? list(full, base) : [path.relative(base, full).split(path.sep).join("/")];
  });
}
const all = list(SRC).filter((r) => !path.basename(r).startsWith("_"));
const dcFiles = all.filter((r) => r.endsWith(".dc.html") && !r.includes("/"));
const read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");

// ── 1. Which files are pages, which are parts, which are drafts ──
const imported = new Set();
for (const f of dcFiles) for (const [, n] of read(f).matchAll(/<dc-import name="([^"]+)"/g)) imported.add(n + ".dc.html");
const DRAFT_BANNER = /Brouillon à relire/;
const drafts = dcFiles.filter((f) => DRAFT_BANNER.test(read(f)));
const published = dcFiles.filter((f) => !drafts.includes(f));
const parts = published.filter((f) => imported.has(f));
const pages = published.filter((f) => !imported.has(f));

function clean(rel, html) {
  for (const d of drafts) {
    html = html.replace(new RegExp(`[ \\t]*<li[^>]*><a href="${d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^"]*"[^>]*>[\\s\\S]*?</a></li>\\r?\\n?`, "g"), ""); // sitemap entries
    html = html.split(d).join("Blog.dc.html");                                                                                       // any other link
  }
  return html.replace(/<!--[\s\S]*?-->/g, "");
}
const SIGNS = [/brouillon/i, /à compléter/i, /à fournir/i, /à reprendre/i, /lorem ipsum/i, /\[(TODO|XXX)\b/];
const problems = [];
const texts = new Map();
for (const f of published) {
  const html = clean(f, read(f));
  for (const re of SIGNS) { const m = html.match(re); if (m) problems.push(`${f} : « ${html.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\s+/g, " ").trim()} »`); }
  for (const [, link] of html.matchAll(/href="([^"#?:]+\.dc\.html)/g)) if (!published.includes(decodeURIComponent(link))) problems.push(`${f} : lien vers une page absente : ${link}`);
  texts.set(f, html);
}
if (problems.length) { console.error("Brouillons encore présents — rien n'a été construit :\n- " + problems.join("\n- ")); process.exit(1); }

// ── 2. Encryption ──
const b64 = (u8) => Buffer.from(u8).toString("base64");
const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: Buffer.from(SALT, "base64"), iterations: ITERATIONS, hash: "SHA-256" }, base, 256));
const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
async function encrypt(text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

// Added at the top of each decrypted page: decrypts the parts (Header, Footer…) when the page loads them,
// and answers the page's request for its own source with the decrypted page.
const SHIM = `<script>(function () {
  var K = window.__wmKey, P = window.__wmPage, of = window.fetch;
  function bytes(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  window.fetch = function (u, o) {
    var url = typeof u === "string" ? u : (u && u.url) || "";
    var abs; try { abs = new URL(url, location.href); } catch (e) { return of.apply(this, arguments); }
    if (P && abs.origin === location.origin && abs.pathname === location.pathname) return Promise.resolve(new Response(P, { status: 200, headers: { "Content-Type": "text/html" } }));
    return of.apply(this, arguments).then(function (r) {
      if (!r.ok || !/\\.dc\\.html$/.test(abs.pathname)) return r;
      return r.clone().text().then(function (t) {
        if (t.slice(0, 10) !== '{"wmEnc":1') return r;
        var d = JSON.parse(t);
        return crypto.subtle.importKey("raw", bytes(K), "AES-GCM", false, ["decrypt"])
          .then(function (k) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(d.iv) }, k, bytes(d.ct)); })
          .then(function (b) { return new Response(new TextDecoder().decode(b), { status: 200, headers: { "Content-Type": "text/html" } }); });
      });
    });
  };
})();</script>`;
const withShim = (html) => html.replace(/<head>/i, () => "<head>\n" + SHIM); // function: no "$" replacement codes

function lockedPage({ iv, ct }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>WooDMooD – démo</title>
<style>
  html,body{margin:0;height:100%;background:#111;color:#eee;font-family:Montserrat,Arial,sans-serif}
  body{display:flex;align-items:center;justify-content:center}
  form{width:min(320px,86vw);text-align:center}
  img{width:60px;margin-bottom:10px;filter:invert(1)}
  .brand{font:400 26px/1 Impact,Haettenschweiler,'Arial Narrow Bold',sans-serif;letter-spacing:.02em;margin-bottom:18px}
  p{font-size:14px;color:#bbb;margin:0 0 18px}
  input,button{box-sizing:border-box;width:100%;padding:12px 14px;border-radius:6px;font-size:15px}
  input{border:1px solid #444;background:#1c1c1c;color:#fff;margin-bottom:10px}
  button{border:0;background:#e8892f;color:#000;font-weight:bold;cursor:pointer}
  button:disabled{opacity:.6;cursor:wait}
  #err{color:#ff8a7a;margin-top:12px}
</style>
</head>
<body>
<form id="gate" hidden>
  <img src="assets/woodmood-logo.png" alt="">
  <div class="brand">WooDMooD</div>
  <p>Site de démonstration – accès réservé</p>
  <input id="pw" type="password" placeholder="Mot de passe" autocomplete="current-password" required>
  <button id="go">Entrer</button>
  <p id="err" hidden>Mot de passe incorrect</p>
</form>
<script>
(function () {
  var D = { salt: "${SALT}", it: ${ITERATIONS}, iv: "${iv}", ct: "${ct}" }, STORE = "${STORE}";
  function bytes(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function b64(u8) { return btoa(String.fromCharCode.apply(null, u8)); }
  async function decrypt(raw) {
    var key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(D.iv) }, key, bytes(D.ct)));
  }
  var rendered = false;
  function render(html, raw) {
    // wait until this password page has completely finished loading, then replace it once
    if (document.readyState !== "complete") return window.addEventListener("load", function () { render(html, raw); }, { once: true });
    if (rendered) return; rendered = true;
    window.__wmKey = b64(raw); window.__wmPage = html;
    var inject = "<head><script>window.__wmKey=" + JSON.stringify(b64(raw)) + ";window.__wmPage=" + JSON.stringify(html).replace(/</g, "\\\\u003c") + ";<\\/script>";
    var page = html.replace(/<head>/i, function () { return inject; }); // function: "$" in the page must stay as is
    document.open(); document.write(page); document.close();
  }
  async function derive(pw) {
    var base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: bytes(D.salt), iterations: D.it, hash: "SHA-256" }, base, 256));
  }
  var form = document.getElementById("gate");
  function ask() { form.hidden = false; document.getElementById("pw").focus(); }
  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    var go = document.getElementById("go"), err = document.getElementById("err");
    go.disabled = true; err.hidden = true;
    try { var raw = await derive(document.getElementById("pw").value); var html = await decrypt(raw); }
    catch (x) { err.hidden = false; go.disabled = false; return; }
    try { localStorage.setItem(STORE, b64(raw)); } catch (x) {}
    render(html, raw);
  });
  var saved = null;
  try { saved = localStorage.getItem(STORE); } catch (x) {}
  if (saved) { var r = bytes(saved); decrypt(r).then(function (h) { render(h, r); }, function () { try { localStorage.removeItem(STORE); } catch (x) {} ask(); }); }
  else ask();
})();
</script>
</body>
</html>
`;
}

// ── 3. Write docs/ ──
fs.rmSync(OUT, { recursive: true, force: true });
const write = (rel, data) => { const d = path.join(OUT, rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, data); };
for (const f of pages) write(f, lockedPage(await encrypt(withShim(texts.get(f)))));
for (const f of parts) write(f, JSON.stringify({ wmEnc: 1, ...(await encrypt(texts.get(f))) }));

// files used by a published page/part (images, videos, PDFs, support.js…)
const usedText = [...texts.values()].join("\n");
let files = 0, skipped = 0;
for (const rel of all.filter((r) => !r.endsWith(".dc.html"))) {
  const name = rel.split("/").pop();
  const used = rel === "support.js" || rel === "assets/woodmood-logo.png" || usedText.includes(rel) || usedText.includes(encodeURI(rel)) || usedText.includes(name);
  if (used) { write(rel, fs.readFileSync(path.join(SRC, rel))); files++; } else skipped++;
}
const go = (to) => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>WooDMooD – démo</title><script>location.replace(${JSON.stringify(to)} + location.hash)</script></head><body><a href="${to}">WooDMooD</a></body></html>\n`;
write("index.html", go(HOME));
write("404.html", `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><meta name="viewport" content="width=device-width, initial-scale=1"><title>WooDMooD – démo</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#111;color:#eee;font-family:Montserrat,Arial,sans-serif;text-align:center}a{color:#e8892f}</style></head><body><div><p>Cette page n'existe pas dans la démo.</p><p><a href="/woodmood-website-demo-/">Retour à l'accueil</a></p></div></body></html>\n`);
write("robots.txt", "User-agent: *\nDisallow: /\n");
write(".nojekyll", "");
console.log(`OK : ${pages.length} pages et ${parts.length} éléments partagés chiffrés, ${files} fichiers copiés, ${skipped} inutilisés laissés de côté (docs/)`);
if (drafts.length) console.log("Brouillons laissés de côté (liens renvoyés vers le Blog) : " + drafts.join(", "));
