// Map free-text listing categories/titles to Utopia Value industry keys.

var UVDC = globalThis.UVDC || (globalThis.UVDC = {});

// Ordered: first match wins, so more specific categories come first.
const RULES = [
  ["ecommerce", /\b(e-?commerce|online\s+(?:store|shop|retail)|dropship\w*|amazon\s+fba|shopify|marketplace\s+store)\b/i],
  ["software", /\b(saas|software|mobile\s+apps?|app\s+business|internet\s+(?:business|compan\w+)|tech(?:nology)?\s+(?:business|compan\w+)|it\s+(?:services|business)|web\s+(?:development|design)|digital\s+platform)\b/i],
  ["hospitality", /\b(restaurant|caf[eé]|coffee|food|take-?away|takeaway|bar|pub|hotel|motel|accommodation|bakery|pizza|catering|hospitality|bistro|juice|ice\s+cream|fast\s+food|brewery|winery|tavern|nightclub|sushi|burger|kebab|fish\s+(?:and|&)\s+chips|deli)\b/i],
  ["healthcare", /\b(health\w*|medical|dental|dentist|pharmacy|pharmacies|chemist|clinic|physio\w*|chiropract\w*|aged\s+care|child\s*care|childcare|veterinar\w*|optometr\w*|ndis|disability|hospital)\b/i],
  ["construction", /\b(construction|builder|building|trade|trades|plumb\w*|electric(?:al|ian)|hvac|roof\w*|landscap\w*|contractor|carpent\w*|paint(?:ing|er)|tiling|concreting|excavat\w*|air\s+condition\w*|glazing|fenc\w*|cabinet\w*|joiner\w*|handyman)\b/i],
  ["manufacturing", /\b(manufactur\w*|factory|production|fabricat\w*|engineering|industrial|machining|printing|packaging)\b/i],
  ["logistics", /\b(transport|logistic\w*|freight|courier|trucking|haulage|delivery|removalist|shipping|warehous\w*|taxi|bus\s+(?:service|company))\b/i],
  ["agriculture", /\b(agricultur\w*|farm\w*|horticultur\w*|nurser(?:y|ies)|orchard|vineyard|livestock|aquaculture|rural)\b/i],
  ["real_estate", /\b(real\s+estate|propert(?:y|ies)\s+(?:management|services)|estate\s+agent|realt\w*|strata|letting)\b/i],
  ["education", /\b(education|training|school|tutor\w*|learning|college|academy|rto|driving\s+school|coaching)\b/i],
  ["media", /\b(media|marketing|advertis\w*|agency|content\s+(?:site|business)|blog|publish\w*|seo|social\s+media|affiliate|newsletter)\b/i],
  ["financial_services", /\b(financ\w*|account\w*|bookkeep\w*|insurance|mortgage|lending|credit|tax\s+(?:agent|services)|wealth|broking)\b/i],
  ["professional_services", /\b(professional\s+services|consult\w*|legal|law\s+(?:firm|practice)|solicitor|recruit\w*|staffing|cleaning|security|laundr\w*|dry\s+clean\w*|salon|hair\s*dress\w*|barber|beauty|nail|spa|massage|gym|fitness|pet\s+(?:grooming|services)|travel\s+agent)\b/i],
  ["retail", /\b(retail|shop|store|supermarket|grocer\w*|convenience|butcher|liquor|bottle\s*shop|florist|jewel\w*|clothing|apparel|fashion|pharmacy|newsagent|hardware|furniture|pet\s+shop|tyre|automotive|auto\s+(?:repair|service|parts)|mechanic|car\s+(?:wash|dealership|yard)|smash\s+repair|motorbike|bicycle)\b/i],
  ["software", /\b(saas|software|website|domain|app)\b/i],
];

UVDC.mapIndustry = function (...texts) {
  for (const text of texts) {
    if (!text) continue;
    const t = String(text);
    for (const [key, re] of RULES) if (re.test(t)) return key;
  }
  return "other";
};
