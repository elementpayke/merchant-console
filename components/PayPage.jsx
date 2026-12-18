/* ElementPay hosted checkout.
   Built to the hosted-checkout design flow (v1, Nov 2026). Hand-written —
   NOT generated from the design system.

   Shape of the card, top to bottom: lock URL (elementpay → elementpay.net),
   merchant + amount, then the methods (mobile money / bank / stablecoin).
   Choosing one opens that method's details, where the pay CTA lives. Same
   card in every market — only the wallet chips, dial prefix and bank rail
   change.

   What the payer can choose is still the backend's call: methods come from
   the link's `methods` catalog / `accepts`. The market registry only labels
   what the backend already allows. */
// @ts-nocheck
"use client";

import React from "react";
import { DM_Sans, JetBrains_Mono } from "next/font/google";
import QRCode from "qrcode";
import {
  BRAND, MARKETS, NETWORKS,
  brandKeyForProvider, chainLockup, chainRadius, chainSrc, composeMsisdn, detectCountry, dialFor, flagSrc, market,
} from "../lib/checkout-brand";

const BASE =
  (typeof process !== "undefined" && process.env && process.env.NEXT_PUBLIC_API_BASE) ||
  "http://localhost:8000/api/v1";

const ZERO_DP = ["KES", "NGN", "TZS", "UGX", "RWF", "XAF", "XOF", "MWK", "ZMW", "BWP"];
const money = (amount, currency) => {
  const n = Number(amount || 0);
  const dp = ZERO_DP.indexOf(String(currency || "").toUpperCase()) >= 0 ? 0 : 2;
  return n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
};
/* Approximations read at 2dp. The binding figure — what the payer must send
   to the chain, down to the last unit — is never rounded; it is shown raw
   wherever it is the actual instruction. */
const approxUsdc = (v) => Number(v || 0).toFixed(2);

const C = {
  ink: "#141a2e", muted: "#5b6478", faint: "#8b93a7",
  line: "#e7e9f0", card: "#ffffff", bg: "#f6f7fb",
  accent: "#4338ca", accentSoft: "#eef0fd", accentInk: "#3730a3",
  bad: "#c0272d", badBg: "#fdeced",
  warn: "#8a5a00", warnBg: "#fdf4e3",
  ok: "#0f8a4d", okBg: "#e8f7ee",
  chip: "#f1f3f9",
};
/* Hosted checkout uses the same faces as the reference deposit screen:
   DM Sans for the page, JetBrains Mono for the address you copy. */
const dmSans = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], weight: ["500"], display: "swap" });
const SANS = dmSans.style.fontFamily;
const MONO = dmSans.style.fontFamily;
const ADDR = jetbrains.style.fontFamily;

const TERMINAL = ["completed", "failed", "expired"];
/* Rail keys match partner catalog / payment-methods: mobile_money | bank. */
const TAB_LABEL = { mobile_money: "Mobile money", bank: "Bank", stablecoin: "Stablecoin" };
const METHOD_META = {
  mobile_money: { title: "Mobile money", note: "Approve the prompt on your phone" },
  bank: { title: "Bank", note: "Send from your banking app" },
  stablecoin: { title: "Stablecoin", note: "USDC" },
};

/* Failure copy keyed the way the design names them: a code, a plain reason,
   and always the reassurance that nothing was taken. */
const FAILURES = {
  mobile_money: { code: "MM-1051", title: "Payment declined", why: "The wallet declined the request. Top up or use another wallet." },
  bank: { code: "BK-2204", title: "Transfer returned", why: "Your bank returned the transfer. Check the details and send it again." },
  stablecoin: { code: "CR-3002", title: "Deposit window closed", why: "No deposit was seen in time and the address is now closed. Nothing was sent from your wallet." },
};

/* /pay only takes mpesa | momo | paybill | stable_usdc. The one bank rail a
   link can actually start is Kenya's Bank & Paybill (pay-to business number +
   one-time account), so Bank is only offered where that rail exists. */
const PAYBILL_BANK = {
  key: "bank", label: "Bank & Paybill", quote_type: "bank",
  countries: [{ code: "KE", currency: "KES", native: true, providers: [{ key: "mpesa_paybill", name: "M-Pesa Paybill" }] }],
};

const FIELD_ERRORS = {
  method: "This payment method isn't available for this link. Choose another way to pay.",
  payer_name: "Enter your name so the merchant can see who paid.",
  name: "Enter your name so the merchant can see who paid.",
  email: "Enter a valid email for your receipt, or leave it blank.",
  payer_phone: "Check the mobile number and try again.",
  phone: "Check the mobile number and try again.",
  country: "Choose the country you are paying from.",
  network_id: "Pick a wallet to continue.",
  source_chain: "Choose the network you are paying from.",
};

/** Turn an API error body (incl. FastAPI 422 `detail[]` / `data.errors[]`) into one plain sentence. */
function payErrorMessage(body, fallback) {
  const b = body || {};
  const list = (b.data && Array.isArray(b.data.errors) && b.data.errors) || (Array.isArray(b.detail) && b.detail) || [];
  if (list.length) {
    const first = list[0] || {};
    const loc = (Array.isArray(first.loc) ? first.loc : []).filter((p) => p !== "body");
    for (let i = loc.length - 1; i >= 0; i--) {
      if (FIELD_ERRORS[loc[i]]) return FIELD_ERRORS[loc[i]];
    }
    return "Some payment details were not accepted. Check them and try again.";
  }
  const msg = (typeof b.detail === "string" && b.detail) || b.message || "";
  if (msg && !/^validation error$/i.test(msg)) return msg;
  return fallback;
}

/* STK start failures can carry operator diagnostics (signer keys, RPC,
   on-chain create). Payers only ever see the plain fallback. */
const MPESA_UNAVAILABLE = "M-Pesa is unavailable right now. Try another method.";
function mpesaPayerMessage(msg) {
  if (!msg || /misconfigur|wallet|chain|rpc|web3|onramp|private key|hexadecimal|signer|contract|psp/i.test(msg)) {
    return MPESA_UNAVAILABLE;
  }
  return msg;
}

/** Project partner onramp.countries → hosted-checkout methods list. */
function methodsFromOnramp(onrampCountries, accepts, sourceChains) {
  const acceptsSet = (accepts || []).map((a) => String(a).toLowerCase());
  const out = [];
  if (acceptsSet.indexOf("mpesa") >= 0 && onrampCountries) {
    const momoCountries = [];
    Object.keys(onrampCountries).forEach((code) => {
      const entry = onrampCountries[code];
      if (!entry || !entry.enabled) return;
      const cc = String(entry.country_code || code).toUpperCase();
      if (!MARKETS[cc]) return;
      const pms = entry.payment_methods || {};
      const momo = pms.mobile_money || {};
      const lead = (MARKETS[cc] && MARKETS[cc].lead) || "mobile_money";
      if (momo.enabled) {
        momoCountries.push({
          code: cc, currency: entry.currency, native: cc === "KE", lead,
          providers: momo.providers || [], label: momo.label || "Mobile money",
        });
      }
    });
    if (momoCountries.length) out.push({ key: "mobile_money", label: "Mobile money", quote_type: "mobile_money", countries: momoCountries });
  }
  if (acceptsSet.indexOf("paybill") >= 0) out.push(PAYBILL_BANK);
  if (acceptsSet.indexOf("usdc_evm") >= 0) {
    out.push({ key: "stablecoin", label: "Stablecoin", quote_type: "stable_usdc", chains: sourceChains || [] });
  }
  return out;
}

const BrandMark = ({ id, size = 26 }) => {
  const b = BRAND[id];
  if (!b) return null;
  if (b.src) {
    return (
      <span style={{ width: size, height: size, borderRadius: 7, background: "#fff", display: "grid", placeItems: "center", flexShrink: 0, overflow: "hidden" }}>
        <img src={b.src} alt="" width={size - 4} height={size - 4} style={{ display: "block" }} />
      </span>
    );
  }
  /* Typographic stand-in until the official file lands — brand colour, never
     recoloured art. See lib/checkout-brand. */
  return (
    <span
      aria-hidden="true"
      style={{
        padding: "3px 7px", borderRadius: 6, background: b.bg, color: b.fg,
        border: b.bg === "#ffffff" ? "1px solid " + C.line : "none",
        fontSize: 10.5, fontWeight: 600, letterSpacing: "-0.01em",
        whiteSpace: "nowrap", flexShrink: 0, lineHeight: 1.5,
      }}
    >
      {b.label}
    </span>
  );
};

