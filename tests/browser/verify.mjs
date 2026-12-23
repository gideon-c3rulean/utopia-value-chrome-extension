// Real-browser verification: loads the unpacked MV3 extension in Chrome and
// serves listing fixtures under the real listing hostnames via request interception.
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { ROOT } from "../helpers.mjs";

const EXT = process.env.UVDC_EXT_DIR || ROOT;
const OUT = path.join(ROOT, "verification-overlay.png");
const PROFILE = fs.mkdtempSync("/tmp/uvdc-profile-");

const fixtures = {
  "https://australia.businessesforsale.com/australian/indian-restaurant-for-sale-geelong-vic.aspx": "bfs_au_indian_restaurant.html",
  "https://uk.businessesforsale.com/uk/credit-profile-specialist-operating-nationwide.aspx": "bfs_uk_credit_profile.html",
  "https://flippa.com/11901406-x": "flippa_vape_ecommerce.html",
  "https://www.seekbusiness.com.au/business-listing/established-corporate-catering-business-13-years-trading/796710": "seek_catering.html",
  "https://www.bizbuysell.com/business-opportunity/hvac/2458447/": "bizbuysell_hvac.html",
  "https://www.bizbuysell.com/business-opportunity/cafe/1/": "bizbuysell_cafe_undisclosed_xss.html",
};

const results = [];
const check = (name, cond, detail = "") => {
  results.push({ name, pass: !!cond, detail });
  console.log((cond ? "PASS " : "FAIL ") + name + (detail ? " — " + detail : ""));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  pipe: true,
  enableExtensions: [EXT],
  userDataDir: PROFILE,
  args: [
    "--no-sandbox",
    "--disable-gpu",
    "--ignore-certificate-errors",
    "--host-resolver-rules=MAP *.businessesforsale.com 127.0.0.1:18443, MAP businessesforsale.com 127.0.0.1:18443, MAP *.bizbuysell.com 127.0.0.1:18443, MAP bizbuysell.com 127.0.0.1:18443, MAP flippa.com 127.0.0.1:18443, MAP *.flippa.com 127.0.0.1:18443, MAP *.seekbusiness.com.au 127.0.0.1:18443, MAP example.com 127.0.0.1:18443, MAP www.example.com 127.0.0.1:18443, MAP *.examplebroker.com.au 127.0.0.1:18443, MAP *.broker.co.uk 127.0.0.1:18443",
  ],
});

const consoleErrors = [];

async function openFixture(url, viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport || { width: 1366, height: 900 });
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|blocked by CORS policy|Manifest fetch|Double Drip script detected/.test(m.text())) consoleErrors.push(url + " :: " + m.text());
  });
  // Host-page script errors (fixtures served without their JS/CSS assets) are ignored;
  // extension errors would surface as console errors from the isolated world.
  page.on("pageerror", () => {});
  await page.goto(url, { waitUntil: "domcontentloaded" });
  return page;
}

const readPanel = (page) =>
  page.evaluate(() => {
    const host = document.getElementById("utopia-value-dealcheck-host");
    if (!host) return null;
    const sr = host.shadowRoot;
    if (!sr) return { host: true, shadow: false };
    const q = (s) => sr.querySelector(s);
    const txt = (s) => (q(s) ? q(s).textContent.trim() : null);
    const panel = q(".uvdc-panel");
    return {
      host: true,
      shadow: true,
      visible: host.style.display !== "none",
      panelShown: panel && panel.style.display !== "none",
      verdict: txt('[data-uvdc="verdict"]'),
      range: txt('[data-uvdc="range"]'),
      askingMultiple: txt('[data-uvdc="asking-multiple"]'),
      dscr: txt('[data-uvdc="dscr"]'),
      source: txt('[data-uvdc="source"]'),
      disclaimer: txt('[data-uvdc="disclaimer"]'),
      asking: q("#uvdc-asking") ? q("#uvdc-asking").value : null,
      revenue: q("#uvdc-revenue") ? q("#uvdc-revenue").value : null,
      earnings: q("#uvdc-earnings") ? q("#uvdc-earnings").value : null,
      currency: q("#uvdc-currency") ? q("#uvdc-currency").value : null,
      industry: q("#uvdc-industry") ? q("#uvdc-industry").value : null,
      links: Array.from(sr.querySelectorAll("a")).map((a) => ({ href: a.href, rel: a.rel, target: a.target, text: a.textContent })),
      badEls: sr.querySelectorAll("script, img").length,
    };
  });

async function waitForPanel(page) {
  await page.waitForFunction(
    () => {
      const h = document.getElementById("utopia-value-dealcheck-host");
      const v = h && h.shadowRoot && h.shadowRoot.querySelector('[data-uvdc="verdict"]');
      return v && v.textContent.trim() !== "Checking…";
    },
    { timeout: 20000 },
  );
}

