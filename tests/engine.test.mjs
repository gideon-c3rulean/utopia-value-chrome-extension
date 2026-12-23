import { test } from "node:test";
import assert from "node:assert/strict";
import { loadLib } from "./helpers.mjs";

const U = loadLib();

test("benchmarks match Utopia Value industry multiples", () => {
  assert.equal(U.BENCHMARKS.hospitality.sdeMultiple, 2.2);
  assert.equal(U.BENCHMARKS.software.ebitdaMultiple, 9.0);
  assert.equal(U.BENCHMARKS.ecommerce.sdeMultiple, 3.0);
  assert.equal(Object.keys(U.BENCHMARKS).length, 15);
});

test("indicative valuation uses SDE benchmark", () => {
  const v = U.indicativeValuation({ earnings: 100000, earningsBasis: "sde", industry: "retail" });
  assert.equal(v.mid, 230000);
  assert.equal(v.low, Math.round(230000 * 0.75));
  assert.equal(v.high, Math.round(230000 * 1.25));
  assert.equal(v.benchmarkMultiple, 2.3);
});

test("EBITDA basis uses EBITDA multiple", () => {
  const v = U.indicativeValuation({ earnings: 100000, earningsBasis: "ebitda", industry: "manufacturing" });
  assert.equal(v.mid, 550000);
});

test("revenue-only fallback", () => {
  const v = U.indicativeValuation({ revenue: 1000000, industry: "ecommerce" });
  assert.equal(v.method, "revenue_multiple");
  assert.equal(v.mid, 1100000);
});

test("no figures → null valuation", () => {
  assert.equal(U.indicativeValuation({ industry: "other" }), null);
  assert.equal(U.indicativeValuation({ earnings: 0, revenue: 0 }), null);
  assert.equal(U.indicativeValuation({ earnings: -5 }), null);
});

test("verdicts: underpriced / fair / overpriced", () => {
  const val = { low: 75000, mid: 100000, high: 125000 };
  assert.equal(U.verdict(50000, val).verdict, "Underpriced");
  assert.equal(U.verdict(100000, val).verdict, "Fair");
  assert.equal(U.verdict(125000, val).verdict, "Fair");
  assert.equal(U.verdict(200000, val).verdict, "Overpriced");
});

test("verdict edge cases: zero / missing asking price, no valuation", () => {
  const val = { low: 75000, mid: 100000, high: 125000 };
  assert.equal(U.verdict(0, val).verdict, null);
  assert.equal(U.verdict(null, val).verdict, null);
  assert.equal(U.verdict(100, null).verdict, null);
});

test("asking multiple", () => {
  assert.equal(U.askingMultiple(300000, 100000, null).multiple, 3);
  assert.equal(U.askingMultiple(300000, null, 600000).basis, "revenue");
  assert.equal(U.askingMultiple(0, 100000, null).multiple, null);
  assert.equal(U.askingMultiple(300000, 0, 0).multiple, null);
});

test("DSCR matches amortising loan math", () => {
  // Loan 800,000 at 9% over 7 years → monthly ≈ 12,871.26, annual ≈ 154,455
  const d = U.computeDscr(1000000, 250000, { downPaymentPct: 20, interestRatePct: 9, termYears: 7 });
  assert.equal(d.loanAmount, 800000);
  assert.ok(Math.abs(d.monthlyPayment - 12871) <= 1, String(d.monthlyPayment));
  assert.ok(Math.abs(d.dscr - 1.62) < 0.01, String(d.dscr));
  assert.equal(d.status, "pass");
});

test("DSCR zero interest", () => {
  const d = U.computeDscr(120000, 24000, { downPaymentPct: 0, interestRatePct: 0, termYears: 10 });
  assert.equal(d.annualDebtService, 12000);
  assert.equal(d.dscr, 2);
});

test("DSCR statuses: tight and fail (high leverage)", () => {
  const tight = U.computeDscr(1000000, 170000, { downPaymentPct: 20, interestRatePct: 9, termYears: 7 });
  assert.equal(tight.status, "tight");
  const fail = U.computeDscr(1000000, 50000, { downPaymentPct: 0, interestRatePct: 12, termYears: 5 });
  assert.equal(fail.status, "fail");
});

test("DSCR edge cases", () => {
  assert.equal(U.computeDscr(1000000, 0, {}).status, "fail");
  assert.equal(U.computeDscr(1000000, -1000, {}).status, "fail");
  assert.equal(U.computeDscr(0, 100000, {}).status, "unavailable");
  assert.equal(U.computeDscr(null, 100000, {}).status, "unavailable");
  assert.equal(U.computeDscr(500000, null, {}).status, "unavailable");
  assert.equal(U.computeDscr(500000, 100000, { downPaymentPct: 100 }).status, "no_debt");
  assert.equal(U.computeDscr(500000, 100000, { downPaymentPct: 150 }).status, "unavailable");
  assert.equal(U.computeDscr(500000, 100000, { interestRatePct: -1 }).status, "unavailable");
  assert.equal(U.computeDscr(500000, 100000, { termYears: 0 }).status, "unavailable");
  assert.equal(U.computeDscr(500000, 100000, { termYears: "abc" }).status, "unavailable");
});

test("analyseLocal produces full result", () => {
  const r = U.analyseLocal({ askingPrice: 250000, revenue: 624000, earnings: 125000, earningsBasis: "net_profit", industry: "hospitality", currency: "AUD" });
  assert.equal(r.source, "indicative");
  assert.ok(["Underpriced", "Fair", "Overpriced"].includes(r.verdict));
  assert.ok(r.valuation.mid > 0);
  assert.ok(r.askingMultiple > 0);
  assert.ok(r.dscr.dscr > 0);
});
