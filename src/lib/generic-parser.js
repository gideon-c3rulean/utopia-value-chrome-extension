// Hardened generic parser for arbitrary broker, marketplace and business-sale
// pages (used on any site when the user clicks "Run DealCheck on this page",
// and as the fallback on the supported marketplaces). Read-only DOM access.

var UVDC = globalThis.UVDC || (globalThis.UVDC = {});

(function () {
  const clean = (s) => String(s || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  const textOf = (el) => (el ? clean(el.textContent) : "");

  // Label vocabularies. Ordered by priority within each field.
  const ASKING_LABELS = [
    "asking price", "asking", "guide price", "sale price", "offer price", "list price", "listing price",
    "listed price", "investment level", "purchase price", "price guide", "asking price \\(incl\\.? [^)]*\\)",
    "price", "valuation",
  ];
  const REVENUE_LABELS = [
    "annual revenue", "gross revenue", "ttm revenue", "revenue \\(ttm\\)", "revenue ttm", "yearly revenue",
    "annual turnover", "turnover", "gross sales", "annual sales", "total revenue", "arr",
    "annual recurring revenue", "revenue", "sales", "ttm gross revenue", "last 12 months revenue",
  ];
  // Earnings labels ordered by preference (owner-earnings measures first).
  const EARNINGS_LABELS = [
    "seller'?s discretionary earnings", "sde", "cash flow \\(sde\\)", "cash flow", "cashflow", "annual cash flow",
    "adjusted ebitda", "ebitda", "adjusted net profit", "adjusted profit", "net profit", "annual profit",
    "ttm profit", "profit \\(ttm\\)", "operating profit", "net income", "annual net profit", "profit",
    "monthly profit", "monthly net profit", "monthly cash flow",
  ];

  const PERIOD_SUFFIX = "(?:\\s*\\((?:ttm|annual|p\\.?a\\.?|per\\s+annum|yearly|ltm|monthly|per\\s+month|p\\.?m\\.?)\\))?";

  function labelRegex(labels) {
    return new RegExp("^(?:" + labels.join("|") + ")" + PERIOD_SUFFIX + "\\s*:?\\s*$", "i");
  }
  const ASKING_RE = labelRegex(ASKING_LABELS);
  const REVENUE_RE = labelRegex(REVENUE_LABELS);
  const EARNINGS_RE = labelRegex(EARNINGS_LABELS);

  function labelPriority(label, labels) {
    const l = clean(label).toLowerCase().replace(/\s*:$/, "");
    for (let i = 0; i < labels.length; i++) {
      if (new RegExp("^(?:" + labels[i] + ")", "i").test(l)) return i;
    }
    return labels.length;
  }

  function ownText(el) {
    let s = "";
    for (const n of el.childNodes) if (n.nodeType === 3) s += n.nodeValue;
    return clean(s);
  }

  const MONEY_HINT = /(?:\d|undisclosed|not disclosed|on request|poa|offers)/i;

  function valueCandidates(el) {
    const out = [];
    if (el.tagName === "DT" && el.nextElementSibling) out.push(textOf(el.nextElementSibling));
    if ((el.tagName === "TH" || el.tagName === "TD") && el.nextElementSibling) out.push(textOf(el.nextElementSibling));
    let sib = el.nextElementSibling;
    if (sib) out.push(textOf(sib));
    // Label and value inside the same element: "Asking Price: £450,000"
    const full = textOf(el);
    const own = ownText(el);
    if (full && own && full.length > own.length) out.push(clean(full.slice(full.indexOf(own) + own.length)));
    const parent = el.parentElement;
    if (parent) {
      const pt = textOf(parent);
      const lt = textOf(el);
      if (pt.length > lt.length && pt.length < 160) out.push(clean(pt.replace(lt, " ")));
      // Value in the following row/cell of grid layouts
      if (parent.nextElementSibling) out.push(textOf(parent.nextElementSibling));
      const gp = parent.parentElement;
      if (gp && gp.nextElementSibling && textOf(gp).length < 80) out.push(textOf(gp.nextElementSibling));
    }
    return out.filter((v) => v && v.length < 80 && MONEY_HINT.test(v));
  }

  function collect(doc) {
    const found = { asking: [], revenue: [], earnings: [] };
    const candidates = doc.querySelectorAll("dt, th, td, span, div, p, li, label, strong, b, h2, h3, h4, h5, dd");
    for (const el of candidates) {
      let t = ownText(el);
      if (!t && el.children.length === 0) t = textOf(el);
      // Combined "Label: value" in a leaf element.
      let inlineValue = null;
      if (!t || t.length > 60) continue;
      let label = t;
      const colon = t.indexOf(":");
      if (colon > 0 && colon < t.length - 1) {
        label = clean(t.slice(0, colon));
        inlineValue = clean(t.slice(colon + 1));
      }
      const checks = [
        ["asking", ASKING_RE],
        ["revenue", REVENUE_RE],
        ["earnings", EARNINGS_RE],
      ];
      for (const [key, re] of checks) {
        if (!re.test(label)) continue;
        let value = inlineValue && MONEY_HINT.test(inlineValue) ? inlineValue : null;
        if (!value) value = valueCandidates(el)[0] || null;
        if (value) found[key].push({ label, value, order: found[key].length });
      }
    }
    return found;
  }

  const MONEY_SRC =
    "((?:(?:USD|AUD|GBP|EUR|CAD|NZD)\\s*)?(?:A\\$|AU\\$|NZ\\$|C\\$|CA\\$|US\\$|\\$|£|€)?\\s*\\d[\\d,.\\s]*(?:k|m|mil|million)?" +
    "(?:\\s*(?:-|–|to)\\s*(?:(?:USD|AUD|GBP|EUR|CAD|NZD)\\s*)?(?:A\\$|NZ\\$|C\\$|US\\$|\\$|£|€)?\\s*\\d[\\d,.\\s]*(?:k|m|million)?)?" +
    "(?:\\s*\\(?[A-Z]{3}\\)?)?(?:\\s*(?:\\/\\s*mo(?:nth)?|per\\s+month|p\\.?m\\.|monthly|\\/\\s*month|\\/\\s*yr|per\\s+(?:year|annum)|p\\.?a\\.|annually))?|undisclosed|not disclosed|available on request|poa)";

  function inlineScan(doc, labels) {
    const body = clean(doc.body ? doc.body.textContent : "");
    for (const label of labels) {
      const re = new RegExp("(?:^|[^a-z])(?:" + label + ")" + PERIOD_SUFFIX + "\\s*[:\\-–]?\\s*" + MONEY_SRC, "i");
      const m = body.match(re);
      if (m && m[1] && /\d/.test(m[1])) return { label: label.replace(/\\/g, ""), value: m[1] };
    }
    return null;
  }

  function pickBest(list, labels) {
    if (!list.length) return null;
    return list
      .slice()
      .sort((a, b) => labelPriority(a.label, labels) - labelPriority(b.label, labels) || a.order - b.order)[0];
  }

  const MONTHLY_RE = /\/\s*mo(?:nth)?\b|per\s+month|monthly|\bp\.?m\.\b|a\s+month|\/mth/i;
  const WEEKLY_RE = /\/\s*w(?:ee)?k\b|per\s+week|weekly|\bp\.?w\.\b|a\s+week/i;

  function isMonthly(label, value) {
    return MONTHLY_RE.test(label) || MONTHLY_RE.test(value);
  }

  /**
   * Scan any document for labelled listing figures.
   * Returns { asking, revenue, earnings, earningsLabel, earningsMonthly, revenueMonthly, currencyHints[] }
   */
  UVDC.genericLabelScan = function (doc) {
    const found = collect(doc);
    const out = { asking: null, revenue: null, earnings: null, earningsLabel: null, revenueMonthly: false, earningsMonthly: false, earningsWeekly: false, revenueWeekly: false };

    const a = pickBest(found.asking, ASKING_LABELS);
    if (a) out.asking = a.value;
    const r = pickBest(found.revenue, REVENUE_LABELS);
    if (r) {
      out.revenue = r.value;
      out.revenueMonthly = isMonthly(r.label, r.value);
      out.revenueWeekly = WEEKLY_RE.test(r.label + " " + r.value);
    }
    const e = pickBest(found.earnings, EARNINGS_LABELS);
    if (e) {
      out.earnings = e.value;
      out.earningsLabel = e.label;
      out.earningsMonthly = isMonthly(e.label, e.value);
      out.earningsWeekly = WEEKLY_RE.test(e.label + " " + e.value);
    }

    if (!out.asking) {
      const x = inlineScan(doc, ["asking\\s*price", "guide\\s*price", "sale\\s*price", "offer\\s*price", "investment\\s*level", "list(?:ing)?\\s*price"]);
      if (x) out.asking = x.value;
    }
    if (!out.revenue) {
      const x = inlineScan(doc, ["annual\\s+revenue", "gross\\s+revenue", "ttm\\s+revenue", "annual\\s+turnover", "turnover", "annual\\s+sales", "revenue", "arr"]);
      if (x) {
        out.revenue = x.value;
        out.revenueMonthly = isMonthly("", x.value);
      }
    }
    if (!out.earnings) {
      for (const label of ["seller'?s\\s+discretionary\\s+earnings", "sde", "cash\\s*flow", "adjusted\\s+ebitda", "ebitda", "adjusted\\s+net\\s+profit", "net\\s+profit", "annual\\s+profit", "operating\\s+profit", "monthly\\s+profit", "profit"]) {
        const x = inlineScan(doc, [label]);
        if (x) {
          out.earnings = x.value;
          out.earningsLabel = label.replace(/\\s\*|\\s\+|\\|\?/g, " ").replace(/\s+/g, " ").trim();
          out.earningsMonthly = isMonthly(out.earningsLabel, x.value);
          break;
        }
      }
    }
    return out;
  };

  UVDC.genericPeriod = { isMonthly };

  /** Apply monthly/weekly annualisation to a parsed money value. */
  UVDC.annualise = function (value, monthly, weekly) {
    if (value === null || value === undefined) return value;
    if (monthly) return Math.round(value * 12);
    if (weekly) return Math.round(value * 52);
    return value;
  };
})();
