import { test } from "node:test";
import assert from "node:assert/strict";
import { loadLib } from "./helpers.mjs";

const U = loadLib();

test("parseMoney handles common listing formats", () => {
  assert.equal(U.parseMoney("$450,000").value, 450000);
  assert.equal(U.parseMoney("£1.2M").value, 1200000);
  assert.equal(U.parseMoney("£1.2M").currency, "GBP");
  assert.equal(U.parseMoney("A$285k").value, 285000);
  assert.equal(U.parseMoney("A$285k").currency, "AUD");
  assert.equal(U.parseMoney("€1.2 million").value, 1200000);
  assert.equal(U.parseMoney("NZ$ 99,000").currency, "NZD");
  assert.equal(U.parseMoney("C$118,500").currency, "CAD");
  assert.equal(U.parseMoney("USD $850,000").currency, "USD");
  assert.equal(U.parseMoney("$230,000 + SAV").value, 230000);
});

test("parseMoney treats undisclosed / POA as no value", () => {
  for (const t of ["Undisclosed", "Not Disclosed", "Available on request", "POA", "Price on application", ""]) {
    const p = U.parseMoney(t);
    assert.equal(p.value, null, t);
  }
  assert.equal(U.parseMoney("Undisclosed").undisclosed, true);
  assert.equal(U.parseMoney(null).value, null);
});

test("parseMoney resolves ranges to midpoint and flags them", () => {
  const p = U.parseMoney("£1M - £5M");
  assert.equal(p.value, 3000000);
  assert.equal(p.range, true);
  assert.equal(U.parseMoney("$500k - $1.2M").value, 850000);
});

test("parseMoney ignores percentages and multiples", () => {
  assert.equal(U.parseMoney("58%").value, null);
  assert.equal(U.parseMoney("1.9x").value, null);
});

test("currency detection from host and text", () => {
  assert.equal(U.currencyForHost("australia.businessesforsale.com"), "AUD");
  assert.equal(U.currencyForHost("uk.businessesforsale.com"), "GBP");
  assert.equal(U.currencyForHost("canada.businessesforsale.com"), "CAD");
  assert.equal(U.currencyForHost("nz.businessesforsale.com"), "NZD");
  assert.equal(U.currencyForHost("www.seekbusiness.com.au"), "AUD");
  assert.equal(U.currencyForHost("www.bizbuysell.com"), "USD");
  assert.equal(U.detectCurrencyInText("(AUD)"), "AUD");
  assert.equal(U.detectCurrencyInText("£250,000"), "GBP");
});

test("parseUserNumber accepts typed overrides", () => {
  assert.equal(U.parseUserNumber("450,000"), 450000);
  assert.equal(U.parseUserNumber("$1.2m"), 1200000);
  assert.equal(U.parseUserNumber("285k"), 285000);
  assert.equal(U.parseUserNumber(""), null);
  assert.equal(U.parseUserNumber("abc"), null);
});
