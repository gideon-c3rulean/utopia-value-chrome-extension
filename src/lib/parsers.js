// Listing parsers for BizBuySell, BusinessesForSale, Flippa and SEEK Business,
// plus a generic label-based fallback. Parsers only READ the DOM (textContent,
// attributes) and return plain data; nothing from the page is ever written
// back as HTML.

var UVDC = globalThis.UVDC || (globalThis.UVDC = {});

const clean = (s) => String(s || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

UVDC.siteForHost = function (hostname) {
  const h = String(hostname || "").toLowerCase();
  if (/(^|\.)bizbuysell\.com$/.test(h)) return "bizbuysell";
  if (/(^|\.)businessesforsale\.com$/.test(h)) return "businessesforsale";
  if (/(^|\.)flippa\.com$/.test(h)) return "flippa";
  if (/(^|\.)seekbusiness\.com\.au$/.test(h)) return "seekbusiness";
  return "generic";
};

function textOf(el) {
  return el ? clean(el.textContent) : "";
}

function jsonLdObjects(doc) {
  const out = [];
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(s.textContent || "null");
      const stack = Array.isArray(data) ? data.slice() : [data];
      while (stack.length) {
        const item = stack.shift();
        if (!item || typeof item !== "object") continue;
        out.push(item);
        if (Array.isArray(item["@graph"])) stack.push(...item["@graph"]);
      }
    } catch {
      /* ignore malformed JSON-LD */
    }
  }
  return out;
}

function jsonLdOffer(doc) {
  for (const o of jsonLdObjects(doc)) {
    const offers = Array.isArray(o.offers) ? o.offers[0] : o.offers;
    if (offers && offers.price !== undefined && offers.price !== null && offers.price !== "") {
      const price = Number(String(offers.price).replace(/[^\d.]/g, ""));
      if (Number.isFinite(price) && price > 0) {
        return { price, currency: offers.priceCurrency ? String(offers.priceCurrency).toUpperCase() : null };
      }
    }
  }
  return null;
}

function jsonLdCategory(doc) {
  for (const o of jsonLdObjects(doc)) {
    if (typeof o.category === "string" && o.category) return o.category;
  }
  return null;
}

function metaContent(doc, selector) {
  const el = doc.querySelector(selector);
  return el ? clean(el.getAttribute("content")) : "";
}

function pageTitle(doc) {
  const h1 = doc.querySelector("h1");
  return textOf(h1) || metaContent(doc, 'meta[property="og:title"]') || clean(doc.title);
}

/**
 * Generic label → value lookup. Finds an element whose own text is a label
 * (e.g. "Cash Flow:") and returns the text of its value neighbour.
 */
