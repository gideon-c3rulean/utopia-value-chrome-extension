import { test } from "node:test";
import assert from "node:assert/strict";
import { loadLib, fixtureDoc, htmlDoc } from "./helpers.mjs";

const U = loadLib();
const parse = (f, url) => U.parseListing(fixtureDoc(f, url), new URL(url).hostname);

test("site detection", () => {
  assert.equal(U.siteForHost("www.bizbuysell.com"), "bizbuysell");
  assert.equal(U.siteForHost("uk.businessesforsale.com"), "businessesforsale");
  assert.equal(U.siteForHost("australia.businessesforsale.com"), "businessesforsale");
  assert.equal(U.siteForHost("flippa.com"), "flippa");
  assert.equal(U.siteForHost("www.seekbusiness.com.au"), "seekbusiness");
  assert.equal(U.siteForHost("evilbizbuysell.com.example.org"), "generic");
});

test("BizBuySell: full financials", () => {
  const p = parse("bizbuysell_hvac.html", "https://www.bizbuysell.com/business-opportunity/hvac/2458447/");
  assert.equal(p.site, "bizbuysell");
  assert.equal(p.askingPrice, 1250000);
  assert.equal(p.revenue, 2300000);
  assert.equal(p.earnings, 410000);
  assert.equal(p.earningsBasis, "cash_flow");
  assert.equal(p.currency, "USD");
  assert.equal(p.industry, "construction");
  assert.equal(p.isListing, true);
});

test("BizBuySell: undisclosed cash flow stays null", () => {
  const p = parse("bizbuysell_cafe_undisclosed_xss.html", "https://www.bizbuysell.com/business-opportunity/cafe/1/");
  assert.equal(p.askingPrice, 285000);
  assert.equal(p.revenue, 640000);
  assert.equal(p.earnings, null);
});

test("BizBuySell: CAD listing", () => {
  const p = parse("bizbuysell_canada_cad.html", "https://www.bizbuysell.com/business-opportunity/land/2/");
  assert.equal(p.currency, "CAD");
  assert.equal(p.askingPrice, 450000);
  assert.equal(p.earnings, 118500);
});

test("BusinessesForSale AU (real page)", () => {
  const p = parse("bfs_au_indian_restaurant.html", "https://australia.businessesforsale.com/australian/indian-restaurant-for-sale-geelong-vic.aspx");
  assert.equal(p.askingPrice, 250000);
  assert.equal(p.revenue, 624000);
  assert.equal(p.earnings, 125000);
  assert.equal(p.earningsBasis, "net_profit");
  assert.equal(p.currency, "AUD");
  assert.equal(p.industry, "hospitality");
});

test("BusinessesForSale AU second real page", () => {
  const p = parse("bfs_au_tyre_group.html", "https://australia.businessesforsale.com/australian/premium-three-site-tyre-and-automotive-group-cairns-region.aspx");
  assert.equal(p.askingPrice, 1540000);
  assert.equal(p.revenue, 6380000);
  assert.equal(p.earnings, 540000);
  assert.equal(p.currency, "AUD");
});

test("BusinessesForSale UK: undisclosed price, turnover range (real page)", () => {
  const p = parse("bfs_uk_credit_profile.html", "https://uk.businessesforsale.com/uk/credit-profile-specialist-operating-nationwide.aspx");
  assert.equal(p.askingPrice, null);
  assert.equal(p.revenue, 3000000);
  assert.equal(p.earnings, null);
  assert.equal(p.currency, "GBP");
  assert.equal(p.industry, "financial_services");
  assert.ok(p.notes.some((n) => /range/.test(n)));
});

test("Flippa (real pages): JSON-LD price, monthly profit annualised, TTM revenue", () => {
  const a = parse("flippa_vape_ecommerce.html", "https://flippa.com/11901406-x");
  assert.equal(a.askingPrice, 850000);
  assert.equal(a.earnings, 37080 * 12);
  assert.equal(a.revenue, 766000);
  assert.equal(a.currency, "USD");
  assert.equal(a.industry, "ecommerce");
  const b = parse("flippa_outdoor_gear.html", "https://flippa.com/11981836-x");
  assert.equal(b.askingPrice, 170000);
  assert.equal(b.earnings, 5840 * 12);
  assert.equal(b.revenue, 433000);
});

test("SEEK Business (real pages)", () => {
  const a = parse("seek_butcher.html", "https://www.seekbusiness.com.au/business-listing/award-winning-butcher-shop-established-1999-loyal-customer-base/799139");
  assert.equal(a.askingPrice, 230000);
  assert.equal(a.currency, "AUD");
  assert.equal(a.industry, "retail");
  const b = parse("seek_catering.html", "https://www.seekbusiness.com.au/business-listing/established-corporate-catering-business-13-years-trading/796710");
  assert.equal(b.askingPrice, 250000);
  assert.equal(b.revenue, 227000);
  assert.equal(b.earnings, 133000);
  assert.equal(b.industry, "hospitality");
});

test("generic fallback reads labelled figures", () => {
  const doc = htmlDoc(
    "<html><body><h1>Dental Practice</h1><dl><dt>Asking Price:</dt><dd>NZ$900,000</dd><dt>Turnover:</dt><dd>NZ$1,400,000</dd><dt>EBITDA:</dt><dd>NZ$310,000</dd></dl></body></html>",
    "https://example.com/listing/1",
  );
  const p = U.parseListing(doc, "example.com");
  assert.equal(p.site, "generic");
  assert.equal(p.askingPrice, 900000);
  assert.equal(p.revenue, 1400000);
  assert.equal(p.earnings, 310000);
  assert.equal(p.earningsBasis, "ebitda");
  assert.equal(p.currency, "NZD");
  assert.equal(p.industry, "healthcare");
});

test("parser never throws on empty/odd documents", () => {
  const p = U.parseListing(htmlDoc("<html><body></body></html>", "https://www.flippa.com/"), "www.flippa.com");
  assert.equal(p.askingPrice, null);
  assert.equal(p.isListing, false);
});

test("industry mapping", () => {
  assert.equal(U.mapIndustry("SaaS platform"), "software");
  assert.equal(U.mapIndustry("Ecommerce Store"), "ecommerce");
  assert.equal(U.mapIndustry("Coffee shop"), "hospitality");
  assert.equal(U.mapIndustry("Plumbing business"), "construction");
  assert.equal(U.mapIndustry("Freight logistics"), "logistics");
  assert.equal(U.mapIndustry("Something obscure"), "other");
});
