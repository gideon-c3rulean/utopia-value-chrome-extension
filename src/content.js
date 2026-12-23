// Content script: parses the listing, renders an isolated Shadow DOM panel.
(function () {
  "use strict";
  const UV = globalThis.UVDC;
  if (!UV) return;
  if (globalThis.__uvdcLoaded) {
    // Already running on this page: a repeat injection just re-opens the panel.
    if (typeof globalThis.__uvdcOpen === "function") globalThis.__uvdcOpen();
    return;
  }
  globalThis.__uvdcLoaded = true;
  const INVOKED = !!globalThis.__uvdcInvoked;

  const HOST_ID = "utopia-value-dealcheck-host";

  // ------------------------------------------------------------ safe DOM
  function h(tag, props, children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = String(v);
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, String(v));
      }
    }
    for (const c of [].concat(children || [])) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }

  function safeLink(href, text, cls) {
    const a = h("a", { href, target: "_blank", rel: "noopener noreferrer", class: cls, text });
    return a;
  }

  // -------------------------------------------------------------- state
  const state = {
    parsed: null,
    values: null,
    financing: Object.assign({}, UV.DEFAULT_FINANCING),
    result: null,
    industries: UV.INDUSTRIES,
    open: false,
    collapsedByUser: false,
    lastUrl: location.href,
    seq: 0,
  };

  let host = null;
  let shadow = null;
  let refs = {};

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (resp) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(resp);
        });
      } catch {
        resolve(null);
      }
    });
  }

  function isProbablyListing(p) {
    return p.isListing && (p.askingPrice !== null || p.revenue !== null || p.earnings !== null || p.askingText);
  }

  // ------------------------------------------------------------- render
  function buildShell() {
    host = document.getElementById(HOST_ID);
    if (host) host.remove();
    host = document.createElement("div");
    host.id = HOST_ID;
    shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = OVERLAY_CSS;
    shadow.appendChild(style);

    refs.launcherDot = h("span", { class: "uvdc-dot", "aria-hidden": "true" });
    refs.launcherText = h("span", { text: "DealCheck" });
    refs.launcher = h(
      "button",
      { class: "uvdc-launcher", type: "button", "aria-expanded": "false", "aria-controls": "uvdc-panel", onclick: () => toggle(!state.open) },
      [refs.launcherDot, refs.launcherText],
    );

    refs.panel = h("div", { class: "uvdc-panel", id: "uvdc-panel", role: "dialog", "aria-label": "Utopia Value DealCheck" });
    refs.root = h("div", { class: "uvdc-root" }, [refs.panel, h("div", { class: "uvdc-launcherwrap" }, [refs.launcher])]);
    shadow.appendChild(refs.root);
    (document.body || document.documentElement).appendChild(host);
  }

  function verdictClass(v) {
    return v === "Underpriced" ? "under" : v === "Fair" ? "fair" : v === "Overpriced" ? "over" : "none";
  }

  function dscrTag(d) {
    if (!d) return null;
    if (d.status === "pass") return h("span", { class: "uvdc-tag pass", text: "Pass" });
    if (d.status === "tight") return h("span", { class: "uvdc-tag tight", text: "Tight" });
    if (d.status === "fail") return h("span", { class: "uvdc-tag fail", text: "Below 1.0×" });
    if (d.status === "no_debt") return h("span", { class: "uvdc-tag pass", text: "No debt" });
    return null;
  }

  function field(label, id, inputProps) {
    const input = h("input", Object.assign({ id, autocomplete: "off" }, inputProps));
    return { wrap: h("div", { class: "uvdc-field" }, [h("label", { for: id, text: label }), input]), input };
  }

  function selectField(label, id, options, value) {
    const sel = h("select", { id });
    for (const o of options) {
      const opt = h("option", { value: o.value, text: o.label });
      if (o.value === value) opt.selected = true;
      sel.appendChild(opt);
    }
    return { wrap: h("div", { class: "uvdc-field" }, [h("label", { for: id, text: label }), sel]), input: sel };
  }

  function renderPanel(keepFocusId) {
    const r = state.result;
    const v = state.values;
    const cur = v.currency;
    const panel = refs.panel;
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    panel.appendChild(
      h("div", { class: "uvdc-head" }, [
        h("div", { class: "uvdc-brand" }, ["Utopia Value DealCheck", h("small", { text: "Powered by utopiavalue.co" })]),
        h("button", { class: "uvdc-iconbtn", type: "button", "aria-label": "Collapse DealCheck panel", text: "–", onclick: () => toggle(false) }),
      ]),
    );

    const body = h("div", { class: "uvdc-body" });
    const verdict = r ? r.verdict : null;
    body.appendChild(
      h("div", { class: "uvdc-verdict" }, [
        h("span", { class: "uvdc-pill " + verdictClass(verdict), text: verdict || (r ? "Needs figures" : "Checking…"), "data-uvdc": "verdict" }),
      ]),
    );
    if (r && r.rationale) body.appendChild(h("p", { class: "uvdc-rationale", text: r.rationale }));

    const val = r && r.valuation;
    body.appendChild(
      h("p", { class: "uvdc-range", "data-uvdc": "range" }, [
        "Indicative value: ",
        h("strong", {
          text: val ? UV.formatCompact(val.low, cur) + " – " + UV.formatCompact(val.high, cur) : "—",
        }),
        val ? " (mid " + UV.formatCompact(val.mid, cur) + ")" : "",
      ]),
    );

    const basisLabel = UV.earningsBasisLabel(v.earningsBasis);
    const amText = r && r.askingMultiple !== null && r.askingMultiple !== undefined
      ? UV.formatMultiple(r.askingMultiple) + " " + (r.askingMultipleBasis === "revenue" ? "revenue" : basisLabel)
      : "—";
    const bench = val && val.benchmarkMultiple !== null && val.benchmarkMultiple !== undefined ? UV.formatMultiple(val.benchmarkMultiple) : "—";
    const d = r && r.dscr;
    const dscrValue = d && d.dscr !== null && d.dscr !== undefined ? UV.formatMultiple(d.dscr) : d && d.status === "no_debt" ? "n/a" : "—";

    body.appendChild(
      h("div", { class: "uvdc-grid" }, [
        h("div", { class: "uvdc-stat" }, [
          h("span", { class: "k", text: "Asking multiple" }),
          h("span", { class: "v", text: amText, "data-uvdc": "asking-multiple" }),
          h("span", { class: "s", text: "Benchmark " + bench }),
        ]),
        h("div", { class: "uvdc-stat" }, [
          h("span", { class: "k", text: "DSCR (lender min 1.25×)" }),
          h("span", { class: "v", "data-uvdc": "dscr" }, [dscrValue + " ", dscrTag(d)]),
          h("span", {
            class: "s",
            text:
              v.financing.downPaymentPct + "% deposit · " + v.financing.interestRatePct + "% · " + v.financing.termYears + " yrs",
          }),
        ]),
      ]),
    );

    if (r) body.appendChild(h("p", { class: "uvdc-source", "data-uvdc": "source", text: r.sourceLabel || "" }));
    const notes = []
      .concat((state.parsed && state.parsed.notes) || [])
      .concat((val && val.notes) || [])
      .concat((r && r.notes) || [])
      .concat(d && d.note ? [d.note] : []);
    for (const n of Array.from(new Set(notes))) body.appendChild(h("p", { class: "uvdc-note", text: n }));
    if (v.earningsBasis === "net_profit" && v.earnings) {
      body.appendChild(h("p", { class: "uvdc-note", text: "Listing states net profit, treated as owner earnings (SDE). Adjust if the owner's wage was already deducted." }));
    }

    body.appendChild(h("p", { class: "uvdc-disclaimer", "data-uvdc": "disclaimer", text: UV.DISCLAIMER }));

    // Manual overrides
    const fAsking = field("Asking price", "uvdc-asking", { type: "text", inputmode: "decimal", value: v.askingPrice ?? "" });
    const fRevenue = field("Annual revenue", "uvdc-revenue", { type: "text", inputmode: "decimal", value: v.revenue ?? "" });
    const fEarnings = field("Cash flow / SDE / profit", "uvdc-earnings", { type: "text", inputmode: "decimal", value: v.earnings ?? "" });
    const fCurrency = selectField("Currency", "uvdc-currency", UV.CURRENCIES.map((c) => ({ value: c, label: c })), cur);
    const fIndustry = selectField("Industry", "uvdc-industry", state.industries, v.industry);
    const fBasis = selectField(
      "Earnings basis",
      "uvdc-basis",
      [
        { value: "sde", label: "SDE / owner earnings" },
        { value: "cash_flow", label: "Cash flow (SDE)" },
        { value: "net_profit", label: "Net profit" },
        { value: "ebitda", label: "EBITDA" },
      ],
      v.earningsBasis === "monthly_profit" ? "sde" : v.earningsBasis || "sde",
    );
    const missing = [v.askingPrice, v.revenue, v.earnings].some((x) => x === null || x === undefined);
    const details = h("details", { open: missing ? "" : null }, [
      h("summary", { text: missing ? "Listing figures (some missing — add them here)" : "Edit listing figures" }),
      h("div", { class: "uvdc-form" }, [fAsking.wrap, fRevenue.wrap, fEarnings.wrap, fCurrency.wrap, fIndustry.wrap, fBasis.wrap]),
    ]);

    const fDown = field("Deposit %", "uvdc-down", { type: "number", min: "0", max: "100", step: "1", value: v.financing.downPaymentPct });
    const fRate = field("Interest rate %", "uvdc-rate", { type: "number", min: "0", max: "50", step: "0.1", value: v.financing.interestRatePct });
    const fTerm = field("Loan term (years)", "uvdc-term", { type: "number", min: "1", max: "40", step: "1", value: v.financing.termYears });
    const finDetails = h("details", null, [
      h("summary", { text: "DSCR financing assumptions" }),
      h("div", { class: "uvdc-form" }, [fDown.wrap, fRate.wrap, fTerm.wrap]),
    ]);

    const recalc = () => {
      state.values.askingPrice = UV.parseUserNumber(fAsking.input.value);
      state.values.revenue = UV.parseUserNumber(fRevenue.input.value);
      state.values.earnings = UV.parseUserNumber(fEarnings.input.value);
      state.values.currency = fCurrency.input.value;
      state.values.industry = fIndustry.input.value;
      state.values.earningsBasis = fBasis.input.value;
      const numOr = (el, dflt) => (el.value.trim() === "" || !Number.isFinite(Number(el.value)) ? dflt : Number(el.value));
      state.values.financing = {
        downPaymentPct: numOr(fDown.input, UV.DEFAULT_FINANCING.downPaymentPct),
        interestRatePct: numOr(fRate.input, UV.DEFAULT_FINANCING.interestRatePct),
        termYears: numOr(fTerm.input, UV.DEFAULT_FINANCING.termYears),
      };
      state.manual = true;
      analyse(shadow.activeElement ? shadow.activeElement.id : null);
    };
    for (const el of [fCurrency.input, fIndustry.input, fBasis.input]) el.addEventListener("change", recalc);
    for (const el of [fAsking.input, fRevenue.input, fEarnings.input, fDown.input, fRate.input, fTerm.input]) {
      el.addEventListener("change", recalc);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          recalc();
        }
      });
    }
    details.appendChild(
      h("div", { class: "uvdc-actions" }, [
        h("button", { class: "uvdc-btn primary", type: "button", text: "Recalculate", "data-uvdc": "recalc", onclick: recalc }),
        h("button", {
          class: "uvdc-btn",
          type: "button",
          text: "Reset to listing",
          onclick: () => {
            state.manual = false;
            state.values = valuesFromParsed(state.parsed);
            analyse();
          },
        }),
      ]),
    );
    // Keep details open state across re-renders.
    if (refs.detailsOpen !== undefined) {
      if (refs.detailsOpen) details.setAttribute("open", "");
      else details.removeAttribute("open");
    }
    if (refs.finOpen) finDetails.setAttribute("open", "");
    details.addEventListener("toggle", () => (refs.detailsOpen = details.open));
    finDetails.addEventListener("toggle", () => (refs.finOpen = finDetails.open));

    body.appendChild(details);
    body.appendChild(finDetails);

    body.appendChild(
      h("div", { class: "uvdc-cta" }, [
        safeLink(UV.CTA_PRO_URL, "Pro valuation · US$49/mo", "pro"),
        safeLink(UV.CTA_PDF_URL, "PDF report · US$29", "pdf"),
      ]),
    );
    const links = h("p", { class: "uvdc-links" }, [
      safeLink(UV.FULL_VALUATION_URL, "Run the full 13-method valuation"),
    ]);
    if (!r || r.source !== "api") {
      links.appendChild(document.createTextNode(" · "));
      links.appendChild(safeLink(UV.DEVELOPERS_URL, "Use your API key for live API results"));
    }
    body.appendChild(links);

    panel.appendChild(body);

    if (keepFocusId) {
      const el = shadow.getElementById(keepFocusId);
      if (el) el.focus();
    }
  }

  function updateLauncher() {
    const v = state.result && state.result.verdict;
    refs.launcherDot.className = "uvdc-dot " + verdictClass(v);
    refs.launcherText.textContent = v ? "DealCheck · " + v : "DealCheck";
    refs.launcher.setAttribute("aria-expanded", state.open ? "true" : "false");
  }

  function toggle(open) {
    state.open = open;
    if (!open) state.collapsedByUser = true;
    refs.panel.style.display = open ? "" : "none";
    updateLauncher();
  }

  // ------------------------------------------------------------ analyse
  function valuesFromParsed(p) {
    return {
      askingPrice: p.askingPrice,
      revenue: p.revenue,
      earnings: p.earnings,
      earningsBasis: p.earningsBasis || "sde",
      currency: p.currency,
      industry: p.industry,
      financing: Object.assign({}, state.financing),
    };
  }

  async function analyse(keepFocusId) {
    const seq = ++state.seq;
    const resp = await send({ type: "uvdc:analyse", input: state.values });
    if (seq !== state.seq) return;
    if (resp && resp.ok) state.result = resp.result;
    else state.result = Object.assign(UV.analyseLocal(state.values), { sourceLabel: "Indicative sanity check (built-in Utopia Value benchmarks)" });
    renderPanel(keepFocusId);
    refs.panel.style.display = state.open ? "" : "none";
    updateLauncher();
  }

  async function run(initial) {
    const parsed = UV.parseListing(document, location.hostname);
    const listing = isProbablyListing(parsed);
    // On click-to-run pages always show the panel (manual fields cover missing figures).
    if (!listing && !state.open && !INVOKED) {
      if (host) host.style.display = "none";
      return;
    }
    state.parsed = parsed;
    if (!state.manual) state.values = valuesFromParsed(parsed);
    if (!host) buildShell();
    host.style.display = "";
    if (initial) {
      const narrow = Math.min(window.innerWidth || 9999, (window.screen && window.screen.width) || 9999) <= 600;
      state.open = (!!listing || INVOKED) && !narrow;
      if (INVOKED && narrow) state.open = true;
    }
    await analyse();
  }

  // Load overlay CSS from the extension package (no remote code).
  let OVERLAY_CSS = "";
  async function loadCss() {
    if (typeof globalThis.__uvdcCss === "string" && globalThis.__uvdcCss) {
      OVERLAY_CSS = globalThis.__uvdcCss;
      return;
    }
    try {
      const res = await fetch(chrome.runtime.getURL("src/overlay.css"));
      OVERLAY_CSS = await res.text();
    } catch {
      OVERLAY_CSS = "";
    }
  }

  function watchNavigation() {
    const check = () => {
      if (location.href !== state.lastUrl) {
        state.lastUrl = location.href;
        state.manual = false;
        refs.detailsOpen = undefined;
        setTimeout(() => run(true), 800);
      }
    };
    setInterval(check, 1000);
    let debounce = null;
    const mo = new MutationObserver(() => {
      if (state.manual || state.open === false) return;
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        const p = UV.parseListing(document, location.hostname);
        const prev = state.parsed;
        if (prev && (p.askingPrice !== prev.askingPrice || p.revenue !== prev.revenue || p.earnings !== prev.earnings)) run(false);
      }, 1200);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  function openPanel() {
    if (!host) {
      state.open = true;
      run(false).then(() => {
        if (host) {
          host.style.display = "";
          toggle(true);
        }
      });
      return;
    }
    host.style.display = "";
    toggle(true);
    try {
      refs.launcher.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }
  globalThis.__uvdcOpen = openPanel;

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!sender || sender.id !== chrome.runtime.id || !msg) return false;
    if (msg.type === "uvdc:open") {
      openPanel();
      sendResponse({ ok: true });
    } else if (msg.type === "uvdc:status") {
      sendResponse({ ok: true, mounted: !!host });
    }
    return false;
  });

  (async function init() {
    await loadCss();
    const ind = await send({ type: "uvdc:industries" });
    if (ind && Array.isArray(ind.industries) && ind.industries.length) state.industries = ind.industries;
    await run(true);
    watchNavigation();
  })();
})();
