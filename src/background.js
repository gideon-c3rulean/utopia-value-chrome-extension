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

// ---------------------------------------------------------------------------
// Click-to-run on any website (activeTab + scripting). Invoked from the popup.
// ---------------------------------------------------------------------------

const CONTENT_FILES = [
  "src/lib/constants.js",
  "src/lib/money.js",
  "src/lib/industries.js",
  "src/lib/engine.js",
  "src/lib/generic-parser.js",
  "src/lib/parsers.js",
  "src/content.js",
];

const MARKETPLACE_HOST_RE = /(^|\.)(bizbuysell\.com|businessesforsale\.com|flippa\.com|seekbusiness\.com\.au)$/i;

function classifyUrl(url) {
  if (!url || typeof url !== "string") return { supported: false, kind: "unknown" };
  let u;
  try {
    u = new URL(url);
  } catch {
    return { supported: false, kind: "unknown" };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { supported: false, kind: "restricted" };
  if (/(^|\.)chromewebstore\.google\.com$|(^|\.)chrome\.google\.com$/i.test(u.hostname) && /webstore/i.test(u.hostname + u.pathname)) {
    return { supported: false, kind: "restricted" };
  }
  return { supported: true, kind: MARKETPLACE_HOST_RE.test(u.hostname) ? "marketplace" : "other", host: u.hostname };
}

UV.classifyUrl = classifyUrl;

// Runs in the page's isolated world before injection to detect an existing panel.
function probeMounted() {
  return {
    loaded: !!globalThis.__uvdcLoaded,
    mounted: !!document.getElementById("utopia-value-dealcheck-host"),
  };
}

async function runOnTab(tabId) {
  let probe = { loaded: false, mounted: false };
  try {
    const res = await chrome.scripting.executeScript({ target: { tabId }, func: probeMounted });
    if (res && res[0] && res[0].result) probe = res[0].result;
  } catch (e) {
    return { ok: false, reason: "restricted", message: "DealCheck can't run on this page. Chrome blocks extensions on browser pages, the Chrome Web Store and some other restricted pages." };
  }

  if (probe.loaded) {
    // Already injected (auto-run marketplace or earlier click): reopen instead of duplicating.
    try {
      await chrome.tabs.sendMessage(tabId, { type: "uvdc:open" });
    } catch {
      /* ignore */
    }
    return { ok: true, reused: true };
  }

  try {
    // Tell the content script this run was explicitly requested by the user.
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        globalThis.__uvdcInvoked = true;
      },
    });
    // Provide the panel CSS from the extension package so no web-accessible resource is needed.
    let css = "";
    try {
      css = await (await fetch(chrome.runtime.getURL("src/overlay.css"))).text();
    } catch {
      css = "";
    }
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (c) => {
        globalThis.__uvdcCss = c;
      },
      args: [css],
    });
    await chrome.scripting.executeScript({ target: { tabId }, files: CONTENT_FILES });
    return { ok: true, reused: false };
  } catch (e) {
    return { ok: false, reason: "inject_failed", message: "DealCheck couldn't run on this page. Try reloading the page and clicking again." };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!sender || sender.id !== chrome.runtime.id || !msg || typeof msg.type !== "string") return false;
  if (sender.tab) return false; // popup/extension pages only
  if (msg.type === "uvdc:runOnTab") {
    const tabId = Number(msg.tabId);
    if (!Number.isInteger(tabId)) {
      sendResponse({ ok: false, reason: "no_tab", message: "No active tab found." });
      return false;
    }
    runOnTab(tabId).then(sendResponse);
    return true;
  }
  if (msg.type === "uvdc:classifyUrl") {
    sendResponse({ ok: true, info: classifyUrl(msg.url) });
    return false;
  }
  return false;
});
