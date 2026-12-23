// Popup: optional API key management. Key is stored only in chrome.storage.local.
(function () {
  "use strict";
  const KEY = "uvdc_api_key";
  const input = document.getElementById("api-key");
  const status = document.getElementById("key-status");

  function setStatus(text, kind) {
    status.textContent = text;
    status.className = "status" + (kind ? " " + kind : "");
  }

  function send(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (resp) => {
        if (chrome.runtime.lastError) resolve(null);
        else resolve(resp);
      });
    });
  }

  async function refresh() {
    const data = await chrome.storage.local.get(KEY);
    const k = data[KEY];
    if (typeof k === "string" && k) {
      input.value = k;
      setStatus("API key saved. Live Utopia Value API results are used when available.", "ok");
    } else {
      input.value = "";
      setStatus("No API key saved — using the built-in indicative sanity check.");
    }
  }

  document.getElementById("save").addEventListener("click", async () => {
    const v = input.value.trim();
    if (!v) {
      setStatus("Enter an API key, or use Clear to remove the saved key.", "err");
      return;
    }
    if (v.length > 4096) {
      setStatus("That doesn't look like a valid API key.", "err");
      return;
    }
    await chrome.storage.local.set({ [KEY]: v });
    setStatus("Saved. Testing key…");
    const r = await send({ type: "uvdc:testKey", apiKey: v });
    if (r) setStatus(r.message, r.ok ? "ok" : "err");
  });

  document.getElementById("test").addEventListener("click", async () => {
    const v = input.value.trim();
    if (!v) {
      setStatus("Enter an API key first.", "err");
      return;
    }
    setStatus("Testing key…");
    const r = await send({ type: "uvdc:testKey", apiKey: v });
    if (r) setStatus(r.message, r.ok ? "ok" : "err");
    else setStatus("Could not test the key.", "err");
  });

  document.getElementById("clear").addEventListener("click", async () => {
    await chrome.storage.local.remove(KEY);
    input.value = "";
    setStatus("API key cleared — using the built-in indicative sanity check.");
  });

  refresh();

  // ---- Run DealCheck on this page (any http/https site) ----
  const runBtn = document.getElementById("run-dealcheck");
  const pageStatus = document.getElementById("page-status");
  let activeTab = null;

  function setPageStatus(text, kind) {
    pageStatus.textContent = text;
    pageStatus.className = "hint" + (kind ? " " + kind : "");
  }

  function classify(url) {
    if (!url) return { supported: false, kind: "unknown" };
    let u;
    try {
      u = new URL(url);
    } catch {
      return { supported: false, kind: "unknown" };
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") return { supported: false, kind: "restricted" };
    if (/^chromewebstore\.google\.com$/i.test(u.hostname) || (/^chrome\.google\.com$/i.test(u.hostname) && /^\/webstore/.test(u.pathname))) {
      return { supported: false, kind: "restricted" };
    }
    const marketplace = /(^|\.)(bizbuysell\.com|businessesforsale\.com|flippa\.com|seekbusiness\.com\.au)$/i.test(u.hostname);
    return { supported: true, kind: marketplace ? "marketplace" : "other", host: u.hostname };
  }

  async function initRun() {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      activeTab = tabs && tabs[0] ? tabs[0] : null;
    } catch {
      activeTab = null;
    }
    const info = classify(activeTab && activeTab.url);
    if (!activeTab) {
      runBtn.disabled = true;
      setPageStatus("No active tab found.");
    } else if (!info.supported && info.kind === "unknown" && activeTab.id !== undefined) {
      // Opening the toolbar popup grants activeTab, which reveals the URL of any http/https page.
      // If the URL is still hidden, Chrome is not letting extensions read this page (chrome://, Web Store, etc.).
      runBtn.disabled = true;
      setPageStatus("DealCheck can't run on browser pages or the Chrome Web Store. Open a web page (http/https) and try again.");
    } else if (!info.supported) {
      runBtn.disabled = true;
      setPageStatus("DealCheck can't run on browser pages or the Chrome Web Store. Open a web page (http/https) and try again.");
    } else if (info.kind === "marketplace") {
      setPageStatus("Supported listing site: the panel runs automatically here, or click to reopen it.");
    } else {
      setPageStatus("Works on any website: click to check this page (" + info.host + ").");
    }
  }

  runBtn.addEventListener("click", async () => {
    if (!activeTab || typeof activeTab.id !== "number") return;
    runBtn.disabled = true;
    setPageStatus("Running DealCheck…");
    const r = await send({ type: "uvdc:runOnTab", tabId: activeTab.id });
    if (r && r.ok) {
      window.close();
      return;
    }
    runBtn.disabled = false;
    setPageStatus((r && r.message) || "DealCheck couldn't run on this page.", "err");
  });

  initRun();
})();
