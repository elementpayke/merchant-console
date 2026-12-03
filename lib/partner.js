/* Partner discovery helpers for payment links (OnRamp) and payouts (OffRamp).
   Uses merchant JWT facade `/users/me/partner/*` (same shapes as `/partner/*`). */

const TYPE_LABEL = {
  mobile_money: "Mobile money",
  bank: "Bank transfer",
  BankLocal: "Bank transfer",
  BankSepa: "SEPA bank",
  BankSwift: "SWIFT bank",
};

/* International bank / Nuvion corridors — hide until wired in console. */
const BLOCKED_LINK_CURRENCIES = { USD: 1, EUR: 1, GBP: 1, CAD: 1, AED: 1 };

export function countryFromCurrency(cur, markets) {
  const m = (markets && markets[cur]) || null;
  const iso = m && m.iso ? String(m.iso) : "";
  return iso ? iso.toUpperCase() : "";
}

/**
 * OnRamp corridors from GET /users/me/partner/catalog.
 * Returns [{ country, currency }] for local-fiat only (no USD/EUR/…).
 */
export function onrampCorridorsFromCatalog(catalog) {
  const countries = (catalog && catalog.onramp && catalog.onramp.countries) || {};
  const byCur = {};
  Object.keys(countries).forEach((cc) => {
    const row = countries[cc] || {};
    if (row.enabled === false) return;
    const cur = String(row.currency || "").toUpperCase();
    const country = String(cc || row.country_code || row.country || "").toUpperCase();
    if (!cur || !country || BLOCKED_LINK_CURRENCIES[cur]) return;
    if (byCur[cur]) return;
    byCur[cur] = { country, currency: cur };
  });
  return Object.keys(byCur).sort().map((k) => byCur[k]);
}

export function resolveCountryIso(currency, catalog, markets) {
  const cur = String(currency || "").toUpperCase();
  const fromMarket = countryFromCurrency(cur, markets);
  if (fromMarket) return fromMarket;
  const hit = onrampCorridorsFromCatalog(catalog).find((c) => c.currency === cur);
  return hit ? hit.country : "";
}

export function linkCurrencyOptions(catalog, homeCur, markets) {
  const corridors = onrampCorridorsFromCatalog(catalog);
  let curs = corridors.map((c) => c.currency);
  if (!curs.length) {
    curs = Object.keys(markets || {}).filter((c) => !BLOCKED_LINK_CURRENCIES[c]);
  }
  const home = String(homeCur || "KES").toUpperCase();
  if (home && curs.indexOf(home) < 0 && !BLOCKED_LINK_CURRENCIES[home]) curs.unshift(home);
  return curs;
}

/** Flatten partner payment-methods payload into active rail rows. */
export function activeMethodRows(payload, orderType) {
  if (!payload || typeof payload !== "object") return [];
  const want = String(orderType || "").toLowerCase();
  let rows = [];
  if (Array.isArray(payload.methods)) {
    rows = payload.methods;
  } else if (want === "onramp" && Array.isArray(payload.onramp)) {
    rows = payload.onramp;
  } else if (want === "offramp" && Array.isArray(payload.offramp)) {
    rows = payload.offramp;
  } else {
    rows = [].concat(payload.onramp || [], payload.offramp || []);
  }
  return rows.filter((r) => {
    const st = String((r && r.status) || "active").toLowerCase();
    return st === "active" || st === "live" || !r.status;
  });
}

export function methodLabel(type) {
  const t = String(type || "");
  return TYPE_LABEL[t] || t.replace(/_/g, " ") || "Payment method";
}

/** Build console chip groups for the payment-link method picker. */
export function linkMethodGroups(payload, countryName) {
  const rows = activeMethodRows(payload, "OnRamp");
  const groups = [];
  const momo = rows.filter((r) => String(r.type || "").toLowerCase() === "mobile_money");
  const bank = rows.filter((r) => {
    const t = String(r.type || "");
    return t.toLowerCase() === "bank" || /^Bank/i.test(t);
  });
  if (momo.length) {
    groups.push({
      head: "Mobile money",
      key: "mobile_money",
      items: momo.map((r) => ({
        type: r.type,
        label: methodLabel(r.type),
        sub: (countryName || "Local") + " · prompt on the payer's phone",
        tag: "Live",
        networks: r.networks || [],
      })),
    });
  }
  if (bank.length) {
    groups.push({
      head: "Bank transfer",
      key: "bank",
      items: bank.map((r) => ({
        type: r.type,
        label: methodLabel(r.type),
        sub: "Local bank, pay with a reference",
        tag: "Live",
        networks: r.networks || [],
      })),
    });
  }
  return groups;
}

/** KE-only fallback when that corridor omits crypto_assets.
 *  Only rails with a known partner ``token`` (contract/mint) — YC OffRamp
 *  requires ``token``; currency+network alone is not enough. */
const KE_OFFRAMP_FUNDING_FALLBACK = [
  { currency: "USDT", network: "POLYGON" },
  { currency: "USDC", network: "BASE" },
  { currency: "USDC", network: "ARC" },
];

const NET_LABEL = {
  POLYGON: "Polygon",
  BASE: "Base",
  BNB: "BNB",
  BSC: "BNB",
  STELLAR: "Stellar",
  SOLANA: "Solana",
  SOL: "Solana",
  ARC: "Arc",
};