/* Keyframes cannot be expressed inline, and every waiting screen needs them. */
const Motion = () => (
  <style>{`
    @keyframes ep-spin { to { transform: rotate(360deg); } }
    @keyframes ep-pulse { 0%,100% { opacity: 1; } 50% { opacity: .45; } }
  `}</style>
);

const Spinner = ({ size = 18, color = C.accent }) => (
  <span
    aria-hidden="true"
    style={{
      width: size, height: size, borderRadius: 999, flexShrink: 0,
      border: Math.max(2, Math.round(size / 9)) + "px solid " + C.line,
      borderTopColor: color, display: "inline-block",
      animation: "ep-spin 0.8s linear infinite",
    }}
  />
);

/* Shown under every pending rail, so "we are watching for it" is visible
   rather than implied by a static sentence. */
const Waiting = ({ title, children }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 9, textAlign: "center" }}>
    <Spinner size={22} />
    <h2 style={{ fontSize: 15.5, margin: "2px 0 0", animation: "ep-pulse 2s ease-in-out infinite" }}>{title}</h2>
    <p style={{ margin: 0, fontSize: 12.5, color: C.muted, lineHeight: 1.6 }}>{children}</p>
  </div>
);

const Stages = ({ names, at }) => (
  <div style={{ display: "grid", gridTemplateColumns: "repeat(" + names.length + ", 1fr)", gap: 8 }}>
    {names.map((n, i) => (
      <div key={n} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ height: 3, borderRadius: 2, background: i <= at ? (i === at ? C.accent : C.ok) : C.line }} />
        <span style={{ fontSize: 10.5, fontWeight: i === at ? 700 : 600, color: i < at ? C.ok : i === at ? C.accent : C.faint }}>{n}</span>
      </div>
    ))}
  </div>
);

const Field = ({ label, value, mono = true }) => {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      onClick={() => { try { navigator.clipboard.writeText(String(value)); } catch (e) {} setCopied(true); setTimeout(() => setCopied(false), 1500); }}
      style={{
        display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10,
        width: "100%", padding: "10px 12px", border: "1px solid " + C.line, borderRadius: 10,
        background: "#fbfcfe", cursor: "pointer", textAlign: "left", fontFamily: SANS,
      }}
    >
      <span style={{ fontSize: 11.5, color: C.muted, flexShrink: 0 }}>{label}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <span style={{ fontFamily: mono ? MONO : SANS, fontSize: 12.5, fontWeight: 600, color: C.ink, wordBreak: "break-all", textAlign: "right" }}>{value}</span>
        <span style={{ fontSize: 10, fontWeight: 600, color: copied ? C.ok : C.accent, flexShrink: 0 }}>{copied ? "✓" : "COPY"}</span>
      </span>
    </button>
  );
};

const CopyIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M4 16V6a2 2 0 0 1 2-2h10" />
  </svg>
);

const WalletLine = ({ value }) => {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        try { navigator.clipboard.writeText(String(value)); } catch (e) {}
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
      style={{
        display: "flex", alignItems: "flex-start", justifyContent: "center", gap: 8,
        width: "100%", padding: 0, border: 0, background: "transparent", cursor: "pointer",
        fontFamily: ADDR, fontSize: 13, fontWeight: 500, lineHeight: 1.5, color: C.ink,
        wordBreak: "break-all", textAlign: "center",
      }}
    >
      <span>{value}</span>
      <span style={{ flexShrink: 0, marginTop: 2, color: copied ? C.ok : C.faint }}>{copied ? "✓" : <CopyIcon />}</span>
    </button>
  );
};

const Check = ({ children }) => (
  <li style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, color: C.muted, lineHeight: 1.55 }}>
    <span style={{ color: C.ok, fontWeight: 600, flexShrink: 0 }}>✓</span>
    <span>{children}</span>
  </li>
);

