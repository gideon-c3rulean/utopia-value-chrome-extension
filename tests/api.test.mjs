import { test } from "node:test";
import assert from "node:assert/strict";
import { loadLib } from "./helpers.mjs";

const U = loadLib();

function mockFetch(routes) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, init });
    const path = new URL(url).pathname;
    const handler = routes[path];
    const r = handler ? handler(init) : { status: 404, body: {} };
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      json: async () => r.body,
    };
  };
  fn.calls = calls;
  return fn;
}

const input = { askingPrice: 250000, revenue: 624000, earnings: 125000, earningsBasis: "net_profit", industry: "hospitality", currency: "AUD", financing: { downPaymentPct: 20, interestRatePct: 9, termYears: 7 } };

test("no API key → indicative engine, no network calls", async () => {
  const f = mockFetch({});
  const r = await U.analyseDeal(input, null, f);
  assert.equal(r.source, "indicative");
  assert.equal(r.apiStatus, "no_key");
  assert.equal(f.calls.length, 0);
  assert.ok(r.verdict);
});

test("with API key → live quick-estimate + loan-serviceability results", async () => {
  const f = mockFetch({
    "/api/v1/quick-estimate": () => ({ status: 200, body: { low: 200000, preferred: 260000, high: 320000, currency: "AUD" } }),
    "/api/v1/loan-serviceability": () => ({ status: 200, body: { dscr: 1.5, proposedAnnualDebtService: 83333, proposedMonthlyPayment: 6944 } }),
  });
  const r = await U.analyseDeal(input, "test-key", f);
  assert.equal(r.source, "api");
  assert.equal(r.valuation.mid, 260000);
  assert.equal(r.valuation.low, 200000);
  assert.equal(r.dscr.dscr, 1.5);
  assert.equal(r.dscr.status, "pass");
  assert.equal(r.verdict, "Fair");
  const q = f.calls.find((c) => c.url.endsWith("/quick-estimate"));
  assert.equal(q.init.headers.Authorization, "Bearer test-key");
  const body = JSON.parse(q.init.body);
  assert.equal(body.revenue, 624000);
  assert.equal(body.ebitda, 125000);
  assert.equal(body.currency, "AUD");
  assert.equal(body.industry, "hospitality");
  // No listing URL or page content is sent.
  assert.ok(!JSON.stringify(body).includes("http"));
});

test("rejected key → falls back to indicative without exposing auth error", async () => {
  const f = mockFetch({ "/api/v1/quick-estimate": () => ({ status: 401, body: { error: "invalid_or_expired_api_key" } }) });
  const r = await U.analyseDeal(input, "bad", f);
  assert.equal(r.source, "indicative");
  assert.equal(r.apiStatus, "invalid_key");
  assert.ok(r.valuation.mid > 0);
  assert.ok(r.notes.some((n) => /indicative/i.test(n)));
  assert.ok(!r.notes.some((n) => /401|missing_api_key/.test(n)));
});

test("rate limited / network failure → indicative fallback", async () => {
  const f = mockFetch({ "/api/v1/quick-estimate": () => ({ status: 429, body: {} }) });
  assert.equal((await U.analyseDeal(input, "k", f)).apiStatus, "rate_limited");
  const boom = async () => { throw new Error("offline"); };
  const r = await U.analyseDeal(input, "k", boom);
  assert.equal(r.source, "indicative");
  assert.ok(r.valuation);
});

test("request bodies", () => {
  const b = U.buildValuationBody({ revenue: null, earnings: 90000, currency: "GBP", industry: "bogus" });
  assert.equal(b.revenue, 90000);
  assert.equal(b.country, "United Kingdom");
  assert.equal(b.industry, "other");
  const d = U.buildDscrBody({ askingPrice: 1000000, earnings: 250000, currency: "USD", financing: { downPaymentPct: 20, interestRatePct: 9, termYears: 7 } });
  assert.equal(d.proposedLoanAmount, 800000);
  assert.equal(d.netOperatingIncome, 250000);
  assert.equal(d.targetDscr, 1.25);
});

test("testApiKey statuses", async () => {
  assert.equal((await U.testApiKey("", mockFetch({}))).status, "empty");
  assert.equal((await U.testApiKey("x", mockFetch({ "/api/v1/quick-estimate": () => ({ status: 200, body: { preferred: 1 } }) }))).status, "valid");
  assert.equal((await U.testApiKey("x", mockFetch({ "/api/v1/quick-estimate": () => ({ status: 401, body: {} }) }))).status, "invalid");
});

test("fetchIndustries parses public /methods", async () => {
  const f = mockFetch({ "/api/v1/methods": () => ({ status: 200, body: { industries: [{ value: "retail", label: "Retail" }, { value: "evil", label: "x" }] } }) });
  const list = await U.fetchIndustries(f);
  assert.equal(list.length, 1);
  assert.equal(list[0].value, "retail");
});