const BFS_AU = "https://australia.businessesforsale.com/australian/indian-restaurant-for-sale-geelong-vic.aspx";

try {
  const swTarget = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"), { timeout: 20000 });
  const extId = new URL(swTarget.url()).host;
  check("extension service worker registered", !!extId, extId);
  const sw = await swTarget.worker();
  sw.on("console", (m) => { if (m.type() === "error") consoleErrors.push("sw :: " + m.text()); });

  let page = await openFixture(BFS_AU);
  await waitForPanel(page);
  let p = await readPanel(page);
  check("BFS AU: Shadow DOM injected", p && p.shadow);
  check("BFS AU: panel open on listing", p.panelShown);
  check("BFS AU: parsed fields", p.asking === "250000" && p.revenue === "624000" && p.earnings === "125000" && p.currency === "AUD" && p.industry === "hospitality", JSON.stringify([p.asking, p.revenue, p.earnings, p.currency, p.industry]));
  check("BFS AU: verdict rendered", ["Underpriced", "Fair", "Overpriced"].includes(p.verdict), p.verdict + " | " + p.range);
  check("BFS AU: asking multiple + DSCR", /×/.test(p.askingMultiple) && /×/.test(p.dscr), p.askingMultiple + " | " + p.dscr);
  check("BFS AU: disclaimer", p.disclaimer === "Indicative sanity check — not a formal valuation.", p.disclaimer);
  check("BFS AU: no-key uses indicative engine", /Indicative/.test(p.source), p.source);
  const pro = p.links.find((l) => l.href.includes("/pricing?"));
  const pdf = p.links.find((l) => l.text.includes("PDF report"));
  check("CTA Pro link", pro && pro.href === "https://utopiavalue.co/pricing?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck" && pro.rel === "noopener noreferrer" && pro.target === "_blank", pro && pro.href);
  check("CTA PDF link", pdf && pdf.href === "https://utopiavalue.co/?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck" && pdf.rel === "noopener noreferrer", pdf && pdf.href);

  const before = p.verdict;
  await page.evaluate(() => {
    const sr = document.getElementById("utopia-value-dealcheck-host").shadowRoot;
    const a = sr.querySelector("#uvdc-asking");
    a.value = "900k";
    a.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(900);
  p = await readPanel(page);
  check("manual override recalculates verdict", p.verdict === "Overpriced", before + " → " + p.verdict + " (" + p.askingMultiple + ")");

  await page.evaluate(() => {
    const sr = document.getElementById("utopia-value-dealcheck-host").shadowRoot;
    const d = sr.querySelector("#uvdc-down");
    d.value = "50";
    d.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(900);
  const p2 = await readPanel(page);
  check("DSCR assumption change recalculates", p2.dscr !== p.dscr, p.dscr + " → " + p2.dscr);

  await page.evaluate(() => document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelector('[aria-label="Collapse DealCheck panel"]').click());
  const collapsed = await page.evaluate(() => document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelector(".uvdc-panel").style.display === "none");
  await page.evaluate(() => document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelector(".uvdc-launcher").click());
  const expanded = await page.evaluate(() => document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelector(".uvdc-panel").style.display !== "none");
  check("panel collapses and re-opens", collapsed && expanded);

  await page.evaluate(() => {
    const sr = document.getElementById("utopia-value-dealcheck-host").shadowRoot;
    Array.from(sr.querySelectorAll("button")).find((b) => b.textContent === "Reset to listing").click();
  });
  await sleep(900);
  p = await readPanel(page);
  await page.screenshot({ path: OUT });
  console.log("screenshot state: " + JSON.stringify({ verdict: p.verdict, range: p.range, askingMultiple: p.askingMultiple, dscr: p.dscr }));
  await page.close();

  for (const [url, expect] of [
    ["https://flippa.com/11901406-x", { asking: "850000", currency: "USD" }],
    ["https://www.seekbusiness.com.au/business-listing/established-corporate-catering-business-13-years-trading/796710", { asking: "250000", currency: "AUD" }],
    ["https://www.bizbuysell.com/business-opportunity/hvac/2458447/", { asking: "1250000", currency: "USD" }],
    ["https://uk.businessesforsale.com/uk/credit-profile-specialist-operating-nationwide.aspx", { asking: "", currency: "GBP" }],
  ]) {
    page = await openFixture(url);
    await waitForPanel(page);
    p = await readPanel(page);
    check(url + ": overlay + fields", p && p.shadow && p.asking === expect.asking && p.currency === expect.currency, JSON.stringify({ verdict: p.verdict, asking: p.asking, revenue: p.revenue, earnings: p.earnings, currency: p.currency, multiple: p.askingMultiple, dscr: p.dscr }));
    await page.close();
  }

  page = await openFixture("https://www.bizbuysell.com/business-opportunity/cafe/1/");
  await waitForPanel(page);
  p = await readPanel(page);
  const xss = await page.evaluate(() => window.__xss);
  check("XSS: malicious listing markup did not execute", xss === undefined, "window.__xss=" + xss);
  check("XSS: no injected elements in shadow root", p.badEls === 0);
  check("missing cash flow still renders (revenue-based)", ["Underpriced", "Fair", "Overpriced"].includes(p.verdict), p.verdict + " | " + p.askingMultiple);
  await page.evaluate(() => {
    const sr = document.getElementById("utopia-value-dealcheck-host").shadowRoot;
    const e = sr.querySelector("#uvdc-earnings");
    e.value = "95,000";
    sr.querySelector('[data-uvdc="recalc"]').click();
  });
  await sleep(900);
  p = await readPanel(page);
  check("manual cash flow entry produces multiple from earnings", /SDE/.test(p.askingMultiple), p.askingMultiple + " | " + p.dscr);
  await page.close();

  const popup = await browser.newPage();
  await popup.goto("chrome-extension://" + extId + "/src/popup/popup.html");
  popup.on("console", (m) => { if (m.type() === "error") consoleErrors.push("popup :: " + m.text()); });
  popup.on("pageerror", (e) => consoleErrors.push("popup :: pageerror " + e.message));
  await popup.setViewport({ width: 360, height: 640 });

  await popup.waitForSelector("#api-key");
  await sleep(400);
  let status = await popup.$eval("#key-status", (e) => e.textContent);
  check("popup: default no-key status", /No API key saved/.test(status), status);
  await popup.type("#api-key", "definitely-not-a-key");
  await popup.click("#test");
  await popup.waitForFunction(() => /rejected|expired/.test(document.getElementById("key-status").textContent), { timeout: 15000 }).catch(() => {});
  status = await popup.$eval("#key-status", (e) => e.textContent);
  check("popup: invalid key test reports rejection", /rejected|expired/.test(status), status);
  await popup.click("#save");
  await sleep(1800);
  const stored = await popup.evaluate(() => new Promise((res) => chrome.storage.local.get("uvdc_api_key", (d) => res(d.uvdc_api_key))));
  check("popup: save stores key in chrome.storage.local", stored === "definitely-not-a-key");

  page = await openFixture(BFS_AU);
  await waitForPanel(page);
  p = await readPanel(page);
  const notes = await page.evaluate(() => Array.from(document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelectorAll(".uvdc-note")).map((n) => n.textContent));
  check("invalid saved key → indicative fallback with friendly note", /Indicative/.test(p.source) && notes.some((n) => /rejected or has expired/.test(n)) && !notes.some((n) => /401/.test(n)), p.source + " | " + notes.join(" / "));
  await page.close();

  await popup.bringToFront();
  await popup.click("#clear");
  await sleep(400);
  const cleared = await popup.evaluate(() => new Promise((res) => chrome.storage.local.get("uvdc_api_key", (d) => res(d.uvdc_api_key))));
  check("popup: clear removes key", cleared === undefined);
  await popup.screenshot({ path: path.join(ROOT, "verification-popup.png") });
  await popup.close();

  page = await openFixture(BFS_AU, { width: 390, height: 844, isMobile: true });
  await waitForPanel(page);
  const mob = await page.evaluate(() => {
    const sr = document.getElementById("utopia-value-dealcheck-host").shadowRoot;
    return { panelShown: sr.querySelector(".uvdc-panel").style.display !== "none", launcher: !!sr.querySelector(".uvdc-launcher") };
  });
  check("mobile: starts collapsed to launcher", !mob.panelShown && mob.launcher, JSON.stringify(mob));
  await page.evaluate(() => document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelector(".uvdc-launcher").click());
  await sleep(300);
  const mob2 = await page.evaluate(() => document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelector(".uvdc-panel").getBoundingClientRect().width);
  check("mobile: opened panel fits viewport", mob2 <= 390, "width=" + mob2);
  await page.screenshot({ path: path.join(ROOT, "verification-mobile.png") });
  await page.close();

  check("no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" | "));
} catch (e) {
  check("verification run completed", false, String((e && e.stack) || e));
} finally {
  await browser.close();
  fs.rmSync(PROFILE, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.pass).length;
console.log("BROWSER CHECKS: " + (results.length - failed) + "/" + results.length + " passed");
fs.writeFileSync(path.join(ROOT, "tests/browser/last-run.json"), JSON.stringify(results, null, 2));
process.exit(failed ? 1 : 0);
