// MV3 service worker.
importScripts("lib/constants.js", "lib/money.js", "lib/industries.js", "lib/engine.js", "lib/api.js");

const UV = globalThis.UVDC;

async function getApiKey() {
  try {
    const data = await chrome.storage.local.get(UV.STORAGE_KEY_API);
    const k = data[UV.STORAGE_KEY_API];
    return typeof k === "string" && k.trim() ? k.trim() : null;
  } catch {
    return null;
  }
}

function num(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function sanitiseInput(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const f = r.financing && typeof r.financing === "object" ? r.financing : {};
  return {
    askingPrice: num(r.askingPrice),
    revenue: num(r.revenue),
    earnings: num(r.earnings),
    earningsBasis: typeof r.earningsBasis === "string" ? r.earningsBasis.slice(0, 20) : "sde",
    industry: UV.isIndustry(r.industry) ? r.industry : "other",
    currency: UV.isCurrency(r.currency) ? String(r.currency).toUpperCase() : "USD",
    financing: {
      downPaymentPct: num(f.downPaymentPct) ?? UV.DEFAULT_FINANCING.downPaymentPct,
      interestRatePct: num(f.interestRatePct) ?? UV.DEFAULT_FINANCING.interestRatePct,
      termYears: num(f.termYears) ?? UV.DEFAULT_FINANCING.termYears,
    },
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only accept messages from this extension.
  if (!sender || sender.id !== chrome.runtime.id || !msg || typeof msg.type !== "string") return false;

  if (msg.type === "uvdc:analyse") {
    (async () => {
      const input = sanitiseInput(msg.input);
      const key = await getApiKey();
      const result = await UV.analyseDeal(input, key);
      result.hasApiKey = !!key;
      sendResponse({ ok: true, result });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (msg.type === "uvdc:industries") {
    (async () => {
      const list = await UV.fetchIndustries();
      sendResponse({ ok: true, industries: list || UV.INDUSTRIES, live: !!list });
    })().catch(() => sendResponse({ ok: true, industries: UV.INDUSTRIES, live: false }));
    return true;
  }

  if (msg.type === "uvdc:testKey") {
    (async () => {
      const key = typeof msg.apiKey === "string" && msg.apiKey.trim() ? msg.apiKey.trim() : await getApiKey();
      sendResponse(await UV.testApiKey(key));
    })().catch(() => sendResponse({ ok: false, status: "error", message: "Could not test the key." }));
    return true;
  }

  if (msg.type === "uvdc:keyStatus") {
    getApiKey().then((k) => sendResponse({ ok: true, hasApiKey: !!k }));
    return true;
  }

  return false;
});