export default function PayPage({ business, link, embed = false, preview = false, initialData = null }) {
  const [state, setState] = React.useState({ phase: "loading" });
  const [tab, setTab] = React.useState(null);
  const [country, setCountry] = React.useState("");
  const [countryOpen, setCountryOpen] = React.useState(false);
  const [wallet, setWallet] = React.useState("");
  const [localPhone, setLocalPhone] = React.useState("");
  const [payerName, setPayerName] = React.useState("");
  const [payerEmail, setPayerEmail] = React.useState("");
  const [netChain, setNetChain] = React.useState("");
  const [paying, setPaying] = React.useState(false);
  const [payError, setPayError] = React.useState("");
  const [session, setSession] = React.useState(null);
  const [liveStatus, setLiveStatus] = React.useState("");
  const [qr, setQr] = React.useState("");
  const [held, setHeld] = React.useState(null);
  const [providers, setProviders] = React.useState(null);
  const [providerErr, setProviderErr] = React.useState("");
  const [onrampCountries, setOnrampCountries] = React.useState(null);
  const [selectedProviderId, setSelectedProviderId] = React.useState("");
  /* Per-chain fee breakdown. The customer pays the CCTP bridge fee, so it has
     to be visible before they commit, not first seen on the deposit screen. */
  const [stableQuote, setStableQuote] = React.useState(null);
  const [quoting, setQuoting] = React.useState(false);
  /* methods = choose a rail; details = phone / network / bank form for it. */
  const [flow, setFlow] = React.useState("methods");

  React.useEffect(() => {
    if (initialData) {
      setState({ phase: "ready", data: initialData });
      return;
    }
    let off = false;
    (async () => {
      try {
        const res = await fetch(BASE + "/public/merchants/" + encodeURIComponent(business) + "/l/" + encodeURIComponent(link));
        const body = await res.json().catch(() => null);
        if (off) return;
        if (!res.ok) { setState({ phase: "error", message: (body && body.message) || "This payment link could not be found." }); return; }
        setState({ phase: "ready", data: (body && body.data) || body });
      } catch (e) {
        if (!off) setState({ phase: "error", message: "Could not reach the payment service." });
      }
    })();
    return () => { off = true; };
  }, [business, link, initialData]);

  const d = state.data || {};
  const cur = String(d.currency || "").toUpperCase();
  /* `allow_mpesa` is the authoritative checkout switch used by /pay. Some
     deployed link-resolve responses currently return `accepts: []` and
     `methods: []` despite `allow_mpesa: true`; honour the switch so those
     links do not render a false “no payment method” dead end. Stablecoin
     still requires the stricter accepts + source-chain contract below. */
  const accepts = Array.isArray(d.accepts) ? d.accepts.slice() : [];
  if (d.allow_mpesa === true && !accepts.some((a) => String(a).toLowerCase() === "mpesa")) {
    accepts.push("mpesa");
  }

  /* Live partner OnRamp catalog — same shape as GET /partner/catalog. */
  React.useEffect(() => {
    if (state.phase !== "ready" || accepts.indexOf("mpesa") < 0) return;
    let off = false;
    (async () => {
      try {
        const res = await fetch(BASE + "/public/collect/catalog");
        const body = await res.json().catch(() => null);
        if (off || !res.ok) return;
        const countries = (((body && body.data) || {}).onramp || {}).countries || null;
        if (countries) setOnrampCountries(countries);
      } catch (e) { /* keep skeleton methods from link resolve */ }
    })();
    return () => { off = true; };
  }, [state.phase, accepts.join(",")]);

  const catalog = React.useMemo(() => {
    const skeleton = () => {
      if (Array.isArray(d.methods) && d.methods.length) {
        return d.methods.map((m) => (m.key === "bank_transfer" ? { ...m, key: "bank" } : m));
      }
      const out = [];
      if (accepts.indexOf("mpesa") >= 0) out.push({ key: "mobile_money", countries: [{ code: "KE", native: true }] });
      if (accepts.indexOf("paybill") >= 0) out.push(PAYBILL_BANK);
      if (accepts.indexOf("usdc_evm") >= 0) out.push({ key: "stablecoin", chains: d.source_chains || [] });
      return out;
    };
    if (onrampCountries) {
      const live = methodsFromOnramp(onrampCountries, accepts, d.source_chains || []);
      /* Local/sandbox YC often leaves every rail disabled — keep the resolve
         skeleton so the payer still sees the partner country → method tree. */
      const hasFiat = live.some((m) => m.key === "mobile_money");
      if (hasFiat) return live;
      const base = skeleton();
      const stable = live.find((m) => m.key === "stablecoin");
      if (stable && !base.some((m) => m.key === "stablecoin")) base.push(stable);
      return base;
    }
    return skeleton();
  }, [onrampCountries, d.methods, d.accepts, d.source_chains, accepts.join(",")]);

  const offeredCountries = React.useMemo(() => {
    const codes = {};
    catalog.forEach((m) => {
      (m.countries || []).forEach((c) => { if (c.code && MARKETS[c.code]) codes[c.code] = true; });
    });
    return Object.keys(codes);
  }, [catalog]);

  const offeredKey = offeredCountries.join(",");
  /* Country first: detected from the device, changeable in one tap.
     Re-pick if the live catalog drops the previous guess. */
  React.useEffect(() => {
    if (state.phase !== "ready") return;
    const missing = !country;
    const dropped = Boolean(offeredKey) && offeredCountries.indexOf(country) < 0;
    if (!missing && !dropped) return;
    setCountry(detectCountry(offeredCountries.length ? offeredCountries : null));
    setTab(null);
  }, [state.phase, offeredKey, country]);

  const mk = market(country) || market("KE");
  const momoEntry = catalog.find((m) => m.key === "mobile_money") || {};
  const bankEntry = catalog.find((m) => m.key === "bank") || {};
  const countryRow =
    (momoEntry.countries || []).find((c) => c.code === country) ||
    (bankEntry.countries || []).find((c) => c.code === country) ||
    null;
  const isNative = Boolean(countryRow && countryRow.native);

  /* A method only applies where the catalog lists this country. Stablecoin
     has no country list and is global. Honour the partner route shape. */
  const servesCountry = (m) => {
    if (!Array.isArray(m.countries) || !m.countries.length) return true;
    return m.countries.some((c) => c.code === country);
  };
  /* Fiat links still quote a USDC amount when the profile accepts it. */
  const stableOk = accepts.indexOf("usdc_evm") >= 0;
  const usable = (country ? catalog.filter(servesCountry) : catalog).filter((m) => {
    if (m.key === "stablecoin") return stableOk;
    if (m.key === "bank") return accepts.indexOf("paybill") >= 0 && (!country || country === "KE");
    return true;
  });
  const tabs = usable.map((m) => m.key);
  /* Nigeria opens on Bank when the catalog enables it; otherwise market lead. */
  const countryLead = (countryRow && countryRow.lead) || (mk && mk.lead) || "mobile_money";
  const defaultTab = tabs.indexOf(countryLead) >= 0 ? countryLead : tabs[0];
  const active = tab && tabs.indexOf(tab) >= 0 ? tab : defaultTab;

  const chainsAvailable = ((catalog.find((m) => m.key === "stablecoin") || {}).chains || d.source_chains || [])
    .map((c) => (typeof c === "string" ? c : c.chain)).filter(Boolean);
  const networks = NETWORKS.filter((n) => chainsAvailable.indexOf(n.chain) >= 0);
  const activeNet = networks.find((n) => n.chain === netChain) || networks[0] || null;

  const priceFor = (k) => ((d.pricing || {}).methods || {})[k] || null;
  const usdcPrice = priceFor(activeNet && activeNet.chain === "stellar" ? "stellar" : "usdc_evm");
  const localPrice =
    active === "bank" ? priceFor("paybill") : isNative ? priceFor("mpesa") : null;

  /* Headline is what THIS payer sends, in the currency they hold.
     Crypto is USDC. Kenya's rails are priced in KES up front. Other markets
     are quoted in local currency by the wallet provider when the prompt is
     raised, so we show the USDC equivalent — a number that is actually true —
     rather than the merchant's KES sticker, which a Nigerian payer would have
     no way to act on. */
  const head =
    active === "stablecoin"
      ? { amount: (stableQuote && stableQuote.customer_total_usdc) || (usdcPrice && usdcPrice.charge_amount) || d.amount, currency: "USDC" }
      : localPrice
        ? { amount: localPrice.charge_amount, currency: localPrice.charge_currency }
        : usdcPrice
          ? { amount: usdcPrice.charge_amount, currency: "USDC", pending: true }
          : { amount: d.amount, currency: cur };

  /* Rate hold — the number must not move while the payer is deciding. */
  React.useEffect(() => {
    if (state.phase !== "ready") return;
    setHeld(90);
    const h = setInterval(() => setHeld((v) => (v == null ? v : Math.max(0, v - 1))), 1000);
    return () => clearInterval(h);
  }, [state.phase]);

  /* Paybill pay-to details. Older APIs drop the structured fields from the
     /pay response but still spell them out in next_step. */
  const payTo = React.useMemo(() => {
    const s = session || {};
    const step = String(s.next_step || "");
    const grab = (re) => { const m = step.match(re); return m ? m[1] : ""; };
    return {
      paybill: s.paybill_number || grab(/business number\s+(\d+)/i),
      account: s.account_number || grab(/account\s+(\d+)/i),
      amount: s.charge_amount || (localPrice && localPrice.charge_amount) || d.amount,
      currency: s.charge_currency || (localPrice && localPrice.charge_currency) || cur,
    };
  }, [session, localPrice && localPrice.charge_amount, d.amount, cur]);

  const depositAddress = (session && session.deposit_address) || "";
  const depositMemo = (session && session.deposit_memo) || "";
  const depositChain = (session && session.source_chain) || (activeNet && activeNet.chain) || "";
  /* Stellar QR includes the memo. A bare address scan would land without it. */
  const qrText = !depositAddress
    ? ""
    : depositChain === "stellar" && depositMemo
      ? "web+stellar:pay?" + new URLSearchParams({ destination: depositAddress, memo: String(depositMemo), memo_type: "text" }).toString()
      : depositAddress;
  React.useEffect(() => {
    if (!qrText) { setQr(""); return; }
    let off = false;
    QRCode.toDataURL(qrText, { margin: 1, width: 360, errorCorrectionLevel: "M" }).then((u) => { if (!off) setQr(u); }).catch(() => {});
    return () => { off = true; };
  }, [qrText]);

  /* Providers from the partner catalog bucket for this country + rail. */
  React.useEffect(() => {
    if (!country || (active !== "mobile_money" && active !== "bank")) {
      setProviders(null);
      return;
    }
    const entry = (catalog.find((m) => m.key === active) || {}).countries || [];
    const row = entry.find((c) => c.code === country);
    const fromCatalog = (row && row.providers) || null;
    if (fromCatalog && fromCatalog.length) {
      setProviders(fromCatalog);
      setProviderErr("");
      const first = fromCatalog[0];
      const brand = brandKeyForProvider(first);
      setWallet(brand || String(first.code || first.name || "").toLowerCase());
      setSelectedProviderId(String(first.id || ""));
      return;
    }
    /* Country not yet hydrated from live catalog — fall back to market wallets
       for KE native, or refresh via payment-methods for other markets. */
    if (isNative && active === "mobile_money" && mk && mk.wallets) {
      setProviders(mk.wallets.map((w) => ({ code: w, name: (BRAND[w] && BRAND[w].name) || w, id: "" })));
      setWallet(mk.wallets[0]);
      setSelectedProviderId("");
      setProviderErr("");
      return;
    }
    let off = false;
    setProviders(null); setProviderErr("");
    (async () => {
      try {
        const res = await fetch(
          BASE + "/public/collect/payment-methods?country=" + encodeURIComponent(country),
        );
        const body = await res.json().catch(() => null);
        if (off) return;
        if (!res.ok) { setProviderErr("Wallet list is temporarily unavailable."); return; }
        const data = (body && body.data) || {};
        /* Partner payment-methods: either flat methods[] or onramp bucket. */
        const rows = Array.isArray(data.methods)
          ? data.methods
          : Array.isArray(data.onramp) ? data.onramp : [];
        const match = rows.find((r) => String(r.type || r.quote_type || "") === active);
        const nets = (match && (match.networks || match.providers)) || [];
        const normalized = nets.map((n) => ({
          id: n.id || n.network_id || "",
          code: n.code || "",
          name: n.name || n.code || "Provider",
          enabled: n.enabled !== false,
        })).filter((n) => n.enabled !== false);
        if (!normalized.length) {
          if (mk && mk.wallets && active === "mobile_money") {
            setProviders(mk.wallets.map((w) => ({ code: w, name: (BRAND[w] && BRAND[w].name) || w, id: "" })));
            setWallet(mk.wallets[0]);
          } else {
            setProviders([]);
          }
          return;
        }
        setProviders(normalized);
        const first = normalized[0];
        setWallet(brandKeyForProvider(first) || String(first.code || "").toLowerCase());
        setSelectedProviderId(String(first.id || ""));
      } catch (e) { if (!off) setProviderErr("Wallet list is temporarily unavailable."); }
    })();
    return () => { off = true; };
  }, [active, country, isNative, catalog]);

  /* Quote the chosen chain so the bridge fee is on screen before the payer
     commits. One call per selection — not seven at resolve. */
  React.useEffect(() => {
    if (preview || active !== "stablecoin" || !activeNet || session) return;
    let off = false;
    setQuoting(true); setStableQuote(null);
    (async () => {
      try {
        const res = await fetch(
          BASE + "/public/merchants/" + encodeURIComponent(business) + "/l/" +
          encodeURIComponent(link) + "/stable-quote?source_chain=" + encodeURIComponent(activeNet.chain),
        );
        const body = await res.json().catch(() => null);
        if (off || !res.ok) return;
        setStableQuote((body && body.data) || null);
      } catch (e) { /* fall back to the resolve-time figure */ }
      finally { if (!off) setQuoting(false); }
    })();
    return () => { off = true; };
  }, [active, activeNet && activeNet.chain, session]);

  /* Sessions only advance when read, so without this nothing here ever learns
     a payment completed. Drives every rail to the same result screen. */
  React.useEffect(() => {
    const id = session && session.public_id;
    if (!id || TERMINAL.indexOf(liveStatus) >= 0) return;
    let off = false;
    const tick = async () => {
      try {
        const res = await fetch(BASE + "/public/pay-sessions/" + encodeURIComponent(id));
        const body = await res.json().catch(() => null);
        if (off || !res.ok) return;
        const next = (body && body.data) || {};
        if (next.status) setLiveStatus(next.status);
        if (next.status === "completed" && next.success_url)
          setTimeout(() => { try { window.location.href = next.success_url; } catch (e) {} }, 2200);
      } catch (e) { /* transient — keep polling */ }
    };
    tick();
    const h = setInterval(tick, 4000);
    return () => { off = true; clearInterval(h); };
  }, [session && session.public_id, liveStatus]);

  const startPay = async (payload) => {
    if (preview) { setPayError("This is a preview. Payers pay on the live link."); return null; }
    const name = String(payerName || "").trim();
    if (!name) { setPayError("Enter your name so the merchant can see who paid."); return null; }
    const email = String(payerEmail || "").trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setPayError("Enter a valid email for your receipt, or leave it blank.");
      return null;
    }
    setPayError(""); setPaying(true);
    try {
      const payer = { name: name };
      if (email) payer.email = email;
      const res = await fetch(
        BASE + "/public/merchants/" + encodeURIComponent(business) + "/l/" + encodeURIComponent(link) + "/pay",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ payer_name: name, payer: payer }, payload)) },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = payErrorMessage(body, "The payment could not be started. Try again.");
        setPayError(payload && payload.method === "mpesa" ? mpesaPayerMessage(msg) : msg);
        return null;
      }
      const data = (body && body.data) || {};
      setSession(data); setLiveStatus(data.status || "pending");
      return data;
    } catch (e) { setPayError("Could not reach the payment service."); return null; }
    finally { setPaying(false); }
  };

  const payMobile = () => {
    if (!String(payerName || "").trim()) { setPayError("Enter your name so the merchant can see who paid."); return; }
    const msisdn = composeMsisdn(country, localPhone);
    if (!msisdn) { setPayError("Enter the mobile number to charge."); return; }
    if (isNative || country === "KE") {
      return startPay({ method: "mpesa", payer_phone: msisdn, country: "KE" });
    }
    const net =
      (providers || []).find((p) => String(p.id || "") === selectedProviderId) ||
      (providers || []).find((p) => brandKeyForProvider(p) === wallet) ||
      (providers || [])[0];
    const networkId = (net && (net.id || net.network_id)) || selectedProviderId;
    if (!networkId) { setPayError("Pick a wallet to continue."); return; }
    return startPay({
      method: "momo",
      payer_phone: msisdn,
      country,
      network_id: networkId,
    });
  };

  const reset = () => { setSession(null); setLiveStatus(""); setPayError(""); setFlow("methods"); };

  const customerNameField = (
    <>
      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontSize: 11.5, fontWeight: 600, color: C.muted }}>Your name</span>
        <input
          type="text"
          autoComplete="name"
          placeholder="Jane Doe"
          value={payerName}
          onChange={(e) => { setPayerName(e.target.value); setPayError(""); }}
          style={{ padding: "12px 12px", border: "1px solid " + C.line, borderRadius: 10, outline: "none", background: "#fbfcfe", fontFamily: "inherit", fontSize: 14.5, color: C.ink }}
        />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontSize: 11.5, fontWeight: 600, color: C.muted }}>Email for receipt <span style={{ fontWeight: 500 }}>(optional)</span></span>
        <input
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={payerEmail}
          onChange={(e) => { setPayerEmail(e.target.value); setPayError(""); }}
          style={{ padding: "12px 12px", border: "1px solid " + C.line, borderRadius: 10, outline: "none", background: "#fbfcfe", fontFamily: "inherit", fontSize: 14.5, color: C.ink }}
        />
      </label>
    </>
  );

  /* The held rate has to expire — a bridge fee quoted ten minutes ago is not
     a price. Rather than silently going stale (or stranding the payer at
     0:00), re-run the start for the same chain: fresh fee, fresh window. The
     deposit address is per merchant+chain, so it does not move under anyone
     who already copied it. */
  const refreshQuote = async () => {
    const chain = (session && session.source_chain) || (activeNet && activeNet.chain);
    if (!chain) return;
    setQuoting(true);
    try {
      const fresh = await startPay({ method: "stable_usdc", source_chain: chain });
      if (fresh) setHeld(90);
    } finally { setQuoting(false); }
  };

  /* ---------------------------------------------------------- chrome */
  const brandLink = (
    <a
      href="https://www.elementpay.net/"
      target="_blank"
      rel="noopener noreferrer"
      style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}
    >
      elementpay
    </a>
  );

  const shell = (children, below = true) => (
    <main style={embed
      ? { display: "block", padding: "8px 8px 20px", background: C.bg, fontFamily: SANS, color: C.ink }
      : { minHeight: "100dvh", display: "grid", placeItems: "center", padding: "28px 16px", background: C.bg, fontFamily: SANS, color: C.ink }}>
      <Motion />
      <div style={{ width: embed ? "100%" : "min(412px, 100%)" }}>
        <div style={{ borderRadius: 16, overflow: "hidden", boxShadow: "0 20px 60px -28px rgba(20,26,46,0.35)", background: C.card }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 12px", background: "#f2f3f8", borderBottom: "1px solid " + C.line }}>
            <span aria-hidden="true" style={{ fontSize: 9, color: C.faint }}>🔒</span>
            <span style={{ fontFamily: MONO, fontSize: 10, color: C.faint }}>
              pay.{brandLink}.net/c/{business}
            </span>
          </div>
          {children}
        </div>
        {below ? (
          <p style={{ margin: "12px 0 0", textAlign: "center", fontSize: 11, color: C.faint }}>
            Refunds within 24 h · support@{business}.co
          </p>
        ) : null}
      </div>
    </main>
  );

  const securedFooter = (
    <p style={{ margin: "12px 0 0", display: "flex", alignItems: "center", justifyContent: "center", gap: 5, fontSize: 10.5, color: C.faint }}>
      <span aria-hidden="true">🔒</span> Secured by{" "}
      <a href="https://www.elementpay.net/" target="_blank" rel="noopener noreferrer"
        style={{ color: C.muted, fontWeight: 700, textDecoration: "none" }}>
        ElementPay
      </a>
    </p>
  );

  const methodTitle = (k) => (METHOD_META[k] && METHOD_META[k].title) || TAB_LABEL[k] || k;
  const methodNote = (k) => {
    if (k === "mobile_money") {
      const fromProviders = (providers && active === "mobile_money" ? providers : null);
      const names = fromProviders
        ? fromProviders.slice(0, 3).map((p) => p.name)
        : ((mk && mk.wallets) || []).map((w) => (BRAND[w] && BRAND[w].name) || w).filter(Boolean);
      if (names.length >= 2) return names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "");
      return "Approve the prompt on your phone";
    }
    if (k === "bank") {
      const bankProviders = ((bankEntry.countries || []).find((c) => c.code === country) || {}).providers || [];
      if (bankProviders.length) {
        const n = bankProviders.length;
        return n === 1 ? bankProviders[0].name : n + " banks";
      }
      return METHOD_META.bank.note;
    }
    if (k === "stablecoin") {
      const names = networks.map((n) => n.sub).filter((n, i, a) => a.indexOf(n) === i);
      if (names.length === 0) return "USDC";
      if (names.length === 1) return "USDC on " + names[0];
      if (names.length === 2) return "USDC on " + names[0] + " and " + names[1];
      const shown = names.slice(0, 3).join(", ");
      return "USDC on " + shown + (names.length > 3 ? " +" + (names.length - 3) : "");
    }
    return "";
  };
  const MethodMarks = ({ id }) => {
    if (id === "mobile_money") {
      const wallets = ((mk && mk.wallets) || ["mpesa"]).slice(0, 3);
      return (
        <span style={{ display: "inline-flex", alignItems: "center" }}>
          {wallets.map((w, i) => (
            <span key={w} style={{ marginLeft: i ? -6 : 0, position: "relative", zIndex: wallets.length - i }}>
              <BrandMark id={w} size={26} />
            </span>
          ))}
        </span>
      );
    }
    if (id === "bank") {
      return (
        <span
          aria-hidden="true"
          style={{
            width: 28, height: 28, borderRadius: 8, background: C.chip, color: C.accentInk,
            display: "grid", placeItems: "center", fontSize: 14, fontWeight: 800, flexShrink: 0,
          }}
        >
          🏦
        </span>
      );
    }
    if (id === "stablecoin") {
      const shown = networks.slice(0, 4);
      const extra = networks.length - shown.length;
      return (
        <span style={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}>
          <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 999, background: "#fff center / 26px 26px no-repeat url(/tokens/token-usdc.svg)", boxShadow: "inset 0 0 0 1px rgba(20,26,46,0.08)", flexShrink: 0 }} />
          {shown.map((n, i) => (
            <img
              key={n.chain}
              src={chainSrc(n.chain)}
              alt=""
              width="22"
              height="22"
              style={{
                display: "block", width: 22, height: 22, marginLeft: -8, borderRadius: chainRadius(n.chain),
                boxShadow: "0 0 0 2px #fff", position: "relative", zIndex: shown.length - i, background: "#fff",
              }}
            />
          ))}
          {extra > 0 ? (
            <span style={{ marginLeft: -6, minWidth: 22, height: 22, padding: "0 5px", boxSizing: "border-box", borderRadius: 999, background: C.chip, color: C.ink, boxShadow: "0 0 0 2px #fff", display: "grid", placeItems: "center", fontFamily: SANS, fontSize: 10, fontWeight: 600, letterSpacing: "-0.02em" }}>
              +{extra}
            </span>
          ) : null}
        </span>
      );
    }
    return null;
  };

  if (state.phase === "loading")
    return shell(
      <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
        {[38, 64, 44, 140].map((h, i) => <div key={i} style={{ height: h, borderRadius: 10, background: "#f1f3f9" }} />)}
      </div>, false);

  if (state.phase === "error")
    return shell(
      <div style={{ padding: 30, textAlign: "center" }}>
        <h1 style={{ fontSize: 17, margin: "0 0 6px" }}>Link unavailable</h1>
        <p style={{ margin: 0, fontSize: 13, color: C.muted, lineHeight: 1.6 }}>{state.message}</p>
      </div>, false);

  const initials = String(d.business_name || "?")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("") || "?";
  const inactive = String(d.status || "active") !== "active";

  /* -------------------------------------------------------- result states */
  if (liveStatus === "completed")
    return shell(
      <div style={{ padding: "30px 24px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
        <span style={{ width: 56, height: 56, borderRadius: 999, border: "2.5px solid " + C.ok, color: C.ok, display: "grid", placeItems: "center", fontSize: 26, fontWeight: 600 }}>✓</span>
        <h1 style={{ fontSize: 19, margin: "12px 0 0" }}>Payment received</h1>
        <p style={{ margin: 0, fontSize: 12.5, color: C.muted }}>
          {String(payerEmail || "").trim()
            ? "A receipt is on its way to " + String(payerEmail).trim() + "."
            : "Your proof of payment is on this page — add your email next time to receive a copy."}
        </p>
        <div style={{ width: "100%", marginTop: 16, display: "flex", flexDirection: "column" }}>
          {[
            ["Paid", money(d.amount, cur) + " " + cur],
            ["Method", TAB_LABEL[active] + (active === "bank" && payTo.account ? " · " + payTo.account : "")],
            ["Reference", (session && session.public_id ? session.public_id.slice(0, 8).toUpperCase() : "—")],
            ["Time", "Just now"],
          ].map(([k, v]) => (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "11px 0", borderBottom: "1px dashed " + C.line }}>
              <span style={{ fontSize: 12, color: C.muted }}>{k}</span>
              <span style={{ fontSize: 12.5, fontFamily: MONO, color: C.ink, wordBreak: "break-all", textAlign: "right" }}>{v}</span>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => { if (d.success_url) window.location.href = d.success_url; }}
          style={{ marginTop: 18, width: "100%", padding: "13px 18px", borderRadius: 10, border: 0, background: C.accent, color: "#fff", fontSize: 14, fontWeight: 600, fontFamily: "inherit", cursor: "pointer" }}
        >
          Back to {d.business_name}
        </button>
        {securedFooter}
      </div>);

  if (liveStatus === "failed" || liveStatus === "expired") {
    const f = FAILURES[active] || FAILURES.mobile_money;
    return shell(
      <div style={{ padding: "30px 24px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
        <span style={{ width: 56, height: 56, borderRadius: 999, background: C.badBg, color: C.bad, display: "grid", placeItems: "center", fontSize: 24, fontWeight: 600 }}>✕</span>
        <h1 style={{ fontSize: 19, margin: "12px 0 0", textAlign: "center" }}>{f.title}</h1>
        <p style={{ margin: 0, fontSize: 12.5, color: C.muted, textAlign: "center", lineHeight: 1.6 }}>{f.why}</p>
        <p style={{ margin: "12px 0 0", padding: "7px 10px", borderRadius: 7, background: C.badBg, fontFamily: MONO, fontSize: 10.5, color: C.bad, fontWeight: 600 }}>
          {f.code} · You were not charged
        </p>
        <button type="button" onClick={reset}
          style={{ marginTop: 16, width: "100%", padding: "13px 18px", borderRadius: 10, border: 0, background: C.accent, color: "#fff", fontSize: 14, fontWeight: 600, fontFamily: "inherit", cursor: "pointer" }}>
          Try again
        </button>
        <button type="button" onClick={() => { reset(); setTab(null); setFlow("methods"); }}
          style={{ marginTop: 8, width: "100%", padding: "12px 18px", borderRadius: 10, border: "1px solid " + C.line, background: "#fff", color: C.ink, fontSize: 13.5, fontWeight: 600, fontFamily: "inherit", cursor: "pointer" }}>
          Use another method
        </button>
        {securedFooter}
      </div>);
  }

  const waiting = session && TERMINAL.indexOf(liveStatus) < 0;

  const stickerAmt = cur + " " + money(d.amount, cur);

  /* ------------------------------------------------------------- the card */
  return shell(
    <div style={{ padding: "18px 20px 20px" }}>
      {/* merchant + country */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 36, height: 36, borderRadius: 999, background: C.accent, color: "#fff", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 800, flexShrink: 0 }}>{initials}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ display: "block", fontSize: 14.5, lineHeight: 1.3 }}>{d.business_name}</strong>
        </span>
        {offeredCountries.length > 1 ? (
          <span style={{ position: "relative" }}>
            <button type="button" onClick={() => setCountryOpen((v) => !v)} disabled={Boolean(waiting)}
              aria-haspopup="listbox" aria-expanded={countryOpen}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", borderRadius: 8, border: "1px solid " + C.line, background: "#fff", cursor: waiting ? "default" : "pointer", fontFamily: "inherit", fontSize: 11.5, fontWeight: 600, color: C.ink }}>
              <img src={flagSrc(country)} alt="" width="16" height="11" style={{ display: "block", borderRadius: 2 }} />
              {mk ? mk.name : country}
              <span aria-hidden="true" style={{ color: C.faint, fontSize: 9 }}>▾</span>
            </button>
            {countryOpen ? (
              <div role="listbox" style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 20, width: 184, maxHeight: 248, overflowY: "auto", background: "#fff", border: "1px solid " + C.line, borderRadius: 10, boxShadow: "0 16px 40px -18px rgba(20,26,46,0.4)", padding: 4 }}>
                {offeredCountries.map((code) => (
                  <button key={code} type="button" role="option" aria-selected={code === country}
                    onClick={() => { setCountry(code); setCountryOpen(false); setTab(null); setFlow("methods"); setLocalPhone(""); setPayError(""); }}
                    style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 9px", border: 0, borderRadius: 7, background: code === country ? C.accentSoft : "transparent", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, color: C.ink, textAlign: "left" }}>
                    <img src={flagSrc(code)} alt="" width="17" height="12" style={{ display: "block", borderRadius: 2 }} />
                    <span style={{ flex: 1 }}>{MARKETS[code].name}</span>
                    <span style={{ fontSize: 10.5, color: C.faint, fontFamily: MONO }}>{MARKETS[code].currency}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </span>
        ) : null}
      </div>

      {/* amount */}
      <div style={{ marginTop: 16 }}>
        <span style={{ display: "block", fontSize: 12, color: C.faint, marginBottom: 4 }}>{d.title || "Payment"}</span>
        <strong style={{ display: "block", fontSize: 30, letterSpacing: "-0.03em", lineHeight: 1.1, fontFamily: MONO, fontWeight: 700 }}>
          {stickerAmt}
        </strong>
        <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 7, fontSize: 11, color: C.muted }}>
          <span style={{ width: 6, height: 6, borderRadius: 999, background: held > 0 ? C.ok : C.faint, flexShrink: 0 }} />
          {usdcPrice ? (
            <span style={{ fontFamily: MONO }}>≈ {approxUsdc(usdcPrice.charge_amount)} USDC</span>
          ) : null}
          {held != null ? (
            <span style={{ color: C.faint }}>
              · rate held {Math.floor(held / 60)}:{String(held % 60).padStart(2, "0")}
            </span>
          ) : null}
        </div>
      </div>

      {inactive || tabs.length === 0 ? (
        <p style={{ margin: "16px 0 0", padding: "12px 14px", borderRadius: 10, background: C.warnBg, color: C.warn, fontSize: 12.5, fontWeight: 600, lineHeight: 1.55 }}>
          {inactive ? "This link is no longer active." : d.business_name + " has not switched on a way to be paid here yet."}
        </p>
      ) : flow === "methods" && !waiting ? (
        <>
          <div role="list" aria-label="Payment method" style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 8 }}>
            {tabs.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => { setTab(k); setFlow("details"); setPayError(""); }}
                style={{
                  display: "flex", alignItems: "center", gap: 12, width: "100%",
                  padding: "12px 14px", borderRadius: 12, textAlign: "left",
                  cursor: "pointer", fontFamily: "inherit", color: C.ink,
                  border: "1.5px solid " + C.line,
                  background: "#fff",
                }}
              >
                <MethodMarks id={k} />
                <span style={{ flex: 1, minWidth: 0, fontFamily: SANS }}>
                  <strong style={{ display: "block", fontSize: 14, fontWeight: 600, letterSpacing: "-0.011em", lineHeight: 1.3 }}>{methodTitle(k)}</strong>
                  <span style={{ display: "block", fontSize: 12.5, fontWeight: 500, letterSpacing: "-0.006em", color: C.muted, marginTop: 1, lineHeight: 1.35 }}>{methodNote(k)}</span>
                </span>
                <span aria-hidden="true" style={{ color: C.faint, fontSize: 16, lineHeight: 1, flexShrink: 0 }}>›</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          {!waiting ? (
            <button
              type="button"
              onClick={() => { setFlow("methods"); setPayError(""); }}
              style={{
                marginTop: 14, marginBottom: 2, padding: 0, border: 0, background: "transparent",
                color: C.muted, fontSize: 12.5, fontWeight: 600, fontFamily: "inherit", cursor: "pointer",
              }}
            >
              ← {methodTitle(active)}
            </button>
          ) : null}
          <div style={{ marginTop: waiting ? 16 : 10 }}>
            {/* ------------------------------------------- mobile money */}
            {active === "mobile_money" ? (
              waiting ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <Stages names={["Request sent", "Approve on phone", "Confirmed"]} at={1} />
                  <Waiting title="Check your phone">
                    Enter your PIN on the prompt to approve{" "}
                    {money(head.amount, head.currency)} {head.currency} to {d.business_name}.
                  </Waiting>
                  <button type="button" onClick={reset}
                    style={{ padding: "11px 16px", borderRadius: 10, border: "1px solid " + C.line, background: "#fff", color: C.ink, fontSize: 13, fontWeight: 600, fontFamily: "inherit", cursor: "pointer" }}>
                    Cancel payment
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: C.muted }}>Choose your wallet</span>
                  {!isNative && providerErr ? (
                    <p style={{ margin: 0, padding: "10px 12px", borderRadius: 9, background: C.warnBg, color: C.warn, fontSize: 12, fontWeight: 600 }}>{providerErr}</p>
                  ) : null}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {(providers && providers.length
                      ? providers.slice(0, 8).map((p) => {
                          const brand = brandKeyForProvider(p);
                          const key = String(p.id || p.code || p.name);
                          const on = selectedProviderId
                            ? String(p.id || "") === selectedProviderId
                            : wallet === brand || wallet === String(p.code || "").toLowerCase();
                          return (
                            <button key={key} type="button"
                              onClick={() => {
                                setWallet(brand || String(p.code || "").toLowerCase());
                                setSelectedProviderId(String(p.id || ""));
                                setPayError("");
                              }}
                              aria-pressed={on}
                              style={{
                                display: "flex", alignItems: "center", justifyContent: "center", gap: 7,
                                padding: "13px 10px", borderRadius: 10, cursor: "pointer", fontFamily: "inherit",
                                border: "1.5px solid " + (on ? C.accent : C.line), background: "#fff",
                                boxShadow: on ? "0 0 0 3px " + C.accentSoft : "none",
                              }}>
                              {brand ? <BrandMark id={brand} /> : null}
                              <span style={{ fontSize: 11.5, fontWeight: 600, color: C.ink }}>{p.name || (brand && BRAND[brand] && BRAND[brand].name) || key}</span>
                            </button>
                          );
                        })
                      : (mk ? mk.wallets : []).map((w) => {
                          const on = wallet === w;
                          return (
                            <button key={w} type="button" onClick={() => { setWallet(w); setSelectedProviderId(""); setPayError(""); }} aria-pressed={on}
                              style={{
                                display: "flex", alignItems: "center", justifyContent: "center", gap: 7,
                                padding: "13px 10px", borderRadius: 10, cursor: "pointer", fontFamily: "inherit",
                                border: "1.5px solid " + (on ? C.accent : C.line), background: "#fff",
                                boxShadow: on ? "0 0 0 3px " + C.accentSoft : "none",
                              }}>
                              <BrandMark id={w} />
                              <span style={{ fontSize: 11.5, fontWeight: 600, color: C.ink }}>{BRAND[w] ? BRAND[w].name : w}</span>
                            </button>
                          );
                        })
                    )}
                  </div>

                  {customerNameField}
                  <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: C.muted }}>Mobile number</span>
                    <span style={{ display: "flex", alignItems: "stretch", border: "1px solid " + C.line, borderRadius: 10, overflow: "hidden", background: "#fbfcfe" }}>
                      <span style={{ display: "grid", placeItems: "center", padding: "0 11px", background: C.chip, fontFamily: MONO, fontSize: 13, fontWeight: 600, color: C.muted, borderRight: "1px solid " + C.line }}>
                        {dialFor(country)}
                      </span>
                      <input type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="712 345 678"
                        value={localPhone}
                        onChange={(e) => { setLocalPhone(e.target.value); setPayError(""); }}
                        onKeyDown={(e) => { if (e.key === "Enter" && !paying) payMobile(); }}
                        style={{ flex: 1, minWidth: 0, padding: "12px 12px", border: 0, outline: "none", background: "transparent", fontFamily: MONO, fontSize: 14.5, color: C.ink }} />
                    </span>
                  </label>
                  <p style={{ margin: "-4px 0 0", fontSize: 11, color: C.faint, lineHeight: 1.5 }}>
                    We send a payment prompt to this number. Approve it with your PIN.
                  </p>

                  {payError ? (
                    <p style={{ margin: 0, padding: "10px 12px", borderRadius: 9, background: C.badBg, color: C.bad, fontSize: 12, fontWeight: 600, lineHeight: 1.5 }}>{payError}</p>
                  ) : null}

                  <button type="button" onClick={payMobile} disabled={paying}
                    style={{ padding: "14px 18px", borderRadius: 10, border: 0, background: C.accent, color: "#fff", fontSize: 14, fontWeight: 600, fontFamily: "inherit", cursor: paying ? "default" : "pointer", opacity: paying ? 0.6 : 1 }}>
                    {paying
                      ? <><Spinner size={15} color="#fff" /> Sending prompt…</>
                      : "Pay with " + (BRAND[wallet] ? BRAND[wallet].name : "mobile money") +
                        (head.pending ? "" : " · " + head.currency + " " + money(head.amount, head.currency))}
                  </button>
                </div>
              )
            ) : null}

            {/* --------------------------------------------------- bank */}
            {active === "bank" ? (
              session ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <Stages names={["Details ready", "Awaiting transfer", "Matched"]} at={1} />
                  {payTo.paybill && payTo.account ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                      <Field label="Business number" value={payTo.paybill} />
                      <Field label="Account no." value={payTo.account} />
                      <Field label="Amount" value={money(payTo.amount, payTo.currency) + " " + payTo.currency} />
                    </div>
                  ) : session.next_step ? (
                    <p style={{ margin: 0, padding: "11px 12px", borderRadius: 10, background: "#fbfcfe", border: "1px solid " + C.line, fontSize: 12.5, color: C.ink, lineHeight: 1.55 }}>{session.next_step}</p>
                  ) : null}
                  <Waiting title="Waiting for your transfer">
                    Send exactly {money(payTo.amount, payTo.currency)}{" "}
                    {payTo.currency} from M-Pesa or your banking app. A different
                    amount will not match.
                  </Waiting>
                  <button type="button" onClick={reset}
                    style={{ padding: "11px 16px", borderRadius: 10, border: "1px solid " + C.line, background: "#fff", color: C.ink, fontSize: 13, fontWeight: 600, fontFamily: "inherit", cursor: "pointer" }}>
                    Cancel payment
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "flex", gap: 11, alignItems: "flex-start", padding: 13, borderRadius: 11, background: "#fbfcfe", border: "1px solid " + C.line }}>
                    <span style={{ width: 34, height: 34, borderRadius: 9, background: C.chip, display: "grid", placeItems: "center", fontSize: 15, flexShrink: 0 }} aria-hidden="true">🏦</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: "block", fontSize: 13 }}>Pay by bank</strong>
                      <span style={{ fontSize: 11.5, color: C.muted }}>
                        Send {mk ? mk.currency : cur} to our Paybill from M-Pesa or any {mk ? mk.name : ""} banking app
                        {providers && providers.length ? " · " + providers.length + (providers.length === 1 ? " bank" : " banks") + " supported" : ""}.
                      </span>
                    </span>
                    <span style={{ padding: "3px 8px", borderRadius: 999, background: C.accentSoft, color: C.accentInk, fontSize: 10, fontWeight: 600, flexShrink: 0 }}>
                      Paybill
                    </span>
                  </div>
                  {providers && providers.length ? (
                    <div style={{ maxHeight: 160, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                      {providers.slice(0, 12).map((p) => {
                        const on = String(p.id || "") === selectedProviderId;
                        return (
                          <button key={String(p.id || p.code || p.name)} type="button"
                            onClick={() => { setSelectedProviderId(String(p.id || "")); setPayError(""); }}
                            style={{
                              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                              padding: "9px 11px", borderRadius: 8, textAlign: "left", cursor: "pointer",
                              fontFamily: "inherit", fontSize: 12.5, color: C.ink,
                              border: "1px solid " + (on ? C.accent : C.line),
                              background: on ? C.accentSoft : "#fff",
                            }}>
                            <span style={{ fontWeight: 600 }}>{p.name}</span>
                            {p.code ? <span style={{ fontSize: 10, color: C.faint, fontFamily: MONO }}>{p.code}</span> : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  {customerNameField}
                  <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 7 }}>
                    <Check>One-time account number for this payment</Check>
                    <Check>Use the reference so we can match it</Check>
                    <Check>Confirms in seconds once the transfer lands</Check>
                  </ul>
                  {payError ? (
                    <p style={{ margin: 0, padding: "10px 12px", borderRadius: 9, background: C.badBg, color: C.bad, fontSize: 12, fontWeight: 600 }}>{payError}</p>
                  ) : null}
                  <button type="button"
                    onClick={() => startPay({ method: "paybill" })}
                    disabled={paying}
                    style={{ padding: "14px 18px", borderRadius: 10, border: 0, background: C.accent, color: "#fff", fontSize: 14, fontWeight: 700, fontFamily: "inherit", cursor: paying ? "default" : "pointer", opacity: paying ? 0.6 : 1 }}>
                    {paying ? <><Spinner size={15} color="#fff" /> Preparing…</> : "Get transfer details · " + head.currency + " " + money(head.amount, head.currency)}
                  </button>
                </div>
              )
            ) : null}

            {/* ------------------------------------------------- crypto */}
            {active === "stablecoin" ? (
              depositAddress ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, paddingTop: 6 }}>
                  {qr ? (
                    <img src={qr} alt="Scan to copy the deposit address into your wallet" width="196" height="196" style={{ display: "block", width: 196, height: 196, background: "#fff" }} />
                  ) : (
                    <div style={{ width: 196, height: 196, display: "grid", placeItems: "center" }}><Spinner size={22} /></div>
                  )}
                  <p style={{ margin: 0, textAlign: "center", fontSize: 14.5, fontWeight: 500, color: C.muted, lineHeight: 1.55 }}>
                    Send exactly{" "}
                    <strong style={{ color: C.ink, fontWeight: 700 }}>{session.customer_total_usdc || session.charge_amount}</strong>{" "}
                    <img src="/tokens/token-usdc.svg" alt="" width="16" height="16" style={{ display: "inline-block", verticalAlign: "-3px", borderRadius: 999 }} />
                    {" "}USDC on{" "}
                    {chainLockup(depositChain) ? (
                      <img src={chainLockup(depositChain)} alt={activeNet ? activeNet.sub : depositChain} style={{ height: 18, width: "auto", display: "inline-block", verticalAlign: "-4px" }} />
                    ) : (
                      <>
                        <img src={chainSrc(depositChain)} alt="" width="14" height="14" style={{ display: "inline-block", verticalAlign: "-2px", borderRadius: chainRadius(depositChain), background: "#fff" }} />
                        {" "}
                        <strong style={{ color: C.ink, fontWeight: 600 }}>{activeNet ? activeNet.sub : depositChain}</strong>
                      </>
                    )}
                    {" "}to
                  </p>
                  <WalletLine value={depositAddress} />
                  {depositMemo ? (
                    <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: C.warn }}>Memo, required</span>
                      <WalletLine value={depositMemo} />
                    </div>
                  ) : null}
                  <div style={{ width: "100%", paddingTop: 14, borderTop: "1px dashed #e4e7f0", textAlign: "center" }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: C.muted }}>Supported networks</div>
                    <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
                      {networks.map((n) => {
                        const on = n.chain === depositChain;
                        return (
                          <img key={n.chain} src={chainSrc(n.chain)} alt={n.sub} title={n.sub} width="32" height="32"
                            style={{ display: "block", width: 32, height: 32, borderRadius: chainRadius(n.chain), background: "#fff", opacity: on ? 1 : 0.4, boxShadow: on ? "0 0 0 2px #fff, 0 0 0 4px " + C.accent : "0 0 0 1px rgba(20,26,46,0.08)" }} />
                        );
                      })}
                    </div>
                    <p style={{ margin: "10px 0 0", fontSize: 12, color: C.faint, lineHeight: 1.45 }}>
                      This address is for {activeNet ? activeNet.sub : depositChain} only.
                    </p>
                    {networks.some((n) => n.chain === "stellar") ? (
                      <p style={{ margin: "8px 0 0", fontSize: 11, color: C.faint, lineHeight: 1.4 }}>
                        Stellar is a trademark of the Stellar Development Foundation. ElementPay is not affiliated with or endorsed by SDF.
                      </p>
                    ) : null}
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: C.muted, textAlign: "center" }}>Waiting for this deposit.</p>
                  {held === 0 ? (
                    <button type="button" onClick={refreshQuote} disabled={quoting}
                      style={{ width: "100%", padding: "12px 16px", borderRadius: 10, border: 0, background: C.accent, color: "#fff", fontSize: 13.5, fontWeight: 600, fontFamily: "inherit", cursor: quoting ? "default" : "pointer" }}>
                      {quoting ? "Refreshing…" : "Refresh quote"}
                    </button>
                  ) : null}
                  <button type="button" onClick={reset}
                    style={{ padding: 0, border: 0, background: "transparent", color: C.muted, fontSize: 13, fontWeight: 600, fontFamily: "inherit", cursor: "pointer" }}>
                    Cancel
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
                  {networks.length ? (
                    <>
                      <div style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 13, fontWeight: 500, color: C.muted }}>Supported networks</div>
                        <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
                          {networks.map((n) => {
                            const on = activeNet && activeNet.chain === n.chain;
                            return (
                              <button key={n.chain} type="button" onClick={() => { setNetChain(n.chain); setPayError(""); }} aria-pressed={Boolean(on)} aria-label={n.sub}
                                style={{ padding: 0, border: 0, background: "transparent", cursor: "pointer", borderRadius: chainRadius(n.chain) }}>
                                <img src={chainSrc(n.chain)} alt="" width="32" height="32"
                                  style={{ display: "block", width: 32, height: 32, borderRadius: chainRadius(n.chain), background: "#fff", boxShadow: on ? "0 0 0 2px #fff, 0 0 0 4px " + C.accent : "0 0 0 1px rgba(20,26,46,0.08)" }} />
                              </button>
                            );
                          })}
                        </div>
                        <p style={{ margin: "8px 0 0", fontSize: 12.5, fontWeight: 600, color: C.ink }}>
                          {activeNet && chainLockup(activeNet.chain) ? (
                            <img src={chainLockup(activeNet.chain)} alt={activeNet.sub} style={{ height: 20, width: "auto", display: "inline-block" }} />
                          ) : (activeNet ? activeNet.sub : "")}
                        </p>
                        {networks.some((n) => n.chain === "stellar") ? (
                          <p style={{ margin: "6px 0 0", fontSize: 11, color: C.faint, lineHeight: 1.4 }}>
                            Stellar is a trademark of the Stellar Development Foundation. ElementPay is not affiliated with or endorsed by SDF.
                          </p>
                        ) : null}
                      </div>
                      {/* Fee breakdown. The bridge fee is charged to the
                          customer, so every line of it is shown. */}
                      <div style={{ padding: "4px 12px 11px", borderRadius: 10, background: "#fbfcfe", border: "1px solid " + C.line }}>
                        {stableQuote ? (
                          <>
                            <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", fontSize: 12, color: C.muted }}>
                              <span>Merchant receives</span>
                              <span style={{ fontFamily: MONO, color: C.ink }}>{stableQuote.amount_usdc} USDC</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", fontSize: 12, color: C.muted }}>
                              <span>
                                Network fee
                                {Number(stableQuote.bridge_fee_usdc) === 0 ? (
                                  <span style={{ color: C.ok, fontWeight: 600 }}> · none on {activeNet.sub}</span>
                                ) : null}
                              </span>
                              <span style={{ fontFamily: MONO, color: C.ink }}>{stableQuote.bridge_fee_usdc} USDC</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", fontSize: 12, color: C.muted, borderBottom: "1px dashed " + C.line }}>
                              <span>
                                Element fee
                                {stableQuote.platform_fee_bps != null
                                  ? " · " + (Number(stableQuote.platform_fee_bps) / 100).toFixed(2) + "%"
                                  : " · 0.2%"}
                              </span>
                              <span style={{ fontFamily: MONO, color: C.ink }}>
                                {stableQuote.element_fee_usdc != null ? stableQuote.element_fee_usdc : "—"} USDC
                              </span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 10 }}>
                              <span style={{ fontSize: 12.5, fontWeight: 600 }}>You send</span>
                              <strong style={{ fontSize: 15, fontFamily: MONO }}>{stableQuote.customer_total_usdc} USDC</strong>
                            </div>
                          </>
                        ) : (
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 11 }}>
                            <span style={{ fontSize: 12, color: C.muted }}>You send</span>
                            <strong style={{ fontSize: 15, fontFamily: MONO, color: quoting ? C.faint : C.ink }}>
                              {quoting ? "quoting…" : (usdcPrice ? usdcPrice.charge_amount + " USDC" : "—")}
                            </strong>
                          </div>
                        )}
                      </div>
                      {activeNet && activeNet.chain === "stellar" ? (
                        <p style={{ margin: 0, fontSize: 11.5, color: C.muted, lineHeight: 1.5 }}>
                          Stellar settles directly — no network fee. You will need to attach a memo.
                        </p>
                      ) : null}
                      {customerNameField}
                      {payError ? (
                        <p style={{ margin: 0, padding: "10px 12px", borderRadius: 9, background: C.badBg, color: C.bad, fontSize: 12, fontWeight: 600 }}>{payError}</p>
                      ) : null}
                      <button type="button" disabled={paying}
                        onClick={() => startPay({ method: "stable_usdc", source_chain: (activeNet && activeNet.chain) || networks[0].chain })}
                        style={{ padding: "14px 18px", borderRadius: 10, border: 0, background: C.accent, color: "#fff", fontSize: 14, fontWeight: 600, fontFamily: "inherit", cursor: paying ? "default" : "pointer", opacity: paying ? 0.6 : 1 }}>
                        {paying
                          ? <><Spinner size={15} color="#fff" /> Preparing…</>
                          : "Show QR code"}
                      </button>
                    </>
                  ) : (
                    <p style={{ margin: 0, padding: "12px 14px", borderRadius: 10, background: C.warnBg, color: C.warn, fontSize: 12.5, fontWeight: 600 }}>
                      No network is enabled for this merchant yet.
                    </p>
                  )}
                </div>
              )
            ) : null}
          </div>
        </>
      )}
      {securedFooter}
    </div>);
}
