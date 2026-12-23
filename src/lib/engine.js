// Indicative valuation, verdict and DSCR engine.
// Calibrated to Utopia Value's industry benchmark multiples. Used when no API
// key is saved, and always used for the asking-price verdict comparison.

var UVDC = globalThis.UVDC || (globalThis.UVDC = {});

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const finitePos = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;

UVDC.earningsBasisLabel = function (basis) {
  return (
    {
      sde: "SDE",
      cash_flow: "cash flow (SDE)",
      ebitda: "EBITDA",
      net_profit: "net profit",
      monthly_profit: "annualised profit",
    }[basis] || "earnings"
  );
};

/**
 * Indicative valuation.
 * input: { askingPrice, revenue, earnings, earningsBasis, industry }
 * Returns { low, mid, high, method, benchmarkMultiple, basisLabel, notes[] } or null.
 */
UVDC.indicativeValuation = function (input) {
  const industry = UVDC.isIndustry(input.industry) ? input.industry : "other";
  const b = UVDC.BENCHMARKS[industry];
  const revenue = finitePos(input.revenue) ? input.revenue : null;
  const earnings = finitePos(input.earnings) ? input.earnings : null;
  const basis = input.earningsBasis || "sde";
  const notes = [];

  let mid = null;
  let method = null;
  let benchmarkMultiple = null;
  let spread = 0.3;

  if (earnings) {
    if (basis === "ebitda") {
      benchmarkMultiple = b.ebitdaMultiple;
      mid = earnings * b.ebitdaMultiple;
      method = "ebitda_multiple";
    } else {
      benchmarkMultiple = b.sdeMultiple;
      mid = earnings * b.sdeMultiple;
      method = "sde_multiple";
    }
    // Size adjustment used by Utopia Value's comparable-transactions method.
    if (revenue) {
      const size = revenue < 1_000_000 ? 0.9 : revenue < 5_000_000 ? 0.95 : revenue < 20_000_000 ? 1.0 : 1.05;
      mid *= size;
      benchmarkMultiple *= size;
    }
    if (revenue && earnings > revenue) notes.push("Earnings exceed revenue — please check the figures.");
    spread = 0.25;
  } else if (revenue) {
    benchmarkMultiple = b.revenueMultiple;
    mid = revenue * b.revenueMultiple;
    method = "revenue_multiple";
    spread = 0.35;
    notes.push("No earnings figure found — estimated from revenue only, which is less reliable.");
  } else {
    return null;
  }
  void clamp;

  return {
    low: Math.round(mid * (1 - spread)),
    mid: Math.round(mid),
    high: Math.round(mid * (1 + spread)),
    method,
    benchmarkMultiple: benchmarkMultiple === null ? null : Math.round(benchmarkMultiple * 100) / 100,
    basisLabel: earnings ? UVDC.earningsBasisLabel(basis) : "revenue",
    industry,
    notes,
  };
};

/**
 * Verdict comparing asking price with the indicative range.
 * Underpriced: asking < low; Overpriced: asking > high; otherwise Fair.
 */
UVDC.verdict = function (askingPrice, valuation) {
  if (!valuation || !finitePos(valuation.mid)) {
    return { verdict: null, rationale: "Enter revenue or cash flow to estimate an indicative value." };
  }
  if (!finitePos(askingPrice)) {
    return { verdict: null, rationale: "Asking price not disclosed — enter it to see a verdict." };
  }
  const ratio = askingPrice / valuation.mid;
  const pct = Math.round(Math.abs(1 - ratio) * 100);
  if (askingPrice < valuation.low) {
    return {
      verdict: "Underpriced",
      ratio,
      rationale: "Asking price is about " + pct + "% below the indicative mid-point and under the low end of the range.",
    };
  }
  if (askingPrice > valuation.high) {
    return {
      verdict: "Overpriced",
      ratio,
      rationale: "Asking price is about " + pct + "% above the indicative mid-point and over the high end of the range.",
    };
  }
  return {
    verdict: "Fair",
    ratio,
    rationale:
      ratio >= 1
        ? "Asking price sits within the indicative range (" + pct + "% above the mid-point)."
        : "Asking price sits within the indicative range (" + pct + "% below the mid-point).",
  };
};