const LABEL_PATTERNS = {
  asking: /^(asking\s*price|asking|price|investment\s*level|sale\s*price|list\s*price)\s*:?$/i,
  revenue: /^(gross\s*revenue|annual\s*revenue|revenue|turnover|annual\s*turnover|sales|annual\s*sales|gross\s*sales|ttm\s*revenue|total\s*revenue)\s*:?$/i,
  earnings: /^(cash\s*flow|cashflow|sde|seller'?s\s*discretionary\s*earnings|ebitda|adjusted\s*ebitda|net\s*profit|annual\s*profit|profit|net\s*income)\s*:?$/i,
};

function ownText(el) {
  let s = "";
  for (const n of el.childNodes) if (n.nodeType === 3) s += n.nodeValue;
  return clean(s);
}

function valueNear(el) {
  // dt → dd, label → next sibling, otherwise parent text minus label.
  if (el.tagName === "DT" && el.nextElementSibling) return textOf(el.nextElementSibling);
  let sib = el.nextElementSibling;
  if (sib && textOf(sib)) return textOf(sib);
  const parent = el.parentElement;
  if (parent) {
    const pt = textOf(parent);
    const lt = textOf(el);
    if (pt.length > lt.length) return clean(pt.replace(lt, " "));
  }
  return "";
}

UVDC.genericLabelScan = function (doc) {
  const found = { asking: null, revenue: null, earnings: null, earningsLabel: null };
  const candidates = doc.querySelectorAll("dt, th, span, div, p, li, label, strong, b, td, h3, h4");
  for (const el of candidates) {
    const t = ownText(el) || (el.children.length === 0 ? textOf(el) : "");
    if (!t || t.length > 40) continue;
    for (const key of ["asking", "revenue", "earnings"]) {
      if (found[key]) continue;
      if (LABEL_PATTERNS[key].test(t)) {
        const v = valueNear(el);
        if (v) {
          found[key] = v;
          if (key === "earnings") found.earningsLabel = t;
        }
      }
    }
  }
  // Inline "Label: value" in single text blocks.
  if (!found.asking || !found.revenue || !found.earnings) {
    const body = clean(doc.body ? doc.body.textContent : "");
    const inline = (labelRe) => {
      const re = new RegExp(labelRe + "\\s*:?\\s*((?:(?:USD|AUD|GBP|EUR|CAD|NZD)\\s*)?(?:A\\$|NZ\\$|C\\$|US\\$|\\$|£|€)?\\s*[\\d][\\d,.\\s]*(?:k|m)?(?:\\s*(?:-|–|to)\\s*(?:\\$|£|€)?\\s*[\\d][\\d,.\\s]*(?:k|m|million)?)?(?:\\s*\\(?[A-Z]{3}\\)?)?|undisclosed|not disclosed|available on request|poa)", "i");
      const m = body.match(re);
      return m ? m[1] : null;
    };
    if (!found.asking) found.asking = inline("(?:asking\\s*price|investment\\s*level)");
    if (!found.revenue) found.revenue = inline("(?:gross\\s*revenue|annual\\s*revenue|turnover|revenue)");
    if (!found.earnings) {
      for (const [label, re] of [["Cash Flow", "cash\\s*flow"], ["EBITDA", "\\bebitda"], ["Net Profit", "net\\s*profit"], ["SDE", "\\bsde"]]) {
        const v = inline(re);
        if (v) { found.earnings = v; found.earningsLabel = label; break; }
      }
    }
  }
  return found;
};

function basisFromLabel(label) {
  const l = String(label || "").toLowerCase();
  if (/ebitda/.test(l)) return "ebitda";
  if (/sde|discretionary/.test(l)) return "sde";
  if (/cash\s*flow|cashflow/.test(l)) return "cash_flow";
  if (/profit|income/.test(l)) return "net_profit";
  return "sde";
}

function emptyResult(site) {
  return {
    site,
    title: "",
    askingPrice: null,
    askingText: null,
    revenue: null,
    revenueText: null,
    earnings: null,
    earningsText: null,
    earningsBasis: null,
    currency: null,
    industry: "other",
    categoryText: null,
    isListing: false,
    notes: [],
  };
}

function applyMoney(result, field, textKey, text) {
  if (!text) return;
  const p = UVDC.parseMoney(text);
  result[textKey] = clean(text).slice(0, 80);
  if (p.value !== null) result[field] = Math.round(p.value);
  if (p.range) result.notes.push(field === "askingPrice" ? "Asking price shown as a range — midpoint used." : "A figure was shown as a range — midpoint used.");
  if (!result.currency && p.currency) result.currency = p.currency;
}

// ---------------------------------------------------------------- BizBuySell
function parseBizBuySell(doc, result) {
  const scan = UVDC.genericLabelScan(doc);
  // BizBuySell uses <span> labels followed by value text in the same block.
  const byLabel = (labels) => {
    for (const el of doc.querySelectorAll("span, p, dt, div, td, li")) {
      const t = textOf(el);
      if (t.length > 60) continue;
      for (const label of labels) {
        const re = new RegExp("^" + label + "\\s*:?\\s*(.*)$", "i");
        const m = t.match(re);
        if (m) {
          if (m[1] && /\d|undisclosed|not disclosed/i.test(m[1])) return m[1];
          const v = valueNear(el);
          if (v) return v;
        }
      }
    }
    return null;
  };
  applyMoney(result, "askingPrice", "askingText", byLabel(["asking\\s*price"]) || scan.asking);
  applyMoney(result, "revenue", "revenueText", byLabel(["gross\\s*revenue", "revenue"]) || scan.revenue);
  const ebitda = byLabel(["ebitda"]);
  const cf = byLabel(["cash\\s*flow"]);
  if (cf && UVDC.parseMoney(cf).value !== null) {
    applyMoney(result, "earnings", "earningsText", cf);
    result.earningsBasis = "cash_flow";
  } else if (ebitda && UVDC.parseMoney(ebitda).value !== null) {
    applyMoney(result, "earnings", "earningsText", ebitda);
    result.earningsBasis = "ebitda";
  } else if (scan.earnings) {
    applyMoney(result, "earnings", "earningsText", scan.earnings);
    result.earningsBasis = basisFromLabel(scan.earningsLabel);
  }
  const crumbs = Array.from(doc.querySelectorAll('[class*="breadcrumb"] a, nav[aria-label*="readcrumb" i] a, ol.breadcrumb li'))
    .map(textOf)
    .filter(Boolean);
  result.categoryText = crumbs.length ? crumbs.join(" > ") : null;
  result.isListing = /\/business-opportunity\//i.test(doc.location ? doc.location.pathname : "") || result.askingPrice !== null || !!result.askingText;
}

// ---------------------------------------------------------- BusinessesForSale
function bfsField(doc, selector) {
  const dl = doc.querySelector(selector);
  if (!dl) return null;
  const dd = dl.querySelector("dd");
  if (!dd) return null;
  const clone = dd.cloneNode(true);
  let currency = null;
  for (const c of clone.querySelectorAll(".currency-code")) {
    currency = currency || UVDC.detectCurrencyInText(c.textContent);
    c.remove();
  }
  return { text: textOf(clone), currency };
}

function parseBusinessesForSale(doc, result) {
  const price = bfsField(doc, ".overview-details dl.price, dl.price");
  const revenue = bfsField(doc, ".overview-details dl#revenue, dl#revenue");
  const profit = bfsField(doc, ".overview-details dl#profit, dl#profit");
  if (price) applyMoney(result, "askingPrice", "askingText", price.text);
  if (revenue) applyMoney(result, "revenue", "revenueText", revenue.text);
  if (profit) {
    applyMoney(result, "earnings", "earningsText", profit.text);
    const dt = doc.querySelector("dl#profit dt");
    result.earningsBasis = basisFromLabel(dt ? textOf(dt) : "net profit");
  }
  for (const f of [price, revenue, profit]) if (f && f.currency && !result.currency) result.currency = f.currency;
  if (!price && !revenue && !profit) {
    const scan = UVDC.genericLabelScan(doc);
    applyMoney(result, "askingPrice", "askingText", scan.asking);
    applyMoney(result, "revenue", "revenueText", scan.revenue);
    applyMoney(result, "earnings", "earningsText", scan.earnings);
    if (scan.earnings) result.earningsBasis = basisFromLabel(scan.earningsLabel);
  }
  const back = Array.from(doc.querySelectorAll("a, span, div")).map(textOf).find((t) => /^Search more .+ For Sale in /i.test(t) && t.length < 120);
  if (back) result.categoryText = back.replace(/^Search more\s+/i, "").replace(/\s+For Sale in .*$/i, "");
  result.isListing = /\.aspx$/i.test(doc.location ? doc.location.pathname : "") || !!(price || revenue || profit);
}

// --------------------------------------------------------------------- Flippa
function flippaStat(doc, label) {
  for (const el of doc.querySelectorAll("span, div, dt, p")) {
    if (el.children.length > 0) continue;
    if (textOf(el).toLowerCase() === label.toLowerCase()) {
      const box = el.parentElement;
      if (box) {
        const t = clean(textOf(box).slice(textOf(el).length));
        if (t) return t;
      }
    }
  }
  return null;
}

function parseFlippa(doc, result) {
  const offer = jsonLdOffer(doc);
  if (offer) {
    result.askingPrice = Math.round(offer.price);
    result.askingText = String(offer.price);
    if (offer.currency && UVDC.isCurrency(offer.currency)) result.currency = offer.currency;
  } else {
    const scan = UVDC.genericLabelScan(doc);
    applyMoney(result, "askingPrice", "askingText", scan.asking);
  }
  const monthlyProfit = flippaStat(doc, "Monthly Profit");
  const marginText = flippaStat(doc, "Profit Margin");
  if (monthlyProfit) {
    const p = UVDC.parseMoney(monthlyProfit);
    if (p.value !== null) {
      const perMonth = /\/\s*mo|per\s*month|monthly/i.test(monthlyProfit) || true;
      result.earnings = Math.round(perMonth ? p.value * 12 : p.value);
      result.earningsText = clean(monthlyProfit) + " × 12";
      result.earningsBasis = "monthly_profit";
      if (!result.currency && p.currency) result.currency = p.currency;
      result.notes.push("Annual profit estimated as Flippa's monthly profit × 12.");
    }
  }
  const desc = metaContent(doc, 'meta[name="description"]') || metaContent(doc, 'meta[property="og:description"]');
  const title = pageTitle(doc);
  // Revenue: explicit stat if present, else derive from displayed revenue multiple,
  // else from the listing title/description ("$766K TTM Revenue").
  const monthlyRevenue = flippaStat(doc, "Monthly Revenue");
  const annualRevenue = flippaStat(doc, "Annual Revenue") || flippaStat(doc, "Revenue (TTM)");
  if (annualRevenue && UVDC.parseMoney(annualRevenue).value !== null) {
    applyMoney(result, "revenue", "revenueText", annualRevenue);
  } else if (monthlyRevenue && UVDC.parseMoney(monthlyRevenue).value !== null) {
    result.revenue = Math.round(UVDC.parseMoney(monthlyRevenue).value * 12);
    result.revenueText = clean(monthlyRevenue) + " × 12";
  }
  if (result.revenue === null) {
    const m = (desc + " | " + title).match(/(?:(?:USD|AUD|GBP|EUR|CAD|NZD)\s*)?(?:US\$|A\$|\$|£|€)\s*([\d.,]+\s*[km]?)\+?\s*(?:in\s+)?(?:ttm|annual|yearly)\s*(?:revenue|sales|turnover)/i);
    if (m) {
      const p = UVDC.parseMoney("$" + m[1]);
      if (p.value !== null) {
        result.revenue = Math.round(p.value);
        result.revenueText = clean(m[0]);
      }
    }
  }
  if (result.revenue === null && result.askingPrice) {
    const rm = flippaStat(doc, "Revenue Multiple");
    const m = rm && rm.match(/(\d+(?:\.\d+)?)\s*x/i);
    if (m && Number(m[1]) > 0) {
      result.revenue = Math.round(result.askingPrice / Number(m[1]));
      result.revenueText = "Derived from asking price ÷ " + m[1] + "x revenue multiple";
      result.notes.push("Annual revenue derived from Flippa's displayed revenue multiple.");
    }
  }
  if (result.revenue === null) {
    const m = (title + " | " + desc).match(/(?:(?:USD|AUD|GBP|EUR|CAD|NZD)\s*)?(?:US\$|A\$|\$|£|€)\s*([\d.,]+\s*[km]?)\+?\s*(?:in\s+)?(?:ttm|annual|yearly|\/\s*yr|per\s+year)?\s*(?:revenue|sales|turnover)/i)
      || (title + " | " + desc).match(/(?:ttm|annual)\s+revenue\s*(?:of|:)?\s*(?:\$|£|€)\s*([\d.,]+\s*[km]?)/i);
    if (m) {
      const p = UVDC.parseMoney("$" + m[1]);
      if (p.value !== null) {
        result.revenue = Math.round(p.value);
        result.revenueText = clean(m[0]);
      }
    }
  }
  if (result.earnings === null) {
    const m = (title + " | " + desc).match(/(?:(?:USD|AUD)\s*)?\$\s*([\d.,]+\s*[km]?)\s*(?:sde|profit|net\s*profit|ebitda)/i);
    if (m) {
      const p = UVDC.parseMoney("$" + m[1]);
      if (p.value !== null) {
        result.earnings = Math.round(p.value);
        result.earningsText = clean(m[0]);
        result.earningsBasis = /ebitda/i.test(m[0]) ? "ebitda" : "sde";
      }
    }
  }
  void marginText;
  const ogTitle = metaContent(doc, 'meta[property="og:title"]');
  result.categoryText = [jsonLdCategory(doc), ogTitle].filter(Boolean).join(" | ") || null;
  result.isListing = !!offer || /^\/\d{5,}/.test(doc.location ? doc.location.pathname : "");
}

// -------------------------------------------------------------- SEEK Business
function seekDescriptionEarnings(text, result) {
  const t = clean(text);
  if (!t) return;
  const money = "((?:A\\$|\\$)\\s*[\\d.,]+\\s*(?:k|m|mil|million)?)";
  if (result.revenue === null) {
    const re = new RegExp("(?:annual\\s+|fy\\d{2,4}\\s+|yearly\\s+)?(?:sales|turnover|revenue)\\s*(?:of|:)?\\s*" + money + "|" + money + "\\+?\\s*(?:in\\s+|of\\s+)?(?:annual\\s+|p\\.?a\\.?\\s+)?(?:sales|turnover|revenue)", "i");
    const m = t.match(re);
    if (m) {
      const p = UVDC.parseMoney(m[1] || m[2]);
      if (p.value !== null) {
        result.revenue = Math.round(p.value);
        result.revenueText = clean(m[0]);
      }
    }
  }
  if (result.earnings === null) {
    const re = new RegExp("(?:net\\s+profit|ebitda|sde|profit)\\s*(?:of|:)?\\s*" + money + "|" + money + "\\+?\\s*(?:net\\s+profit|ebitda|sde|profit)", "i");
    const m = t.match(re);
    if (m && !/week/i.test(m[0])) {
      const p = UVDC.parseMoney(m[1] || m[2]);
      if (p.value !== null) {
        result.earnings = Math.round(p.value);
        result.earningsText = clean(m[0]);
        result.earningsBasis = /ebitda/i.test(m[0]) ? "ebitda" : /sde/i.test(m[0]) ? "sde" : "net_profit";
      }
    }
  }
}

function parseSeekBusiness(doc, result) {
  const inv = doc.querySelector(".sbus-investment-text");
  if (inv) {
    const t = clean(textOf(inv).replace(/^Investment level:\s*/i, ""));
    applyMoney(result, "askingPrice", "askingText", t);
  }
  const offer = jsonLdOffer(doc);
  if (result.askingPrice === null && offer) {
    result.askingPrice = Math.round(offer.price);
    result.askingText = String(offer.price);
  }
  if (!result.currency && offer && offer.currency && UVDC.isCurrency(offer.currency)) result.currency = offer.currency;

  // Industry breadcrumb
  for (const p of doc.querySelectorAll("p")) {
    const t = textOf(p);
    if (/^Industry:/i.test(t) || p.querySelector(".sbus-links-hdr") && /Industry/i.test(textOf(p.querySelector(".sbus-links-hdr")))) {
      result.categoryText = clean(t.replace(/^Industry:\s*/i, ""));
      break;
    }
  }
  const summary = textOf(doc.querySelector(".infoSummary")) || metaContent(doc, 'meta[name="description"]');
  seekDescriptionEarnings(summary, result);
  if (result.revenue === null || result.earnings === null) {
    const bodyText = clean(doc.body ? doc.body.textContent : "").slice(0, 20000);
    seekDescriptionEarnings(bodyText, result);
    if ((result.revenue !== null || result.earnings !== null) && !summary) {
      /* no-op */
    }
  }
  if (result.revenue !== null || result.earnings !== null) {
    // Only note when taken from prose rather than structured fields.
  }
  result.currency = result.currency || "AUD";
  result.isListing = /\/business-listing\//i.test(doc.location ? doc.location.pathname : "") || !!inv;
}

// -------------------------------------------------------------------- Generic
function parseGeneric(doc, result) {
  const offer = jsonLdOffer(doc);
  const scan = UVDC.genericLabelScan(doc);
  applyMoney(result, "askingPrice", "askingText", scan.asking);
  if (result.askingPrice === null && offer) {
    result.askingPrice = Math.round(offer.price);
    if (offer.currency) result.currency = result.currency || offer.currency;
  }
  applyMoney(result, "revenue", "revenueText", scan.revenue);
  applyMoney(result, "earnings", "earningsText", scan.earnings);
  if (scan.earnings) result.earningsBasis = basisFromLabel(scan.earningsLabel);
  result.isListing = result.askingPrice !== null || result.revenue !== null || result.earnings !== null;
}

/**
 * Parse a listing document.
 * Returns plain data; never throws on unexpected markup.
 */
UVDC.parseListing = function (doc, hostname) {
  const host = hostname || (doc.location && doc.location.hostname) || "";
  const site = UVDC.siteForHost(host);
  const result = emptyResult(site);
  try {
    result.title = pageTitle(doc).slice(0, 200);
    if (site === "bizbuysell") parseBizBuySell(doc, result);
    else if (site === "businessesforsale") parseBusinessesForSale(doc, result);
    else if (site === "flippa") parseFlippa(doc, result);
    else if (site === "seekbusiness") parseSeekBusiness(doc, result);
    else parseGeneric(doc, result);
  } catch (e) {
    result.notes.push("Some listing details could not be read automatically.");
  }
  if (!result.currency) {
    const codes = Array.from(doc.querySelectorAll(".currency-code")).map(textOf).join(" ");
    result.currency = UVDC.detectCurrencyInText(codes);
  }
  if (!result.currency) result.currency = UVDC.currencyForHost(host) || "USD";
  result.industry = UVDC.mapIndustry(result.categoryText, result.title);
  result.notes = Array.from(new Set(result.notes));
  return result;
};
