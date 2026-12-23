// Real-Chrome verification of click-to-run on arbitrary websites via activeTab.
// Opens the real toolbar popup with a real OS-level mouse click (xdotool) on a
// headed Chrome, so Chrome grants activeTab exactly as it does for a user.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import puppeteer from "puppeteer-core";
import { ROOT } from "../helpers.mjs";

const EXT = process.env.UVDC_EXT_DIR || ROOT;
const PROFILE = fs.mkdtempSync("/tmp/uvdc-any-profile-");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => execSync(c).toString();

const results = [];
const check = (name, cond, detail = "") => {
  results.push({ name, pass: !!cond, detail });
  console.log((cond ? "PASS " : "FAIL ") + name + (detail ? " — " + detail : ""));
};

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: false,
  pipe: true,
  enableExtensions: [EXT],
  userDataDir: PROFILE,
  args: [
    "--no-sandbox",
    "--ignore-certificate-errors",
    "--window-size=1366,900",
    "--window-position=0,0",
    "--host-resolver-rules=MAP example.com 127.0.0.1:18443, MAP *.examplebroker.com.au 127.0.0.1:18443, MAP *.broker.co.uk 127.0.0.1:18443, MAP australia.businessesforsale.com 127.0.0.1:18443",
  ],
});

const consoleErrors = [];
function watch(page, label) {
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|blocked by CORS policy|Manifest fetch|Double Drip/.test(m.text())) consoleErrors.push(label + " :: " + m.text());
  });
}

function findIcon() {
  sh("ffmpeg -loglevel error -y -f x11grab -video_size 1366x900 -i :3 -frames:v 1 /tmp/uvdc-screen.png");
  const out = sh("python3 " + path.join(ROOT, "tests/browser/find_icon.py"));
  return parseInt(out.trim(), 10);
}

async function openToolbarPopup() {
  const x = findIcon();
  if (x < 0) throw new Error("DealCheck toolbar icon not found");
  sh("xdotool mousemove " + x + " 73 click 1");
  const t = await browser.waitForTarget((t) => t.url().includes("/src/popup/popup.html"), { timeout: 8000 });
  await sleep(700);
  return t.asPage();
}

async function clickRun(popup) {
  await popup.evaluate(() => document.getElementById("run-dealcheck").click());
  await sleep(1800);
}

const panelState = (page) =>
  page.evaluate(() => {
    const hosts = document.querySelectorAll("#utopia-value-dealcheck-host");
    const h = hosts[0];
    const sr = h && h.shadowRoot;
    const q = (s) => (sr ? sr.querySelector(s) : null);
    const val = (s) => (q(s) ? q(s).value : null);
    const txt = (s) => (q(s) ? q(s).textContent.trim() : null);
    return {
      count: hosts.length,
      shadow: !!(sr),
      shown: h ? h.style.display !== "none" : false,
      panelShown: q(".uvdc-panel") ? q(".uvdc-panel").style.display !== "none" : false,
      verdict: txt('[data-uvdc="verdict"]'),
      range: txt('[data-uvdc="range"]'),
      multiple: txt('[data-uvdc="asking-multiple"]'),
      dscr: txt('[data-uvdc="dscr"]'),
      disclaimer: txt('[data-uvdc="disclaimer"]'),
      asking: val("#uvdc-asking"),
      revenue: val("#uvdc-revenue"),
      earnings: val("#uvdc-earnings"),
      currency: val("#uvdc-currency"),
      detailsOpen: q("details") ? q("details").open : null,
      links: sr ? Array.from(sr.querySelectorAll("a")).map((a) => ({ href: a.href, rel: a.rel, text: a.textContent })) : [],
      styled: q(".uvdc-launcher") ? getComputedStyle(q(".uvdc-launcher")).borderRadius : null,
    };
  });