/** Asking multiple = asking price / earnings (or revenue). */
UVDC.askingMultiple = function (askingPrice, earnings, revenue) {
  if (!finitePos(askingPrice)) return { multiple: null, basis: null };
  if (finitePos(earnings)) return { multiple: askingPrice / earnings, basis: "earnings" };
  if (finitePos(revenue)) return { multiple: askingPrice / revenue, basis: "revenue" };
  return { multiple: null, basis: null };
};

function monthlyPayment(principal, annualRatePct, years) {
  const r = annualRatePct / 100 / 12;
  const n = years * 12;
  if (n <= 0) return 0;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

/**
 * DSCR on the same basis as POST /api/v1/loan-serviceability:
 * annual earnings / annual debt service of an amortising loan.
 * financing: { downPaymentPct, interestRatePct, termYears }
 */
UVDC.computeDscr = function (askingPrice, earnings, financing) {
  const f = Object.assign({}, UVDC.DEFAULT_FINANCING, financing || {});
  const down = Number(f.downPaymentPct);
  const rate = Number(f.interestRatePct);
  const term = Number(f.termYears);
  const result = {
    dscr: null,
    status: null, // pass | tight | fail | no_debt | unavailable
    loanAmount: null,
    annualDebtService: null,
    monthlyPayment: null,
    target: UVDC.DSCR_TARGET,
    financing: { downPaymentPct: down, interestRatePct: rate, termYears: term },
    note: null,
  };
  if (!(down >= 0 && down <= 100) || !(rate >= 0 && rate <= 50) || !(term >= 1 && term <= 40)) {
    result.status = "unavailable";
    result.note = "Check the financing assumptions (deposit 0–100%, rate 0–50%, term 1–40 years).";
    return result;
  }
  if (!finitePos(askingPrice)) {
    result.status = "unavailable";
    result.note = "DSCR needs an asking price.";
    return result;
  }
  if (typeof earnings !== "number" || !Number.isFinite(earnings)) {
    result.status = "unavailable";
    result.note = "DSCR needs a cash flow / earnings figure.";
    return result;
  }
  const loan = askingPrice * (1 - down / 100);
  result.loanAmount = Math.round(loan);
  if (loan <= 0) {
    result.status = "no_debt";
    result.annualDebtService = 0;
    result.monthlyPayment = 0;
    result.note = "No borrowing assumed at a 100% deposit.";
    return result;
  }
  const mp = monthlyPayment(loan, rate, term);
  const ads = mp * 12;
  result.monthlyPayment = Math.round(mp);
  result.annualDebtService = Math.round(ads);
  if (earnings <= 0) {
    result.dscr = Math.round((earnings / ads) * 100) / 100;
    result.status = "fail";
    result.note = "Earnings are zero or negative, so debt cannot be serviced from trading.";
    return result;
  }
  const dscr = Math.round((earnings / ads) * 100) / 100;
  result.dscr = dscr;
  result.status = dscr >= UVDC.DSCR_TARGET ? "pass" : dscr >= 1.0 ? "tight" : "fail";
  return result;
};

/** Full local analysis used with no API key. */
UVDC.analyseLocal = function (input) {
  const valuation = UVDC.indicativeValuation(input);
  const v = UVDC.verdict(input.askingPrice, valuation);
  const am = UVDC.askingMultiple(input.askingPrice, input.earnings, input.revenue);
  const dscr = UVDC.computeDscr(input.askingPrice, input.earnings, input.financing);
  return {
    source: "indicative",
    currency: input.currency || "USD",
    valuation,
    verdict: v.verdict,
    rationale: v.rationale,
    askingMultiple: am.multiple,
    askingMultipleBasis: am.basis,
    dscr,
  };
};
