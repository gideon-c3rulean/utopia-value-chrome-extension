import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadLib, fixtureDoc, htmlDoc, ROOT } from "./helpers.mjs";

const U = loadLib();
const parse = (f, url) => U.parseListing(fixtureDoc(f, url), new URL(url).hostname);

test("Acquire-style SaaS listing: asking, TTM revenue, monthly profit annualised", () => {
  const p = parse("generic_acquire_saas.html", "https://acquire.com/listing/123");
  assert.equal(p.site, "generic");
  assert.equal(p.askingPrice, 1200000);
  assert.equal(p.revenue, 510000);
  assert.equal(p.earnings, 18500 * 12);
  assert.equal(p.earningsBasis, "monthly_profit");
  assert.equal(p.currency, "USD");
  assert.ok(p.notes.some((n) => /annualised/.test(n)));
});

test("Independent AU broker: Guide Price / Turnover / Adjusted Net Profit, AUD from .com.au", () => {
  const p = parse("generic_au_broker.html", "https://www.examplebroker.com.au/listings/plumbing");
  assert.equal(p.askingPrice, 685000);
  assert.equal(p.revenue, 1950000);
  assert.equal(p.earnings, 242000);
  assert.equal(p.currency, "AUD");
  assert.equal(p.industry, "construction");
});

test("Independent UK broker: Sale Price / Annual Turnover / Operating Profit, GBP", () => {
  const p = parse("generic_uk_broker.html", "https://www.broker.co.uk/coffee-shop");
  assert.equal(p.askingPrice, 295000);
  assert.equal(p.revenue, 410000);
  assert.equal(p.earnings, 88000);
  assert.equal(p.currency, "GBP");
});

test("Inline labels with monthly revenue and profit annualised, CAD", () => {
  const p = parse("generic_monthly_inline.html", "https://broker.ca/ecom");
  assert.equal(p.askingPrice, 220000);
  assert.equal(p.revenue, 720000);
  assert.equal(p.earnings, 108000);
  assert.equal(p.currency, "CAD");
});

test("Empire Flippers-style: JSON-LD offer price plus dt/dd financials", () => {
  const p = parse("generic_empire_style.html", "https://empireflippers.com/listing/1");
  assert.equal(p.askingPrice, 740000);
  assert.equal(p.revenue, 310000);
  assert.equal(p.earnings, 205000);
  assert.equal(p.currency, "USD");
});

test("Page with no figures falls back cleanly to manual entry", () => {
  const p = parse("generic_no_figures.html", "https://example.com/");
  assert.equal(p.askingPrice, null);
  assert.equal(p.revenue, null);
  assert.equal(p.earnings, null);
  assert.equal(p.isListing, false);
});

test("Label variants: valuation, offer price, SDE, EBITDA, NZD", () => {
  const doc = htmlDoc(
    "<html><body><h1>Logistics company</h1><dl><dt>Valuation</dt><dd>NZ$1.1M</dd><dt>Gross Revenue</dt><dd>NZ$2.4M</dd><dt>Seller's Discretionary Earnings</dt><dd>NZ$380,000</dd></dl></body></html>",
    "https://broker.co.nz/x",
  );
  const p = U.parseListing(doc, "broker.co.nz");
  assert.equal(p.askingPrice, 1100000);
  assert.equal(p.revenue, 2400000);
  assert.equal(p.earnings, 380000);
  assert.equal(p.earningsBasis, "sde");
  assert.equal(p.currency, "NZD");
});

test("Earnings priority prefers SDE / cash flow over net profit", () => {
  const doc = htmlDoc(
    "<html><body><dl><dt>Asking Price</dt><dd>€500,000</dd><dt>Net Profit</dt><dd>€90,000</dd><dt>Cash Flow</dt><dd>€150,000</dd></dl></body></html>",
    "https://broker.de/x",
  );
  const p = U.parseListing(doc, "broker.de");
  assert.equal(p.earnings, 150000);
  assert.equal(p.earningsBasis, "cash_flow");
  assert.equal(p.currency, "EUR");
});

test("Currency from TLD for arbitrary sites", () => {
  assert.equal(U.currencyForHost("broker.com.au"), "AUD");
  assert.equal(U.currencyForHost("www.broker.co.uk"), "GBP");
  assert.equal(U.currencyForHost("broker.co.nz"), "NZD");
  assert.equal(U.currencyForHost("broker.ca"), "CAD");
  assert.equal(U.currencyForHost("broker.de"), "EUR");
  assert.equal(U.currencyForHost("example.com"), null);
});

test("Double-injection guard: content script re-opens instead of re-mounting", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/content.js"), "utf8");
  assert.match(src, /if \(globalThis\.__uvdcLoaded\) \{[\s\S]*__uvdcOpen\(\)/);
  assert.match(src, /HOST_ID = "utopia-value-dealcheck-host"/);
  assert.match(src, /host = document\.getElementById\(HOST_ID\);\s*if \(host\) host\.remove\(\);/);
  const bg = fs.readFileSync(path.join(ROOT, "src/background.js"), "utf8");
  assert.match(bg, /probe\.loaded/);
  assert.match(bg, /uvdc:open/);
  assert.match(bg, /chrome\.scripting\.executeScript/);
});

test("Manifest: activeTab + scripting, still no <all_urls> or tabs; generic parser loaded", () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.deepEqual(m.permissions, ["storage", "activeTab", "scripting"]);
  assert.ok(!JSON.stringify(m).includes("<all_urls>"));
  assert.ok(!m.permissions.includes("tabs"));
  assert.ok(m.content_scripts[0].js.includes("src/lib/generic-parser.js"));
  assert.equal(m.content_scripts[0].matches.length, 4);
});
