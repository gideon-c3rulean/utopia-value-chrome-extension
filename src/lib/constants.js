// Utopia Value DealCheck — shared constants and pure helpers.
// Plain script (no imports) so it can be concatenated into the MV3 content
// script, loaded by the service worker via importScripts, and evaluated in
// Node tests.

var UVDC = globalThis.UVDC || (globalThis.UVDC = {});

UVDC.VERSION = "1.0.0";
UVDC.API_BASE = "https://utopiavalue.co/api/v1";
UVDC.SITE_ORIGIN = "https://utopiavalue.co";
UVDC.STORAGE_KEY_API = "uvdc_api_key";
UVDC.STORAGE_KEY_PREFS = "uvdc_prefs";

UVDC.CTA_PRO_URL =
  "https://utopiavalue.co/pricing?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck";
UVDC.CTA_PDF_URL =
  "https://utopiavalue.co/?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck";
UVDC.FULL_VALUATION_URL =
  "https://utopiavalue.co/?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck";
UVDC.DEVELOPERS_URL =
  "https://utopiavalue.co/developers?utm_source=chrome_ext&utm_medium=extension&utm_campaign=dealcheck";

UVDC.DISCLAIMER = "Indicative sanity check — not a formal valuation.";

UVDC.CURRENCIES = ["USD", "AUD", "GBP", "EUR", "CAD", "NZD"];

// Utopia Value industry benchmark multiples (mirrors utopiavalue.co engine).
UVDC.INDUSTRIES = [
  { value: "software", label: "Software / SaaS" },
  { value: "ecommerce", label: "E-commerce" },
  { value: "professional_services", label: "Professional services" },
  { value: "healthcare", label: "Healthcare & medical" },
  { value: "manufacturing", label: "Manufacturing" },
  { value: "construction", label: "Construction & trades" },
  { value: "retail", label: "Retail" },
  { value: "hospitality", label: "Hospitality & food" },
  { value: "logistics", label: "Transport & logistics" },
  { value: "agriculture", label: "Agriculture" },
  { value: "real_estate", label: "Real estate services" },
  { value: "education", label: "Education & training" },
  { value: "media", label: "Media & marketing" },
  { value: "financial_services", label: "Financial services" },
  { value: "other", label: "Other" },
];

UVDC.BENCHMARKS = {
  software: { ebitdaMultiple: 9.0, sdeMultiple: 4.0, revenueMultiple: 3.0 },
  ecommerce: { ebitdaMultiple: 5.0, sdeMultiple: 3.0, revenueMultiple: 1.1 },
  professional_services: { ebitdaMultiple: 5.0, sdeMultiple: 2.6, revenueMultiple: 0.9 },
  healthcare: { ebitdaMultiple: 6.5, sdeMultiple: 3.0, revenueMultiple: 1.2 },
  manufacturing: { ebitdaMultiple: 5.5, sdeMultiple: 3.0, revenueMultiple: 0.8 },
  construction: { ebitdaMultiple: 4.0, sdeMultiple: 2.4, revenueMultiple: 0.5 },
  retail: { ebitdaMultiple: 4.0, sdeMultiple: 2.3, revenueMultiple: 0.45 },
  hospitality: { ebitdaMultiple: 3.8, sdeMultiple: 2.2, revenueMultiple: 0.5 },
  logistics: { ebitdaMultiple: 4.5, sdeMultiple: 2.7, revenueMultiple: 0.6 },
  agriculture: { ebitdaMultiple: 5.0, sdeMultiple: 2.8, revenueMultiple: 1.0 },
  real_estate: { ebitdaMultiple: 5.5, sdeMultiple: 2.8, revenueMultiple: 1.3 },
  education: { ebitdaMultiple: 5.5, sdeMultiple: 2.8, revenueMultiple: 1.1 },
  media: { ebitdaMultiple: 5.0, sdeMultiple: 2.6, revenueMultiple: 1.0 },
  financial_services: { ebitdaMultiple: 6.0, sdeMultiple: 3.0, revenueMultiple: 1.8 },
  other: { ebitdaMultiple: 4.5, sdeMultiple: 2.5, revenueMultiple: 0.8 },
};

UVDC.DEFAULT_FINANCING = { downPaymentPct: 20, interestRatePct: 9, termYears: 7 };
UVDC.DSCR_TARGET = 1.25;

UVDC.isIndustry = function (key) {
  return typeof key === "string" && Object.prototype.hasOwnProperty.call(UVDC.BENCHMARKS, key);
};

UVDC.industryLabel = function (key) {
  for (const i of UVDC.INDUSTRIES) if (i.value === key) return i.label;
  return "Other";
};

UVDC.isCurrency = function (c) {
  return typeof c === "string" && UVDC.CURRENCIES.includes(c.toUpperCase());
};

UVDC.formatMoney = function (value, currency) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const cur = UVDC.isCurrency(currency) ? currency.toUpperCase() : "USD";
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: cur,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 0,
    }).format(Math.round(value)) + (cur === "USD" ? "" : " " + cur);
  } catch {
    return cur + " " + Math.round(value).toLocaleString("en");
  }
};

UVDC.formatCompact = function (value, currency) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const cur = UVDC.isCurrency(currency) ? currency.toUpperCase() : "USD";
  const abs = Math.abs(value);
  let s;
  if (abs >= 1e9) s = (value / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
  else if (abs >= 1e6) s = (value / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
  else if (abs >= 1e4) s = Math.round(value / 1e3) + "k";
  else s = Math.round(value).toLocaleString("en");
  const sym = { USD: "$", AUD: "A$", GBP: "£", EUR: "€", CAD: "C$", NZD: "NZ$" }[cur] || cur + " ";
  return sym + s;
};

UVDC.formatMultiple = function (n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toFixed(2).replace(/\.?0+$/, "") + "×";
};
