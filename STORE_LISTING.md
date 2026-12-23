# Chrome Web Store listing — Utopia Value DealCheck

## Store listing

**Title:** Utopia Value DealCheck

**Category:** Productivity (or Shopping)

**Language:** English

**Short description (≤132 characters):**

Indicative price check, valuation multiple and DSCR on business-for-sale listings — on the major marketplaces or any website.

(Character count: 125)

**Detailed description:**

Utopia Value DealCheck gives buyers a quick, indicative read on a business-for-sale listing while they browse — on the major marketplaces or on any website.

The panel appears automatically on BizBuySell, BusinessesForSale, Flippa and SEEK Business. On any other website, click the DealCheck icon and press "Run DealCheck on this page" to check a listing on a broker site, another marketplace or a business's own sale page.

DealCheck reads the asking price, annual revenue and cash flow (or SDE, net profit or EBITDA), then shows:

• A verdict: Underpriced, Fair or Overpriced
• An indicative valuation range (low, mid and high)
• The asking multiple compared with Utopia Value's industry benchmark multiple
• A DSCR (debt service coverage ratio) check against the common 1.25× lender threshold, with adjustable deposit, interest rate and loan term

Missing or undisclosed figures? Type them into the panel to run a what-if check. Works with USD, AUD, GBP, EUR, CAD and NZD.

Automatic on: BizBuySell, BusinessesForSale (including UK, Australia, Canada and New Zealand), Flippa and SEEK Business.

On demand on any other http or https website, only when you click "Run DealCheck on this page". The generic parser recognises labels such as Asking Price, Guide Price, Sale Price, Offer Price, Revenue, Turnover, ARR, TTM Revenue, Cash Flow, SDE, Net Profit, EBITDA, Operating Profit and Adjusted Net Profit, annualises figures clearly labelled as monthly, and detects USD, AUD, GBP, EUR, CAD and NZD from currency symbols and country domains. If a page shows only some figures, or none, you can type them in yourself.

No account or API key is needed. If you have a Utopia Value API key, you can add it in the extension popup to use live Utopia Value API results.

Want more detail? Open the full 13-method valuation, the US$29 PDF valuation report, or Utopia Value Pro (US$49/mo) on utopiavalue.co.

Indicative sanity check — not a formal valuation. Listing figures are seller-reported; always complete your own due diligence.

Utopia Value DealCheck is not affiliated with BizBuySell, BusinessesForSale, Flippa or SEEK Business.

## Single-purpose statement

Utopia Value DealCheck has one purpose: to show an indicative valuation sanity check (verdict, valuation range, asking multiple and DSCR) for the business-for-sale listing the user is currently viewing, either automatically on supported listing websites or on another website when the user clicks to run it.

## Permission justifications

| Permission | Justification |
| --- | --- |
| `storage` | Stores the user's optional Utopia Value API key locally in chrome.storage.local so it does not need to be re-entered. Nothing else is stored. |
| `activeTab` | Gives temporary access to the current tab only when the user clicks the DealCheck toolbar icon, so the popup can show whether the page can be checked and, when the user presses "Run DealCheck on this page", can add the DealCheck panel to that page. No access to other tabs or to any page the user has not chosen. |
| `scripting` | Lets the extension add its own DealCheck panel scripts and styles to the active tab after the user clicks "Run DealCheck on this page". Used only in response to that click. |
| `https://*.bizbuysell.com/*` | Runs the content script on BizBuySell listing pages to read the asking price, revenue and cash flow shown on the page and display the DealCheck panel. |
| `https://*.businessesforsale.com/*` | Runs the content script on BusinessesForSale listing pages, including country subdomains such as uk., australia., canada. and nz., to read listing figures and display the DealCheck panel. |
| `https://*.flippa.com/*` | Runs the content script on Flippa listing pages to read the asking price, revenue and profit and display the DealCheck panel. |
| `https://*.seekbusiness.com.au/*` | Runs the content script on SEEK Business listing pages to read the asking price and disclosed financials and display the DealCheck panel. |
| `https://utopiavalue.co/*` | Lets the extension's service worker call the Utopia Value API (https://utopiavalue.co/api/v1) to fetch the industry list and, when the user has saved an API key, live valuation and DSCR results. |

The extension does not request `<all_urls>`, `tabs`, broad host permissions, `cookies`, `history` or `webRequest`.

## Privacy practices declarations

**Data usage disclosures (suggested answers):**

- Personally identifiable information: not collected.
- Health information: not collected.
- Financial and payment information: not collected. Listing prices and financials are read on the page to compute the check; they are sent to utopiavalue.co only if the user has saved an API key, solely to perform the requested calculation.
- Authentication information: the optional Utopia Value API key is stored locally and sent only to utopiavalue.co as the API credential.
- Personal communications: not collected.
- Location: not collected.
- Web history: not collected. The extension does not record or transmit browsing history or listing URLs.
- User activity: not collected.
- Website content: listing figures are processed locally on the page to produce the check.

**Certifications:**
- Data is not sold to third parties.
- Data is not used or transferred for purposes unrelated to the single purpose.
- Data is not used or transferred to determine creditworthiness or for lending purposes.

**Privacy policy URL:** required by the Web Store because the extension handles listing financials and an optional API key. https://utopiavalue.co/privacy currently returns 404, so the owner needs to publish a privacy policy page (or approve adding extension wording to an existing policy) before submission.

**Privacy disclosure text (for the listing / privacy page):**

Utopia Value DealCheck reads the asking price, revenue, earnings, currency and category shown on business listing pages on BizBuySell, BusinessesForSale, Flippa and SEEK Business, where it runs automatically. On other websites, DealCheck only reads the active page when you click to run it ("Run DealCheck on this page"); it does not run on, or read, other websites otherwise. These figures are processed in your browser to produce an indicative sanity check. If you save a Utopia Value API key, the extension stores it locally in your browser and sends it, together with the figures needed for the calculation, to utopiavalue.co to obtain live results. The extension does not send the listing URL or page content, does not use analytics or tracking, does not sell or share data, and does not collect personal information. You can remove a saved API key at any time from the extension popup.

## Owner submission steps

1. **Register a Chrome Web Store developer account** at https://chrome.google.com/webstore/devconsole with the Google account that should own the listing. Pay the one-time US$5 registration fee and complete the developer contact email verification.
2. **Prepare the package:** use `/workspace/utopia-chrome-extension/utopia-value-dealcheck-v1.0.0.zip` (contains only `manifest.json`, `icons/` and `src/`).
3. In the Developer Dashboard choose **Add new item** → upload the zip.
4. **Store listing tab:** paste the title, short description and detailed description above; set category and language (English). Upload the 128×128 icon, at least one 1280×800 or 640×400 screenshot (for example `verification-overlay.png`, cropped/padded to 1280×800), and optionally a 440×280 small promo tile.
5. **Privacy tab:** paste the single-purpose statement; add each permission justification from the table; complete the data-usage disclosures and tick the three certifications; add the privacy policy URL.
6. **Distribution tab:** choose visibility (Public, or Unlisted for a soft launch), regions (all regions recommended, as the product is international) and pricing (free).
7. Click **Submit for review**. Reviews typically take from a few hours to several days. After approval the listing is published automatically unless you chose deferred publishing.
8. After publishing, install from the store and spot-check one live listing on each supported site, especially BizBuySell (its fixtures were reconstructed, see README).

## Pre-submission checklist

- [ ] Manually check parsing on a live BizBuySell listing.
- [ ] Confirm the privacy policy URL for the extension.
- [ ] Screenshot padded to 1280×800 for the store.
