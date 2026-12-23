// Utopia Value API client. Runs in the MV3 service worker so host permissions
// (not page CORS) govern requests. Never sends listing URLs or page content —
// only the numeric inputs needed for the calculation.

var UVDC = globalThis.UVDC || (globalThis.UVDC = {});

const TIMEOUT_MS = 12000;

async function apiFetch(path, { method = "GET", apiKey = null, body = null, fetchImpl = fetch } = {}) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
  const headers = { Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (apiKey) headers["Authorization"] = "Bearer " + apiKey;
  try {
    const res = await fetchImpl(UVDC.API_BASE + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "omit",
      cache: "no-store",
      signal: controller ? controller.signal : undefined,
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json };
  } catch (e) {
    return { ok: false, status: 0, json: null, networkError: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const COUNTRY_FOR_CURRENCY = {
  USD: "United States",
  AUD: "Australia",
  GBP: "United Kingdom",
  EUR: "Ireland",
  CAD: "Canada",
  NZD: "New Zealand",
};

UVDC.buildValuationBody = function (input) {
  const currency = UVDC.isCurrency(input.currency) ? input.currency.toUpperCase() : "USD";
  const earnings = typeof input.earnings === "number" && input.earnings > 0 ? input.earnings : 0;
  let revenue = typeof input.revenue === "number" && input.revenue > 0 ? input.revenue : 0;
  // The engine reconstructs EBITDA from revenue − costs; if revenue is not
  // disclosed, use earnings as the revenue floor so EBITDA is not clamped.
  if (revenue < earnings) revenue = earnings;
  return {
    businessName: "Listing",
    country: COUNTRY_FOR_CURRENCY[currency] || "Unspecified",
    currency,
    industry: UVDC.isIndustry(input.industry) ? input.industry : "other",
    revenue,
    ebitda: earnings,
  };
};

UVDC.buildDscrBody = function (input) {
  const f = Object.assign({}, UVDC.DEFAULT_FINANCING, input.financing || {});
  const loan = input.askingPrice * (1 - Number(f.downPaymentPct) / 100);
  return {
    netOperatingIncome: Math.max(0, Number(input.earnings) || 0),
    proposedLoanAmount: Math.max(0, Math.round(loan)),
    annualInterestRate: Number(f.interestRatePct),
    termYears: Number(f.termYears),
    targetDscr: UVDC.DSCR_TARGET,
    currency: UVDC.isCurrency(input.currency) ? input.currency.toUpperCase() : "USD",
  };
};

/** Public, unauthenticated: GET /api/v1/methods (industry list). */
UVDC.fetchIndustries = async function (fetchImpl) {
  const r = await apiFetch("/methods", { fetchImpl });
  if (!r.ok || !r.json || !Array.isArray(r.json.industries)) return null;
  const list = r.json.industries
    .filter((i) => i && UVDC.isIndustry(i.value))
    .map((i) => ({ value: i.value, label: String(i.label || i.value).slice(0, 60) }));
  return list.length ? list : null;
};

/** Validate a saved key with a minimal authenticated call. */
UVDC.testApiKey = async function (apiKey, fetchImpl) {
  if (!apiKey || typeof apiKey !== "string") return { ok: false, status: "empty", message: "Enter an API key first." };
  const r = await apiFetch("/quick-estimate", {
    method: "POST",
    apiKey: apiKey.trim(),
    body: { industry: "other", revenue: 500000, ebitda: 120000, currency: "USD" },
    fetchImpl,
  });
  if (r.ok && r.json && typeof r.json.preferred === "number") {
    return { ok: true, status: "valid", message: "API key works. Live Utopia Value results will be used." };
  }
  if (r.status === 401) return { ok: false, status: "invalid", message: "This API key was rejected or has expired." };
  if (r.status === 429) return { ok: false, status: "rate_limited", message: "Rate limit reached for this key. Try again later." };
  if (r.networkError) return { ok: false, status: "network", message: "Could not reach utopiavalue.co. Check your connection." };
  return { ok: false, status: "error", message: "Unexpected response from utopiavalue.co (" + r.status + ")." };
};

/**
 * Analyse a deal. Always computes the local indicative result; when an API
 * key is present, replaces the valuation range / DSCR with live API results.
 * Never surfaces raw auth errors — falls back to the indicative engine.
 */
UVDC.analyseDeal = async function (input, apiKey, fetchImpl) {
  const local = UVDC.analyseLocal(input);
  local.sourceLabel = "Indicative sanity check (built-in Utopia Value benchmarks)";
  local.apiStatus = apiKey ? "pending" : "no_key";
  if (!apiKey) return local;

  const notes = [];
  let usedApi = false;

  const vBody = UVDC.buildValuationBody(input);
  if (vBody.revenue > 0) {
    const vr = await apiFetch("/quick-estimate", { method: "POST", apiKey, body: vBody, fetchImpl });
    if (vr.ok && vr.json && typeof vr.json.preferred === "number" && vr.json.preferred >= 0) {
      const low = Number(vr.json.low);
      const high = Number(vr.json.high);
      const mid = Number(vr.json.preferred);
      local.valuation = Object.assign({}, local.valuation || {}, {
        low: Number.isFinite(low) ? Math.round(low) : Math.round(mid * 0.75),
        mid: Math.round(mid),
        high: Number.isFinite(high) ? Math.round(high) : Math.round(mid * 1.25),
        method: "utopia_quick_estimate",
        notes: (local.valuation && local.valuation.notes) || [],
      });
      const v = UVDC.verdict(input.askingPrice, local.valuation);
      local.verdict = v.verdict;
      local.rationale = v.rationale;
      usedApi = true;
    } else if (vr.status === 401) {
      notes.push("Saved API key was rejected or has expired — showing the indicative sanity check. Update the key in Settings.");
      local.apiStatus = "invalid_key";
    } else if (vr.status === 429) {
      notes.push("API rate limit reached — showing the indicative sanity check.");
      local.apiStatus = "rate_limited";
    } else {
      notes.push("Live API unavailable right now — showing the indicative sanity check.");
      local.apiStatus = "unavailable";
    }
  }

  const d = local.dscr;
  if (local.apiStatus === "pending" && d && d.loanAmount > 0 && typeof input.earnings === "number" && input.earnings >= 0 && input.askingPrice > 0) {
    const dr = await apiFetch("/loan-serviceability", { method: "POST", apiKey, body: UVDC.buildDscrBody(input), fetchImpl });
    if (dr.ok && dr.json && (typeof dr.json.dscr === "number" || dr.json.dscr === null)) {
      if (typeof dr.json.dscr === "number") {
        d.dscr = Math.round(dr.json.dscr * 100) / 100;
        d.status = d.dscr >= UVDC.DSCR_TARGET ? "pass" : d.dscr >= 1 ? "tight" : "fail";
      }
      if (typeof dr.json.proposedAnnualDebtService === "number") d.annualDebtService = dr.json.proposedAnnualDebtService;
      if (typeof dr.json.proposedMonthlyPayment === "number") d.monthlyPayment = dr.json.proposedMonthlyPayment;
      d.source = "api";
      usedApi = true;
    }
  }

  if (usedApi) {
    local.source = "api";
    local.sourceLabel = "Live Utopia Value API result";
    if (local.apiStatus === "pending") local.apiStatus = "ok";
  }
  local.notes = notes;
  return local;
};
