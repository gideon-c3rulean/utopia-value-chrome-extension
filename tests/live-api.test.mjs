// Live read-only smoke test against https://utopiavalue.co/api/v1.
// Only GETs, plus one unauthenticated POST that must be rejected (no key issued).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadLib } from "./helpers.mjs";

const U = loadLib();
const live = process.env.UVDC_LIVE !== "0";

test("live: GET /api/v1/methods is public and lists Utopia Value industries", { skip: !live }, async () => {
  const res = await fetch("https://utopiavalue.co/api/v1/methods");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const json = await res.json();
  const keys = json.industries.map((i) => i.value).sort();
  assert.deepEqual(keys, Object.keys(U.BENCHMARKS).sort());
  const list = await U.fetchIndustries();
  assert.equal(list.length, 15);
});

test("live: calculation endpoints require an API key", { skip: !live }, async () => {
  for (const p of ["quick-estimate", "valuation", "loan-serviceability"]) {
    const res = await fetch("https://utopiavalue.co/api/v1/" + p, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revenue: 1 }),
    });
    assert.equal(res.status, 401, p);
    const j = await res.json();
    assert.equal(j.error, "missing_api_key");
  }
});

test("live: invalid key is handled gracefully with indicative fallback", { skip: !live }, async () => {
  const r = await U.analyseDeal({ askingPrice: 250000, revenue: 624000, earnings: 125000, industry: "hospitality", currency: "AUD" }, "definitely-not-a-key");
  assert.equal(r.source, "indicative");
  assert.equal(r.apiStatus, "invalid_key");
  assert.ok(r.valuation.mid > 0);
});