try {
  await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().includes("background"), { timeout: 20000 });

  // 1. Independent AU broker site (not in host_permissions)
  const site = await browser.newPage();
  watch(site, "broker");
  await site.setViewport({ width: 1366, height: 800 });
  await site.goto("https://www.examplebroker.com.au/broker/plumbing");
  await site.bringToFront();
  await sleep(800);
  let before = await panelState(site);
  check("arbitrary site: no automatic injection before click", before.count === 0);

  let popup = await openToolbarPopup();
  const status = await popup.$eval("#page-status", (e) => e.textContent);
  const btn = await popup.$eval("#run-dealcheck", (e) => e.textContent.trim());
  check("popup: button label", btn === "Run DealCheck on this page", btn);
  check("popup: shows arbitrary page is supported", /Works on any website/.test(status), status);
  await popup.screenshot({ path: path.join(ROOT, "verification-popup-run.png") });
  await clickRun(popup);
  let s = await panelState(site);
  check("arbitrary site: Shadow DOM panel injected after click", s.count === 1 && s.shadow && s.panelShown, JSON.stringify({ count: s.count, verdict: s.verdict }));
  check("arbitrary site: generic parser read Guide Price / Turnover / Adjusted Net Profit", s.asking === "685000" && s.revenue === "1950000" && s.earnings === "242000" && s.currency === "AUD", JSON.stringify([s.asking, s.revenue, s.earnings, s.currency]));
  check("arbitrary site: verdict + multiple + DSCR rendered", ["Underpriced", "Fair", "Overpriced"].includes(s.verdict) && /×/.test(s.multiple) && /×/.test(s.dscr), [s.verdict, s.range, s.multiple, s.dscr].join(" | "));
  check("arbitrary site: panel styled (CSS delivered without web_accessible_resources)", s.styled === "999px", String(s.styled));
  check("arbitrary site: disclaimer", s.disclaimer === "Indicative sanity check — not a formal valuation.");
  const pro = s.links.find((l) => l.href.includes("/pricing?"));
  const pdf = s.links.find((l) => l.text.includes("PDF report"));
  check("arbitrary site: CTA links", pro && pro.href === "https://utopiavalue.co/pricing?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck" && pro.rel === "noopener noreferrer" && pdf && pdf.href === "https://utopiavalue.co/?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck", pro && pro.href);
  await site.screenshot({ path: path.join(ROOT, "verification-any-site.png") });

  // 2. Second click: collapse panel, then run again → reopen, no duplicate
  await site.evaluate(() => document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelector('[aria-label="Collapse DealCheck panel"]').click());
  let collapsed = await panelState(site);
  await site.bringToFront();
  popup = await openToolbarPopup();
  await clickRun(popup);
  s = await panelState(site);
  check("second click: re-opens collapsed panel without duplicating", collapsed.panelShown === false && s.count === 1 && s.panelShown, JSON.stringify({ collapsedShown: collapsed.panelShown, count: s.count, shown: s.panelShown }));

  // third run for good measure
  await site.bringToFront();
  popup = await openToolbarPopup();
  await clickRun(popup);
  s = await panelState(site);
  check("third click: still exactly one panel", s.count === 1, "count=" + s.count);

  // manual override on arbitrary site
  await site.evaluate(() => {
    const sr = document.getElementById("utopia-value-dealcheck-host").shadowRoot;
    const a = sr.querySelector("#uvdc-asking");
    a.value = "2m";
    a.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await sleep(900);
  s = await panelState(site);
  check("arbitrary site: manual override recalculates", s.verdict === "Overpriced", s.verdict);
  await site.close();

  // 3. UK broker site
  const uk = await browser.newPage();
  watch(uk, "uk");
  await uk.goto("https://www.broker.co.uk/broker/coffee");
  await uk.bringToFront();
  await sleep(600);
  popup = await openToolbarPopup();
  await clickRun(popup);
  s = await panelState(uk);
  check("UK broker site: injected and parsed (GBP)", s.count === 1 && s.asking === "295000" && s.earnings === "88000" && s.currency === "GBP", JSON.stringify([s.verdict, s.asking, s.revenue, s.earnings, s.currency]));
  await uk.close();

  // 4. Page with no figures (example.com) → panel opens with manual fields
  const ex = await browser.newPage();
  watch(ex, "example");
  await ex.goto("https://example.com/");
  await ex.bringToFront();
  await sleep(600);
  popup = await openToolbarPopup();
  await clickRun(popup);
  s = await panelState(ex);
  check("example.com (no figures): panel opens for manual entry", s.count === 1 && s.panelShown && s.detailsOpen === true && s.verdict === "Needs figures", JSON.stringify({ count: s.count, verdict: s.verdict, detailsOpen: s.detailsOpen }));
  await ex.evaluate(() => {
    const sr = document.getElementById("utopia-value-dealcheck-host").shadowRoot;
    sr.querySelector("#uvdc-asking").value = "400000";
    sr.querySelector("#uvdc-earnings").value = "150000";
    sr.querySelector('[data-uvdc="recalc"]').click();
  });
  await sleep(900);
  s = await panelState(ex);
  check("example.com: manual figures produce a verdict", ["Underpriced", "Fair", "Overpriced"].includes(s.verdict), s.verdict + " | " + s.multiple + " | " + s.dscr);
  await ex.close();

  // 5. Marketplace page where content script already ran → click reuses panel
  const bfs = await browser.newPage();
  watch(bfs, "bfs");
  await bfs.goto("https://australia.businessesforsale.com/australian/indian-restaurant-for-sale-geelong-vic.aspx");
  await bfs.bringToFront();
  await bfs.waitForFunction(() => !!document.getElementById("utopia-value-dealcheck-host"), { timeout: 15000 });
  await bfs.evaluate(() => document.getElementById("utopia-value-dealcheck-host").shadowRoot.querySelector('[aria-label="Collapse DealCheck panel"]').click());
  popup = await openToolbarPopup();
  const mstatus = await popup.$eval("#page-status", (e) => e.textContent);
  check("popup: marketplace status", /Supported listing site/.test(mstatus), mstatus);
  await clickRun(popup);
  s = await panelState(bfs);
  check("marketplace: click re-opens existing panel, no duplicate", s.count === 1 && s.panelShown, JSON.stringify({ count: s.count, shown: s.panelShown }));
  await bfs.close();

  // 6. Restricted page (chrome://version)
  const restricted = await browser.newPage();
  await restricted.goto("chrome://version").catch(() => {});
  await restricted.bringToFront();
  await sleep(600);
  popup = await openToolbarPopup();
  const rstatus = await popup.$eval("#page-status", (e) => e.textContent);
  const rdisabled = await popup.$eval("#run-dealcheck", (e) => e.disabled);
  check("popup: restricted chrome:// page shows clean note and disables button", /can't run on browser pages/.test(rstatus) && rdisabled, rstatus + " disabled=" + rdisabled);
  await popup.screenshot({ path: path.join(ROOT, "verification-popup-restricted.png") });
  sh("xdotool key Escape");
  await restricted.close();

  check("no extension console errors", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" | "));
} catch (e) {
  check("any-site verification run completed", false, String((e && e.stack) || e));
} finally {
  await browser.close();
  fs.rmSync(PROFILE, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.pass).length;
console.log("ANY-SITE BROWSER CHECKS: " + (results.length - failed) + "/" + results.length + " passed");
fs.writeFileSync(path.join(ROOT, "tests/browser/last-run-any-site.json"), JSON.stringify(results, null, 2));
process.exit(failed ? 1 : 0);
