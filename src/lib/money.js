// Money / currency parsing for listing text.

var UVDC = globalThis.UVDC || (globalThis.UVDC = {});

UVDC.UNDISCLOSED_RE =
  /\b(undisclosed|not\s+disclosed|on\s+request|upon\s+request|poa|p\.o\.a\.?|price\s+on\s+application|contact\s+(?:agent|broker|us|seller)|offers?\s+(?:invited|above|over)|negotiable|expression[s]?\s+of\s+interest|eoi|tender|n\/a|confidential)\b/i;

/** Detect an explicit currency marker in text. Returns ISO code or null. */
UVDC.detectCurrencyInText = function (text) {
  if (!text) return null;
  const t = String(text);
  if (/\bAUD\b|\bA\$|\bAU\$/i.test(t)) return "AUD";
  if (/\bNZD\b|\bNZ\$/i.test(t)) return "NZD";
  if (/\bCAD\b|\bC\$|\bCA\$|\bCDN\$/i.test(t)) return "CAD";
  if (/\bUSD\b|\bUS\$/i.test(t)) return "USD";
  if (/\bGBP\b|£/.test(t)) return "GBP";
  if (/\bEUR\b|€/.test(t)) return "EUR";
  return null;
};

/** Default currency from the listing site hostname. */
UVDC.currencyForHost = function (hostname) {
  const h = String(hostname || "").toLowerCase();
  if (/(^|\.)seekbusiness\.com\.au$/.test(h)) return "AUD";
  if (/(^|\.)businessesforsale\.com$/.test(h)) {
    if (/^(australia|au)\./.test(h)) return "AUD";
    if (/^(uk|gb)\./.test(h)) return "GBP";
    if (/^(canada|ca)\./.test(h)) return "CAD";
    if (/^(newzealand|nz)\./.test(h)) return "NZD";
    if (/^(ireland|ie|germany|de|france|fr|spain|es)\./.test(h)) return "EUR";
    return null; // www / global: rely on the page's own currency code
  }
  if (/(^|\.)bizbuysell\.com$/.test(h)) return "USD";
  if (/(^|\.)flippa\.com$/.test(h)) return "USD";
  // Country-code TLDs of arbitrary broker / marketplace sites.
  if (/\.(?:com\.au|net\.au|org\.au|au)$/.test(h)) return "AUD";
  if (/\.(?:co\.uk|org\.uk|me\.uk|uk)$/.test(h)) return "GBP";
  if (/\.(?:co\.nz|net\.nz|org\.nz|nz)$/.test(h)) return "NZD";
  if (/\.ca$/.test(h)) return "CAD";
  if (/\.(?:eu|de|fr|es|it|nl|ie|be|at|pt|fi)$/.test(h)) return "EUR";
  return null;
};

const MULTIPLIERS = { k: 1e3, thousand: 1e3, m: 1e6, mil: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };

// One money token: optional currency prefix, number, optional suffix.
const TOKEN_SRC =
  "(?:(?:USD|AUD|GBP|EUR|CAD|NZD)\\s*)?(?:A\\$|AU\\$|NZ\\$|C\\$|CA\\$|US\\$|\\$|£|€)?\\s*" +
  "(\\d{1,3}(?:[,\\s]\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)\\s*" +
  "(k|m|bn|b|mil|million|thousand|billion)?\\b";

function tokenToNumber(numStr, suffix) {
  const n = parseFloat(String(numStr).replace(/[,\s]/g, ""));
  if (!Number.isFinite(n)) return null;
  const mult = suffix ? MULTIPLIERS[suffix.toLowerCase()] || 1 : 1;
  return n * mult;
}

/**
 * Parse a money value from listing text.
 * Returns { value, currency, undisclosed, range, approximate } — value null when absent.
 * Ranges ("£1M - £5M") resolve to their midpoint with range:true.
 */
UVDC.parseMoney = function (text) {
  const out = { value: null, currency: null, undisclosed: false, range: false, approximate: false };
  if (text === null || text === undefined) return out;
  const t = String(text).replace(/\u00a0/g, " ").trim();
  if (!t) return out;
  out.currency = UVDC.detectCurrencyInText(t);
  if (!/\d/.test(t)) {
    out.undisclosed = UVDC.UNDISCLOSED_RE.test(t);
    return out;
  }
  // Strip percentages and "x" multiples so "3.1x" or "58%" never become money.
  const cleaned = t.replace(/\d+(?:\.\d+)?\s*%/g, " ").replace(/\d+(?:\.\d+)?\s*x\b/gi, " ");
  const re = new RegExp(TOKEN_SRC, "gi");
  const tokens = [];
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    if (m[0].trim() === "") { re.lastIndex++; continue; }
    const raw = m[0];
    const hasCurrencyMarker = /[$£€]|USD|AUD|GBP|EUR|CAD|NZD/i.test(raw);
    const v = tokenToNumber(m[1], m[2]);
    if (v === null) continue;
    tokens.push({ value: v, raw, index: m.index, end: m.index + raw.length, hasCurrencyMarker, suffix: m[2] || null });
  }
  if (!tokens.length) return out;

  // Range detection: "<a> - <b>" / "<a> to <b>" between the first two tokens.
  if (tokens.length >= 2) {
    const between = cleaned.slice(tokens[0].end, tokens[1].index);
    if (/^\s*(?:-|–|—|to)\s*(?:(?:USD|AUD|GBP|EUR|CAD|NZD)\s*)?(?:A\$|NZ\$|C\$|US\$|\$|£|€)?\s*$/i.test(between)) {
      let a = tokens[0].value;
      const b = tokens[1].value;
      // "$500 - $1.2M": apply the second token's suffix to a suffix-less first token.
      if (!tokens[0].suffix && tokens[1].suffix && a < 1000) a *= MULTIPLIERS[tokens[1].suffix.toLowerCase()] || 1;
      out.value = (a + b) / 2;
      out.range = true;
      out.approximate = true;
      return out;
    }
  }

  // Prefer the first token that carries a currency marker or magnitude suffix,
  // otherwise the first token (avoids picking up "ID 4022316"-style noise when a $ value exists).
  const pick = tokens.find((x) => x.hasCurrencyMarker || x.suffix) || tokens[0];
  // Bare small integers without marker are usually not money (e.g. years, counts).
  if (!pick.hasCurrencyMarker && !pick.suffix && pick.value < 1000 && !/,/.test(pick.raw)) {
    return out;
  }
  out.value = pick.value;
  if (/\+|from|approx|circa|~/i.test(cleaned)) out.approximate = true;
  return out;
};

/** Parse a user-typed override. Accepts plain numbers, "450k", "1.2m", symbols. Empty → null. */
UVDC.parseUserNumber = function (text) {
  if (text === null || text === undefined) return null;
  const t = String(text).trim();
  if (!t) return null;
  const m = t.replace(/\u00a0/g, " ").match(/^[^\d-]*(-?\d[\d,\s]*(?:\.\d+)?)\s*(k|m|bn|b|mil|million|thousand|billion)?\s*$/i);
  if (!m) return null;
  const v = tokenToNumber(m[1].replace(/^-/, ""), m[2]);
  if (v === null) return null;
  return m[1].startsWith("-") ? -v : v;
};
