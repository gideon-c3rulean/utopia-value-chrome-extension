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
})();
