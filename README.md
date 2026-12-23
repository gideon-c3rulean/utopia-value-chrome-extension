# Utopia Value DealCheck — Chrome extension (Manifest V3)

Instant indicative **Underpriced / Fair / Overpriced** sanity check, indicative valuation range, asking multiple and DSCR on business-for-sale listings, powered by [Utopia Value](https://utopiavalue.co).

Automatic on: BizBuySell, BusinessesForSale (www, uk, australia, canada, nz, …), Flippa and SEEK Business.

**Works on any website:** on any other http/https page, click the DealCheck toolbar icon and press **Run DealCheck on this page**. The panel is added to that page only after your click (using `activeTab` + `scripting`, with no `<all_urls>`). Clicking again re-opens the existing panel instead of adding a second one.

> Indicative sanity check — not a formal valuation.

## Features

- Site-specific parsers for each supported marketplace, plus a hardened generic label-based parser for broker sites and other marketplaces (Acquire.com, Empire Flippers, BizQuest, LoopNet, independent brokerages).
- Generic parser recognises Asking Price / Price / Guide Price / Valuation / Sale Price / Offer Price; Revenue / Annual Revenue / Gross Revenue / Turnover / ARR / TTM Revenue; Cash Flow / SDE / Seller's Discretionary Earnings / Net Profit / Annual Profit / EBITDA / Operating Profit / Adjusted Net Profit, including label/value tables, definition lists, sibling cells and inline text. Figures clearly labelled monthly (`/mo`, `monthly`, `per month`) or weekly are annualised. Structured JSON-LD offer prices are used as a fallback.
- Currency from symbols (US$, A$, AU$, NZ$, C$, CA$, £, €, $) and country TLDs (.com.au, .co.uk, .co.nz, .ca, EU domains).
- Popup shows whether the current page can be checked, and disables the button with a note on browser pages (`chrome://`) and the Chrome Web Store.
- Reads asking price, annual revenue/turnover, cash flow / SDE / net profit / EBITDA, currency (USD, AUD, GBP, EUR, CAD, NZD) and industry category.
- Collapsible floating panel rendered inside an isolated Shadow DOM, so host-site CSS cannot break it and the extension's styles never leak onto the page.
- Manual override fields (asking price, revenue, cash flow, currency, industry, earnings basis) and DSCR financing assumptions (deposit %, interest rate %, term years).
- Verdict badge, indicative low / mid / high range, asking multiple vs Utopia Value benchmark multiple, DSCR against the 1.25× lender threshold.
- One-click links to Utopia Value Pro (US$49/mo) and the US$29 PDF report, tagged with UTM parameters.
- Optional Utopia Value API key in the popup (stored only in `chrome.storage.local`).

## How results are calculated

All network calls go through the MV3 service worker to `https://utopiavalue.co/api/v1`.

| Situation | Behaviour |
| --- | --- |
| No API key saved | Built-in indicative engine using Utopia Value's industry benchmark multiples (SDE / EBITDA / revenue multiples), labelled "Indicative sanity check". |
| API key saved | `POST /api/v1/quick-estimate` (valuation range) and `POST /api/v1/loan-serviceability` (DSCR). Labelled "Live Utopia Value API result". |
| Saved key rejected, rate-limited or offline | Falls back to the indicative engine with a short, friendly note. No raw auth errors are shown. |

The public `GET /api/v1/methods` endpoint supplies the industry list; the bundled list is used if it is unreachable.

The valuation POST endpoints require an API key, so the extension never asks a new user for one and never creates keys on their behalf.

Indicative engine (no key):

- Earnings available: mid = earnings × industry multiple (SDE multiple, or EBITDA multiple when the listing states EBITDA), with Utopia Value's revenue size adjustment (×0.90 under 1M, ×0.95 under 5M, ×1.00 under 20M, ×1.05 above). Range = mid ±25%.
- Revenue only: mid = revenue × industry revenue multiple. Range = mid ±35%.
- Verdict: asking below the low end → **Underpriced**; above the high end → **Overpriced**; otherwise **Fair**.
- DSCR = annual earnings ÷ annual debt service of an amortising loan for asking price × (1 − deposit). Defaults: 20% deposit, 9% interest, 7-year term. Pass ≥ 1.25×, Tight 1.00–1.24×, otherwise below 1.0×.

## Permissions

- `storage` — saves the optional API key locally.
- `activeTab` — temporary access to the current tab only after you click the toolbar icon, so the panel can be added when you press "Run DealCheck on this page".
- `scripting` — adds the panel scripts to the active tab in response to that click.
- Host access to the four listing domains (content script) and `https://utopiavalue.co/*` (API calls from the service worker).

No `<all_urls>`, `tabs`, `cookies`, `webRequest` or remote code.

## Privacy

The extension reads listing figures from the page you are viewing: automatically on the four supported marketplaces, and on other websites only when you click "Run DealCheck on this page". It sends only the numbers needed for the calculation (revenue, earnings, industry, currency, loan assumptions) to utopiavalue.co, and only when you have saved an API key. It does not send listing URLs or page content, uses no analytics, and stores only your optional API key locally.

## Development

Requires Node 20+ and Python 3 with Pillow (icons only).

```bash
npm install
npm run icons            # generate icons/*.png (binary icons are not committed via the API push; regenerate before loading or packaging)
npm test                 # unit + live read-only API smoke tests
npm run test:unit        # unit tests only (UVDC_LIVE=0)
npm run icons            # regenerate icons/*.png
npm run verify:browser   # real Chrome verification (needs Google Chrome + local HTTPS fixtures)
npm run package          # builds utopia-value-dealcheck-v1.0.0.zip
```

### Layout

```
manifest.json
icons/                 icon16/32/48/128.png
src/
  src/background.js        MV3 service worker (API calls, key storage, click-to-run injection)
  content.js           parser orchestration + Shadow DOM panel
  overlay.css          panel styles (loaded into the Shadow DOM)
  lib/                 constants, money parsing, industry mapping, engine, generic parser, parsers, API client
  popup/               popup / settings UI
tests/                 node:test suites, HTML fixtures, browser verification (incl. verify-any-site.mjs)
scripts/               icon generator, packaging
STORE_LISTING.md       Chrome Web Store copy, permission justifications, privacy, submission steps
```

## Test fixtures

BusinessesForSale, Flippa and SEEK Business fixtures are saved copies of public listing pages captured on 24 Dec 2026. BizBuySell fixtures are reconstructed from BizBuySell's documented listing layout because BizBuySell declined automated fetches from the build environment; verify against live BizBuySell listings before publishing.

## Click-to-run verification (any website)

`node tests/browser/verify-any-site.mjs` launches headed Chrome (needs `DISPLAY`, `xdotool` and Pillow), opens the real toolbar popup with an OS-level click so Chrome grants `activeTab`, then presses "Run DealCheck on this page" on mocked independent broker domains (`www.examplebroker.com.au`, `broker.co.uk`), `example.com`, a marketplace page and `chrome://version`.

## Licence

Copyright © Utopia Capital Pty Ltd. All rights reserved.
