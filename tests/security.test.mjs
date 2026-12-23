import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, loadLib, fixtureDoc } from "./helpers.mjs";

const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const manifest = JSON.parse(read("manifest.json"));

function walk(dir, out = []) {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(js|html|css|json)$/.test(e.name)) out.push(rel);
  }
  return out;
}
const runtimeFiles = ["manifest.json", ...walk("src")];

test("manifest is MV3 with minimal permissions", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, "Utopia Value DealCheck");
  assert.deepEqual(manifest.permissions, ["storage", "activeTab", "scripting"]);
  assert.deepEqual(manifest.host_permissions, [
    "https://*.bizbuysell.com/*",
    "https://*.businessesforsale.com/*",
    "https://*.flippa.com/*",
    "https://*.seekbusiness.com.au/*",
    "https://utopiavalue.co/*",
  ]);
  for (const m of manifest.content_scripts[0].matches) assert.ok(!m.includes("utopiavalue"));
});

test("no <all_urls>, tabs, cookies, webRequest, remote scripts", () => {
  const all = runtimeFiles.map(read).join("\n");
  assert.ok(!all.includes("<all_urls>"));
  assert.ok(!/"tabs"|"cookies"|"webRequest"|"history"/.test(JSON.stringify(manifest)));
  for (const f of runtimeFiles.filter((f) => f.endsWith(".html"))) {
    assert.ok(!/<script[^>]+src=["']https?:/i.test(read(f)), f);
  }
  assert.ok(!manifest.externally_connectable);
});

test("no eval / Function constructor / innerHTML / insertAdjacentHTML / document.write", () => {
  for (const f of runtimeFiles.filter((f) => f.endsWith(".js"))) {
    const s = read(f);
    assert.ok(!/\beval\s*\(/.test(s), f + " eval");
    assert.ok(!/new\s+Function\s*\(/.test(s), f + " Function");
    assert.ok(!/\.innerHTML\s*=/.test(s), f + " innerHTML");
    assert.ok(!/\.outerHTML\s*=/.test(s), f + " outerHTML");
    assert.ok(!/insertAdjacentHTML/.test(s), f + " insertAdjacentHTML");
    assert.ok(!/document\.write/.test(s), f + " document.write");
  }
});

test("no secrets committed", () => {
  for (const f of runtimeFiles) {
    const s = read(f);
    assert.ok(!/(sk_live|sk_test|rk_live|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY)/.test(s), f);
    assert.ok(!/(api[_-]?key|secret|token)\s*[:=]\s*["'][A-Za-z0-9_\-.]{16,}["']/i.test(s), f);
  }
});

test("CTA links carry UTM tags and noopener", () => {
  const U = loadLib();
  assert.equal(U.CTA_PRO_URL, "https://utopiavalue.co/pricing?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck");
  assert.equal(U.CTA_PDF_URL, "https://utopiavalue.co/?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck");
  assert.match(read("src/content.js"), /rel:\s*"noopener noreferrer"/);
  const popup = read("src/popup/popup.html");
  for (const m of popup.matchAll(/<a\s[^>]*>/g)) assert.match(m[0], /rel="noopener noreferrer"/);
});

test("malicious listing text is parsed as inert text", () => {
  const U = loadLib();
  const p = U.parseListing(
    fixtureDoc("bizbuysell_cafe_undisclosed_xss.html", "https://www.bizbuysell.com/business-opportunity/cafe/1/"),
    "www.bizbuysell.com",
  );
  assert.equal(p.askingPrice, 285000);
  assert.ok(p.title.includes("<script>"));
  assert.equal(typeof p.title, "string");
});

test("disclaimer wording present", () => {
  const U = loadLib();
  assert.equal(U.DISCLAIMER, "Indicative sanity check — not a formal valuation.");
  assert.ok(read("src/popup/popup.html").includes("Indicative sanity check — not a formal valuation."));
});