/**
 * Partner quote ``token`` (EVM contract / Solana mint) for a funding rail.
 * Mirrors aggregator ``token_addresses`` / YC convert pairs — catalog today
 * only exposes currency+network.
 */
const OFFRAMP_FUNDING_TOKENS = {
  "USDC:BASE": "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  "USDT:POLYGON": "0xc2132d05d31c914a87c6611c10748aeb04b58e8f",
  "USDC:ARC": "0x3600000000000000000000000000000000000000",
  "USDC:SOLANA": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
};

/** Resolve quote ``token`` for currency + network (optional catalog override). */
export function offrampFundingToken(currency, network, catalogToken) {
  const fromCatalog = String(catalogToken || "").trim();
  if (fromCatalog) return fromCatalog;
  const cur = String(currency || "").toUpperCase();
  let net = String(network || "").toUpperCase();
  if (net === "BSC") net = "BNB";
  if (net === "SOL") net = "SOLANA";
  if (net === "MATIC") net = "POLYGON";
  return OFFRAMP_FUNDING_TOKENS[cur + ":" + net] || "";
}

/**
 * Local-fiat OffRamp corridors from GET /users/me/partner/catalog.
 * Returns [{ country, currency, name, enabled }].
 */
export function offrampCorridorsFromCatalog(catalog) {
  const countries = (catalog && catalog.offramp && catalog.offramp.countries) || {};
  const out = [];
  Object.keys(countries).forEach((cc) => {
    const row = countries[cc] || {};
    if (row.enabled === false) return;
    const country = String(cc || row.country_code || "").toUpperCase();
    const currency = String(row.currency || "").toUpperCase();
    if (!country || !currency || BLOCKED_LINK_CURRENCIES[currency]) return;
    out.push({
      country,
      currency,
      name: String(row.country_name || country),
      enabled: row.enabled !== false,
    });
  });
  out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return out;
}

/** Apply corridor rules: Arc = KE only; Solana not offered for KE. */
function filterFundingAssetForCountry(currency, network, countryIso) {
  const cc = String(countryIso || "").toUpperCase();
  const net = String(network || "").toUpperCase();
  if (net === "ARC" && cc !== "KE") return false;
  if ((net === "SOL" || net === "SOLANA") && cc === "KE") return false;
  return !!(currency && network);
}

/**
 * Funding rails for quote-first OffRamp (asset + network to send after accept).
 * Uses that country's catalog crypto_assets only (KE fallback if empty).
 * Returns [{ id, currency, network, token, label, sub }] — only rails with a
 * resolvable partner ``token`` (required on OffRamp quote).
 */
export function offrampFundingRailsFromCatalog(catalog, countryIso) {
  const cc = String(countryIso || "").toUpperCase();
  const countries = (catalog && catalog.offramp && catalog.offramp.countries) || {};
  let raw = [];
  if (cc && countries[cc] && Array.isArray(countries[cc].crypto_assets)) {
    raw = countries[cc].crypto_assets.slice();
  } else if (cc === "KE") {
    raw = KE_OFFRAMP_FUNDING_FALLBACK.slice();
  }
  const seen = {};
  const out = [];
  raw.forEach((a) => {
    const currency = String((a && a.currency) || "").toUpperCase();
    let network = String((a && a.network) || "").toUpperCase();
    if (network === "BSC") network = "BNB";
    if (network === "SOL") network = "SOLANA";
    if (!filterFundingAssetForCountry(currency, network, cc)) return;
    const token = offrampFundingToken(currency, network, a && (a.token || a.contract_address || a.address));
    if (!token) return;
    const id = currency + ":" + network;
    if (seen[id]) return;
    seen[id] = 1;
    out.push({
      id,
      currency,
      network,
      token,
      label: currency,
      sub: (NET_LABEL[network] || network) + " · fund after quote",
    });
  });
  /* Catalog mirrors Arc on KE/KES; keep it if upstream omitted the row. */
  if (cc === "KE" && !seen["USDC:ARC"]) {
    const token = offrampFundingToken("USDC", "ARC");
    if (token) {
      out.push({
        id: "USDC:ARC",
        currency: "USDC",
        network: "ARC",
        token,
        label: "USDC",
        sub: "Arc · fund after quote",
      });
    }
  }
  return out;
}

/** Build withdraw/payout provider catalog from OffRamp payment-methods. */
export function payoutCatalogFromMethods(payload, currency) {
  const rows = activeMethodRows(payload, "OffRamp");
  const mobile = [];
  const bank = [];
  rows.forEach((r) => {
    const t = String(r.type || "");
    const nets = Array.isArray(r.networks) ? r.networks : [];
    if (t.toLowerCase() === "mobile_money") {
      if (nets.length) {
        nets.forEach((n) => {
          mobile.push([
            String(n.id || n.name || "mm"),
            String(n.name || "Mobile money"),
            String(n.currency || currency || ""),
            String(n.name || "M").charAt(0).toUpperCase(),
            "#1f9d55",
          ]);
        });
      } else {
        mobile.push(["mobile_money", "Mobile money", currency || "", "M", "#1f9d55"]);
      }
    } else if (t.toLowerCase() === "bank" || /^Bank/i.test(t)) {
      if (nets.length) {
        nets.forEach((n) => bank.push(String(n.name || n.id || "Bank")));
      } else {
        bank.push(methodLabel(t));
      }
    }
  });
  return { mobile, bank };
}
