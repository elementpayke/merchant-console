/* Ported from the Claude Design project "Dev console redesign kickoff"
   (artboard: ElementPay Merchant V3). Verbatim apart from asset URLs.
   Regenerate with scripts/port-logic.mjs — do not edit by hand. */
/* eslint-disable */
// @ts-nocheck
import React from "react";
import { qrDataUrl } from "./qr.js";
import { corridorTag, maturitySuffix, maturityTag } from "./maturity.js";
import api, { setTokens, clearTokens, getAccessToken } from "./api";
import loadConsoleData, { expiryLabel, mapOrderToTx } from "./bridge";
import {
  countryFromCurrency,
  resolveCountryIso,
  linkCurrencyOptions,
  linkMethodGroups,
  payoutCatalogFromMethods,
  offrampCorridorsFromCatalog,
  offrampFundingRailsFromCatalog,
  methodLabel,
  activeMethodRows,
} from "./partner.js";
import { canSubmitWithTurnstile, isTurnstileConfigured } from "./turnstile.js";
const DCLogic = React.Component;

/* Flags bundled under /public/flags; the design's country picker can surface
   any ISO country, so unbundled codes fall back to flagcdn. */
const EP_LOCAL_FLAGS = new Set(["bw","cn","de","eu","gb","gh","in","ke","mw","ng","rw","tz","ug","us","za"]);
const EP_FLAG_URL = (c) => {
  const k = String(c == null ? "" : c).toLowerCase();
  return EP_LOCAL_FLAGS.has(k) ? "/flags/flag-" + k + ".svg" : "https://flagcdn.com/w80/" + k + ".png";
};

const INDIGO = "var(--indigo)";
const TINT = "var(--indigo-tint)";

/* Whatever base the browser is actually calling, so the agent prompt and MCP
   config hand over the same host this console is talking to. */
const API_BASE_LABEL =
  (typeof process !== "undefined" && process.env && process.env.NEXT_PUBLIC_API_BASE) ||
  "http://localhost:8000/api/v1";


const EP_NAV_KEY = "ep_console_nav";
function kybReadNav() {
  try {
    const raw = window.sessionStorage.getItem(EP_NAV_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || typeof o !== "object") return null;
    const stage = Number(o.kybStage);
    const type = String(o.kybType || "").trim();
    return {
      view: typeof o.view === "string" ? o.view : "overview",
      kybOpen: !!o.kybOpen,
      kybStage: stage >= 1 && stage <= 5 ? stage : 1,
      /* Survive same-tab Smile redirect (full reload wipes React state). */
      kybType: (type === "Individual" || type === "Sole proprietor" || type === "Registered business")
        ? type
        : null,
    };
  } catch (e) { return null; }
}
function kybWriteNav(state) {
  try {
    const t = state && state.kyb && state.kyb.type;
    window.sessionStorage.setItem(EP_NAV_KEY, JSON.stringify({
      view: (state && state.view) || "overview",
      kybOpen: !!(state && state.kybOpen),
      kybStage: (state && state.kybStage) || 1,
      kybType: (t === "Individual" || t === "Sole proprietor" || t === "Registered business") ? t : undefined,
    }));
  } catch (e) {}
}
function kybClearNav() {
  try { window.sessionStorage.removeItem(EP_NAV_KEY); } catch (e) {}
}
function kybReadQuery() {
  try {
    const p = new URLSearchParams(window.location.search || "");
    const kyb = p.get("kyb") === "1" || p.get("kyb") === "true";
    const stage = Number(p.get("kybStage") || p.get("stage"));
    return { kyb: kyb, stage: stage >= 1 && stage <= 5 ? stage : null };
  } catch (e) { return { kyb: false, stage: null }; }
}



const GKE = { KES: 1, NGN: 129.2 / 1540, USD: 129.2, UGX: 129.2 / 3700, TZS: 129.2 / 2585, RWF: 129.2 / 1390, GHS: 129.2 / 15.6 };
const GMON = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];
const GP = [];
const CN = [];
const CNPAY = [];
const CNOUT = [];
const BPL = [];
const BCUST = [];
const BST8 = [];
const BSUB = BCUST.map((cust, i) => ({ id: "sub_" + (3100 + i), cust, pl: ["pl_1", "pl_2", "pl_3", "pl_1", "pl_4", "pl_2", "pl_1", "pl_3", "pl_5", "pl_1", "pl_2", "pl_1"][i % 12], st: BST8[i], start: i % 6, rail: ["Mobile money prompt", "Card on file", "Hosted link"][i % 3], nextDay: 8 + (i * 5) % 22 }));

const XUSD = { USD: 1, USDT: 1, KES: 129.2, CNY: 7.17, GBP: 0.788, EUR: 0.924, NGN: 1540, TZS: 2585, UGX: 3700, RWF: 1390, GHS: 15.6, ZAR: 18.2, MWK: 1735, BWP: 13.5, USDC: 1 };
const XCOR = {
  "KE-CN": { from: "KES", to: "CNY", fc: "ke", tc: "cn", name: "Kenya to China", rate: 0.05512, mid: 0.05545, flat: 150, rail: "Bank transfer, CNAPS", eta: "Same business day if funded before 15:00 China time", tag: "Pilot", median: "37 min" },
  "KE-GB": { from: "KES", to: "GBP", fc: "ke", tc: "gb", name: "Kenya to United Kingdom", rate: 0.006062, mid: 0.006098, flat: 150, rail: "Faster Payments", eta: "Under 2 hours", tag: "Pilot", median: "48 min" },
  "KE-EU": { from: "KES", to: "EUR", fc: "ke", tc: "eu", name: "Kenya to euro area", rate: 0.007105, mid: 0.007148, flat: 150, rail: "SEPA credit transfer", eta: "Next business day", tag: "Pilot", median: "19 h" },
  "KE-NG": { from: "KES", to: "NGN", fc: "ke", tc: "ng", name: "Kenya to Nigeria", rate: 11.86, mid: 11.93, flat: 150, rail: "NIP bank transfer", eta: "Under 30 minutes", tag: "Pilot", median: "14 min" },
  "KE-TZ": { from: "KES", to: "TZS", fc: "ke", tc: "tz", name: "Kenya to Tanzania", rate: 20.05, mid: 20.16, flat: 150, rail: "M-Pesa Tanzania or bank", eta: "Under 30 minutes", tag: "Pilot", median: "9 min" },
  "USDC-KE": { from: "USDC", to: "KES", fc: "usdc", tc: "ke", name: "USDC to Kenya", rate: 129.04, mid: 129.2, flat: 0.5, rail: "M-Pesa or bank", eta: "Under 2 minutes on M-Pesa", tag: "Live", median: "1 min 40 s" },
  "KE-USDC": { from: "KES", to: "USDC", fc: "ke", tc: "usdc", name: "KES to USDC", rate: 0.007712, mid: 0.00774, flat: 0, rail: "Internal conversion", eta: "Instant", tag: "Pilot", median: "Instant" },
  "NG-KE": { from: "NGN", to: "KES", fc: "ng", tc: "ke", name: "Nigeria to Kenya", rate: 0.0838, mid: 0.0843, flat: 1500, rail: "Credited to KES balance", eta: "Under 1 hour", tag: "Pilot", median: "22 min" },
  "TZ-KE": { from: "TZS", to: "KES", fc: "tz", tc: "ke", name: "Tanzania to Kenya", rate: 0.0497, mid: 0.04998, flat: 2500, rail: "Credited to KES balance", eta: "Under 1 hour", tag: "Pilot", median: "18 min" }
};
XCOR["KE-CN"].cutoff = "Funded before 15:00 China time (10:00 Nairobi) pays out the same business day. Later pays out the next business day.";
XCOR["KE-GB"].cutoff = "Funded before 16:30 UK time pays out the same day. Weekends and UK bank holidays move to the next business day.";
XCOR["KE-EU"].cutoff = "Funded before 14:00 CET pays out the next business day.";
["KE-NG", "KE-TZ", "USDC-KE", "KE-USDC", "NG-KE", "TZ-KE"].forEach(id => { XCOR[id].cutoff = "No cutoff. Runs 24/7, including public holidays."; });
XCOR["LOCAL"] = { from: "KES", to: "KES", fc: "ke", tc: "ke", name: "Local payout in Kenya", rate: 1, mid: 1, flat: 30, rail: "M-Pesa or bank", eta: "Under 2 minutes on mobile money", tag: "Live", median: "1 min 10 s", cutoff: "No cutoff. Runs 24/7, including public holidays." };
const CUR2COR = { CNY: "KE-CN", GBP: "KE-GB", EUR: "KE-EU", NGN: "KE-NG", TZS: "KE-TZ" };
const xfmt = (n, c) => { const d = c === "KES" || c === "NGN" || c === "TZS" ? 0 : 2; return c + " " + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); };
const xrate = r => r >= 100 ? r.toFixed(2) : r >= 1 ? r.toFixed(4) : r.toPrecision(4);
const xcalc = (corr, send, j, fx) => { if (fx != null) { const c = XCOR[corr]; return { c, rate: 1, fee: fx, sp: 0, recv: Math.max(0, send - fx), spread: 0, spreadCost: 0 }; } const c = XCOR[corr]; const sp = Math.round((c.mid - c.rate) / c.mid * 10000) / 100; const rate = c.mid * (1 - sp / 100) * (1 + (j || 0)); const fee = Math.round((send * 0.005 + c.flat) * 100) / 100; return { c, rate, fee, sp, recv: Math.max(0, (send - fee) * rate), spread: sp / 100, spreadCost: Math.round(send * sp) / 100 }; };
const XST = {
  "Awaiting approval": { bg: "var(--indigo-tint)", fg: "var(--indigo-text)", icon: "◔", note: "Waiting for the second approver. Funding opens once approved." },
  "Awaiting funds": { bg: "var(--warn-bg)", fg: "var(--warn-text)", icon: "◷", note: "Waiting for your funds. If the quote expires first, we requote when the funds land." },
  "Converting": { bg: "var(--indigo-tint)", fg: "var(--indigo-text)", icon: "⇄", note: "Funds received. Converting at the locked rate." },
  "Settling": { bg: "var(--indigo-tint)", fg: "var(--indigo-text)", icon: "→", note: "Paying out on the local rail." },
  "Settled": { bg: "var(--ok-bg)", fg: "var(--ok-text)", icon: "✓", note: "Delivered to the beneficiary. Proof of payment is ready." },
  "Failed": { bg: "var(--bad-bg)", fg: "var(--bad-text)", icon: "✕", note: "The receiving bank rejected the payout. The full amount returns to your balance." },
  "Refunded": { bg: "var(--surface)", fg: "var(--muted)", icon: "↺", note: "Returned to your balance. The fee was waived." },
  "On hold": { bg: "var(--warn-bg)", fg: "var(--warn-text)", icon: "‖", note: "Compliance needs a document before we convert." }
};
const XBENS = [];
const XREM = [];
const XGUEST = [];
const XPAY = [];

var qrcode=function(){var t=function(t,r){var e=t,n=g[r],o=null,i=0,a=null,u=[],f={},c=function(t,r){o=function(t){for(var r=new Array(t),e=0;e<t;e+=1){r[e]=new Array(t);for(var n=0;n<t;n+=1)r[e][n]=null}return r}(i=4*e+17),l(0,0),l(i-7,0),l(0,i-7),s(),h(),d(t,r),e>=7&&v(t),null==a&&(a=p(e,n,u)),w(a,r)},l=function(t,r){for(var e=-1;e<=7;e+=1)if(!(t+e<=-1||i<=t+e))for(var n=-1;n<=7;n+=1)r+n<=-1||i<=r+n||(o[t+e][r+n]=0<=e&&e<=6&&(0==n||6==n)||0<=n&&n<=6&&(0==e||6==e)||2<=e&&e<=4&&2<=n&&n<=4)},h=function(){for(var t=8;t<i-8;t+=1)null==o[t][6]&&(o[t][6]=t%2==0);for(var r=8;r<i-8;r+=1)null==o[6][r]&&(o[6][r]=r%2==0)},s=function(){for(var t=B.getPatternPosition(e),r=0;r<t.length;r+=1)for(var n=0;n<t.length;n+=1){var i=t[r],a=t[n];if(null==o[i][a])for(var u=-2;u<=2;u+=1)for(var f=-2;f<=2;f+=1)o[i+u][a+f]=-2==u||2==u||-2==f||2==f||0==u&&0==f}},v=function(t){for(var r=B.getBCHTypeNumber(e),n=0;n<18;n+=1){var a=!t&&1==(r>>n&1);o[Math.floor(n/3)][n%3+i-8-3]=a}for(n=0;n<18;n+=1){a=!t&&1==(r>>n&1);o[n%3+i-8-3][Math.floor(n/3)]=a}},d=function(t,r){for(var e=n<<3|r,a=B.getBCHTypeInfo(e),u=0;u<15;u+=1){var f=!t&&1==(a>>u&1);u<6?o[u][8]=f:u<8?o[u+1][8]=f:o[i-15+u][8]=f}for(u=0;u<15;u+=1){f=!t&&1==(a>>u&1);u<8?o[8][i-u-1]=f:u<9?o[8][15-u-1+1]=f:o[8][15-u-1]=f}o[i-8][8]=!t},w=function(t,r){for(var e=-1,n=i-1,a=7,u=0,f=B.getMaskFunction(r),c=i-1;c>0;c-=2)for(6==c&&(c-=1);;){for(var g=0;g<2;g+=1)if(null==o[n][c-g]){var l=!1;u<t.length&&(l=1==(t[u]>>>a&1)),f(n,c-g)&&(l=!l),o[n][c-g]=l,-1==(a-=1)&&(u+=1,a=7)}if((n+=e)<0||i<=n){n-=e,e=-e;break}}},p=function(t,r,e){for(var n=A.getRSBlocks(t,r),o=b(),i=0;i<e.length;i+=1){var a=e[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var u=0;for(i=0;i<n.length;i+=1)u+=n[i].dataCount;if(o.getLengthInBits()>8*u)throw"code length overflow. ("+o.getLengthInBits()+">"+8*u+")";for(o.getLengthInBits()+4<=8*u&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=8*u||(o.put(236,8),o.getLengthInBits()>=8*u));)o.put(17,8);return function(t,r){for(var e=0,n=0,o=0,i=new Array(r.length),a=new Array(r.length),u=0;u<r.length;u+=1){var f=r[u].dataCount,c=r[u].totalCount-f;n=Math.max(n,f),o=Math.max(o,c),i[u]=new Array(f);for(var g=0;g<i[u].length;g+=1)i[u][g]=255&t.getBuffer()[g+e];e+=f;var l=B.getErrorCorrectPolynomial(c),h=k(i[u],l.getLength()-1).mod(l);for(a[u]=new Array(l.getLength()-1),g=0;g<a[u].length;g+=1){var s=g+h.getLength()-a[u].length;a[u][g]=s>=0?h.getAt(s):0}}var v=0;for(g=0;g<r.length;g+=1)v+=r[g].totalCount;var d=new Array(v),w=0;for(g=0;g<n;g+=1)for(u=0;u<r.length;u+=1)g<i[u].length&&(d[w]=i[u][g],w+=1);for(g=0;g<o;g+=1)for(u=0;u<r.length;u+=1)g<a[u].length&&(d[w]=a[u][g],w+=1);return d}(o,n)};f.addData=function(t,r){var e=null;switch(r=r||"Byte"){case"Numeric":e=M(t);break;case"Alphanumeric":e=x(t);break;case"Byte":e=m(t);break;case"Kanji":e=L(t);break;default:throw"mode:"+r}u.push(e),a=null},f.isDark=function(t,r){if(t<0||i<=t||r<0||i<=r)throw t+","+r;return o[t][r]},f.getModuleCount=function(){return i},f.make=function(){if(e<1){for(var t=1;t<40;t++){for(var r=A.getRSBlocks(t,n),o=b(),i=0;i<u.length;i++){var a=u[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var g=0;for(i=0;i<r.length;i++)g+=r[i].dataCount;if(o.getLengthInBits()<=8*g)break}e=t}c(!1,function(){for(var t=0,r=0,e=0;e<8;e+=1){c(!0,e);var n=B.getLostPoint(f);(0==e||t>n)&&(t=n,r=e)}return r}())},f.createTableTag=function(t,r){t=t||2;var e="";e+='<table style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: "+(r=void 0===r?4*t:r)+"px;",e+='">',e+="<tbody>";for(var n=0;n<f.getModuleCount();n+=1){e+="<tr>";for(var o=0;o<f.getModuleCount();o+=1)e+='<td style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: 0px;",e+=" width: "+t+"px;",e+=" height: "+t+"px;",e+=" background-color: ",e+=f.isDark(n,o)?"#000000":"#ffffff",e+=";",e+='"/>';e+="</tr>"}return e+="</tbody>",e+="</table>"},f.createSvgTag=function(t,r,e,n){var o={};"object"==typeof arguments[0]&&(t=(o=arguments[0]).cellSize,r=o.margin,e=o.alt,n=o.title),t=t||2,r=void 0===r?4*t:r,(e="string"==typeof e?{text:e}:e||{}).text=e.text||null,e.id=e.text?e.id||"qrcode-description":null,(n="string"==typeof n?{text:n}:n||{}).text=n.text||null,n.id=n.text?n.id||"qrcode-title":null;var i,a,u,c,g=f.getModuleCount()*t+2*r,l="";for(c="l"+t+",0 0,"+t+" -"+t+",0 0,-"+t+"z ",l+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',l+=o.scalable?"":' width="'+g+'px" height="'+g+'px"',l+=' viewBox="0 0 '+g+" "+g+'" ',l+=' preserveAspectRatio="xMinYMin meet"',l+=n.text||e.text?' role="img" aria-labelledby="'+y([n.id,e.id].join(" ").trim())+'"':"",l+=">",l+=n.text?'<title id="'+y(n.id)+'">'+y(n.text)+"</title>":"",l+=e.text?'<description id="'+y(e.id)+'">'+y(e.text)+"</description>":"",l+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',l+='<path d="',a=0;a<f.getModuleCount();a+=1)for(u=a*t+r,i=0;i<f.getModuleCount();i+=1)f.isDark(a,i)&&(l+="M"+(i*t+r)+","+u+c);return l+='" stroke="transparent" fill="black"/>',l+="</svg>"},f.createDataURL=function(t,r){t=t||2,r=void 0===r?4*t:r;var e=f.getModuleCount()*t+2*r,n=r,o=e-r;return I(e,e,function(r,e){if(n<=r&&r<o&&n<=e&&e<o){var i=Math.floor((r-n)/t),a=Math.floor((e-n)/t);return f.isDark(a,i)?0:1}return 1})},f.createImgTag=function(t,r,e){t=t||2,r=void 0===r?4*t:r;var n=f.getModuleCount()*t+2*r,o="";return o+="<img",o+=' src="',o+=f.createDataURL(t,r),o+='"',o+=' width="',o+=n,o+='"',o+=' height="',o+=n,o+='"',e&&(o+=' alt="',o+=y(e),o+='"'),o+="/>"};var y=function(t){for(var r="",e=0;e<t.length;e+=1){var n=t.charAt(e);switch(n){case"<":r+="&lt;";break;case">":r+="&gt;";break;case"&":r+="&amp;";break;case'"':r+="&quot;";break;default:r+=n}}return r};return f.createASCII=function(t,r){if((t=t||1)<2)return function(t){t=void 0===t?2:t;var r,e,n,o,i,a=1*f.getModuleCount()+2*t,u=t,c=a-t,g={"██":"█","█ ":"▀"," █":"▄","  ":" "},l={"██":"▀","█ ":"▀"," █":" ","  ":" "},h="";for(r=0;r<a;r+=2){for(n=Math.floor((r-u)/1),o=Math.floor((r+1-u)/1),e=0;e<a;e+=1)i="█",u<=e&&e<c&&u<=r&&r<c&&f.isDark(n,Math.floor((e-u)/1))&&(i=" "),u<=e&&e<c&&u<=r+1&&r+1<c&&f.isDark(o,Math.floor((e-u)/1))?i+=" ":i+="█",h+=t<1&&r+1>=c?l[i]:g[i];h+="\n"}return a%2&&t>0?h.substring(0,h.length-a-1)+Array(a+1).join("▀"):h.substring(0,h.length-1)}(r);t-=1,r=void 0===r?2*t:r;var e,n,o,i,a=f.getModuleCount()*t+2*r,u=r,c=a-r,g=Array(t+1).join("██"),l=Array(t+1).join("  "),h="",s="";for(e=0;e<a;e+=1){for(o=Math.floor((e-u)/t),s="",n=0;n<a;n+=1)i=1,u<=n&&n<c&&u<=e&&e<c&&f.isDark(o,Math.floor((n-u)/t))&&(i=0),s+=i?g:l;for(o=0;o<t;o+=1)h+=s+"\n"}return h.substring(0,h.length-1)},f.renderTo2dContext=function(t,r){r=r||2;for(var e=f.getModuleCount(),n=0;n<e;n++)for(var o=0;o<e;o++)t.fillStyle=f.isDark(n,o)?"black":"white",t.fillRect(n*r,o*r,r,r)},f};t.stringToBytes=(t.stringToBytesFuncs={default:function(t){for(var r=[],e=0;e<t.length;e+=1){var n=t.charCodeAt(e);r.push(255&n)}return r}}).default,t.createStringToBytes=function(t,r){var e=function(){for(var e=S(t),n=function(){var t=e.read();if(-1==t)throw"eof";return t},o=0,i={};;){var a=e.read();if(-1==a)break;var u=n(),f=n()<<8|n();i[String.fromCharCode(a<<8|u)]=f,o+=1}if(o!=r)throw o+" != "+r;return i}(),n="?".charCodeAt(0);return function(t){for(var r=[],o=0;o<t.length;o+=1){var i=t.charCodeAt(o);if(i<128)r.push(i);else{var a=e[t.charAt(o)];"number"==typeof a?(255&a)==a?r.push(a):(r.push(a>>>8),r.push(255&a)):r.push(n)}}return r}};var r,e,n,o,i,a=1,u=2,f=4,c=8,g={L:1,M:0,Q:3,H:2},l=0,h=1,s=2,v=3,d=4,w=5,p=6,y=7,B=(r=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],e=1335,n=7973,i=function(t){for(var r=0;0!=t;)r+=1,t>>>=1;return r},(o={}).getBCHTypeInfo=function(t){for(var r=t<<10;i(r)-i(e)>=0;)r^=e<<i(r)-i(e);return 21522^(t<<10|r)},o.getBCHTypeNumber=function(t){for(var r=t<<12;i(r)-i(n)>=0;)r^=n<<i(r)-i(n);return t<<12|r},o.getPatternPosition=function(t){return r[t-1]},o.getMaskFunction=function(t){switch(t){case l:return function(t,r){return(t+r)%2==0};case h:return function(t,r){return t%2==0};case s:return function(t,r){return r%3==0};case v:return function(t,r){return(t+r)%3==0};case d:return function(t,r){return(Math.floor(t/2)+Math.floor(r/3))%2==0};case w:return function(t,r){return t*r%2+t*r%3==0};case p:return function(t,r){return(t*r%2+t*r%3)%2==0};case y:return function(t,r){return(t*r%3+(t+r)%2)%2==0};default:throw"bad maskPattern:"+t}},o.getErrorCorrectPolynomial=function(t){for(var r=k([1],0),e=0;e<t;e+=1)r=r.multiply(k([1,C.gexp(e)],0));return r},o.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case a:return 10;case u:return 9;case f:case c:return 8;default:throw"mode:"+t}else if(r<27)switch(t){case a:return 12;case u:return 11;case f:return 16;case c:return 10;default:throw"mode:"+t}else{if(!(r<41))throw"type:"+r;switch(t){case a:return 14;case u:return 13;case f:return 16;case c:return 12;default:throw"mode:"+t}}},o.getLostPoint=function(t){for(var r=t.getModuleCount(),e=0,n=0;n<r;n+=1)for(var o=0;o<r;o+=1){for(var i=0,a=t.isDark(n,o),u=-1;u<=1;u+=1)if(!(n+u<0||r<=n+u))for(var f=-1;f<=1;f+=1)o+f<0||r<=o+f||0==u&&0==f||a==t.isDark(n+u,o+f)&&(i+=1);i>5&&(e+=3+i-5)}for(n=0;n<r-1;n+=1)for(o=0;o<r-1;o+=1){var c=0;t.isDark(n,o)&&(c+=1),t.isDark(n+1,o)&&(c+=1),t.isDark(n,o+1)&&(c+=1),t.isDark(n+1,o+1)&&(c+=1),0!=c&&4!=c||(e+=3)}for(n=0;n<r;n+=1)for(o=0;o<r-6;o+=1)t.isDark(n,o)&&!t.isDark(n,o+1)&&t.isDark(n,o+2)&&t.isDark(n,o+3)&&t.isDark(n,o+4)&&!t.isDark(n,o+5)&&t.isDark(n,o+6)&&(e+=40);for(o=0;o<r;o+=1)for(n=0;n<r-6;n+=1)t.isDark(n,o)&&!t.isDark(n+1,o)&&t.isDark(n+2,o)&&t.isDark(n+3,o)&&t.isDark(n+4,o)&&!t.isDark(n+5,o)&&t.isDark(n+6,o)&&(e+=40);var g=0;for(o=0;o<r;o+=1)for(n=0;n<r;n+=1)t.isDark(n,o)&&(g+=1);return e+=Math.abs(100*g/r/r-50)/5*10},o),C=function(){for(var t=new Array(256),r=new Array(256),e=0;e<8;e+=1)t[e]=1<<e;for(e=8;e<256;e+=1)t[e]=t[e-4]^t[e-5]^t[e-6]^t[e-8];for(e=0;e<255;e+=1)r[t[e]]=e;var n={glog:function(t){if(t<1)throw"glog("+t+")";return r[t]},gexp:function(r){for(;r<0;)r+=255;for(;r>=256;)r-=255;return t[r]}};return n}();function k(t,r){if(void 0===t.length)throw t.length+"/"+r;var e=function(){for(var e=0;e<t.length&&0==t[e];)e+=1;for(var n=new Array(t.length-e+r),o=0;o<t.length-e;o+=1)n[o]=t[o+e];return n}(),n={getAt:function(t){return e[t]},getLength:function(){return e.length},multiply:function(t){for(var r=new Array(n.getLength()+t.getLength()-1),e=0;e<n.getLength();e+=1)for(var o=0;o<t.getLength();o+=1)r[e+o]^=C.gexp(C.glog(n.getAt(e))+C.glog(t.getAt(o)));return k(r,0)},mod:function(t){if(n.getLength()-t.getLength()<0)return n;for(var r=C.glog(n.getAt(0))-C.glog(t.getAt(0)),e=new Array(n.getLength()),o=0;o<n.getLength();o+=1)e[o]=n.getAt(o);for(o=0;o<t.getLength();o+=1)e[o]^=C.gexp(C.glog(t.getAt(o))+r);return k(e,0).mod(t)}};return n}var A=function(){var t=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],r=function(t,r){var e={};return e.totalCount=t,e.dataCount=r,e},e={};return e.getRSBlocks=function(e,n){var o=function(r,e){switch(e){case g.L:return t[4*(r-1)+0];case g.M:return t[4*(r-1)+1];case g.Q:return t[4*(r-1)+2];case g.H:return t[4*(r-1)+3];default:return}}(e,n);if(void 0===o)throw"bad rs block @ typeNumber:"+e+"/errorCorrectionLevel:"+n;for(var i=o.length/3,a=[],u=0;u<i;u+=1)for(var f=o[3*u+0],c=o[3*u+1],l=o[3*u+2],h=0;h<f;h+=1)a.push(r(c,l));return a},e}(),b=function(){var t=[],r=0,e={getBuffer:function(){return t},getAt:function(r){var e=Math.floor(r/8);return 1==(t[e]>>>7-r%8&1)},put:function(t,r){for(var n=0;n<r;n+=1)e.putBit(1==(t>>>r-n-1&1))},getLengthInBits:function(){return r},putBit:function(e){var n=Math.floor(r/8);t.length<=n&&t.push(0),e&&(t[n]|=128>>>r%8),r+=1}};return e},M=function(t){var r=a,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+2<r.length;)t.put(o(r.substring(n,n+3)),10),n+=3;n<r.length&&(r.length-n==1?t.put(o(r.substring(n,n+1)),4):r.length-n==2&&t.put(o(r.substring(n,n+2)),7))}},o=function(t){for(var r=0,e=0;e<t.length;e+=1)r=10*r+i(t.charAt(e));return r},i=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);throw"illegal char :"+t};return n},x=function(t){var r=u,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+1<r.length;)t.put(45*o(r.charAt(n))+o(r.charAt(n+1)),11),n+=2;n<r.length&&t.put(o(r.charAt(n)),6)}},o=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);if("A"<=t&&t<="Z")return t.charCodeAt(0)-"A".charCodeAt(0)+10;switch(t){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+t}};return n},m=function(r){var e=f,n=t.stringToBytes(r),o={getMode:function(){return e},getLength:function(t){return n.length},write:function(t){for(var r=0;r<n.length;r+=1)t.put(n[r],8)}};return o},L=function(r){var e=c,n=t.stringToBytesFuncs.SJIS;if(!n)throw"sjis not supported.";!function(){var t=n("友");if(2!=t.length||38726!=(t[0]<<8|t[1]))throw"sjis not supported."}();var o=n(r),i={getMode:function(){return e},getLength:function(t){return~~(o.length/2)},write:function(t){for(var r=o,e=0;e+1<r.length;){var n=(255&r[e])<<8|255&r[e+1];if(33088<=n&&n<=40956)n-=33088;else{if(!(57408<=n&&n<=60351))throw"illegal char at "+(e+1)+"/"+n;n-=49472}n=192*(n>>>8&255)+(255&n),t.put(n,13),e+=2}if(e<r.length)throw"illegal char at "+(e+1)}};return i},D=function(){var t=[],r={writeByte:function(r){t.push(255&r)},writeShort:function(t){r.writeByte(t),r.writeByte(t>>>8)},writeBytes:function(t,e,n){e=e||0,n=n||t.length;for(var o=0;o<n;o+=1)r.writeByte(t[o+e])},writeString:function(t){for(var e=0;e<t.length;e+=1)r.writeByte(t.charCodeAt(e))},toByteArray:function(){return t},toString:function(){var r="";r+="[";for(var e=0;e<t.length;e+=1)e>0&&(r+=","),r+=t[e];return r+="]"}};return r},S=function(t){var r=t,e=0,n=0,o=0,i={read:function(){for(;o<8;){if(e>=r.length){if(0==o)return-1;throw"unexpected end of file./"+o}var t=r.charAt(e);if(e+=1,"="==t)return o=0,-1;t.match(/^\s$/)||(n=n<<6|a(t.charCodeAt(0)),o+=6)}var i=n>>>o-8&255;return o-=8,i}},a=function(t){if(65<=t&&t<=90)return t-65;if(97<=t&&t<=122)return t-97+26;if(48<=t&&t<=57)return t-48+52;if(43==t)return 62;if(47==t)return 63;throw"c:"+t};return i},I=function(t,r,e){for(var n=function(t,r){var e=t,n=r,o=new Array(t*r),i={setPixel:function(t,r,n){o[r*e+t]=n},write:function(t){t.writeString("GIF87a"),t.writeShort(e),t.writeShort(n),t.writeByte(128),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(255),t.writeByte(255),t.writeByte(255),t.writeString(","),t.writeShort(0),t.writeShort(0),t.writeShort(e),t.writeShort(n),t.writeByte(0);var r=a(2);t.writeByte(2);for(var o=0;r.length-o>255;)t.writeByte(255),t.writeBytes(r,o,255),o+=255;t.writeByte(r.length-o),t.writeBytes(r,o,r.length-o),t.writeByte(0),t.writeString(";")}},a=function(t){for(var r=1<<t,e=1+(1<<t),n=t+1,i=u(),a=0;a<r;a+=1)i.add(String.fromCharCode(a));i.add(String.fromCharCode(r)),i.add(String.fromCharCode(e));var f,c,g,l=D(),h=(f=l,c=0,g=0,{write:function(t,r){if(t>>>r!=0)throw"length over";for(;c+r>=8;)f.writeByte(255&(t<<c|g)),r-=8-c,t>>>=8-c,g=0,c=0;g|=t<<c,c+=r},flush:function(){c>0&&f.writeByte(g)}});h.write(r,n);var s=0,v=String.fromCharCode(o[s]);for(s+=1;s<o.length;){var d=String.fromCharCode(o[s]);s+=1,i.contains(v+d)?v+=d:(h.write(i.indexOf(v),n),i.size()<4095&&(i.size()==1<<n&&(n+=1),i.add(v+d)),v=d)}return h.write(i.indexOf(v),n),h.write(e,n),h.flush(),l.toByteArray()},u=function(){var t={},r=0,e={add:function(n){if(e.contains(n))throw"dup key:"+n;t[n]=r,r+=1},size:function(){return r},indexOf:function(r){return t[r]},contains:function(r){return void 0!==t[r]}};return e};return i}(t,r),o=0;o<r;o+=1)for(var i=0;i<t;i+=1)n.setPixel(i,o,e(i,o));var a=D();n.write(a);for(var u=function(){var t=0,r=0,e=0,n="",o={},i=function(t){n+=String.fromCharCode(a(63&t))},a=function(t){if(t<0);else{if(t<26)return 65+t;if(t<52)return t-26+97;if(t<62)return t-52+48;if(62==t)return 43;if(63==t)return 47}throw"n:"+t};return o.writeByte=function(n){for(t=t<<8|255&n,r+=8,e+=1;r>=6;)i(t>>>r-6),r-=6},o.flush=function(){if(r>0&&(i(t<<6-r),t=0,r=0),e%3!=0)for(var o=3-e%3,a=0;a<o;a+=1)n+="="},o.toString=function(){return n},o}(),f=a.toByteArray(),c=0;c<f.length;c+=1)u.writeByte(f[c]);return u.flush(),"data:image/gif;base64,"+u};return t}();qrcode.stringToBytesFuncs["UTF-8"]=function(t){return function(t){for(var r=[],e=0;e<t.length;e++){var n=t.charCodeAt(e);n<128?r.push(n):n<2048?r.push(192|n>>6,128|63&n):n<55296||n>=57344?r.push(224|n>>12,128|n>>6&63,128|63&n):(e++,n=65536+((1023&n)<<10|1023&t.charCodeAt(e)),r.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|63&n))}return r}(t)},function(t){"function"==typeof define&&define.amd?define([],t):"object"==typeof exports&&(module.exports=t())}(function(){return qrcode});
const COUNTRIES = "AF Afghanistan|AL Albania|DZ Algeria|AD Andorra|AO Angola|AG Antigua and Barbuda|AR Argentina|AM Armenia|AU Australia|AT Austria|AZ Azerbaijan|BS Bahamas|BH Bahrain|BD Bangladesh|BB Barbados|BY Belarus|BE Belgium|BZ Belize|BJ Benin|BT Bhutan|BO Bolivia|BA Bosnia and Herzegovina|BW Botswana|BR Brazil|BN Brunei|BG Bulgaria|BF Burkina Faso|BI Burundi|CV Cabo Verde|KH Cambodia|CM Cameroon|CA Canada|CF Central African Republic|TD Chad|CL Chile|CN China|CO Colombia|KM Comoros|CG Congo|CD Congo (DRC)|CR Costa Rica|CI Cote d'Ivoire|HR Croatia|CU Cuba|CY Cyprus|CZ Czechia|DK Denmark|DJ Djibouti|DM Dominica|DO Dominican Republic|EC Ecuador|EG Egypt|SV El Salvador|GQ Equatorial Guinea|ER Eritrea|EE Estonia|SZ Eswatini|ET Ethiopia|FJ Fiji|FI Finland|FR France|GA Gabon|GM Gambia|GE Georgia|DE Germany|GH Ghana|GR Greece|GD Grenada|GT Guatemala|GN Guinea|GW Guinea-Bissau|GY Guyana|HT Haiti|HN Honduras|HK Hong Kong|HU Hungary|IS Iceland|IN India|ID Indonesia|IR Iran|IQ Iraq|IE Ireland|IL Israel|IT Italy|JM Jamaica|JP Japan|JO Jordan|KZ Kazakhstan|KE Kenya|KI Kiribati|KW Kuwait|KG Kyrgyzstan|LA Laos|LV Latvia|LB Lebanon|LS Lesotho|LR Liberia|LY Libya|LI Liechtenstein|LT Lithuania|LU Luxembourg|MO Macao|MG Madagascar|MW Malawi|MY Malaysia|MV Maldives|ML Mali|MT Malta|MH Marshall Islands|MR Mauritania|MU Mauritius|MX Mexico|FM Micronesia|MD Moldova|MC Monaco|MN Mongolia|ME Montenegro|MA Morocco|MZ Mozambique|MM Myanmar|NA Namibia|NR Nauru|NP Nepal|NL Netherlands|NZ New Zealand|NI Nicaragua|NE Niger|NG Nigeria|KP North Korea|MK North Macedonia|NO Norway|OM Oman|PK Pakistan|PW Palau|PS Palestine|PA Panama|PG Papua New Guinea|PY Paraguay|PE Peru|PH Philippines|PL Poland|PT Portugal|PR Puerto Rico|QA Qatar|RO Romania|RU Russia|RW Rwanda|WS Samoa|SM San Marino|ST Sao Tome and Principe|SA Saudi Arabia|SN Senegal|RS Serbia|SC Seychelles|SL Sierra Leone|SG Singapore|SK Slovakia|SI Slovenia|SB Solomon Islands|SO Somalia|ZA South Africa|KR South Korea|SS South Sudan|ES Spain|LK Sri Lanka|KN St Kitts and Nevis|LC St Lucia|VC St Vincent and the Grenadines|SD Sudan|SR Suriname|SE Sweden|CH Switzerland|SY Syria|TW Taiwan|TJ Tajikistan|TZ Tanzania|TH Thailand|TL Timor-Leste|TG Togo|TO Tonga|TT Trinidad and Tobago|TN Tunisia|TR Turkiye|TM Turkmenistan|TV Tuvalu|UG Uganda|AE United Arab Emirates|GB United Kingdom|US United States|UY Uruguay|UZ Uzbekistan|VU Vanuatu|VA Vatican City|VE Venezuela|VN Vietnam|YE Yemen|ZM Zambia|ZW Zimbabwe|XK Kosovo".split("|").map(x => [x.slice(0, 2), x.slice(3)]);
const HOMES = {
  KES: { cc: "ke", country: "Kenya", city: "Nairobi", curName: "Kenyan shilling", names: ["Kilimo Fresh Wholesalers", "Mwangaza Logistics", "Ruiru Packaging Works"], rails: ["M-Pesa Paybill", "Bank transfer", "M-Pesa Till"], accts: ["Paybill 522533 · KF-22", "•••• 4410", "Till 832909"], dial: "+254 7", mobile: "M-Pesa", dest: "M-Pesa Paybill 247247 · ACME" },
  TZS: { cc: "tz", country: "Tanzania", city: "Dar es Salaam", curName: "Tanzanian shilling", names: ["Kariakoo Wholesalers", "Pugu Logistics", "Mbezi Packaging"], rails: ["M-Pesa Lipa Namba", "Bank transfer", "Tigo Pesa"], accts: ["Lipa Namba 57412203", "•••• 2210", "+255 7•• ••• 318"], dial: "+255 7", mobile: "M-Pesa", dest: "M-Pesa Lipa Namba 57412203" },
  UGX: { cc: "ug", country: "Uganda", city: "Kampala", curName: "Ugandan shilling", names: ["Owino Market Traders", "Nakawa Logistics", "Mukono Packaging"], rails: ["MTN MoMoPay", "Bank transfer", "Airtel Money"], accts: ["MoMoPay 416313", "•••• 7781", "+256 7•• ••• 902"], dial: "+256 7", mobile: "MTN MoMo", dest: "MTN MoMoPay 416313" },
  RWF: { cc: "rw", country: "Rwanda", city: "Kigali", curName: "Rwandan franc", names: ["Kimironko Wholesale", "Gikondo Logistics", "Remera Packaging"], rails: ["MTN MoMoPay", "Bank transfer", "Airtel Money"], accts: ["MoMoPay 416313", "•••• 3304", "+250 7•• ••• 551"], dial: "+250 7", mobile: "MTN MoMo", dest: "MTN MoMoPay 416313" },
  GHS: { cc: "gh", country: "Ghana", city: "Accra", curName: "Ghanaian cedi", names: ["Makola Wholesalers", "Tema Logistics", "Kaneshie Packaging"], rails: ["MTN MoMo", "Bank transfer", "Telecel Cash"], accts: ["MoMo merchant 416313", "•••• 9120", "+233 2•• ••• 447"], dial: "+233 2", mobile: "MTN MoMo", dest: "MTN MoMo merchant 416313" },
  NGN: { cc: "ng", country: "Nigeria", city: "Lagos", curName: "Nigerian naira", names: ["Balogun Wholesalers", "Apapa Logistics", "Ikeja Packaging"], rails: ["Bank transfer (NIP)", "Bank transfer (NIP)", "OPay"], accts: ["NUBAN ••••4471", "NUBAN ••••0193", "OPay +234 8•• ••• 206"], dial: "+234 8", mobile: "OPay", dest: "OPay wallet +234 8•• ••• 206" },
  ZAR: { cc: "za", country: "South Africa", city: "Johannesburg", curName: "South African rand", names: ["Jozi Wholesalers", "Durban Logistics", "Cape Packaging"], rails: ["PayShap", "Bank transfer (EFT)", "PayShap"], accts: ["PayShap ID jozi@bank", "•••• 6120", "PayShap ID cape@bank"], dial: "+27 8", mobile: "PayShap", dest: "PayShap ID acme@bank" },
  MWK: { cc: "mw", country: "Malawi", city: "Lilongwe", curName: "Malawian kwacha", names: ["Lilongwe Wholesalers", "Blantyre Logistics", "Mzuzu Packaging"], rails: ["Airtel Money", "Bank transfer", "TNM Mpamba"], accts: ["Airtel merchant 640221", "•••• 3377", "+265 8•• ••• 215"], dial: "+265 9", mobile: "Airtel Money", dest: "Airtel Money merchant 640221" },
  BWP: { cc: "bw", country: "Botswana", city: "Gaborone", curName: "Botswana pula", names: ["Gaborone Wholesalers", "Francistown Logistics", "Maun Packaging"], rails: ["Orange Money", "Bank transfer", "MyZaka"], accts: ["Orange merchant 718203", "•••• 5518", "+267 7• ••• 309"], dial: "+267 7", mobile: "Orange Money", dest: "Orange Money merchant 718203" },
};
const LOCALRAIL = { KES: "M-Pesa or bank", TZS: "M-Pesa Tanzania or bank", UGX: "MTN MoMo or bank", RWF: "MTN MoMo or bank", GHS: "MTN MoMo or bank", NGN: "NIP bank transfer", ZAR: "PayShap or EFT", MWK: "Airtel Money or bank", BWP: "Orange Money or bank", CNY: "Bank transfer, CNAPS", GBP: "Faster Payments", EUR: "SEPA credit transfer" };
const HOME = { cur: "KES", cc: "ke", country: "Kenya", city: "Nairobi", curName: "Kenyan shilling", f: 1, thr: 1e6, per: 1e7, day: 5e7, dial: "+254 7", mobile: "M-Pesa", dest: "M-Pesa Paybill 247247 · ACME" };
/* The design seeded three local beneficiaries and six local payments here,
 *  and xApplyHome below indexed the local ones as XBENS0[i - 12] (they sat
 *  after twelve foreign rows). Both the seed rows and that index arithmetic
 *  are gone with the mock data — these feeds start empty now. */
const XCOR0 = JSON.parse(JSON.stringify(XCOR)), XPAY0 = JSON.parse(JSON.stringify(XPAY)), XBENS0 = JSON.parse(JSON.stringify(XBENS)), XREM0 = JSON.parse(JSON.stringify(XREM)), CUR2COR0 = Object.assign({}, CUR2COR);
function xApplyHome(H) {
  const hm = HOMES[H] || HOMES.KES; const K = "KES";
  const sw = c => c === K ? H : c === H ? K : c;
  const swc = c => c === "ke" ? hm.cc : c === hm.cc ? "ke" : c;
  const swn = n => n === "Kenya" ? hm.country : n === hm.country ? "Kenya" : n;
  const swText = t => t.replace(/Kenya|KES|Tanzania|Uganda|Rwanda|Ghana|Nigeria|South Africa|Malawi|Botswana|TZS|UGX|RWF|GHS|NGN|ZAR|MWK|BWP/g, m => /^[A-Z]{3}$/.test(m) ? sw(m) : swn(m));
  Object.keys(XCOR).forEach(k => delete XCOR[k]);
  Object.keys(XCOR0).forEach(id => { const b = XCOR0[id]; const from = sw(b.from), to = sw(b.to); const sp0 = (b.mid - b.rate) / b.mid; const mid = id === "LOCAL" ? 1 : XUSD[to] / XUSD[from];
    XCOR[id] = Object.assign({}, b, { from, to, fc: swc(b.fc), tc: swc(b.tc), name: id === "LOCAL" ? "Local payout in " + hm.country : swText(b.name), mid, rate: mid * (1 - sp0), flat: Math.round(b.flat * XUSD[from] / XUSD[b.from] * 100) / 100,
      rail: id === "LOCAL" ? LOCALRAIL[H] : to === "USDC" ? "Internal conversion" : to === H && from !== "USDC" ? "Credited to " + H + " balance" : (LOCALRAIL[to] || b.rail),
      tag: corridorTag(H, b.tag) }); });
  XPAY.splice(0, XPAY.length); XPAY0.forEach(p => { const b = XCOR0[p.corr]; const v = p.send * XUSD[sw(b.from)] / XUSD[b.from]; const r = v > 100000 ? 1000 : v > 1000 ? 10 : 0.01; XPAY.push(Object.assign({}, p, { send: Math.round(v / r) * r })); });
  XBENS.splice(0, XBENS.length); XBENS0.forEach((b, i) => { const local = !!b.local; const cur = local ? H : sw(b.cur); XBENS.push(Object.assign({}, b, { acct: local ? hm.accts[i - 12] : b.acct, name: local ? hm.names[i - 12] : b.name, cc: local ? hm.cc : swc(b.cc), countryName: local ? hm.country : swn(b.countryName), cur, rail: local ? hm.rails[i - 12] : cur !== b.cur ? (LOCALRAIL[cur] || b.rail) : b.rail })); });
  XREM.splice(0, XREM.length); XREM0.forEach(x => XREM.push(Object.assign({}, x, { cc: swc(x.cc), countryName: swn(x.countryName), cur: sw(x.cur) })));
  const AS = ["KES", "NGN", "TZS", "UGX", "RWF", "GHS", "ZAR", "MWK", "BWP", "USD", "USDC", "USDT"]; const CC2 = { KES: "ke", NGN: "ng", TZS: "tz", UGX: "ug", RWF: "rw", GHS: "gh", ZAR: "za", MWK: "mw", BWP: "bw", USD: "us", USDC: "usdc", USDT: "usdc" };
  AS.forEach(a => AS.forEach(b => { if (a === b) return; const st = x => x === "USDC" || x === "USDT"; const sp = st(a) && st(b) ? 0.001 : st(a) || st(b) ? 0.006 : 0.009; const mid = XUSD[b] / XUSD[a]; XCOR["CV-" + a + "-" + b] = { from: a, to: b, fc: CC2[a], tc: CC2[b], name: a + " to " + b, mid, rate: mid * (1 - sp), flat: 0, rail: st(a) || st(b) ? "Internal conversion" : "Internal conversion via USDC", eta: "Instant", tag: H === "KES" && ((a === "KES" && b === "USDC") || (a === "USDC" && b === "KES")) ? "Live" : "Pilot", median: "Instant", cutoff: "No cutoff. Runs 24/7." }; }));
  Object.keys(CUR2COR).forEach(k => delete CUR2COR[k]); Object.keys(XCOR).forEach(id => { const c = XCOR[id]; if (id !== "LOCAL" && id.indexOf("CV-") !== 0 && c.from === H && c.to !== "USDC" && c.to !== H) CUR2COR[c.to] = id; }); CUR2COR[H] = "LOCAL";
  const nice = n => { const p = Math.pow(10, Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; };
  if (!xApplyHome.c0) { xApplyHome.c0 = JSON.parse(JSON.stringify(CAT)); xApplyHome.p0 = JSON.parse(JSON.stringify(CATPAY)); }
  const niceP = v => { if (v < 100) return Math.round(v * 100) / 100; const p = Math.pow(10, Math.floor(Math.log10(v)) - 2); return Math.round(v / p) * p; };
  const cv = (amt, c) => { const t = sw(c); return [t, t === c ? amt : niceP(amt * XUSD[t] / XUSD[c])]; };
  CAT.splice(0, CAT.length); xApplyHome.c0.forEach(p => CAT.push(Object.assign({}, p, { prices: p.prices.map(([c, a]) => cv(a, c)) })));
  if (!xApplyHome.b0) xApplyHome.b0 = JSON.parse(JSON.stringify(BPL));
  BPL.splice(0, BPL.length); xApplyHome.b0.forEach(p => { const [c, a] = cv(p.price, p.cur); BPL.push(Object.assign({}, p, { cur: c, price: a })); });
  CATPAY.splice(0, CATPAY.length); xApplyHome.p0.forEach(x => { const [c, a] = cv(x.amt, x.cur); CATPAY.push(Object.assign({}, x, { cur: c, amt: a })); });
  Object.assign(HOME, { dial: hm.dial, mobile: hm.mobile, dest: hm.dest, cur: H, cc: hm.cc, country: hm.country, city: hm.city, curName: hm.curName, f: XUSD[H] / XUSD.KES, thr: nice(1e6 * XUSD[H] / XUSD.KES), per: nice(1e7 * XUSD[H] / XUSD.KES), day: nice(5e7 * XUSD[H] / XUSD.KES) });
}


const CAT = [];
const CATPAY = [];

const KYB_BLANK = { type: "Registered business", legalName: "", tradingName: "", regNo: "", country: "Kenya", incDate: "", regAddress: "", bizAddress: "", industry: "", website: "", phone: "", band: "", corr: [], source: "", purpose: "", gender: "", idType: "National ID", idNo: "", postalCode: "", postalAddress: "" };

const KYB_REGISTRY_ISO = new Set(["KE", "NG", "ZA"]);
const KYB_DOC_CATEGORY = {
  "Certificate of incorporation": "certificate_of_incorporation",
  "Business name registration certificate": "certificate_of_incorporation",
  "Memorandum of association": "memorandum_of_association",
  "Articles of association": "memorandum_of_association",
  "Memorandum / articles or registry extract (CR12)": "memorandum_of_association",
  "CR12": "memorandum_of_association",
  "CR12 or equivalent": "memorandum_of_association",
  "Proof of business address": "proof_of_address",
  "Business proof of address": "proof_of_address",
  "Owner's ID": "identity",
  "ID/passport": "identity",
  "National ID or passport": "identity",
  "Proof of address": "address",
  "Directors' IDs": "identity",
};
function kybCountryIso(name) {
  const n = String(name || "").trim();
  if (/^[A-Za-z]{2}$/.test(n)) return n.toUpperCase();
  const hit = (COUNTRIES || []).find((pair) => pair[1] === n);
  return hit ? hit[0] : "KE";
}
function kybTypeToBusinessType(type) {
  if (type === "Sole proprietor") return "sole_proprietorship";
  if (type === "Individual") return "individual";
  return "llc";
}
function kybBusinessTypeToUi(bt) {
  const v = String(bt || "").trim().toLowerCase();
  if (!v) return null;
  if (v === "sole_proprietor" || v === "sole_proprietorship" || v === "sole_trader") return "Sole proprietor";
  /* Individual is parked — map legacy vault values onto sole proprietor. */
  if (v === "individual") return "Sole proprietor";
  return "Registered business";
}
function kybProfileFromUi(kd, people, session) {
  const iso = kybCountryIso(kd.country);
  const email = ((session && (session.realUserEmail || session.authEmail)) || "").trim();
  /* Business/contact phone on the package — required by submit. Prefer the KYB
     form field; fall back to account phone when signup captured one. */
  const phone = (
    String((kd && kd.phone) || "").trim()
    || ((session && (session.realUserPhone || session.authPhone)) || "").trim()
  ) || undefined;
  const names = kybSplitPersonName(kd.legalName || "");
  if (kd.type === "Individual") {
    const addrLine = (kd.regAddress || "").trim();
    const profile = {
      first_name: names.first_name || undefined,
      last_name: names.last_name || undefined,
      email: email || undefined,
      phone: phone,
      date_of_birth: (kd.incDate || "").trim() || undefined,
      country_of_residence: iso,
      gender: (kd.gender || "").trim().toLowerCase() || undefined,
      id_number: (kd.idNo || "").trim() || undefined,
      id_type: (kd.idType || "national_id").toLowerCase().replace(/\s+/g, "_"),
      address: addrLine
        ? {
            line1: addrLine,
            city: "N/A",
            state: "N/A",
            country: iso,
            postal_code: (kd.postalCode || "").trim() || "00000",
          }
        : undefined,
      description: (kd.purpose || "").trim() || undefined,
      industry: (kd.industry || "").trim() || undefined,
    };
    Object.keys(profile).forEach((k) => { if (profile[k] === undefined) delete profile[k]; });
    return profile;
  }
  const monthly = kybBandToMonthlyValue(kd.band);
  const officers = (people || []).filter((p) => p && (p.name || p.idNo)).map((p) => {
    const onames = kybSplitPersonName(p.name);
    const own = Number(p.own) || 0;
    const role = (p.role || "director").toLowerCase();
    const isDirector = /director|signatory|owner|ceo|founder/i.test(role) || own >= 25;
    return {
      first_name: onames.first_name,
      last_name: onames.last_name,
      full_name: p.name || "",
      role: p.role || "director",
      job_title: p.role || "director",
      ownership_percent: p.own || "0",
      nationality: kybCountryIso(p.nat || kd.country),
      email: email || undefined,
      date_of_birth: (p.dob || "").trim() || undefined,
      is_control_person: isDirector,
      is_beneficial_owner: own >= 25 || /owner|ubo/i.test(role),
      identity_document: {
        type: (p.idType || "national_id").toLowerCase().replace(/\s+/g, "_"),
        number: p.idNo || "",
        issuing_country: kybCountryIso(p.nat || kd.country),
      },
      address: {
        line1: (p.res || kd.regAddress || "").trim() || "Registered office",
        city: (p.city || "").trim() || "N/A",
        state: (p.state || "").trim() || "N/A",
        postal_code: (kd.postalCode || "").trim() || "00000",
        country: iso,
      },
    };
  });
  const addrLine = (kd.regAddress || "").trim();
  const profile = {
    legal_name: (kd.legalName || "").trim() || undefined,
    trading_name: (kd.tradingName || "").trim() || undefined,
    registration_number: (kd.regNo || "").trim() || undefined,
    email: email || undefined,
    phone: phone,
    website: (kd.website || "").trim() || undefined,
    industry: (kd.industry || "").trim() || undefined,
    description: (kd.purpose || "").trim() || undefined,
    business_type: kybTypeToBusinessType(kd.type),
    country_of_incorporation: iso,
    incorporation_meta: kybParseIncMeta(kd.incDate, iso),
    customer_types: ["b2b"],
    funding_source: "operations",
    monthly_payments_count: monthly != null ? 1 : undefined,
    monthly_transaction_value: monthly,
    max_transfer_amount: monthly,
    annual_turnover: monthly != null ? monthly * 12 : undefined,
    registered_address: addrLine
      ? {
          line1: addrLine,
          city: "N/A",
          state: "N/A",
          country: iso,
          postal_code: (kd.postalCode || "").trim() || "00000",
        }
      : undefined,
    officers: officers.length ? officers : undefined,
  };
  Object.keys(profile).forEach((k) => { if (profile[k] === undefined) delete profile[k]; });
  return profile;
}


function kybHydrateFromCustomer(customer, prevKyb) {
  const p = (customer && customer.profile) || {};
  const addr = p.registered_address || {};
  const iso = String(p.country_of_incorporation || p.country_of_residence || "").toUpperCase();
  const countryName = ((COUNTRIES || []).find((pair) => pair[0] === iso) || [])[1]
    || (prevKyb && prevKyb.country) || "Kenya";
  const officers = Array.isArray(p.officers) ? p.officers : [];
  let people = officers.map((o) => {
    const idoc = o.identity_document || {};
    const oaddr = o.address || {};
    return {
      name: o.full_name || o.name || "",
      role: o.role || "Director",
      own: String(o.ownership_percent != null ? o.ownership_percent : (o.own || "0")),
      nat: o.nationality || "",
      idType: idoc.type || "National ID",
      idNo: idoc.number || "",
      dob: o.date_of_birth || o.dob || "",
      res: oaddr.line1 || "",
    };
  });
  const uiType = kybBusinessTypeToUi(p.business_type);
  const custType = String(
    (customer && (customer.type || customer.customer_type)) || ""
  ).trim().toLowerCase();
  const fromMeta = kybIncMetaToDate(p.incorporation_meta);
  const fromVol = kybMonthlyValueToBand(
    p.monthly_transaction_value != null ? p.monthly_transaction_value
      : (p.annual_turnover != null ? Number(p.annual_turnover) / 12 : undefined)
  );
  const indAddr = p.address || {};
  const fullFromParts = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
  const personShaped = !p.legal_name && !p.registration_number
    && !!(p.first_name || p.last_name || p.id_number || p.date_of_birth);
  /* Legacy Individual vault rows map to Sole — never treat person DOB as
     business incorporation_meta.year on the next autosave. */
  const asSole = uiType === "Individual" || uiType === "Sole proprietor"
    || custType === "individual" || (!uiType && personShaped);
  const kyb = Object.assign({}, prevKyb || KYB_BLANK, {
    legalName: p.legal_name || fullFromParts || (prevKyb && prevKyb.legalName) || "",
    tradingName: p.trading_name || (prevKyb && prevKyb.tradingName) || "",
    regNo: p.registration_number || (prevKyb && prevKyb.regNo) || "",
    country: countryName,
    website: p.website || (prevKyb && prevKyb.website) || "",
    phone: p.phone || (prevKyb && prevKyb.phone) || "",
    industry: p.industry || (prevKyb && prevKyb.industry) || "",
    purpose: p.description || (prevKyb && prevKyb.purpose) || "",
    regAddress: addr.line1 || indAddr.line1 || (prevKyb && prevKyb.regAddress) || "",
    postalCode: addr.postal_code || indAddr.postal_code || (prevKyb && prevKyb.postalCode) || "",
    postalAddress: (prevKyb && prevKyb.postalAddress) || "",
    /* Registration / incorporation date only — never person date_of_birth. */
    incDate: fromMeta || (!asSole && prevKyb && prevKyb.incDate) || "",
    band: fromVol || (prevKyb && prevKyb.band) || "",
    gender: p.gender || (prevKyb && prevKyb.gender) || "",
    idType: p.id_type || (prevKyb && prevKyb.idType) || "National ID",
    idNo: p.id_number || (prevKyb && prevKyb.idNo) || "",
  });
  if (asSole) kyb.type = "Sole proprietor";
  else if (uiType) kyb.type = uiType;
  if (asSole) {
    const legal = String(kyb.legalName || "").trim().toLowerCase();
    /* Drop officer rows that are clearly the company name, not a person. */
    people = people.filter((row) => {
      const n = String(row.name || "").trim().toLowerCase();
      return n && n !== legal;
    });
    if (people.length === 0) {
      const personName = fullFromParts || "";
      people = [{
        name: personName,
        role: "Owner",
        own: "100",
        nat: "",
        idType: p.id_type || (prevKyb && prevKyb.idType) || "National ID",
        idNo: p.id_number || (prevKyb && prevKyb.idNo) || "",
        dob: p.date_of_birth || "",
        res: indAddr.line1 || "",
      }];
    } else {
      people = [Object.assign({}, people[0], { role: "Owner", own: "100" })];
    }
  }
  return { kyb, people };
}
function kybVaultHasStructure(customer) {
  /* True when the vault already chose company vs sole — UI should not offer a
     fresh structure picker that looks like starting over. Empty shells stay
     unlocked so first-time merchants can still pick Sole vs Registered. */
  const p = (customer && customer.profile) || {};
  if (p.business_type) return true;
  if (String(p.registration_number || "").trim()) return true;
  const officers = Array.isArray(p.officers) ? p.officers : [];
  return !!(String(p.legal_name || "").trim() && officers.length);
}
function kybCustomerFromStatus(st) {
  if (!st || typeof st !== "object") return {};
  if (st.customer && typeof st.customer === "object") return st.customer;
  /* Double-wrapped envelope (status GET not unwrapped). */
  if (st.data && st.data.customer && typeof st.data.customer === "object") return st.data.customer;
  /* Tolerate accidental unwrapped / partner shapes. */
  if (st.profile && typeof st.profile === "object") return st;
  return {};
}
function kybVaultRichness(customer) {
  /* Score substantive package fields only. Default shell metadata
     (business_type=llc + country_of_incorporation=KE from kybProfileFromUi)
     must not look like a loaded package. */
  const p = (customer && customer.profile) || {};
  let n = 0;
  if (String(p.registration_number || "").trim()) n += 3;
  if (Array.isArray(p.officers) && p.officers.length) n += 2 + Math.min(p.officers.length, 5);
  if (String(p.industry || "").trim()) n += 1;
  if (String(p.website || "").trim()) n += 1;
  if (String(p.description || "").trim()) n += 1;
  if (p.registered_address && String(p.registered_address.line1 || "").trim()) n += 1;
  if (p.incorporation_meta && Number(p.incorporation_meta.year)) n += 1;
  if (Array.isArray(customer && customer.documents) && customer.documents.length) {
    n += Math.min(customer.documents.length, 5);
  }
  return n;
}
function kybVaultIsRich(customer) {
  return kybVaultRichness(customer) >= 3;
}
function kybVaultCacheKey(email) {
  return "ep_kyb_vault_cache:" + String(email || "").trim().toLowerCase();
}
function kybWriteVaultCache(email, customer) {
  if (!email || !customer || !kybVaultIsRich(customer)) return;
  try {
    window.sessionStorage.setItem(kybVaultCacheKey(email), JSON.stringify({
      at: Date.now(),
      customer: customer,
    }));
  } catch (e) { /* private mode / quota */ }
}
function kybReadVaultCache(email) {
  if (!email) return null;
  try {
    const raw = window.sessionStorage.getItem(kybVaultCacheKey(email));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const c = parsed && parsed.customer;
    return c && typeof c === "object" ? c : null;
  } catch (e) {
    return null;
  }
}
function kybAcctFromStatus(statusPayload) {
  const st = String((statusPayload && statusPayload.status) || "").toLowerCase();
  const approved = !!(statusPayload && statusPayload.go_live && statusPayload.go_live.kyb_approved);
  const phase = String(
    (statusPayload && statusPayload.verification && statusPayload.verification.phase) || ""
  ).toLowerCase();
  if (approved || st === "approved" || st === "active") return "live";
  if (st === "rejected") return "rejected";
  if (st === "needs_info" || st === "more_info") return "moreinfo";
  /* Gate A: pending_review + verifying = automated checks in flight (not human EP). */
  if (st === "pending_review" || st === "submitted" || phase === "verifying") return "review";
  return "unverified";
}
function kybFindingsFromStatus(statusPayload) {
  /* Prefer customer.review_findings from vault view; tolerate top-level. */
  const cust = (statusPayload && statusPayload.customer) || {};
  const raw = (cust && cust.review_findings)
    || (statusPayload && statusPayload.review_findings)
    || null;
  const items = raw && Array.isArray(raw.items) ? raw.items : [];
  const summary = String(
    (raw && raw.summary)
    || (cust && cust.review_note)
    || (statusPayload && statusPayload.review_note)
    || ""
  ).trim();
  const fails = items.filter((it) => it && String(it.result || "").toLowerCase() === "fail");
  return {
    summary: summary || (fails.length ? fails.map((f) => f.reason || f.label || f.key).filter(Boolean).join("; ") : ""),
    items: fails,
  };
}
function kybFindingStage(item) {
  const key = String((item && item.key) || "").toLowerCase();
  const reason = String((item && item.reason) || "").toLowerCase();
  if (key.indexOf("document") >= 0 || (item && item.document_category)) return 3;
  if (key.indexOf("company") >= 0 || key.indexOf("registration") >= 0) return 1;
  if (key.indexOf("person") >= 0) {
    if (/government id|id number|name on file|id verification/.test(reason)) return 2;
    if (/liveness|identity verification did not pass|identity verification is incomplete/.test(reason)) return 4;
    return 2;
  }
  return 1;
}
function kybFindingHitsDoc(finding, doc) {
  if (!finding || !doc) return false;
  const cat = String(doc.category || kybDocCategory(doc.name) || "").toLowerCase();
  const fCat = String(finding.document_category || "").toLowerCase();
  if (fCat && cat === fCat) return true;
  const blob = String(finding.reason || finding.label || "").toLowerCase();
  const name = String(doc.name || "").toLowerCase();
  if (name && blob.indexOf(name) >= 0) return true;
  if (fCat === "proof_of_address" && /proof of business address/i.test(doc.name || "")) return true;
  if (
    fCat === "address"
    && /proof of address/i.test(doc.name || "")
    && !/business/i.test(doc.name || "")
  ) return true;
  return false;
}
function kybFindingDisplayLabel(finding) {
  const reason = String((finding && finding.reason) || "").trim();
  const lab = String((finding && finding.label) || "").trim();
  if (reason && lab && reason.toLowerCase().indexOf(lab.toLowerCase()) !== 0) {
    return lab + " — " + reason;
  }
  return reason || lab || String((finding && finding.key) || "Verification did not pass").trim();
}
function kybFindingsWithoutDoc(findings, doc) {
  const items = Array.isArray(findings) ? findings : [];
  return items.filter((f) => !kybFindingHitsDoc(f, doc));
}
function kybNeedsIssuedOn(category) {
  const c = String(category || "").toLowerCase();
  return c === "address" || c === "proof_of_address" || /^address_\d+$/.test(c);
}
function kybAskIssuedOn() {
  const today = new Date().toISOString().slice(0, 10);
  let raw = "";
  try {
    raw = window.prompt(
      "Document date (YYYY-MM-DD). Must be within the last 90 days.",
      today
    ) || "";
  } catch (e) {
    raw = today;
  }
  raw = String(raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parts = raw.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return raw;
}
function kybStatusIsTerminal(statusPayload) {
  const phase = String(
    (statusPayload && statusPayload.verification && statusPayload.verification.phase) || ""
  ).toLowerCase();
  const st = String((statusPayload && statusPayload.status) || "").toLowerCase();
  const approved = !!(statusPayload && statusPayload.go_live && statusPayload.go_live.kyb_approved);
  return approved || phase === "complete" || st === "approved" || st === "active" || st === "rejected";
}
async function kybPollStatusUntilSettled(maxAttempts) {
  const n = maxAttempts == null ? 15 : maxAttempts;
  let last = null;
  for (let i = 0; i < n; i++) {
    last = await api.kybStatus();
    const phase = String(
      (last && last.verification && last.verification.phase) || ""
    ).toLowerCase();
    const st = String((last && last.status) || "").toLowerCase();
    const approved = !!(last && last.go_live && last.go_live.kyb_approved);
    if (approved || phase === "complete" || st === "approved" || st === "active" || st === "rejected") {
      return last;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return last;
}
function kybDocCategory(name) {
  if (KYB_DOC_CATEGORY[name]) return KYB_DOC_CATEGORY[name];
  if (/ID document/i.test(name) || / [\u2014\-] ID\b/i.test(name) || (/passport/i.test(name) && !/proof/i.test(name))) return "identity";
  if (/ [\u2014\-] proof of address/i.test(name)) return "address";
  if (/proof of business address/i.test(name)) return "proof_of_address";
  if (/CR12|Companies House|memorandum|articles|registry extract/i.test(name)) return "memorandum_of_association";
  if (/incorporation|registration certificate/i.test(name)) return "certificate_of_incorporation";
  if (/proof of address/i.test(name)) return "proof_of_address";
  return "certificate_of_incorporation";
}
function kybBandToMonthlyValue(band) {
  const b = String(band || "");
  if (/Under USD 10K/i.test(b)) return 5000;
  if (/10K to 100K/i.test(b)) return 50000;
  if (/100K to 500K/i.test(b)) return 250000;
  if (/Over USD 500K/i.test(b)) return 750000;
  return undefined;
}
function kybMonthlyValueToBand(monthly) {
  const n = Number(monthly);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 10000) return "Under USD 10K";
  if (n < 100000) return "USD 10K to 100K";
  if (n < 500000) return "USD 100K to 500K";
  return "Over USD 500K";
}
function kybIncMetaToDate(meta) {
  if (!meta || typeof meta !== "object") return "";
  const y = Number(meta.year);
  if (!y) return "";
  const m = Number(meta.month);
  if (m >= 1 && m <= 12) return y + "-" + String(m).padStart(2, "0") + "-01";
  return String(y);
}

function kybSplitPersonName(full) {
  const parts = String(full || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { first_name: "", last_name: "" };
  if (parts.length === 1) return { first_name: parts[0], last_name: parts[0] };
  return { first_name: parts[0], last_name: parts.slice(1).join(" ") };
}
function kybParseIncMeta(incDate, countryIso) {
  const raw = String(incDate || "").trim();
  const m = raw.match(/^(\d{4})(?:-(\d{1,2}))?/);
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : 1;
  if (!year) return undefined;
  return { year, month: month >= 1 && month <= 12 ? month : 1, country: countryIso, state: "N/A" };
}
function kybMergePreferLocal(serverKyb, localKyb, baselineKyb) {
  /* Keep merchant edits made while a refresh was in flight. */
  const out = Object.assign({}, serverKyb || {});
  const local = localKyb || {};
  const base = baselineKyb || {};
  Object.keys(local).forEach((k) => {
    if (local[k] !== base[k]) out[k] = local[k];
  });
  return out;
}
function kybDocsFromServer(customer, type, people, prevDocs, email) {
  const uploaded = Array.isArray(customer && customer.documents) ? customer.documents : [];
  const checklist = kybDocsFor(type || "Registered business", people || []);
  const merged = kybMergeDocs(checklist, prevDocs || []);
  if (!uploaded.length) return merged;
  const bindings = kybLoadDocBindings(email);
  const remaining = uploaded.slice();
  /* Prefer checklist-name bindings from prior uploads (doc id → row). Category-only
     matching is a last resort and only when a single Missing row wants that category. */
  const out = merged.map((row) => {
    if (row.status === "Not required") return row;
    if (row.status && row.status !== "Missing") return row;
    const boundIdx = remaining.findIndex((d) => {
      const bound = bindings[String(d && d.id)];
      return bound === row.name || kybDocNameKey(bound) === kybDocNameKey(row.name);
    });
    if (boundIdx >= 0) {
      const doc = remaining.splice(boundIdx, 1)[0];
      return Object.assign({}, row, { status: "In review", reason: "", documentId: doc && doc.id });
    }
    return row;
  });
  return out.map((row) => {
    if (row.status === "Not required") return row;
    if (row.status && row.status !== "Missing") return row;
    const want = row.category || kybDocCategory(row.name);
    const candidates = remaining.filter((d) => String((d && d.category) || "").toLowerCase() === want);
    const missingSame = out.filter((r) =>
      r.status === "Missing" && (r.category || kybDocCategory(r.name)) === want
    );
    if (candidates.length === 1 && missingSame.length === 1) {
      const idx = remaining.findIndex((d) => d === candidates[0]);
      if (idx >= 0) {
        const doc = remaining.splice(idx, 1)[0];
        return Object.assign({}, row, { status: "In review", reason: "", documentId: doc && doc.id });
      }
    }
    return row;
  });
}

/* The design shipped a prefilled demo business ("Your business") here. A
   real signup must start blank, so the seed is now the blank shape. Declared
   after KYB_BLANK on purpose — the other order is a TDZ ReferenceError. */
const KYB0 = KYB_BLANK;
const KYB_PEOPLE = [];
const KYB_DOC_SETS = {
  /* Company: incorporation + MoA (API always requires memorandum_of_association).
     Optional CR12 maps to the same category and can satisfy MoA for KE.
     Per-person ID/POA are added in kybDocsFor (people have IDs; companies do not). */
  "Registered business": [
    ["Certificate of incorporation", "Or equivalent business registration document"],
    /* Recommended only — must not block Review (status Not required). Uploading it
       counts as memorandum_of_association for submit. */
    ["Company registry extract (CR12)", "Kenya CR12 or Companies House extract — also satisfies memorandum/articles below", "Not required"],
    ["Memorandum / articles of association", "Required for submit. Kenya CR12 or shareholding extract is fine if you do not have a separate MoA"],
    ["Proof of business address", "Utility bill or lease, under 3 months old"],
    ["Directors' IDs", "Each director and beneficial owner - personal ID and proof of address"]
  ],
  /* Sole: personal ID + proof of address only (named rows in kybDocsFor). */
  "Sole proprietor": [
    ["Owner's ID", "National ID or passport, front and back"]
  ],
  "Individual": [
    ["National ID or passport", "Front and back, clearly readable"],
    ["Proof of address", "Utility bill or bank statement, under 3 months old"]
  ]
};
function kybDocsFor(type, people) {
  const set = KYB_DOC_SETS[type] || KYB_DOC_SETS["Registered business"];
  /* An individual supplies their own ID; for a company or sole proprietorship the
     generic "Directors' IDs" row is replaced by a named pair per declared person,
     so two directors cannot be satisfied by one upload. */
  const row = (name, note, status) => ({
    name,
    note,
    status: status || "Missing",
    reason: "",
    category: kybDocCategory(name),
    key: name,
  });
  if (type === "Individual") {
    return set.map(([name, note, status]) => row(name, note, status));
  }
  const generic = ["Directors' IDs", "Owner's ID"];
  const rows = set
    .filter(([name]) => generic.indexOf(name) < 0)
    .map(([name, note, status]) => row(name, note, status));
  const named = [];
  (people || []).forEach((p) => {
    const who = String(p.name || "").trim();
    if (!who) return;
    /* Person docs - never label these as the company. */
    named.push(row(who + " - ID document", "National ID or passport, front and back"));
    named.push(row(who + " - proof of address", "Utility bill or bank statement, under 3 months old"));
  });
  if (!named.length) {
    named.push(row(
      type === "Sole proprietor" ? "Owner's ID" : "Directors' IDs",
      type === "Sole proprietor"
        ? "Add your full name under Ownership first, then upload your personal ID and proof of address"
        : "Add each director or UBO under Ownership first - each needs their own personal ID and proof of address"
    ));
  }
  return rows.concat(named);
}
function kybPersonIsAdult(dob) {
  const raw = String(dob || "").trim();
  if (!raw) return false;
  /* Date-only YYYY-MM-DD must be local calendar days — `new Date("YYYY-MM-DD")`
     is UTC midnight and fails the 18+ check near timezone cutoffs. */
  let d;
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  else d = new Date(raw);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (d > today) return false;
  const cutoff = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate());
  return d <= cutoff;
}
function kybIdTypeIsNationalId(idType) {
  const t = String(idType || "national_id").toLowerCase().replace(/\s+/g, "_");
  return !t || t === "national_id" || t === "nationalid" || t === "id" || t === "national-id";
}
function kybKeNationalIdShapeOk(idNo) {
  /* Prembly Kenya national ID: 7–9 digits (`number` body field). */
  return /^\d{7,9}$/.test(String(idNo || "").trim());
}
function kybPersonIdShapeIssue(person, countryIso) {
  const idNo = String((person && person.idNo) || "").trim();
  if (!idNo) return "ID number missing";
  const cc = String(countryIso || kybCountryIso((person && person.nat) || "") || "KE").toUpperCase();
  if (cc === "KE" && kybIdTypeIsNationalId(person && person.idType) && !kybKeNationalIdShapeOk(idNo)) {
    return "Kenya national ID must be 7–9 digits (numbers only)";
  }
  return "";
}
function kybOwnershipSum(people) {
  return (people || []).reduce((t, p) => t + (Number(p.own) || 0), 0);
}
function kybOwnershipOk(people, sole) {
  const list = people || [];
  if (!list.length) return false;
  if (sole) {
    return list.length === 1 && Number(list[0].own) === 100;
  }
  const sum = kybOwnershipSum(list);
  if (sum !== 100) return false;
  return list.every((p) => {
    const n = Number(p.own);
    return Number.isFinite(n) && n >= 0 && n <= 100;
  });
}
function kybDocBindingsKey(email) {
  return "ep_kyb_doc_bindings:" + String(email || "").trim().toLowerCase();
}
function kybLoadDocBindings(email) {
  try {
    const raw = localStorage.getItem(kybDocBindingsKey(email));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) { return {}; }
}
function kybSaveDocBinding(email, documentId, checklistName) {
  if (!documentId || !checklistName) return;
  const map = kybLoadDocBindings(email);
  map[String(documentId)] = checklistName;
  try { localStorage.setItem(kybDocBindingsKey(email), JSON.stringify(map)); } catch (e) {}
}

function kybDocNameKey(name) {
  /* Normalize em dash / en dash so label copy changes do not drop uploads. */
  return String(name || "").replace(/[\u2013\u2014]/g, "-");
}

/* Keep whatever has already been uploaded when the list is rebuilt. */
function kybMergeDocs(next, prev) {
  const byName = {};
  (prev || []).forEach((d) => {
    byName[d.name] = d;
    byName[kybDocNameKey(d.name)] = d;
  });
  return next.map((d) => {
    const was = byName[d.name] || byName[kybDocNameKey(d.name)];
    if (!was) return d;
    const patch = {};
    if (was.status && was.status !== "Missing") {
      patch.status = was.status;
      patch.reason = was.reason || "";
    }
    if (was.documentId) patch.documentId = was.documentId;
    if (was.fileName) patch.fileName = was.fileName;
    return Object.keys(patch).length ? Object.assign({}, d, patch) : d;
  });
}
const KYB_DOCS = [];

const OK = { bg: "var(--ok-bg)", text: "var(--ok-text)" };
const WARN = { bg: "var(--warn-bg)", text: "var(--warn-text)" };
const BAD = { bg: "var(--bad-bg)", text: "var(--bad-text)" };
const NEUTRAL = { bg: "var(--surface)", text: "var(--muted)" };

const badge = p =>
  "display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; background: " +
  p.bg + "; color: " + p.text;


const JARVIS_TOPICS = [{ prompt: "", answer: "", code: "" }];


const FLAG = c => "display: block; flex-shrink: 0; width: 20px; height: 14px; border-radius: 2px; background: center/cover no-repeat url(" + EP_FLAG_URL(c) + ")";
/* CHAIN_LOGO has no entry for the placeholder chain used when there are no
   accounts; emit a plain tint rather than url(undefined). */
const LOGO = (c, n) => "display: block; flex-shrink: 0; width: " + n + "px; height: " + n + "px; border-radius: 999px; background: " + (CHAIN_LOGO[c] ? "center/cover no-repeat url(" + CHAIN_LOGO[c] + ")" : "var(--surface)");

const CHAIN_LOGO = {
  Base: "/chains/chain-base.svg", Stellar: "/chains/chain-stellar.svg", Solana: "/chains/chain-solana.svg",
  Polygon: "/chains/chain-polygon.svg", BSC: "/chains/chain-bnb.svg", BNB: "/chains/chain-bnb.svg",
  Ethereum: "/chains/chain-ethereum.svg", Optimism: "/chains/chain-optimism.svg"
};
const USDC_CHAINS = ["Stellar", "Ethereum", "Optimism"];
const USDC_CHAINS_LABEL = USDC_CHAINS.join(" · ");
const TOKEN_LOGO = { USDC: "/tokens/token-usdc.svg", USDT: "/tokens/token-usdt.svg" };
const BASE_ACCOUNTS = [];

const MARKETS = {
  KES: { collectShort: "Paybill", collectLabel: "Paybill business number", collectNo: "4163131", pathTop: "Lipa na M-Pesa", pathPay: "Pay Bill", posterTop: "LIPA NA M-PESA", posterTitle: "PAY BILL", noLabel: "BUSINESS NUMBER", curNoun: "shillings", curLong: "Kenya Shilling", bank: "PesaLink bank transfer", iso: "ke", country: "Kenya", dial: "+254", sample: "712 934 118", rate: 129.2, wallet: "M-Pesa", mark: "M-PESA", wallets: "M-Pesa, Airtel Money", second: "Airtel Money" },
  TZS: { collectShort: "Lipa Namba", collectLabel: "M-Pesa Lipa Namba", collectNo: "57412203", pathTop: "Lipa kwa M-Pesa", pathPay: "Lipa Namba", posterTop: "LIPA KWA M-PESA", posterTitle: "LIPA NAMBA", noLabel: "LIPA NAMBA", curNoun: "shillings", curLong: "Tanzanian Shilling", bank: "TIPS bank transfer", iso: "tz", country: "Tanzania", dial: "+255", sample: "754 210 883", rate: 2515, wallet: "M-Pesa", mark: "M-PESA", wallets: "M-Pesa, Tigo Pesa, Airtel", second: "Tigo Pesa" },
  UGX: { collectShort: "MoMoPay", collectLabel: "MTN MoMoPay merchant code", collectNo: "416313", pathTop: "*165# · Payments", pathPay: "MoMoPay", posterTop: "PAY WITH MTN MOMO", posterTitle: "MOMOPAY", noLabel: "MERCHANT CODE", curNoun: "shillings", curLong: "Ugandan Shilling", bank: "EFT bank transfer", iso: "ug", country: "Uganda", dial: "+256", sample: "772 418 905", rate: 3640, wallet: "MTN MoMo", mark: "MTN", wallets: "MTN MoMo, Airtel Money", second: "Airtel Money" },
  RWF: { collectShort: "MoMoPay", collectLabel: "MTN MoMoPay code", collectNo: "416313", pathTop: "*182# · Pay", pathPay: "MoMoPay", posterTop: "PAY WITH MTN MOMO", posterTitle: "MOMOPAY", noLabel: "MERCHANT CODE", curNoun: "francs", curLong: "Rwandan Franc", bank: "RIPPS bank transfer", iso: "rw", country: "Rwanda", dial: "+250", sample: "788 301 442", rate: 1415, wallet: "MTN MoMo", mark: "MTN", wallets: "MTN MoMo, Airtel Money", second: "Airtel Money" },
  GHS: { collectShort: "MoMoPay", collectLabel: "MTN MoMo merchant ID", collectNo: "416313", pathTop: "*170# · MoMoPay", pathPay: "Pay merchant", posterTop: "PAY WITH MTN MOMO", posterTitle: "MOMOPAY", noLabel: "MERCHANT ID", curNoun: "cedis", curLong: "Ghanaian Cedi", bank: "GhIPSS instant transfer", iso: "gh", country: "Ghana", dial: "+233", sample: "244 718 330", rate: 12.4, wallet: "MTN MoMo", mark: "MTN", wallets: "MTN MoMo, Telecel Cash", second: "Telecel Cash" },
  NGN: { collectShort: "Pay-in account", collectLabel: "Dedicated bank account · Wema Bank", collectNo: "8241631310", pathTop: "your bank app", pathPay: "Transfer", posterTop: "PAY BY BANK TRANSFER", posterTitle: "TRANSFER TO", noLabel: "WEMA BANK ACCOUNT", curNoun: "naira", curLong: "Nigerian Naira", bank: "NIP bank transfer", iso: "ng", country: "Nigeria", dial: "+234", sample: "803 551 2097", rate: 1545, wallet: "OPay", mark: "OPAY", wallets: "OPay, PalmPay, bank USSD", second: "PalmPay" },
  ZAR: { collectShort: "PayShap ID", collectLabel: "Business PayShap ID", collectNo: "acme@bank", pathTop: "your banking app", pathPay: "PayShap", posterTop: "PAY WITH PAYSHAP", posterTitle: "PAYSHAP", noLabel: "PAYSHAP ID", curNoun: "rand", curLong: "South African Rand", bank: "EFT bank transfer", iso: "za", country: "South Africa", dial: "+27", sample: "82 123 4567", rate: 18.2, wallet: "PayShap", mark: "PAYSHAP", wallets: "PayShap, bank EFT", second: "Bank EFT" },
  MWK: { collectShort: "Airtel Money", collectLabel: "Airtel Money merchant code", collectNo: "640221", pathTop: "*211# · Pay merchant", pathPay: "Pay merchant", posterTop: "PAY WITH AIRTEL MONEY", posterTitle: "AIRTEL MONEY", noLabel: "MERCHANT CODE", curNoun: "kwacha", curLong: "Malawian Kwacha", bank: "Bank transfer (RTGS)", iso: "mw", country: "Malawi", dial: "+265", sample: "991 234 567", rate: 1735, wallet: "Airtel Money", mark: "AIRTEL", wallets: "Airtel Money, TNM Mpamba", second: "TNM Mpamba" },
  BWP: { collectShort: "Orange Money", collectLabel: "Orange Money merchant code", collectNo: "718203", pathTop: "Orange Money · Pay merchant", pathPay: "Pay merchant", posterTop: "PAY WITH ORANGE MONEY", posterTitle: "ORANGE MONEY", noLabel: "MERCHANT CODE", curNoun: "pula", curLong: "Botswana Pula", bank: "Bank transfer (BISS)", iso: "bw", country: "Botswana", dial: "+267", sample: "71 234 567", rate: 13.5, wallet: "Orange Money", mark: "ORANGE", wallets: "Orange Money, MyZaka", second: "MyZaka" },
};

const GEO_TZ = { "Africa/Nairobi": "KES", "Africa/Dar_es_Salaam": "TZS", "Africa/Kampala": "UGX", "Africa/Kigali": "RWF", "Africa/Accra": "GHS", "Africa/Lagos": "NGN" };
const GEO_REGION = { KE: "KES", TZ: "TZS", UG: "UGX", RW: "RWF", GH: "GHS", NG: "NGN" };

const ORDERS = [];

const STATUS_PALETTE = {
  settled: OK, completed: OK, settled_unverified: OK,
  pending: WARN, processing: WARN,
  failed: BAD, refunded: BAD
};

const ENDPOINTS = [
  {
    method: "POST", path: "/orders", auth: "x-api-key",
    desc: "Collect or pay out money.",
    request: 'curl https://api.elementpay.net/api/v1/orders \\\n  -H "x-api-key: $ELEMENTPAY_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d \'{\n    "user_address": "0xAbc...123",\n    "token": "USDC",\n    "order_type": 1,\n    "client_ref": "acme-inv-1042",\n    "fiat_payload": {\n      "amount": 5000,\n      "currency": "KES",\n      "destination_type": "PHONE",\n      "phone_number": "+2547XXXXXXXX"\n    }\n  }\'',
    response: '{\n  "status": "success",\n  "message": "Order created",\n  "data": {\n    "order_id": "ord_a1b2c3d4e5",\n    "status": "pending",\n    "amount_crypto": 38.42,\n    "amount_fiat": 5000,\n    "currency": "KES"\n  }\n}'
  },
  {
    method: "GET", path: "/orders/{order_id}", auth: "x-api-key",
    desc: "Poll a single order. Prefer webhooks; poll only as a reconciliation fallback.",
    request: 'curl https://api.elementpay.net/api/v1/orders/ord_a1b2c3d4e5 \\\n  -H "x-api-key: $ELEMENTPAY_API_KEY"',
    response: '{\n  "status": "success",\n  "message": "Order fetched successfully",\n  "data": {\n    "order_id": "ord_a1b2c3d4e5",\n    "status": "settled",\n    "mpesa_receipt_number": "SJ42XQ8LP1",\n    "settlement_transaction_hash": "0x4a1f...9c3e"\n  }\n}'
  },
  {
    method: "GET", path: "/quote", auth: "public",
    desc: "Preview the rate. No money moves.",
    request: 'curl "https://api.elementpay.net/api/v1/quote?order_type=offramp&amount_fiat=5000&token=USDC"',
    response: '{\n  "rate": 130.14,\n  "token_amount": 38.42,\n  "fiat_paid": 5000,\n  "symbol": "USDC",\n  "decimals": 6\n}'
  },
  {
    method: "GET", path: "/meta/tokens", auth: "public",
    desc: "Supported tokens and chains for the current environment. Cache this at deploy time.",
    request: 'curl "https://api.elementpay.net/api/v1/meta/tokens"',
    response: '{\n  "status": "success",\n  "message": "Tokens fetched (2)",\n  "data": [\n    { "symbol": "USDC", "chain_name": "Base Sepolia", "chain_id": 84532, "decimals": 6 },\n    { "symbol": "USDT", "chain_name": "Base Sepolia", "chain_id": 84532, "decimals": 6 }\n  ]\n}'
  },
  {
    method: "GET", path: "/orders/me", auth: "Bearer",
    desc: "List your orders with filters — the same feed the Transactions monitor reads.",
    request: 'curl "https://api.elementpay.net/api/v1/orders/me?status_filter=settled&limit=50" \\\n  -H "Authorization: Bearer $ACCESS_TOKEN"',
    response: '{\n  "status": "success",\n  "message": "Orders fetched (12)",\n  "data": [\n    { "order_id": "ord_a1b2c3d4e5", "status": "settled", "token": "USDC" }\n  ]\n}'
  }
];

class Component extends DCLogic {
  constructor(props) {
    super(props);
    const hasToken = typeof window !== "undefined" && !!getAccessToken();
    const savedNav = hasToken ? kybReadNav() : null;
    this.state = {
      view: (savedNav && savedNav.view) || props.defaultView || "overview",
      env: "live",
      acct: "live", demoSandbox: false, xEmpty: false, demoMenu: false, gsMenu: false, palette: false, palQ: "",
      wiz: null, xqTtl: 30, xqJ: 0, xqCount: 0, xpNew: [], xpOver: {}, xpFilter: "All", xpQ: "", xpSel: null, popOpen: false,
      benQ: "", benFilter: "All", benAdd: false, benDraft: { country: "cn", name: "", acct: "" }, benCheck: "", benNew: [],
      bulkStage: "start", bulkProg: 0, showGuests: false, remQ: "", repFmt: {}, repSched: {}, recon: {},
      devTab: "webhooks", whSel: 1, replayed: {}, evSel: 0, simEvents: [], logSel: 0, ipList: ["41.90.64.0/24", "102.68.12.17"], ipDraft: "",
      ptInvite: "", ptInvited: [], apprDone: false, xMetricsOff: ["spread", "time", "new"], xCustomize: false, gsInvited: false,
      kybOpen: !!(savedNav && savedNav.kybOpen), kybStage: (savedNav && savedNav.kybStage) || 1, kybSaved: "All changes saved", kyb: JSON.parse(JSON.stringify(KYB0)), kybSeeded: false, kybPeople: JSON.parse(JSON.stringify(KYB_PEOPLE)), kybDocs: JSON.parse(JSON.stringify(KYB_DOCS)), kybId: "todo", kybConfirm: false,
      kybRejectFindings: [], kybRejectSummary: "",
      kybFixedDocCategories: {},
      toast: null,
      liveApproved: true,
      goLiveConfirmed: true,
      amount: "5000",
      currency: "KES",
      token: "USDC",
      clientRef: "acme-inv-1042",
      settleMode: "fiat",
      settleFiat: "KES",
      linkType: "Reusable",
      invite: "",
      inviteRole: "Admin",
      copied: false,
      agentTool: 0,
      agentPaused: ["ak_live_read_44c"],
      copiedKey: "",
      refunded: {},
      credits: {},
      lastTopUp: null,
      flow: null,
      pay: "select",
      payMethod: "mpesa",
      emailedReceipt: false,
      plain: false,
      explain: "",
      goal: 0,
      modalGoLive: false,
      goLiveAck: false,
      goLiveConfirmed: false,
      firstLiveSeen: false,
      rotated: [],
      fixMoved: false,
      fixDone: false,
      theme: props.theme === "dark" ? "dark" : "light",
      screen: hasToken || props.startScreen === "console" ? "console" : "auth",
      sessionBooting: hasToken,
      authMode: "signup",
      authStep: 1,
      authEnv: "sandbox",
      askLive: false,
      chainsSnapshot: null,
      authVia: null,
      remember: true,
      builder: 0,
      chains: ["Base", "Stellar"],
      account: -1,
      accountAction: "topup",
      sendAmount: "250.00",
      sendTo: "",
      liveApproved: true,
      showLiveRequest: false,
      liveRequested: false,
      reqCompany: "Your business",
      reqVolume: "KES 4M / month",
      reqUse: "Hosted checkout for our storefront, settling to USDC on Base.",
      modal: null,
      scopes: ["orders:read", "orders:write"],
      bizName: hasToken ? "" : "Your business",
      bizSupport: hasToken ? "" : "",
      bizWebsite: hasToken ? "" : "",
      tagline: "",
      settingsFocus: "business",
      settingsTab: "identity",
      railOpen: true,
      linkStep: 1,
      topUpSource: "mpesa",
      payoutTarget: "phone",
      transferTo: "external",
      transferMode: "withdraw",
      refundOrder: "ord_a1b2c3d4e5",
      refundAmount: "5000",
      refundReason: "",
      refundKind: "full",
      invoiceClient: "",
      invoiceEmail: "",
      invoiceItem: "",
      invoiceTerms: "14 days",
      slackHook: "",
      alerts: ["payout", "webhook", "dispute"],
      linkMethods: ["momo", "card", "stable"],
      homeCountry: "KES", homeMenuOpen: false, fresh: false, freshDone: {}, devTools: true,
      otcSide: "buy", otcAsset: "USDC", otcChain: "Base", otcFiat: "KES", otcAmount: "50,000", otcSettle: "bank",
      otcStage: "form", otcTtl: 60, otcBooked: null, otcCopied: false,
      otcTrades: [],
      pbLabel: "", pbType: "reusable", pbAmount: "", pbNew: null, pbCopied: "", pbFlash: null,
      /* Empty until walk-in / Paybill is wired; never seed ACME demo numbers. */
      pbAccounts: [],
      waOn: true,
      geoAuto: true,
      geoFound: null,
      marketMenuOpen: false,
      waBizNumber: "+254 712 000 145",
      waBizVerified: "+254 712 000 145",
      waPhone: "+254 712 934 118",
      waMpesa: "",
      waMpesaEdited: false,
      waStage: "chat",
      waRail: "crypto",
      waLock: 298,
      waPinTimedOut: false,
      waDelivery: "ok",
      waSent: false,
      payoutChannel: "mpesa",
      payoutCurrency: "KES — Kenya Shilling",
      payoutMethod: "M-Pesa (Mobile)",
      accountName: "",
      payoutPhone: "",
      mpesaType: "paybill",
      mpesaNumber: "247247",
      mpesaAccount: "ACME-1042",
      settleChain: "Base",
      settleAsset: "USDC",
      settleAddress: "0x8f21c4b0a7d3e91ac4410913",
      checkoutMode: "link",
      jarvisOpen: false,
      jarvisTopic: 0,
      jarvisInput: "",
      method: 0,
      query: "",
      filter: "All",
      sel: 0,
      ep: 0,

      /* ---- real-backend integration state (hand-written, not from the design) ---- */
      authEmail: "",
      authPassword: "",
      authFirstName: "",
      authLastName: "",
      signupBizName: "",
      authCode: "",
      authPhase: "form",      // form | verify | mfa
      authResendIn: 0,        // seconds left on the resend cooldown
      authLastTried: "",      // last auto-submitted code, so it is not retried
      authError: "",
      authTurnstileToken: null,
      authTurnstileKey: 0,
      authAfterVerify: false,
      authBusy: false,
      mfaToken: null,
      mfaMethods: [],
      apiConnected: false,    // true once real data is loaded
      realOrders: null, realTx: null, realLinks: null, realInvoices: null,
      realBens: null, realClients: null,
      realWebhooks: null, realWhDeliveries: null,
      realLogs: null, realEvents: null, realApiKeys: null,
      realNotifs: null, realUnread: 0, realReferral: null, realMfa: null,
      realUserEmail: "", realBizName: "", realBizSlug: "", hasBusiness: false,
      profileSetupRequired: false, profileSetupBusy: false, profileSetupError: "",
      newKeySecret: null,
      newKeyName: ""
    };
  }

  /* ---- real-backend integration methods ---- */

  /** Persist settlement from SettlementModal (address + network). */
  epSaveSettlement(payload) {
    const addr = String((payload && payload.wallet_address) || "").trim();
    const net = String((payload && payload.network) || "").trim().toLowerCase();
    if (!addr || !net) {
      this.setState({ settleError: "Address and network are required" });
      return;
    }
    this.setState({ settleBusy: true, settleError: "" });
    api.saveSettlementProfile({ wallet_address: addr, network: net })
      .then((d) => {
        const ready = !!(d && d.ready);
        this.setState({
          settleBusy: false,
          settleError: "",
          modal: null,
          settleEditing: false,
          settleDraft: {},
          realWalletCount: ready ? 1 : 0,
          realSettlement: d || null,
          realStablecoinWallet: {
            present: ready,
            name: "USDC settlement",
            asset: "USDC",
            balance: "0",
            address: (d && d.wallet_address) || addr,
            network: (d && d.network) || net,
            allowed_networks: (d && d.allowed_networks) || ["base", "polygon", "stellar", "arbitrum", "scroll", "evm"],
          },
        });
        this.xToast(ready ? ("Settlement saved · " + String((d && d.network) || net).toUpperCase()) : "Saved");
      })
      .catch((e) => {
        this.setState({
          settleBusy: false,
          settleError: (e && e.message) || "Could not save settlement wallet",
        });
      });
  }

  /** Load partner payment-methods (+ optional requirements) for a corridor. */
  epRefreshPartnerCorridor(currency, orderType, opts) {
    const o = opts || {};
    const cur = String(currency || HOME.cur || "KES").toUpperCase();
    const cc = String(o.country || resolveCountryIso(cur, this.state.realPartnerCatalog, MARKETS) || "").toUpperCase();
    const ot = orderType === "OffRamp" ? "OffRamp" : "OnRamp";
    if (!cc || !getAccessToken()) return Promise.resolve(null);
    const cacheKey = ot + ":" + cc + ":" + cur;
    if (!o.force && this.state._partnerMethodsKey === cacheKey) {
      return Promise.resolve(ot === "OffRamp" ? this.state.realPartnerMethodsOffRamp : this.state.realPartnerMethodsOnRamp);
    }
    this._partnerMethodsReq = (this._partnerMethodsReq || 0) + 1;
    const reqId = this._partnerMethodsReq;
    const wantCc = cc;
    const wantCur = cur;
    const wantOt = ot;
    return api.partnerPaymentMethods({ country: cc, currency: cur, orderType: ot })
      .then((d) => {
        if (reqId !== this._partnerMethodsReq) return null;
        /* Ignore late OffRamp responses that no longer match Withdraw destination. */
        if (wantOt === "OffRamp") {
          const wa = this.state.wa;
          if (wa && wa.tab === "withdraw") {
            const liveCc = String(wa.wcc || "").toUpperCase();
            const liveCur = String(wa.wcur || "").toUpperCase();
            if (liveCc && liveCc !== wantCc) return null;
            if (liveCur && liveCur !== wantCur) return null;
          }
        }
        const patch = { _partnerMethodsKey: cacheKey };
        if (ot === "OffRamp") patch.realPartnerMethodsOffRamp = d || null;
        else patch.realPartnerMethodsOnRamp = d || null;
        this.setState(patch);
        return d;
      })
      .catch((e) => {
        if (reqId !== this._partnerMethodsReq) return null;
        if (o.toast) this.xToast((e && e.message) || "Could not load payment methods");
        return null;
      });
  }

  epLoadPartnerRequirements(country, currency, orderType, paymentMethodType) {
    const cc = String(country || "").toUpperCase();
    const cur = String(currency || "").toUpperCase();
    const ot = orderType === "OffRamp" ? "OffRamp" : "OnRamp";
    const pmt = paymentMethodType || undefined;
    if (!getAccessToken() || !cc || !cur) return Promise.resolve(null);
    return api.partnerOrderRequirements({
      country: cc,
      currency: cur,
      orderType: ot,
      paymentMethodType: pmt,
    })
      .then((d) => {
        this.setState({ realPartnerReqs: d || null, realPartnerReqsKey: ot + ":" + cc + ":" + (pmt || "") });
        return d;
      })
      .catch((e) => {
        this.setState({ realPartnerReqs: null });
        return null;
      });
  }

  epReceiveLine(s) {
    /* Signed-in "You receive" follows the saved settlement wallet. The design
       default (local currency via mobile money) stays for the logged-out demo. */
    if (!s.apiConnected) {
      return {
        dest: s.payoutChannel === "mpesa"
          ? s.payoutCurrency.split(" ")[0] + " in " + s.payoutMethod
          : s.settleAsset + " on " + s.settleChain,
        ref: this.payoutDetailLine(s),
      };
    }
    const profile = s.realSettlement || {};
    const ready = !!(profile.ready && (profile.wallet_address || profile.network));
    if (ready) {
      const asset = (profile.asset && profile.asset.currency) || "USDC";
      const net = String(profile.network || (profile.asset && profile.asset.network) || "").toUpperCase();
      const addr = String(profile.wallet_address || "");
      const hint = addr.length > 10 ? addr.slice(0, 6) + "…" + addr.slice(-4) : addr;
      return { dest: net ? asset + " on " + net : asset, ref: hint || (s.realBizName || s.bizName || "") };
    }
    return { dest: "Settlement not set", ref: "Choose a settlement wallet under Wallets" };
  }

  epApplyStorefront(patch, res) {
    const st = (res && res.state) || {};
    if (this.state.identityDirty) return;
    if (st.realBizName) patch.bizName = st.realBizName;
    if (st.realTagline != null) {
      patch.tagline = st.realTagline;
      patch.storefrontLoaded = true;
    }
    if (st.realBizWebsite != null) {
      patch.bizWebsite = st.realBizWebsite;
      patch.storefrontLoaded = true;
    }
    if (st.realBizSupport != null) {
      patch.bizSupport = st.realBizSupport;
      patch.bizSupportEdited = true;
      patch.storefrontLoaded = true;
    }
    const scope = st.realConsoleScope;
    if (scope === "local" || scope === "international" || scope === "both") {
      patch.scope = scope;
      patch.storefrontLoaded = true;
    }
    this._storefrontSnap = {
      bizName: patch.bizName != null ? patch.bizName : this.state.bizName,
      tagline: patch.tagline != null ? patch.tagline : (this.state.tagline || ""),
      bizSupport: patch.bizSupport != null ? patch.bizSupport : (this.state.bizSupport || ""),
      bizWebsite: patch.bizWebsite != null ? patch.bizWebsite : (this.state.bizWebsite || ""),
      bizSupportEdited: patch.bizSupportEdited != null ? patch.bizSupportEdited : !!this.state.bizSupportEdited,
      scope: patch.scope || this.state.scope || "both",
    };
  }

  epSaveStorefront() {
    if (this._storefrontSaving) return;
    const s = this.state;
    const name = String(s.bizName || "").trim();
    if (name.length < 2) { this.xToast("Enter a business name."); return; }
    const scope = (s.scope === "local" || s.scope === "international" || s.scope === "both") ? s.scope : "both";
    const sent = { bizName: s.bizName, tagline: s.tagline, bizSupport: s.bizSupport, bizWebsite: s.bizWebsite, scope: s.scope };
    /* A reply that lands after sign-out or an account switch belongs to the previous session. */
    const gen = this._storefrontGen || 0;
    const who = s.realUserEmail || "";
    const stale = () => gen !== (this._storefrontGen || 0) || who !== (this.state.realUserEmail || "");
    this._storefrontSaving = true;
    api.updateBusiness({
      display_name: name,
      tagline: String(s.tagline || "").slice(0, 140),
      support_email: String(s.bizSupport || "").trim(),
      website: String(s.bizWebsite || "").trim(),
      console_scope: scope,
    }).then((data) => {
      if (stale()) return;
      const biz = data && typeof data === "object" ? data : {};
      const saved = {
        bizName: biz.display_name || name,
        tagline: biz.tagline || "",
        bizWebsite: biz.website || "",
        bizSupport: biz.support_email || "",
        scope: biz.console_scope || scope,
      };
      /* Fields edited while the request was in flight keep the newer text and stay unsaved. */
      const cur = this.state;
      const next = { storefrontLoaded: true, bizSupportEdited: true, realBizName: saved.bizName };
      let newer = false;
      Object.keys(saved).forEach((k) => {
        if (!cur.identityDirty || cur[k] === sent[k]) next[k] = saved[k];
        else newer = true;
      });
      if (!newer) { next.settingsDirty = false; next.identityDirty = false; }
      this._storefrontSnap = Object.assign({ bizSupportEdited: true }, saved);
      this.setState(next);
      this.xToast(newer ? "Business details saved. Your newer edits are not saved yet." : "Business details saved.");
    }).catch((err) => {
      if (stale()) return;
      const status = err && err.status;
      if (status === 404 || status === 405) this.xToast("Saving business details isn't on this API yet.");
      else this.xToast("Could not save business details: " + ((err && err.message) || "network error"));
    }).then(() => { this._storefrontSaving = false; });
  }

  epSettingsBar(e) {
    const t = e.target && e.target.closest ? e.target.closest("button") : null;
    if (!t) return;
    const save = /save/i.test(t.textContent || "");
    const identity = !!this.state.apiConnected && (!!this.state.identityDirty || (this.state.settingsTab || "identity") === "identity");
    if (!save) {
      const snap = this._storefrontSnap;
      if (identity && snap) {
        this.setState({
          settingsDirty: false,
          identityDirty: false,
          bizName: snap.bizName,
          tagline: snap.tagline,
          bizSupport: snap.bizSupport,
          bizWebsite: snap.bizWebsite,
          bizSupportEdited: snap.bizSupportEdited,
          scope: snap.scope,
        });
      } else {
        this.setState({ settingsDirty: false, identityDirty: false });
      }
      this.xToast("Changes discarded");
      return;
    }
    if (identity) { this.epSaveStorefront(); return; }
    this.setState({ settingsDirty: false });
    this.xToast("Changes saved. They apply to new payments only.");
  }

  async epLoadData() {
    try {
      const res = await loadConsoleData();
      const patch = Object.assign({ apiConnected: true }, res.state);
      this.epApplyStorefront(patch, res);
      this.setState(patch);
      /* Refresh corridors for the console HOME currency (bridge boots KE). */
      const homeCur = (typeof HOME !== "undefined" && HOME.cur) || "KES";
      Promise.all([
        this.epRefreshPartnerCorridor(homeCur, "OnRamp", { force: true }),
        this.epRefreshPartnerCorridor(homeCur, "OffRamp", { force: true }),
      ]).catch(() => {});
      return res;
    } catch (e) {
      /* A dead session must bounce to the login screen, never render as a
         signed-in console with empty lists. */
      if (e && e.name === "AuthExpiredError") {
        if (this.state.screen === "console") {
          this.epSignOut();
          this.setState({ authError: "Your session expired. Log in again." });
        } else {
          clearTokens();
        }
        return null;
      }
      this.xToast("Could not load account data: " + (e.message || "network error"));
      return null;
    }
  }

  async epEnterConsole(preloaded, opts) {
    const res = preloaded || await this.epLoadData();
    if (!res) return;   // auth failed; epLoadData already bounced us to login
    const options = opts || {};
    /* Do not assert a verified, live account. The backend is the authority:
       /auth/me and /businesses/me both carry kyc_verified, and an unverified
       merchant gets sandbox keys. Claiming "Live"/"Verified" here would badge an
       account that has completed no KYC. */
    const kyc = !!((res.user && res.user.kyc_verified) || (res.business && res.business.kyc_verified));
    /* Seed the KYB wizard with only what the backend actually knows. (The
       design's sample company, its invented directors and its part-accepted
       documents have since been stripped, so the blank shape is all there is.) */
    const biz = res.business || {};
    const kybSeed = Object.assign(JSON.parse(JSON.stringify(KYB_BLANK)), {
      legalName: biz.legal_name || biz.display_name || "",
      tradingName: biz.display_name || "",
    });
    let view = this.state.view || "overview";
    let kybOpen = !!this.state.kybOpen;
    let kybStage = this.state.kybStage || 1;
    if (options.resetNav) {
      view = "overview";
      kybOpen = false;
      kybStage = 1;
    } else if (options.resume) {
      const saved = kybReadNav();
      const q = kybReadQuery();
      if (saved) {
        view = saved.view || view;
        kybOpen = !!saved.kybOpen;
        kybStage = saved.kybStage || 1;
        if (saved.kybType) kybSeed.type = saved.kybType;
      }
      if (q.kyb) {
        kybOpen = true;
        if (q.stage) kybStage = q.stage;
      }
    }
    const kybDocsBlank = kybDocsFor(kybSeed.type, []);
    const fromSmileReturn = !!(options.resume && kybReadQuery().kyb);
    /* apiConnected must be set here: epLoadData's setState may not have flushed
       before this runs in the same tick, and xKybRefreshFromServer used to bail
       on !apiConnected — leaving "Loading saved verification…" forever. */
    this.setState({
      kyb: kybSeed, kybPeople: [], kybDocs: kybDocsBlank, kybId: kyc ? "done" : "todo",
      /* businesses/me names only — vault GET fills the rest via xKybRefreshFromServer. */
      kybHydrated: false, kybStructureLocked: false,
      kybSaved: "Loading saved verification…",
      apiConnected: true,
      screen: "console", env: "sandbox", view: view,
      kybOpen: kybOpen, kybStage: kybStage, sessionBooting: false,
      demoSandbox: false,
      fresh: false, freshDone: {}, liveApproved: false, liveRequested: false,
      modalGoLive: false, modal: null, devTools: true,
      profileSetupRequired: !!(res.state && res.state.businessMissing), profileSetupBusy: false, profileSetupError: "",
      authPassword: "", authCode: "", authError: "", authBusy: false, authPhase: "form",
      /* Person KYC (Smile kyc_verified) must not mark the account live — that is
         KYB go_live.kyb_approved only. Otherwise Review shows a dead "Approved"
         button and Submit for review never appears. */
      acct: "unverified",
    }, () => {
      kybWriteNav({ view: view, kybOpen: kybOpen, kybStage: kybStage, kyb: kybSeed });
      Promise.resolve(this.xKybRefreshFromServer())
        .then(() => {
          if (fromSmileReturn) return this.xKybPollIdentity();
          return null;
        })
        .catch(() => {});
    });
    this.epConsumeInvite();
  }

  epSendInvite(email, role) {
    const address = String(email || "").trim();
    const picked = String(role || "Admin").toLowerCase();
    if (this._inviteSending) return;
    if (!this.state.apiConnected) {
      this.xToast("Invites aren't available yet. This workspace is just you for now.");
      return;
    }
    if (address.indexOf("@") < 1) { this.xToast("Enter an email address."); return; }
    this._inviteSending = true;
    api.inviteTeammate(address, picked).then((data) => {
      const sent = !data || data.email_sent !== false;
      this.xToast(sent ? ("Invite saved for " + address + ". The email is on its way.") : "Invite saved. The email could not be sent, so use Resend.");
      this.setState({ invite: "", modal: null });
      this.epLoadData();
    }).catch((err) => {
      this.xToast((err && err.message) || "Could not send the invite");
    }).then(() => { this._inviteSending = false; });
  }

  epCaptureInvite() {
    let token = this._pendingInvite || "";
    try {
      if (!token) token = window.sessionStorage.getItem("ep-invite") || "";
    } catch (e) {}
    try {
      const hash = String(window.location.hash || "").replace(/^#/, "");
      const hashToken = new URLSearchParams(hash).get("invite") || "";
      const queryToken = new URLSearchParams(window.location.search).get("invite") || "";
      const fromUrl = hashToken || queryToken;
      if (fromUrl) {
        token = fromUrl;
        const url = new URL(window.location.href);
        url.searchParams.delete("invite");
        const hashParams = new URLSearchParams(String(url.hash || "").replace(/^#/, ""));
        hashParams.delete("invite");
        const nextHash = hashParams.toString();
        window.history.replaceState({}, "", url.pathname + url.search + (nextHash ? "#" + nextHash : ""));
      }
    } catch (e) {}
    if (!token) return;
    this._pendingInvite = token;
    try { window.sessionStorage.setItem("ep-invite", token); } catch (e) {}
  }

  epConsumeInvite() {
    this.epCaptureInvite();
    if (this._inviteAccepting) return;
    const token = this._pendingInvite || "";
    if (!token || !getAccessToken()) return;
    this._inviteAccepting = true;
    const forget = () => {
      if (this._pendingInvite === token) this._pendingInvite = "";
      try { if (window.sessionStorage.getItem("ep-invite") === token) window.sessionStorage.removeItem("ep-invite"); } catch (e) {}
    };
    api.acceptInvite(token).then((data) => {
      forget();
      this.xToast("You joined " + ((data && data.business_name) || "the workspace") + ".");
      this.epLoadData();
    }).catch((err) => {
      /* Invalid, expired or already-used invites are final. Network, auth and 5xx failures retry on the next load. */
      const status = err && err.status;
      if ([400, 403, 404, 409, 410, 422].indexOf(status) >= 0) {
        forget();
        this.xToast((err && err.message) || "This invite is no longer valid.");
      } else {
        this.xToast("Could not accept the invite yet. It will retry the next time you open the console.");
      }
    }).then(() => { this._inviteAccepting = false; });
  }

  async epCreateBusinessProfile({ displayName, kind, legalName }) {
    const name = String(displayName || "").trim();
    const legal = String(legalName || "").trim();
    if (name.length < 2) { this.setState({ profileSetupError: "Enter a business or shop name." }); return; }
    if (kind === "company" && legal.length < 2) { this.setState({ profileSetupError: "Enter the registered legal name." }); return; }

    this.setState({ profileSetupBusy: true, profileSetupError: "" });
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34) || "business";
    const suffix = Date.now().toString(36).slice(-4);
    const slugs = [base, (base.slice(0, 29) + "-" + suffix), (base.slice(0, 28) + "-" + Math.floor(Date.now() % 100000))];
    let lastError = null;
    for (const slug of slugs) {
      try {
        await api.createBusiness(slug, name, kind, kind === "company" ? legal : "");
        const res = await this.epLoadData();
        if (!res || !res.business) throw new Error("Profile created, but the account could not reload it. Refresh and try again.");
        const kybType = kind === "solo" ? "Sole proprietor" : "Registered business";
        this.setState(st => ({
          profileSetupRequired: false,
          profileSetupBusy: false,
          profileSetupError: "",
          kyb: Object.assign({}, st.kyb || KYB_BLANK, {
            type: kybType,
            legalName: kind === "company" ? legal : (st.kyb && st.kyb.legalName) || name,
            tradingName: name,
          }),
        }));
        this.xToast("Payment profile ready. You can now create payment links.");
        return;
      } catch (error) {
        lastError = error;
        if (error && error.status === 409 && /slug|taken|exists/i.test(error.message || "")) continue;
        if (error && error.status === 409 && /already has a collect profile/i.test(error.message || "")) {
          const res = await this.epLoadData();
          if (res && res.business) {
            this.setState({ profileSetupRequired: false, profileSetupBusy: false, profileSetupError: "" });
            return;
          }
        }
        break;
      }
    }
    this.setState({ profileSetupBusy: false, profileSetupError: (lastError && lastError.message) || "Could not set up the payment profile. Try again." });
  }

  epBumpTurnstile() {
    this.setState((st) => ({
      authTurnstileToken: null,
      authTurnstileKey: (st.authTurnstileKey || 0) + 1,
    }));
  }

  async epLogin() {
    const { authEmail, authPassword, authTurnstileToken } = this.state;
    if (!authEmail || !authPassword) { this.setState({ authError: "Enter your email and password." }); return; }
    if (!canSubmitWithTurnstile(isTurnstileConfigured(), authTurnstileToken)) {
      this.setState({ authError: "Please complete the captcha check." });
      return;
    }
    this.setState({ authBusy: true, authError: "" });
    try {
      const res = await api.login(authEmail.trim(), authPassword, authTurnstileToken);
      if (res && res.mfa_required) {
        this.setState({ authBusy: false, authPhase: "mfa", mfaToken: res.mfa_token, mfaMethods: res.methods || [], authCode: "", authTurnstileToken: null });
        this.epFocusCode();
        return;
      }
      const d = res && res.data ? res.data : res;
      setTokens(d.access_token, d.refresh_token);
      if (this.state.authAfterVerify && this.state.authMode === "signup") {
        this.setState({
          authBusy: false,
          authPhase: "form",
          authStep: 2,
          authAfterVerify: false,
          authTurnstileToken: null,
          authError: "",
        });
        return;
      }
      await this.epEnterConsole(undefined, { resetNav: true });
    } catch (e) {
      if (e.status === 403 && /verif/i.test(e.message || "")) {
        try { await api.resendVerification(authEmail.trim()); } catch (e2) {}
        this.setState({ authBusy: false, authPhase: "verify", authCode: "", authError: "Verify your email first — we sent you a new code.", authTurnstileToken: null });
        this.epStartResendCooldown(30);
        this.epFocusCode();
        return;
      }
      this.epBumpTurnstile();
      this.setState({ authBusy: false, authError: e.message || "Login failed" });
    }
  }

  async epForgotPassword(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (this.state.authBusy) return;
    const email = String(this.state.authEmail || "").trim();
    if (!email) {
      this.setState({ authError: "Enter your email first, then tap Forgot password." });
      return;
    }
    this.setState({ authBusy: true, authError: "", authMode: "login" });
    try {
      await api.requestPasswordReset(email);
      this.setState({
        authBusy: false,
        authPhase: "reset",
        authCode: "",
        authPassword: "",
        authLastTried: "",
      });
      this.epStartResendCooldown(30);
      this.epFocusCode();
      this.xToast("If that email is registered, we sent a 6-digit reset code.");
    } catch (err) {
      this.setState({ authBusy: false, authError: (err && err.message) || "Could not start password reset." });
    }
  }

  async epResetPassword() {
    const email = String(this.state.authEmail || "").trim();
    const code = String(this.state.authCode || "").trim();
    const pw = String(this.state.authPassword || "");
    if (!email) { this.setState({ authError: "Email is required." }); return; }
    if (!code || code.length !== 6) { this.setState({ authError: "Enter the 6-digit code from your email." }); return; }
    if (pw.length < 12 || !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw)) {
      this.setState({ authError: "New password needs 12+ characters, including upper, lower, and a number." });
      return;
    }
    this.setState({ authBusy: true, authError: "" });
    try {
      await api.confirmPasswordReset(email, code, pw);
      this.epStartResendCooldown(0);
      this.setState({
        authBusy: false,
        authPhase: "form",
        authMode: "login",
        authCode: "",
        authLastTried: "",
        authPassword: "",
        authError: "",
      });
      this.xToast("Password updated. Log in with your new password.");
    } catch (err) {
      this.setState({ authBusy: false, authError: (err && err.message) || "Could not reset password." });
    }
  }

  /* Ticks the resend cooldown down to zero. Cleared on unmount via
     epClearResendTimer so a stray interval cannot outlive the screen. */
  epStartResendCooldown(seconds) {
    this.epClearResendTimer();
    this.setState({ authResendIn: seconds });
    if (seconds <= 0) return;
    this._resendTimer = setInterval(() => {
      const left = (this.state.authResendIn || 0) - 1;
      if (left <= 0) this.epClearResendTimer();
      this.setState({ authResendIn: left > 0 ? left : 0 });
    }, 1000);
  }

  epClearResendTimer() {
    if (this._resendTimer) { clearInterval(this._resendTimer); this._resendTimer = null; }
  }

  /* The code field is the only thing on the screen once we reach verify, so
     put the caret in it instead of making the user click. */
  epFocusCode() {
    setTimeout(() => {
      try {
        const el = document.querySelector('input[autocomplete="one-time-code"]');
        if (el) { el.focus(); el.select && el.select(); }
      } catch (e) {}
    }, 60);
  }

  async epSignup() {
    const { authEmail, authPassword, authTurnstileToken } = this.state;
    if (!authEmail || !authPassword) { this.setState({ authError: "Enter an email and a password." }); return; }
    const pw = String(authPassword || "");
    if (pw.length < 12 || !/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw)) {
      this.setState({ authError: "Password needs 12+ characters, including upper, lower, and a number." });
      return;
    }
    if (!canSubmitWithTurnstile(isTurnstileConfigured(), authTurnstileToken)) {
      this.setState({ authError: "Please complete the captcha check." });
      return;
    }
    this.setState({ authBusy: true, authError: "" });
    try {
      await api.register(authEmail.trim(), authPassword, this.state.authFirstName, this.state.authLastName, authTurnstileToken);
      this.setState({ authBusy: false, authPhase: "verify", authCode: "", authError: "", authTurnstileToken: null });
      this.epStartResendCooldown(30);
      this.epFocusCode();
      this.xToast("Account created. Enter the 6-digit code from your email.");
    } catch (e) {
      if (e.status === 409) {
        this.setState({ authBusy: false, authMode: "login", authError: "That email is already registered — log in instead.", authTurnstileToken: null });
        return;
      }
      this.epBumpTurnstile();
      this.setState({ authBusy: false, authError: e.message || "Sign-up failed" });
    }
  }

  async epVerifyEmail() {
    const { authEmail, authCode, authPassword } = this.state;
    if (!authCode) { this.setState({ authError: "Enter the 6-digit code." }); return; }
    this.setState({ authBusy: true, authError: "" });
    try {
      await api.verifyEmail(authEmail.trim(), authCode.trim());
      /* Turnstile tokens are single-use — after register the token is spent, so
         when captcha is configured we return to the form for a fresh challenge
         before login (signup continues to business step after that login). */
      if (isTurnstileConfigured()) {
        this.epBumpTurnstile();
        this.setState({
          authBusy: false,
          authPhase: "form",
          authStep: 1,
          authAfterVerify: this.state.authMode === "signup",
          authError: "Email verified — complete the captcha, then continue.",
        });
        return;
      }
      const res = await api.login(authEmail.trim(), authPassword);
      const d = res && res.data ? res.data : res;
      if (d && d.access_token) {
        setTokens(d.access_token, d.refresh_token);
        if (this.state.authMode === "signup") {
          /* proceed to the design's step-2 (business questions); console entry
             happens from nextAuthStep when the user finishes that step. */
          this.setState({ authBusy: false, authPhase: "form", authStep: 2, authError: "" });
        } else {
          await this.epEnterConsole(undefined, { resetNav: true });
        }
      } else {
        this.setState({ authBusy: false, authPhase: "form", authMode: "login", authError: "Email verified — log in now." });
      }
    } catch (e) {
      this.setState({ authBusy: false, authError: e.message || "Verification failed" });
    }
  }

  async epMfaVerify() {
    const { mfaToken, authCode } = this.state;
    if (!authCode) { this.setState({ authError: "Enter your authenticator code." }); return; }
    this.setState({ authBusy: true, authError: "" });
    try {
      const method = authCode.replace(/\s/g, "").length > 6 ? "recovery" : (this.state.mfaMethods[0] || "totp");
      const d = await api.mfaVerify(mfaToken, authCode.trim(), method);
      const t = d && d.data ? d.data : d;
      setTokens(t.access_token, t.refresh_token);
      await this.epEnterConsole(undefined, { resetNav: true });
    } catch (e) {
      this.setState({ authBusy: false, authError: e.message || "Code rejected" });
    }
  }

  async epFinishSignup() {
    /* Called when the signup step-2 "Open my dashboard" fires: creates the
       collect profile so links, invoices and contacts work immediately. */
    const name = (this.state.signupBizName || "").trim() || (this.state.authEmail.split("@")[0] + " business");
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34) || "biz";
    if (!this.state.hasBusiness) {
      /* Slugs are global, so a common business name collides. Retry with a suffix
         rather than dropping the user into a console with no profile. */
      let created = false, lastErr = null;
      for (const slug of [base, base + "-" + Date.now().toString(36).slice(-4), base + "-" + Math.floor(Date.now() % 100000)]) {
        try { await api.createBusiness(slug, name, "company", name); created = true; break; }
        catch (e) { lastErr = e; if (e.status !== 409 && !/slug|exists|taken/i.test(e.message || "")) break; }
      }
      if (!created) this.xToast("Could not create the business profile: " + ((lastErr && lastErr.message) || "unknown error") + ". Payment links and invoices stay locked until it exists.");
    }
    await this.epEnterConsole(undefined, { resetNav: true });
  }

  /** Bump so in-flight OffRamp quote/accept responses are ignored. */
  _bumpPayoutReq() {
    this._payoutReqToken = (this._payoutReqToken || 0) + 1;
    return this._payoutReqToken;
  }

  _payoutReqCurrent() {
    return this._payoutReqToken || 0;
  }

  epSignOut() {
    this._storefrontGen = (this._storefrontGen || 0) + 1;
    /* Invalidate in-flight KYB save/submit polls so a prior account cannot
       write approval state into the next signed-in session. */
    this._kybSessionGen = (this._kybSessionGen || 0) + 1;
    this._kybSaveGen = (this._kybSaveGen || 0) + 1;
    this._kybRefreshInflight = null;
    this._bumpPayoutReq();
    clearTokens();
    kybClearNav();
    this.setState({
      screen: "auth", authMode: "login", authStep: 1, authPhase: "form",
      authEmail: "", authPassword: "", authCode: "", authError: "", authBusy: false,
      mfaToken: null, apiConnected: false,
      realOrders: null, realTx: null, realLinks: null, realInvoices: null, realBens: null, realClients: null,
      realWebhooks: null, realWhDeliveries: null, realLogs: null, realEvents: null,
      realApiKeys: null, realNotifs: null, realUnread: 0, realReferral: null, realMfa: null,
      hasBusiness: false, newKeySecret: null, newKeyName: "",
      /* Identity must not survive into the next session: epWorkspaceName falls
         back to bizName, so a stale value would label the next user's console
         with the previous merchant's business. */
      realUserEmail: "", realUserRole: "", realBizName: "", realBizSlug: "",
      realPartnerCustomerId: "",
      profileSetupRequired: false, profileSetupBusy: false, profileSetupError: "",
      bizName: "Your business", signupBizName: "",
      tagline: "", bizWebsite: "", bizSupport: "", bizSupportEdited: false, storefrontLoaded: false, scope: "both", settingsDirty: false, identityDirty: false,
      /* Settlement draft + wallet must not leak to the next merchant. */
      settleDraft: {}, settleEditing: false, settleBusy: false, settleError: "",
      realSettlement: null, realStablecoinWallet: null, realWalletCount: 0,
      realPartnerCatalog: null, realPartnerMethodsOnRamp: null, realPartnerMethodsOffRamp: null,
      realPartnerReqs: null, partnerQuoteId: null, payoutQuote: null, payoutPreviewToken: null, payoutDeposit: null, payoutAcceptPending: false,
      /* Records created locally in the previous session are concatenated onto the
         real lists, so they would leak across accounts in the same tab. */
      linksNew: [], invNew: [], benNew: [], clientsNew: [], salesNew: [], xpNew: [], accNew: [],
      linkSt: {}, invSt: {}, linkEdits: {}, salesOv: {}, catNew: [], catSt: {},
      simEvents: [], replayed: {}, testOrders: [], topups: [], xDebit: {}, credits: {},
      refunded: {}, ptInv: [], ptRevoked: [], notif: {}, nRead: [],
      le: null, ie: null, rc: null, nw: null, wa: null, wiz: null, flow: null, modal: null,
      plSel: null, piSel: null, benSel: null, ctSel: null, sel: 0, view: "overview",
      acct: "unverified", kybSaved: "", liveApproved: false, kybOpen: false, kybConfirm: false,
      kybId: "", kybRegistryPending: false, kybHydrated: false, kybStructureLocked: false,
      kybRejectFindings: [], kybRejectSummary: "",
    });
  }

  chromeEnv(state) {
    return state.screen === "console" ? state.env : "live";
  }

  onKeyDown = e => {
    const k = (e.key || "").toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === "k") { e.preventDefault(); this.setState(st => ({ palette: !st.palette, palQ: "" })); return; }
    if (k === "tab") {
      const root = document.querySelector("[data-ep-trap]");
      if (root) {
        const nodes = Array.from(root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
          .filter(el => !el.disabled && el.offsetParent !== null);
        if (nodes.length) {
          const first = nodes[0], last = nodes[nodes.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
    }
    if (k === "escape") {
      this.setState({
        ctAdd: false, ctNew: null, le: null, ie: null, emModal: false, rc: null, nw: null,
        modal: null, showLiveRequest: false, flow: null, palette: false, gsMenu: false, demoMenu: false, popOpen: false,
        /* Drawers / sheets that previously ignored Escape */
        txOpen: false, txSelId: null, ckSel: null, wa: null, na: null, wiz: null, rf: null, coinSel: null, exportOpen: false,
      });
      return;
    }
  };

  epArmFocusTrap(prev) {
    const openNow = !!(this.state.txOpen || this.state.wa || this.state.na || this.state.modal || this.state.wiz || this.state.rf || this.state.ckSel || this.state.coinSel);
    const openWas = !!(prev && (prev.txOpen || prev.wa || prev.na || prev.modal || prev.wiz || prev.rf || prev.ckSel || prev.coinSel));
    if (openNow && !openWas) {
      this._epFocusBefore = document.activeElement;
      setTimeout(() => {
        const root = document.querySelector("[data-ep-trap]");
        if (!root) return;
        const el = root.querySelector("button, [href], input, select, textarea, [tabindex]:not([tabindex=\"-1\"])");
        if (el && el.focus) el.focus();
      }, 0);
    } else if (!openNow && openWas && this._epFocusBefore && this._epFocusBefore.focus) {
      try { this._epFocusBefore.focus(); } catch (err) {}
      this._epFocusBefore = null;
    }
  }

  componentWillUnmount() {
    window.removeEventListener("keydown", this.onKeyDown);
    clearInterval(this._xqI); clearInterval(this._bulkI); clearInterval(this._pqI); clearTimeout(this._toT);
    clearInterval(this._otcI); clearTimeout(this._otcT); clearTimeout(this._pbF);
    clearInterval(this._slideT);
    this.epClearResendTimer();
  }

  detectMarket() {
    let code = null;
    try { code = GEO_TZ[Intl.DateTimeFormat().resolvedOptions().timeZone] || null; } catch (e) {}
    if (!code) {
      const langs = navigator.languages || [navigator.language || ""];
      for (const l of langs) { const r = (l.split("-")[1] || "").toUpperCase(); if (GEO_REGION[r]) { code = GEO_REGION[r]; break; } }
    }
    this.setState({ geoFound: code || "none" });
    if (code) {
      this.applyMarket(code);
      const r = MARKETS[code].rate / MARKETS.KES.rate;
      const sc = v => { const n = parseFloat(String(v || "").replace(/[^0-9.]/g, "")); if (!n) return v; const x = n * r; return String(x >= 1000 ? Math.round(x / 10) * 10 : Math.round(x)); };
      if (!this.state.homeSet && code !== (this.state.homeCountry || "KES")) this.setState(st => ({ homeCountry: code, otcFiat: code, sendAmount: sc(st.sendAmount), refundAmount: sc(st.refundAmount), payoutCurrency: code + " — " + MARKETS[code].curLong, payoutMethod: this.payoutMethodsFor(code)[0] }));
    }
  }

  applyMarket(code) {
    this.setState(st => {
      const from = MARKETS[st.currency] || MARKETS.KES, to = MARKETS[code] || MARKETS.KES;
      const swap = v => (v || "").startsWith(from.dial) ? to.dial + " " + to.sample : v;
      return { currency: code, copied: false, marketMenuOpen: false, waPhone: swap(st.waPhone), waMpesa: swap(st.waMpesa) };
    });
  }

  componentDidMount() {
    this.epCaptureInvite();
    window.addEventListener("keydown", this.onKeyDown);
    if (window.innerWidth <= 860) this.setState({ railOpen: false });
    this._slideT = setInterval(() => {
      if (this.state.screen !== "auth") return;
      this.setState(st => ({ simStep: ((st.simStep || 0) + 1) % 7 }));
    }, 1700);
    if (this.state.geoAuto) setTimeout(() => this.detectMarket(), 0);
    let saved = null;
    try { saved = window.localStorage.getItem("ep-console-theme"); } catch (e) {}
    const theme = saved === "dark" || saved === "light" ? saved : this.state.theme;
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-env", this.chromeEnv(this.state));
    if (theme !== this.state.theme) this.setState({ theme });

    /* Real backend: resume the session if a token is stored. One load serves as
       both the token check (a dead token yields no user) and the data fetch. */
    if (getAccessToken()) {
      this.epLoadData().then(res => {
        if (!res || !res.user) {
          clearTokens();
          kybClearNav();
          this.setState({ authMode: "login", screen: "auth", sessionBooting: false });
          return;
        }
        this.epEnterConsole(res, { resume: true });
      }).catch(() => {
        clearTokens();
        kybClearNav();
        this.setState({ authMode: "login", screen: "auth", sessionBooting: false });
      });
    }
  }

  componentDidUpdate(prevProps, prevState) {
    const el = document.documentElement;
    const want = this.chromeEnv(this.state);
    if (el.getAttribute("data-env") !== want) el.setAttribute("data-env", want);
    if (prevState && (prevState.view !== this.state.view || prevState.kybOpen !== this.state.kybOpen || prevState.kybStage !== this.state.kybStage)) {
      kybWriteNav(this.state);
    }
    this.epArmFocusTrap(prevState || {});
    /* Reload orders when date range changes (aggregator date_from / date_to). */
    if (prevState && this.state.apiConnected && (this.state.txDateFrom !== prevState.txDateFrom || this.state.txDateTo !== prevState.txDateTo)) {
      this.epReloadOrders();
    }
  }

  epReloadOrders() {
    if (!this.state.apiConnected || this._epOrdersLoading) return;
    this._epOrdersLoading = true;
    const opts = {};
    if (this.state.txDateFrom) opts.dateFrom = this.state.txDateFrom;
    if (this.state.txDateTo) opts.dateTo = this.state.txDateTo;
    api.orders(25, 0, opts).then(res => {
      const raw = (res && (res.orders || res)) || [];
      const list = Array.isArray(raw) ? raw : [];
      this.setState({
        realTx: list.map(mapOrderToTx),
        realOrdersTotal: (res && res.total != null) ? Number(res.total) : list.length,
      });
    }).catch(() => {}).finally(() => { this._epOrdersLoading = false; });
  }

  setEnv(env) {
    if (env === "live" && !this.state.liveApproved) {
      this.setState({ showLiveRequest: true });
      return;
    }
    if (env === "live" && !this.state.goLiveConfirmed) {
      this.setState({ modalGoLive: true, goLiveAck: false });
      return;
    }
    this.setState({ env });
  }

  setTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    try { window.localStorage.setItem("ep-console-theme", theme); } catch (e) {}
    this.setState({ theme });
  }

  payoutLine(s) {
    return s.payoutChannel === "mpesa"
      ? s.payoutMethod + " · " + (s.payoutPhone || s.mpesaNumber)
      : "your " + s.settleAsset + " wallet on " + s.settleChain;
  }

  payoutDetailLine(s) {
    return s.payoutChannel === "mpesa"
      ? s.payoutCurrency.split(" ")[0] + " · " + (s.accountName || s.bizName)
      : s.settleAddress.slice(0, 10) + "…" + s.settleAddress.slice(-4);
  }

  navBtn(active, stacked, groupStart) {
    return [
      groupStart ? "margin-top: 9px" : "",
      "display: flex; align-items: center; gap: 11px; min-width: 0; height: 36px; box-sizing: border-box; text-align: left; cursor: pointer; font-family: inherit; transition: background 0.15s, color 0.15s",
      stacked ? "flex: 0 0 auto; width: 100%" : "flex: 1 1 100%",
      this.state.railOpen ? "padding: 0 10px" : "justify-content: center; padding: 0",
      "border: 0; border-radius: 9px; font-size: 13.5px",
      active
        ? "background: var(--indigo-tint); color: var(--indigo-text); font-weight: 650; box-shadow: inset 0 0 0 1px rgba(67,57,202,0.14)"
        : "background: transparent; color: var(--rail-muted); font-weight: 500"
    ].join("; ");
  }

  railTab(active) {
    return [
      "padding: 7px 10px; border: 0; border-radius: 7px; font-size: 12.5px; cursor: pointer",
      active
        ? "background: var(--indigo); color: var(--on-indigo); font-weight: 600"
        : "background: transparent; color: var(--rail-muted); font-weight: 600"
    ].join("; ");
  }

  tabBtn(active) {
    return [
      "padding: 7px 10px; border: 0; border-radius: 7px; font-size: 12.5px; cursor: pointer",
      active ? "background: var(--panel); color: var(--ink); font-weight: 600; box-shadow: 0 1px 2px var(--border-strong)" : "background: transparent; color: var(--muted); font-weight: 600"
    ].join("; ");
  }

  methodColor(m) {
    const c = m === "GET" ? "oklch(0.5 0.14 152)" : m === "POST" ? "var(--indigo-text)" : "var(--muted)";
    return "font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 500; width: 34px; flex-shrink: 0; color: " + c;
  }

  copyKey(k) {
    this.setState({ copiedKey: k });
    setTimeout(() => { if (this.state.copiedKey === k) this.setState({ copiedKey: "" }); }, 1800);
  }


  waVals(s, fmtFiat) {
    const rails = [
      { id: "momo", key: "mpesa", label: (MARKETS[s.currency] || MARKETS.KES).wallet, bg: "#4a5560" },
      { id: "stable", key: "crypto", label: "Crypto", bg: "#4a5560" },
      { id: "card", key: "card", label: "Card", bg: "#1a1f71" }
    ].filter(r => s.linkMethods.includes(r.id)).slice(0, 3);
    const mkt = (MARKETS[s.currency] || MARKETS.KES);
    const bad = (s.waPhone || "").replace(/[^0-9]/g, "").length < mkt.dial.length + 7;
    const armTimeout = () => {
      clearTimeout(this._waPinT);
      this._waPinT = setTimeout(() => this.setState(st => st.waStage === "pin" ? { waPinTimedOut: true } : {}), 9000);
    };
    const tap = key => {
      if (key === "mpesa") {
        this.setState({ waStage: "pin", waPinTimedOut: false });
        armTimeout();
      } else {
        this.setState({ waStage: "hosted", waRail: key, waLock: 298 });
        clearInterval(this._waLockI);
        this._waLockI = setInterval(() => this.setState(st => {
          if (st.waStage !== "hosted") { clearInterval(this._waLockI); return {}; }
          return { waLock: Math.max(0, st.waLock - 1) };
        }), 1000);
      }
    };
    const settle = () => {
      clearTimeout(this._waPinT);
      clearInterval(this._waLockI);
      this.setState({ waStage: "paid", waPinTimedOut: false });
    };
    const lock = Math.max(0, s.waLock || 0);
    return {
      waOn: s.waOn,
      waToggle: () => this.setState({ waOn: !s.waOn }),
      waSwitchStyle: "margin-left: auto; flex-shrink: 0; width: 42px; height: 24px; padding: 2px; border-radius: 999px; border: 0; cursor: pointer; display: flex; align-items: center; justify-content: " +
        (s.waOn ? "flex-end" : "flex-start") + "; background: " + (s.waOn ? "#4a5560" : "var(--border-strong)"),
      waKnobStyle: "width: 20px; height: 20px; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgba(10,9,23,0.3)",
      waPhone: s.waPhone,
      setWaPhone: e => this.setState({ waPhone: e.target.value }),
      waMpesaValue: s.waMpesaEdited ? s.waMpesa : s.waPhone,
      setWaMpesa: e => this.setState({ waMpesa: e.target.value, waMpesaEdited: true }),
      waMpesaEditTap: () => { if (!s.waMpesaEdited) this.setState({ waMpesaEdited: true, waMpesa: s.waPhone }); },
      waMpesaNote: s.waMpesaEdited ? "Set separately from the chat number" : "Matches the WhatsApp number · tap to change",
      waMpesaPlaceholder: (MARKETS[s.currency] || MARKETS.KES).dial + " " + (MARKETS[s.currency] || MARKETS.KES).sample.replace(/[0-9]/g, "•"),
      waBadNumber: bad,
      waRailPills: rails.map(r => ({
        label: r.label,
        onClick: () => tap(r.key),
        style: "display: inline-flex; align-items: center; gap: 6px; padding: 8px 13px; border-radius: 999px; border: 1px solid var(--border-strong); background: var(--panel-solid); color: var(--ink); font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer",
        dotStyle: "width: 7px; height: 7px; border-radius: 999px; flex-shrink: 0; background: " + r.bg
      })),
      waItem: s.clientRef || "Your item",
      waAmount: fmtFiat,
      waShowBubble: s.waStage !== "hosted",
      waStagePin: s.waStage === "pin",
      waStageHosted: s.waStage === "hosted",
      waStagePaid: s.waStage === "paid",
      waPinTimedOut: s.waStage === "pin" && s.waPinTimedOut,
      waPinAsk: "Pay " + fmtFiat + " to " + (s.bizName || "this business"),
      waWalletMark: mkt.mark,
      waPinTitle: "Enter your " + mkt.wallet + " PIN",
      waWalletLabel: mkt.wallet + " number",
      waDialPlaceholder: mkt.dial + " " + mkt.sample.replace(/[0-9]/g, "•"),
      waMarketNote: mkt.country + " · " + mkt.wallet + " prompt in chat",
      waPinConfirm: settle,
      waPinCancel: () => { clearTimeout(this._waPinT); this.setState({ waStage: "chat", waPinTimedOut: false }); },
      waResend: () => { this.setState({ waPinTimedOut: false }); armTimeout(); },
      waSendLinkInstead: () => { clearTimeout(this._waPinT); this.setState({ waStage: "chat", waPinTimedOut: false }); },
      waHostedCrypto: s.waStage === "hosted" && s.waRail === "crypto",
      waHostedCard: s.waStage === "hosted" && s.waRail === "card",
      waHostedTitle: (s.waRail === "card" ? "Card · " : "USDC · ") + fmtFiat,
      waHostedNote: s.waRail === "card"
        ? "Preselected to card. 3-D Secure runs on the bank's page."
        : "Preselected to USDC. Scan it, or open a wallet on this phone.",
      waLockLabel: "Rate locked " + Math.floor(lock / 60) + ":" + String(lock % 60).padStart(2, "0"),
      waHostedCta: s.waRail === "card" ? "Pay " + fmtFiat : "I have sent it",
      waHostedPay: settle,
      waBackToChat: () => { clearInterval(this._waLockI); this.setState({ waStage: "chat" }); },
      waReset: () => this.setState({ waStage: "chat", waPinTimedOut: false }),
      waPaidMeta: "Receipt in the chat · settles to " + (s.payoutChannel === "mpesa" ? "M-Pesa " + s.mpesaNumber : s.settleAsset + " on " + s.settleChain),
      waDeliveryStamp: s.waDelivery === "undelivered" ? "Not delivered" : s.waSent ? "Delivered · read" : "Preview",
      waHasNote: s.waDelivery !== "ok",
      waNote: s.waDelivery === "undelivered"
        ? "Not delivered. Check the number — the buyer may not use WhatsApp on it."
        : s.waDelivery === "window"
        ? "Last chat was over 24 h ago, so we'll send it as a template message."
        : "",
      waDeliveryPicks: [["ok", "Delivered"], ["undelivered", "Not delivered"], ["window", "Outside 24 h"]].map(([id, label]) => ({
        label,
        onClick: () => this.setState({ waDelivery: id }),
        style: "padding: 5px 10px; border-radius: 8px; border: 0; cursor: pointer; font-family: inherit; font-size: 12px; font-weight: 600; background: " +
          (s.waDelivery === id ? "var(--panel-solid)" : "transparent") + "; color: " + (s.waDelivery === id ? "var(--ink)" : "var(--muted)") +
          (s.waDelivery === id ? "; box-shadow: 0 1px 3px rgba(10,9,23,0.12)" : ""),
      })),
      waPreviewMeta: s.waSent ? "Sent · live" : "Live preview",
      waBizNumber: s.waBizNumber,
      setWaBizNumber: e => this.setState({ waBizNumber: e.target.value }),
      waBizStatus: s.waBizNumber === s.waBizVerified ? "Verified business" : "Not verified yet",
      waBizStatusStyle: "display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " +
        (s.waBizNumber === s.waBizVerified ? "var(--ok-bg); color: var(--ok-text)" : "var(--surface); color: var(--muted)"),
      waBizActionLabel: s.waBizNumber === s.waBizVerified ? "Disconnect" : "Verify number",
      waBizAction: () => this.setState(st => st.waBizNumber === st.waBizVerified
        ? { waBizNumber: "", waBizVerified: "—" }
        : { waBizVerified: st.waBizNumber }),
      waQrCells: (() => {
        const N = 21, out = [];
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const fx = x > N - 8 ? x - (N - 7) : x, fy = y > N - 8 ? y - (N - 7) : y;
          const finder = (x < 7 && y < 7) || (x > N - 8 && y < 7) || (x < 7 && y > N - 8);
          let on;
          if (finder) { const r = Math.max(Math.abs(fx - 3), Math.abs(fy - 3)); on = r === 3 || r <= 1; }
          else on = ((x * 7 + y * 13 + ((x * y) % 5)) % 3 === 0);
          out.push({ style: "border-radius: 1px; background: " + (on ? "#12102a" : "transparent") });
        }
        return out;
      })(),
      linkPrimaryLabel: s.waOn ? (s.waSent ? "Send again" : "Send on WhatsApp") : "Create link",
      linkPrimaryAction: s.waOn
        ? () => this.setState({ waSent: true, waStage: "chat", waDelivery: bad ? "undelivered" : s.waDelivery })
        : () => this.setState({ linkStep: 2 })
    };
  }

  localize(o) {
    const code = this.state.homeCountry || "KES";
    const K = MARKETS.KES, M = MARKETS[code] || K;
    const ratio = M.rate / K.rate;
    const fmtN = (v, dec) => v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const tr = str => {
      if (code === "KES" || !str || str.indexOf("{") === 0) return str;
      return str
        .replace(/KES\s?([\d,]+(?:\.\d+)?)(M)?/g, (m, num, big) => {
          let v = parseFloat(num.replace(/,/g, "")) * (big ? 1e6 : 1) * ratio;
          if (big || v >= 1e7) return code + " " + fmtN(v / 1e6, 2) + "M";
          const dec = num.includes(".") ? 2 : 0;
          if (!dec) v = v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v);
          return code + " " + fmtN(v, dec);
        })
        .replace(/Lipa na M-Pesa/g, M.pathTop).replace(/Pay Bill/g, M.pathPay)
        .replace(/Business no\. 4163131/g, M.collectLabel + " " + M.collectNo)
        .replace(/M-Pesa Paybill/g, M.collectShort).replace(/Paybill/g, M.collectShort).replace(/4163131/g, M.collectNo)
        .replace(/M-PESA/g, M.mark).replace(/M-Pesa/g, M.wallet)
        .replace(/Kenya Shilling/g, M.curLong).replace(/Kenya/g, M.country).replace(/shillings/g, M.curNoun)
        .replace(/\+254/g, M.dial).replace(/\bKES\b/g, code)
        .replace(/\bEAT\b/g, ({ RWF: "CAT", GHS: "GMT", NGN: "WAT" })[code] || "EAT")
        .replace(/Send STK push/g, "Send payment prompt").replace(/STK push/g, "payment prompt");
    };
    const SKIP = { payoutCurrencyOpts: 1, payoutMethodOpts: 1, payoutMethod: 1, payoutCurrency: 1, otcRates: 1, marketOptions: 1, homeOptions: 1, posterQr: 1, rates: 1, homeSnippet: 1 };
    const walk = (v, k) => {
      if (typeof v === "string") return (k && (/[Ss]tyle$/.test(k) || SKIP[k])) ? v : tr(v);
      if (Array.isArray(v)) return SKIP[k] ? v : v.map(x => walk(x));
      if (v && typeof v === "object" && v.constructor === Object) {
        if (SKIP[k] || v.$$typeof || "current" in v) return v;
        const out = {}; for (const kk in v) out[kk] = walk(v[kk], kk); return out;
      }
      return v;
    };
    const res = code === "KES" ? o : walk(o);
    const NG = code === "NGN";
    const view = this.state.view;
    if (view === "paybill" && code !== "KES") { res.isPaybill = false; res.isCheckout = true; res.viewTitle = "Checkout"; }
    /* Non-KE scan posters: keep the receiving account on the link when one was
       resolved. Stripping it left the QR without an account while NG digits
       still fell back to M.collectNo — printable mismatch. */
    if (code !== "KES" && res.posterLink) {
      const accSeg = String(res.posterAcc || "").trim();
      if (!accSeg || accSeg === "—") {
        res.posterLink = res.posterLink.replace(/\/[^/]*$/, "");
        res.posterQr = qrDataUrl("https://" + res.posterLink, { size: 360 });
      }
    }
    if (NG) {
      const toNuban = a => { const m = /^[A-Z]{2,5}(\d+)$/.exec(a || ""); return m ? "824163" + m[1].slice(-4).padStart(4, "0") : a; };
      if (Array.isArray(res.pbRows)) res.pbRows = res.pbRows.map(r => Object.assign({}, r, { acc: toNuban(r.acc) }));
      ["pbNewAcc", "pbMainAcc", "posterAcc"].forEach(k => { if (res[k]) res[k] = toNuban(res[k]); });
      if (Array.isArray(res.posterPicks)) res.posterPicks = res.posterPicks.map(p => Object.assign({}, p, { label: p.label.replace(/^[A-Z]{2,5}\d+/, m => toNuban(m)) }));
      res.pbSteps = [
        { n: "1", text: "Open any bank app or dial USSD", code: "" },
        { n: "2", text: "Choose", code: "Transfer" },
        { n: "3", text: "Bank", code: "Wema Bank" },
        { n: "4", text: "Account number", code: res.pbNewAcc || res.pbMainAcc || "8241630001" },
        { n: "5", text: "Amount, then confirm", code: "" }
      ];
      if (res.pbShareText) res.pbShareText = "Pay by bank transfer: Wema Bank · Account " + res.pbNewAcc + " · " + (this.state.bizName || "ACME") + ". Thank you!";
      res.pbTypeNote = (res.pbTypeNote || "").replace("account number", "account");
    }
    res.posterQrSmallStyle = "display: block; width: 84px; height: 84px; flex-shrink: 0; border-radius: 6px; background: #ffffff url(" + res.posterQr + ") center/contain no-repeat; -webkit-print-color-adjust: exact; print-color-adjust: exact";
    res.posterQrBigStyle = "display: block; width: 190px; height: 190px; max-width: 100%; border-radius: 8px; box-sizing: border-box; background: #ffffff url(" + res.posterQr + ") center/174px no-repeat; -webkit-print-color-adjust: exact; print-color-adjust: exact";
    const bg = u => u ? "url(" + u + ")" : "none";
    res.mktFlagBg = bg(res.mktFlag);
    if (Array.isArray(res.marketOptions)) res.marketOptions = res.marketOptions.map(m => Object.assign({}, m, { flagBg: bg(m.flag) }));
    /* Displayed account must match what the QR encodes. KES Paybill still shows
       the shared business number (collectNo); account lives in posterAcc / steps. */
    const posterDigits = NG ? String(res.posterAcc || "").trim() : M.collectNo;
    const mainNo = NG ? String(res.pbMainAcc || res.posterAcc || "").trim() : M.collectNo;
    const flag = c => "" + EP_FLAG_URL(MARKETS[c].iso) + "";
    return Object.assign(res, {
      locCur: code, locWallet: M.wallet, locWalletMark: NG ? "WEMA" : M.mark,
      locScanTitle: NG ? "Prefer card or USDC? Scan to pay" : "No " + M.wallet + "? Scan to pay",
      locCollectShort: code === "KES" ? "Paybill" : "Print QR", locCollectLabel: NG ? "Main pay-in account · Wema Bank" : M.collectLabel, locCollectNo: mainNo,
      locCollectDigits: posterDigits.split(""),
      locShowAccNo: !NG, locNoAccNo: NG,
      locIsKE: code === "KES", locNotKE: code !== "KES",
      locCollectAction: code === "KES" ? res.goPaybill : res.openPoster,
      locCollectSub: code === "KES" ? "Give out account numbers or print a counter poster." : "Customers scan it and pay with " + M.wallets.split(",")[0] + ", card or USDC.",
      locPosterModalTitle: code === "KES" ? "Print a Paybill poster" : "Print a scan-to-pay poster",
      locPosterSub: code === "KES" ? "For your counter, shop window or delivery bag." : "One QR for every walk-in customer. Stick it anywhere.",
      locPosterRails: M.wallets.replace(/, ([^,]*)$/, " or $1") + ", card or USDC",
      locPosterChips: [M.wallets.split(",")[0].trim(), "Card", "USDC"],
      locCollectPitch: code === "KES" ? "Walk-in customers? Use M-Pesa Paybill 4163131" : "Walk-in customers? Print a scan-to-pay QR poster",
      locCollectNote: code === "NGN"
        ? "Your main Wema Bank account. Each customer can also get their own. Any bank or USSD transfer lands in your NGN wallet."
        : "Permanent and shared by every ElementPay business in " + M.country + ". The account number tells us the money is yours, and it lands in your " + code + " wallet.",
      locPosterTop: code === "KES" ? M.posterTop : "PAY WITH YOUR PHONE",
      bizNameUpper: (this.state.bizName || "Your business").toUpperCase(),
      posterBandStyle: "padding: 16px 20px 15px; display: flex; flex-direction: column; gap: 3px; text-align: center; color: #ffffff; background: " + (code === "KES" ? "#00a651" : "#4339ca"),
      posterStepNumStyle: "width: 18px; height: 18px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; color: #ffffff; background: " + (code === "KES" ? "#00a651" : "#4339ca"),
      posterSteps: (code === "KES"
        ? ["Open M-Pesa", "Lipa na M-Pesa", "Pay Bill", "Business no. " + mainNo, "Account no. " + (this.state.posterAcc || "your order"), "Amount, then PIN"]
        : ["Open your camera", "Scan the code", "Pick how to pay", "Confirm the name", "Approve on phone", "Get a receipt"]).map((t, i) => ({ n: String(i + 1), t })), locPosterTitle: code === "KES" ? M.posterTitle : "SCAN TO PAY", locNoLabel: M.noLabel,
      locPosterSteps: code === "NGN"
        ? "Open your bank app → Transfer → Wema Bank → enter the account number and amount."
        : M.wallet + " → " + M.pathTop + " → " + M.pathPay + " → enter both numbers, the amount and your PIN.",
      locAmt5k: tr("KES 5,000"),
      homeCode: code, homeFlag: flag(code), homeFlagBg: "url(" + flag(code) + ")", homeCountryName: M.country,
      homeMenuOpen: !!this.state.homeMenuOpen,
      toggleHomeMenu: () => this.setState(st => ({ homeMenuOpen: !st.homeMenuOpen })),
      homeOptions: Object.keys(MARKETS).map(c => ({
        code: c, country: MARKETS[c].country, rails: MARKETS[c].wallets + " · " + MARKETS[c].bank, flag: flag(c), flagBg: "url(" + flag(c) + ")", tag: c === code ? "✓" : "",
        onClick: () => {
          const r = (MARKETS[c].rate / M.rate);
          const sc = v => { const n = parseFloat(String(v || "").replace(/[^0-9.]/g, "")); if (!n) return v; const x = n * r; return String(x >= 1000 ? Math.round(x / 10) * 10 : Math.round(x)); };
          this.setState(st => ({ homeCountry: c, homeMenuOpen: false, otcFiat: c, sendAmount: sc(st.sendAmount), refundAmount: sc(st.refundAmount), payoutCurrency: c + " — " + MARKETS[c].curLong, payoutMethod: this.payoutMethodsFor(c)[0], payoutPhone: "" }));
          this.applyMarket(c);
        },
        style: "display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border: 0; border-radius: 8px; cursor: pointer; text-align: left; font-family: inherit; color: var(--ink); background: " + (c === code ? "var(--indigo-tint)" : "transparent")
      }))
    });
  }

  payoutMethodsFor(c) {
    const m = MARKETS[c] || MARKETS.KES;
    if (c === "KES") return ["M-Pesa (Mobile)", "Paybill", "Till number", "Bank transfer"];
    if (c === "NGN") return ["Bank transfer", "OPay wallet", "PalmPay wallet"];
    if (c === "ZAR") return ["PayShap", "EFT bank transfer"];
    return [m.wallet + " (Mobile)", m.second + " (Mobile)", "Bank transfer"];
  }

  segOpts(opts, cur, key) {
    return opts.map(([id, label]) => ({
      label,
      onClick: () => this.setState({ [key]: id }),
      style: "flex: 1 1 auto; padding: 8px 12px; border-radius: 8px; border: 0; cursor: pointer; font-family: inherit; font-size: 12.5px; font-weight: 600; white-space: nowrap; background: " +
        (cur === id ? "var(--panel-solid)" : "transparent") + "; color: " + (cur === id ? "var(--ink)" : "var(--muted)") + (cur === id ? "; box-shadow: 0 1px 3px rgba(20,24,28,0.14)" : "")
    }));
  }

  otcVals(s) {
    const MIN = 20000;
    const mkt = MARKETS[s.otcFiat] || MARKETS.KES;
    const buy = s.otcSide === "buy";
    const usd = parseFloat(String(s.otcAmount).replace(/[^0-9.]/g, "")) || 0;
    const ok = usd >= MIN;
    const rate = mkt.rate * (buy ? 1.0035 : 0.9965);
    const dp = mkt.rate > 100 ? 2 : 4;
    const n2 = (v, d) => v.toLocaleString("en-US", { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d });
    const fiatAmt = s.otcFiat + " " + n2(usd * rate);
    const coinAmt = n2(usd) + " " + s.otcAsset;
    const val = (label, value, strong) => ({ label, value, valueStyle: "margin-left: auto; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: " + (strong ? "13.5px" : "12.5px") + "; font-weight: " + (strong ? "600" : "500") + "; color: var(--ink); text-align: right; overflow-wrap: anywhere" });
    const stopTimers = () => { clearInterval(this._otcI); clearTimeout(this._otcT); };
    const request = () => {
      if (!ok) return;
      stopTimers();
      this.setState({ otcStage: "pricing" });
      this._otcT = setTimeout(() => {
        this.setState({ otcStage: "quote", otcTtl: 60 });
        this._otcI = setInterval(() => this.setState(st => {
          if (st.otcStage !== "quote") { clearInterval(this._otcI); return {}; }
          if (st.otcTtl <= 1) { clearInterval(this._otcI); return { otcStage: "expired", otcTtl: 0 }; }
          return { otcTtl: st.otcTtl - 1 };
        }), 1000);
      }, 1600);
    };
    const bk = s.otcBooked;
    const PILL = { "Settled": ["var(--ok-bg)", "var(--ok-text)"], "Awaiting funds": ["var(--warn-bg)", "var(--warn-text)"], "Settling": ["var(--indigo-tint)", "var(--indigo-text)"] };
    const instr = !bk ? [] : bk.side === "buy"
      ? (bk.settle === "bank"
        ? [val("Send", bk.fiatAmt, true), val("Bank", "Stanbic Bank Kenya"), val("Account name", "ElementPay Ltd · OTC"), val("Account no.", "0100 4412 7781"), val("Reference", bk.id, true)]
        : [val("From", s.otcFiat + " wallet"), val("Amount", bk.fiatAmt, true), val("Reference", bk.id, true)])
      : (bk.settle === "bank"
        ? [val("Send", bk.coinAmt, true), val("Network", bk.chain), val("To address", "0x8f3a…c21e"), val("You receive", bk.fiatAmt + " to your bank")]
        : [val("From", bk.asset + " wallet · " + bk.chain), val("Amount", bk.coinAmt, true), val("You receive", bk.fiatAmt + " in your " + s.otcFiat + " wallet")]);
    return {
      otcCardTitle: ({ form: "Request a quote", pricing: "Request a quote", quote: "Your firm quote", expired: "Quote expired", booked: "Trade booked" })[s.otcStage],
      otcCardMeta: s.otcStage === "quote" ? "Firm · " + s.otcTtl + "s" : "Min $20,000",
      otcIsForm: s.otcStage === "form", otcIsPricing: s.otcStage === "pricing", otcIsQuote: s.otcStage === "quote",
      otcIsExpired: s.otcStage === "expired", otcIsBooked: s.otcStage === "booked",
      otcSides: this.segOpts([["buy", "Buy stablecoin"], ["sell", "Sell stablecoin"]], s.otcSide, "otcSide"),
      otcAssets: this.segOpts([["USDC", "USDC"], ["USDT", "USDT"]], s.otcAsset, "otcAsset"),
      otcSettles: this.segOpts(buy ? [["bank", "Bank transfer"], ["wallet", "My wallet"]] : [["bank", "To my bank"], ["wallet", "To my wallet"]], s.otcSettle, "otcSettle"),
      otcChain: s.otcChain, setOtcChain: e => this.setState({ otcChain: e.target.value }),
      otcFiat: s.otcFiat, setOtcFiat: e => this.setState({ otcFiat: e.target.value }),
      otcFiatLabel: buy ? "Pay with" : "Receive in",
      otcSettleLabel: buy ? "Fund from" : "Pay out",
      otcAmount: s.otcAmount,
      setOtcAmount: e => { const d = e.target.value.replace(/[^0-9.]/g, ""); this.setState({ otcAmount: d ? Number(d.split(".")[0]).toLocaleString("en-US") + (d.includes(".") ? "." + d.split(".")[1].slice(0, 2) : "") : "" }); },
      otcAmountNote: !usd ? "Minimum order is $20,000" : ok ? (usd >= 1000000 ? "Above $1M the desk may call you to confirm" : "Minimum met") : "Minimum order is $20,000 · add $" + n2(MIN - usd, 0),
      otcAmountNoteStyle: "font-size: 12px; font-weight: 600; color: " + (!usd ? "var(--faint)" : ok ? "var(--ok-text)" : "var(--bad-text)"),
      otcChips: [20000, 50000, 100000, 250000].map(v => ({
        label: "$" + (v >= 1000 ? v / 1000 + "k" : v),
        onClick: () => this.setState({ otcAmount: v.toLocaleString("en-US") }),
        style: "padding: 6px 11px; border-radius: 999px; cursor: pointer; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 600; border: 1px solid " +
          (usd === v ? "var(--indigo)" : "var(--border-strong)") + "; background: " + (usd === v ? "var(--indigo-tint)" : "transparent") + "; color: " + (usd === v ? "var(--indigo-text)" : "var(--ink)")
      })),
      otcPreviewRows: [
        val("Rate", "1 " + s.otcAsset + " ≈ " + n2(rate, dp) + " " + s.otcFiat),
        val(buy ? "You pay about" : "You get about", ok ? fiatAmt : "—", true),
        val(buy ? "You get" : "You send", ok ? coinAmt + " on " + s.otcChain : "—")
      ],
      otcRequest: request,
      otcRequestStyle: "padding: 13px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 14px; font-weight: 600; " + (ok ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed"),
      otcPricingNote: (buy ? "Buying " : "Selling ") + coinAmt + " for " + s.otcFiat,
      otcGetLabel: buy ? "You get" : "You get",
      otcGetValue: buy ? coinAmt : fiatAmt,
      otcGiveLine: (buy ? "You pay " + fiatAmt : "You send " + coinAmt) + " · " + s.otcChain,
      otcQuoteRows: [
        val("Rate", "1 " + s.otcAsset + " = " + n2(rate, dp) + " " + s.otcFiat, true),
        val("Spread", "0.35% · included"),
        val("Other fees", "None"),
        val(buy ? "Fund from" : "Pay out to", s.otcSettle === "bank" ? "Bank transfer" : s.otcFiat + " wallet")
      ],
      otcTtlLabel: "0:" + String(s.otcTtl).padStart(2, "0"),
      otcTtlBarStyle: "display: block; height: 100%; border-radius: 999px; transition: width 1s linear; width: " + (s.otcTtl / 60 * 100) + "%; background: " + (s.otcTtl <= 10 ? "var(--warn-text)" : "var(--indigo)"),
      otcDecline: () => { stopTimers(); this.setState({ otcStage: "form" }); },
      otcEdit: () => { stopTimers(); this.setState({ otcStage: "form", otcCopied: false }); },
      otcAccept: () => {
        stopTimers();
        const id = "OTC-" + (2418 + s.otcTrades.length - 3);
        const status = buy && s.otcSettle === "bank" ? "Awaiting funds" : "Settling";
        this.setState({
          otcStage: "booked", otcCopied: false,
          otcBooked: { id, side: s.otcSide, settle: s.otcSettle, chain: s.otcChain, asset: s.otcAsset, fiatAmt, coinAmt },
          otcTrades: [{ id, side: s.otcSide, asset: s.otcAsset, usd, fiat: s.otcFiat, rate, status, date: "Today" }].concat(s.otcTrades)
        });
      },
      otcBookedId: bk ? bk.id : "",
      otcBookedNote: !bk ? "" : bk.side === "buy"
        ? (bk.settle === "bank" ? "Send the funds below. " + bk.coinAmt + " lands in your wallet as soon as they clear." : "We take it from your wallet now. " + bk.coinAmt + " arrives in a few minutes.")
        : "Send the stablecoin below. " + bk.fiatAmt + " goes out once it confirms.",
      otcInstrTitle: bk && bk.settle === "bank" && bk.side === "buy" ? "Bank transfer details" : "Settlement",
      otcInstrRows: instr,
      otcCopyLabel: s.otcCopied ? "Copied" : "Copy details",
      otcCopyInstr: () => { try { navigator.clipboard.writeText(instr.map(r => r.label + ": " + r.value).join("\n")); } catch (e) {} this.setState({ otcCopied: true }); },
      otcRates: Object.keys(MARKETS).map(c => {
        const m = MARKETS[c], d = m.rate > 100 ? 2 : 4;
        return { pair: "USDC/" + c, bid: n2(m.rate * 0.9965, d), ask: n2(m.rate * 1.0035, d) };
      }),
      otcTradeRows: s.otcTrades.map(t => {
        const pc = PILL[t.status] || PILL.Settling, d = t.rate > 100 ? 2 : 4;
        return {
          id: t.id, date: t.date, status: t.status,
          title: (t.side === "buy" ? "Bought " : "Sold ") + t.asset,
          usd: "$" + n2(t.usd, 0),
          fiat: t.fiat + " " + n2(t.usd * t.rate, 0),
          rate: n2(t.rate, d),
          pillStyle: "padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + pc[0] + "; color: " + pc[1]
        };
      })
    };
  }

  paybillVals(s) {
    const prefix = ((s.bizName || "ACME").replace(/[^A-Za-z]/g, "").slice(0, 4) || "ACME").toUpperCase();
    const one = s.pbType === "onetime";
    const amt = parseInt(String(s.pbAmount).replace(/[^0-9]/g, ""), 10) || 0;
    const canGen = s.pbLabel.trim().length > 1 && (!one || amt > 0);
    const kes = v => "KES " + v.toLocaleString("en-US");
    const copy = (txt, key) => { try { navigator.clipboard.writeText(txt); } catch (e) {} this.setState({ pbCopied: key }); };
    const nw = s.pbNew;
    const share = nw ? "Pay via M-Pesa: Lipa na M-Pesa → Pay Bill → Business no. 4163131 → Account no. " + nw.acc + (nw.amount ? " → Amount " + kes(nw.amount) : "") + ". Thank you!" : "";
    const pay = acc => {
      const a = s.pbAccounts.find(x => x.acc === acc);
      if (!a || !a.active) return;
      const v = a.type === "onetime" ? a.amount : [500, 1200, 2500, 3800][s.pbAccounts.length % 4];
      clearTimeout(this._pbF);
      this.setState({
        pbAccounts: s.pbAccounts.map(x => x.acc !== acc ? x : Object.assign({}, x, { collected: x.collected + v, last: "Just now", paid: x.type === "onetime" ? true : x.paid, active: x.type === "onetime" ? false : x.active })),
        pbFlash: { acc, text: "✓ " + kes(v) + " received" }
      });
      this._pbF = setTimeout(() => this.setState({ pbFlash: null }), 3200);
    };
    const total = s.pbAccounts.reduce((t, a) => t + a.collected, 0);
    return {
      pbCopyBiz: () => copy("4163131", "biz"),
      pbCopyBizLabel: s.pbCopied === "biz" ? "Copied" : "Copy",
      pbStats: [
        { label: "Active numbers", value: String(s.pbAccounts.filter(a => a.active).length) },
        { label: "Collected", value: kes(total) },
        { label: "Lands in", value: "KES wallet" }
      ],
      pbSteps: [
        { n: "1", text: "Open M-Pesa, tap", code: "Lipa na M-Pesa" },
        { n: "2", text: "Choose", code: "Pay Bill" },
        { n: "3", text: "Business number", code: "4163131" },
        { n: "4", text: "Account number", code: nw ? nw.acc : prefix + "01" },
        { n: "5", text: "Amount, then their M-Pesa PIN", code: "" }
      ],
      pbLabel: s.pbLabel, setPbLabel: e => this.setState({ pbLabel: e.target.value }),
      pbTypes: this.segOpts([["reusable", "Reusable"], ["onetime", "One-time"]], s.pbType, "pbType"),
      pbTypeNote: one ? "For a single invoice. It closes after one payment of the exact amount." : "Give one to each customer or branch. It takes any amount, any number of times.",
      pbIsOneTime: one,
      pbAmount: s.pbAmount, setPbAmount: e => { const d = e.target.value.replace(/[^0-9]/g, ""); this.setState({ pbAmount: d ? Number(d).toLocaleString("en-US") : "" }); },
      pbGenerateStyle: "padding: 12px 16px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13.5px; font-weight: 600; " + (canGen ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed"),
      pbGenerate: () => {
        if (!canGen) return;
        const n = one ? String(1043 + s.pbAccounts.filter(a => a.type === "onetime").length) : String(s.pbAccounts.filter(a => a.type === "reusable").length + 1).padStart(2, "0");
        const acc = prefix + n;
        const rec = { acc, label: s.pbLabel.trim() + (one ? " · " + kes(amt) : ""), type: s.pbType, amount: one ? amt : 0, collected: 0, last: "No payments yet", active: true };
        this.setState({ pbAccounts: [rec].concat(s.pbAccounts), pbNew: rec, pbLabel: "", pbAmount: "", pbCopied: "" });
      },
      pbHasNew: !!nw, pbNoNew: !nw,
      pbNewAcc: nw ? nw.acc : "", pbNewLabel: nw ? nw.label : "",
      pbShareText: share,
      pbCopyShare: () => copy(share, "share"),
      pbCopyShareLabel: s.pbCopied === "share" ? "Message copied" : "Copy message",
      pbTestNew: () => nw && pay(nw.acc),
      pbCountLabel: s.pbAccounts.length + " numbers",
      pbRows: s.pbAccounts.map(a => ({
        acc: a.acc, label: a.label,
        typeLabel: a.type === "onetime" ? (a.paid ? "One-time · paid" : "One-time") : "Reusable",
        typeStyle: "padding: 4px 9px; border-radius: 6px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + (a.type === "onetime" && a.paid ? "var(--ok-bg)" : "var(--surface)") + "; color: " + (a.type === "onetime" && a.paid ? "var(--ok-text)" : "var(--muted)"),
        collected: kes(a.collected), last: a.active || a.paid ? a.last : "Paused",
        flash: !!(s.pbFlash && s.pbFlash.acc === a.acc), flashText: s.pbFlash ? s.pbFlash.text : "",
        onTest: () => pay(a.acc),
        testStyle: "padding: 7px 11px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 12px; font-weight: 600; " + (a.active ? "cursor: pointer" : "opacity: 0.4; cursor: not-allowed"),
        toggleLabel: a.paid ? "Closed" : a.active ? "Pause" : "Resume",
        onToggle: () => { if (a.paid) return; this.setState({ pbAccounts: s.pbAccounts.map(x => x.acc === a.acc ? Object.assign({}, x, { active: !x.active }) : x) }); }
      }))
    };
  }

  guideVals(s, live) {
    const TERMS = {
      "webhook": "We call your server the moment something happens, so you never have to keep asking us.",
      "off-ramp": "Turning stablecoin into cash in someone's mobile wallet or bank account. An on-ramp is the reverse.",
      "settled": "The money actually arrived and the transfer is final. Before that a payment is only promised.",
      "client_ref": "A name you invent for a payment before you send it. If your code retries, we return the same payment instead of charging twice.",
      "idempotency": "The property that repeating a request has no extra effect. It is why a request retried ten times still only pays once.",
      "webhook secret": "The password we sign every callback with, so your server can tell a real ElementPay call from a fake one."
    };
    const perView = {
      overview: ["settled", "webhook", "client_ref"],
      transactions: ["off-ramp", "settled", "client_ref"],
      checkout: ["off-ramp", "settled", "client_ref"],
      keys: ["webhook", "webhook secret", "client_ref"],
      reference: ["client_ref", "idempotency", "off-ramp"],
      team: ["webhook", "webhook secret", "client_ref"]
    };
    const terms = perView[s.view] || perView.overview;
    const failing = (s.agentPaused.indexOf("ak_live_pay_1b9") >= 0 || s.fixDone) ? 0 : 3;
    const bad = failing > 0 && !s.fixMoved;
    const parked = failing > 0 && s.fixMoved;

    const GOALS = [
      ["Get paid", "cash in, stablecoin out",
        "let a customer pay me 500 KES from their mobile wallet and settle it as USDC in my Base account. Print the order id and the webhook you expect.",
        "POST /v1/orders", "+254 700 000 001",
        "When it works you will see one order reach settled on the Payments screen, and one order.settled callback on the Keys screen."],
      ["Send money out", "stablecoin in, cash out",
        "pay 1,000 KES to a phone number out of my USDC balance, with a client_ref so a retry cannot pay twice.",
        "POST /v1/orders", "+254 700 000 009",
        "Use the failing test number first: you want to see the rejection handled before you ever do this with real money."],
      ["Hold funds", "keep a balance per chain",
        "open a USDC account on Base for me, show its deposit address, and tell me the balance.",
        "GET /v1/accounts", "0x0000…dead",
        "You will see a new account card on the Accounts screen with its own address and balance."]
    ];
    const g = GOALS[s.goal] || GOALS[0];

    return {
      explainTerms: terms.map(term => ({
        term,
        onClick: () => this.setState({ explain: s.explain === term ? "" : term }),
        style: "padding: 4px 10px; border-radius: 999px; cursor: pointer; font-size: 12px; font-weight: 600; border: 1px " +
          (s.explain === term ? "solid var(--indigo)" : "dashed var(--border-strong)") +
          "; background: " + (s.explain === term ? "var(--indigo-tint)" : "transparent") +
          "; color: " + (s.explain === term ? "var(--indigo-text)" : "var(--muted)")
      })),
      explainOpen: !!s.explain && terms.indexOf(s.explain) >= 0,
      explainText: TERMS[s.explain] || "",

      statusBad: bad,
      statusCardStyle: "border-radius: 12px; backdrop-filter: var(--glass-blur); box-shadow: var(--glass-shadow); padding: 20px; display: flex; flex-direction: column; gap: 16px; border: 1px solid " +
        (bad ? "var(--bad-text)" : "var(--border)") + "; background: " + (bad ? "var(--bad-bg)" : "var(--panel)"),
      statusDotStyle: "width: 13px; height: 13px; border-radius: 999px; margin-top: 7px; flex: none; background: " +
        (bad ? "var(--bad-text)" : "oklch(0.62 0.15 152)"),
      statusHeadline: bad
        ? failing + " calls failed in the last hour — all the same cause"
        : parked
          ? "Fix copied — waiting on you to ship it"
          : "Everything is working",
      statusDetail: bad
        ? "PAYBILL payouts are missing account_number. No money left."
        : parked
          ? "The " + failing + " failed payouts moved to Keys & callbacks with the corrected payload and a retry button. Nothing else needs you here."
          : "All good. Nothing needs you.",
      statusFix: 'The ElementPay payout calls are failing with invalid_fiat_payload.\nWhen destination_type is "PAYBILL" the payload must also carry account_number.\nFix my payout code to send:\n\n{\n  "destination_type": "PAYBILL",\n  "destination": "247247",\n  "account_number": "0712345678"\n}\n\nThen retry the three failed orders with their original client_ref values.',
      statusFixLabel: s.copiedKey === "statusfix" ? "Copied" : "Copy the fix",
      copyStatusFix: () => {
        this.copyKey("statusfix");
        this.setState({ fixMoved: true });
      },
      showPendingFix: parked,
      pendingFixTitle: failing + " payouts are waiting on this fix",
      pendingFixPayload: '{\n  "destination_type": "PAYBILL",\n  "destination": "247247",\n  "account_number": "0712345678"\n}',
      retryPendingFix: () => this.setState({ fixDone: true, fixMoved: false }),

      awaySince: "since you closed this tab, 3 hours ago",
      awayItems: [
        { what: "142 payments settled", who: "your app, live key", dotStyle: "width: 7px; height: 7px; border-radius: 999px; margin-top: 6px; flex: none; background: oklch(0.62 0.15 152)" }
      ].concat(parked ? [
        { what: failing + " payouts parked for your fix", who: "waiting in Keys & callbacks", dotStyle: "width: 7px; height: 7px; border-radius: 999px; margin-top: 6px; flex: none; background: var(--warn-text)" }
      ] : bad ? [
        { what: failing + " payouts failed the same way", who: "ak_live_pay_1b9 · payout key", dotStyle: "width: 7px; height: 7px; border-radius: 999px; margin-top: 6px; flex: none; background: var(--bad-text)" },
        { what: "A key was used from a new machine", who: "ak_live_pay_1b9 · Frankfurt", dotStyle: "width: 7px; height: 7px; border-radius: 999px; margin-top: 6px; flex: none; background: var(--warn-text)" }
      ] : [
        { what: "The failing payout key is killed", who: "you killed ak_live_pay_1b9 — nothing has failed since", dotStyle: "width: 7px; height: 7px; border-radius: 999px; margin-top: 6px; flex: none; background: oklch(0.62 0.15 152)" }
      ]),

      showFirstLive: live && !s.firstLiveSeen,
      dismissFirstLive: () => this.setState({ firstLiveSeen: true }),

      goals: GOALS.map(([label, note], i) => ({
        label, note,
        onClick: () => this.setState({ goal: i }),
        style: "display: flex; flex-direction: column; gap: 3px; text-align: left; padding: 11px 15px; border-radius: 8px; cursor: pointer; border: 1px solid " +
          (i === s.goal ? "var(--indigo)" : "var(--border-strong)") + "; background: " + (i === s.goal ? "var(--indigo-tint)" : "var(--panel)") +
          "; color: " + (i === s.goal ? "var(--indigo-text)" : "var(--ink)")
      })),
      goalPrompt: g[2],
      goalEndpoint: g[3],
      goalTest: g[4],
      goalProof: g[5],
      goalCopyLabel: s.copiedKey === "goal" + s.goal ? "Copied" : "Copy this prompt",
      copyGoalPrompt: () => this.copyKey("goal" + s.goal),

      modalGoLive: s.modalGoLive,
      goLiveAck: s.goLiveAck,
      toggleGoLiveAck: () => this.setState({ goLiveAck: !s.goLiveAck }),
      goLiveFacts: [
        { title: "Customers pay you for real", body: "Payment links, WhatsApp and QR codes now collect real money." },
        { title: "Payouts can't be undone", body: "Once money reaches someone, only they can send it back." },
        { title: "Your test data stays separate", body: "Test payments won't mix with your live ones." },
        { title: "Developers need live keys", body: "If you use the API, swap your test keys for live ones." }
      ],
      goLiveConfirmStyle: "flex: 1 1 180px; padding: 12px; border-radius: 8px; border: 0; font-size: 13px; font-weight: 600; cursor: " +
        (s.goLiveAck ? "pointer" : "not-allowed") + "; opacity: " + (s.goLiveAck ? "1" : "0.45") +
        "; background: var(--indigo); color: var(--on-indigo)",
      confirmGoLive: () => {
        if (!s.goLiveAck) return;
        document.documentElement.setAttribute("data-env", "live");
        this.setState({ modalGoLive: false, goLiveConfirmed: true, env: "live", firstLiveSeen: false });
      },
      cancelGoLive: () => this.setState({ modalGoLive: false })
    };
  }


  runFlow(kind, ms, onDone) {
    this.setState({ flow: { kind: kind, step: "pending" } });
    clearTimeout(this._flowT);
    this._flowT = setTimeout(() => {
      this.setState(st => {
        if (!st.flow || st.flow.kind !== kind) return {};
        return Object.assign({ flow: { kind: kind, step: "done" } }, onDone ? onDone(st) : {});
      });
    }, ms || 1500);
  }

  /* opts.crypto === false prints the customer-facing copy: what they paid,
     in the currency they paid it, with no settlement asset or FX rate. The
     payer bought goods in KES or NGN — "71.7598 POLYGON_USDT" is the
     merchant's settlement detail, not theirs, and on a receipt it invites
     the question of which number they are actually owed. Defaults to
     including it so the invoice callers keep their current output. */
  printReceipt(o, opts) {
    const withCrypto = !(opts && opts.crypto === false);
    const esc = v => String(v == null ? "" : v).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
    const has = v => v && v !== "—";
    const biz = this.state.bizName || "Your business";
    const rows = [["Date", o.created], [o.flow === "Off-ramp" ? "Recipient" : "Customer", o.recipient], ["Amount", o.fiat]]
      .concat(withCrypto ? [["Settled as", o.crypto], ["Rate", o.rate]] : [])
      .concat([["Receipt no.", o.mpesa], ["Reference", o.ref], ["Order ID", o.id]])
      .filter(r => has(r[1]));
    const html = '<!doctype html><html><head><meta charset="utf-8"><title>Receipt ' + esc(o.ref || o.id) + '</title><style>@page{size:A5;margin:14mm}body{font-family:var(--font-inter), Inter, system-ui, sans-serif;color:#15142a;margin:0}h1{font-size:18px;margin:0}.m{color:#6b6a80;font-size:12px}.amt{font-family:var(--font-inter), Inter, system-ui, sans-serif;font-size:28px;font-weight:600;margin:18px 0 4px}table{width:100%;border-collapse:collapse;margin-top:18px;font-size:12.5px}td{padding:8px 0;border-top:1px dashed #ddd}td:last-child{text-align:right;font-family:var(--font-inter), Inter, system-ui, sans-serif}.ok{display:inline-block;padding:3px 8px;border-radius:6px;background:#e3f4ea;color:#1c6b3f;font-size: 12px;font-weight: 600}.f{margin-top:28px;padding-top:12px;border-top:1px dashed #ddd;text-align:center;font-size: 12px;color:#8a899c}.top{display:flex;flex-direction:column;align-items:flex-end;gap:8px;padding-bottom:14px;margin-bottom:18px;border-bottom:1px dashed #ddd}.ep{display:flex;align-items:center;gap:8px;font-size:15px}.ep img{border-radius:5px}.ad{text-align:right;font-size: 12px;line-height:1.5;color:#6b6a80}.ad b{color:#15142a}</style></head><body>' +
      '<div class="top"><div class="ep"><img src="' + new URL("/elementpay-logo.png", location.href).href + '" width="24" height="24" alt=""><b>ElementPay</b></div><div class="ad"><b>Elementpay Inc.</b><br>Fedha Plaza, Parklands Road<br>Nairobi, Kenya</div></div>' +
      '<h1>' + esc(biz) + '</h1><div class="m">Receipt · ' + esc(o.flow === "Off-ramp" ? "Payout" : "Payment") + '</div>' +
      '<div class="amt">' + esc(o.fiat) + '</div><span class="ok">' + esc(({ settled: "Paid", refunded: "Refunded", failed: "Failed" })[o.status] || "Pending") + '</span>' +
      '<table>' + rows.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>').join("") + '</table>' +
      '<div class="f">elementpay.net</div></body></html>';
    const fr = document.createElement("iframe");
    fr.setAttribute("aria-hidden", "true");
    fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    document.body.appendChild(fr);
    const d = fr.contentWindow.document; d.open(); d.write(html); d.close();
    setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) {} setTimeout(() => fr.remove(), 1500); }, 250);
  }

  renderVals() {
    const hc0 = HOMES[this.state.homeCountry] ? this.state.homeCountry : "KES";
    if (this._home !== hc0) { xApplyHome(hc0); this._home = hc0; }
    const r = this.localize(this.renderVals0());
    Object.assign(r, this.xVals(r));
    Object.assign(r, this.xVals2(r));
    Object.assign(r, this.gVals(r));
    Object.assign(r, this.lVals(r));
    Object.assign(r, this.nwVals(r));
    Object.assign(r, this.waVals(r));
    Object.assign(r, this.obVals(r));
    Object.assign(r, this.rcVals(r));
    Object.assign(r, this.gpVals(r));
    Object.assign(r, this.ctVals(r));
    { const SOON = { catalog: ["Catalog", "Products and prices for payment links and invoices will live here."], billing: ["Subscriptions", "Plans, recurring billing and retries are on the way."], connect: ["Linked accounts", "Sub-accounts for your clients and branches are on the way."] }[this.state.view];
      r.isSoon = !!SOON; if (SOON) { r.soonTitle = SOON[0] + " is coming soon"; r.soonText = SOON[1]; ["isGC", "isGCD", "isGB", "isGBD", "isCat", "isCatD", "isConnectV", "isBillingV"].forEach(k => { r[k] = false; }); r.hasHeaderAction = false; } }
    return r;
  }

  
  xToast(msg) { clearTimeout(this._toT); this.setState({ toast: msg }); this._toT = setTimeout(() => this.setState({ toast: null }), 4000); }

  /* One place for every API-key mutation: await it, report the real failure if
     it fails, and reload so the table reflects the server rather than a local
     guess. Never reports success for a request that errored. */
  epKeyAction(keyId, promise, okMessage) {
    this.setState({ keyBusy: keyId });
    return promise
      .then(() => { this.setState({ keyBusy: null }); this.xToast(okMessage); this.epLoadData(); })
      .catch(e => { this.setState({ keyBusy: null }); this.xToast("Could not update the key: " + (e.message || "network error")); });
  }

  /* True whenever the console is pointed at a non-live environment. Everything
     that only risks test money keys off this rather than off KYB status, so an
     unverified merchant can build and test end to end. Switching to live is the
     control that actually requires approval (see the env setter). */
  xSandboxEnv() { return (this.state.env || "sandbox") !== "live"; }

  xStartQuote() {
    clearInterval(this._xqI);
    this.setState({ xqTtl: 30 });
    this._xqI = setInterval(() => this.setState(st => {
      const lv = (st.wiz && st.wiz.step >= 3 && st.wiz.step <= 6) || (st.nw && st.nw.step === 3) || (st.wa && st.wa.tab === "convert" && st.wa.cstage === "review"); const det = st.view === "xdetail" && (st.xpNew || []).some(p => p.id === st.xpSel && p.status === "Awaiting funds"); if (!lv && !det) return null;
      if (st.xqTtl <= 1) return { xqTtl: 30, xqJ: (st.xqJ || 0) + 1, xqCount: (st.xqCount || 0) + 1 };
      return { xqTtl: st.xqTtl - 1 };
    }), 1000);
  }

  xTrack(id) {
    [["Converting", 900], ["Settling", 2700], ["Settled", 4600]].forEach(([st, ms]) => setTimeout(() => this.setState(s0 => ({ xpNew: (s0.xpNew || []).map(p => p.id === id ? Object.assign({}, p, { status: st }) : p) })), ms));
  }

  xApprove(id) {
    this.setState(st => {
      const isNew = (st.xpNew || []).some(x => x.id === id);
      return isNew ? { xpNew: st.xpNew.map(x => x.id === id ? Object.assign({}, x, { status: "Awaiting funds" }) : x) } : { xpOver: Object.assign({}, st.xpOver, { [id]: "Awaiting funds" }) };
    });
    this.xToast(id + " approved. Funding is open.");
  }

  xOpenWiz(preset) {
    const p = preset || {};
    const own = p.dir === "convert" || p.dir === "withdraw";
    this.setState({ nw: { step: own || p.ben != null ? 2 : 1, ben: p.ben != null ? p.ben : null, own: own ? p.dir : null, amt: p.amt || "", mode: "send", fund: "balance", purpose: "GDS · Payment for goods", inv: false, pin: "", q: "", add: null, sender: null }, xqJ: 0, xqCount: 0, palette: false, gsMenu: false, demoMenu: false });
  }


  xKybSave() {
    this.setState({ kybSaved: "Saving…" });
    clearTimeout(this._kyT);
    this._kyT = setTimeout(() => {
      const saveGen = (this._kybSaveGen = (this._kybSaveGen || 0) + 1);
      const finishLocal = () => {
        if (saveGen !== this._kybSaveGen) return;
        const d = new Date();
        this.setState({ kybSaved: "All changes saved · " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") });
      };
      const failSave = (msg, soft) => {
        if (saveGen !== this._kybSaveGen) return;
        this.setState({ kybSaved: soft ? "Waiting for verification vault…" : "Save failed" });
        const text = String(msg || "Save failed");
        const now = Date.now();
        if (!soft || !this._kybVaultToastAt || (now - this._kybVaultToastAt) > 15000) {
          this._kybVaultToastAt = now;
          this.xToast(text);
        }
      };
      const s = this.state;
      if (!s.apiConnected) { finishLocal(); return; }
      /* Do not PATCH the businesses/me seed before vault GET lands — that would
         look like a blank package and race the status hydrate. */
      if (!s.kybHydrated) {
        this.setState({ kybSaved: "Loading saved verification…" });
        return;
      }
      const profile = kybProfileFromUi(s.kyb || KYB_BLANK, s.kybPeople || [], s);
      if (!Object.keys(profile).length) { finishLocal(); return; }
      /* Patch needs a linked vault customer. Session bootstrap creates it; run that
         before every autosave so typing / account-type flips do not 409.
         Bootstrap-only: do not require status GET before PATCH. Save-gen drops
         superseded overlapping chains so an older PATCH cannot win the race. */
      Promise.resolve()
        .then(() => this.xKybEnsureSession(undefined, { bootstrapOnly: true }))
        .then(() => {
          if (saveGen !== this._kybSaveGen) return { skipped: true };
          return api.kybPatchProfile(profile).then(() => ({ skipped: false }));
        })
        .then((r) => {
          if (!r || r.skipped || saveGen !== this._kybSaveGen) return;
          finishLocal();
        })
        .catch((e) => {
          if (saveGen !== this._kybSaveGen) return;
          const msg = (e && e.message) || "";
          const errData = (e && e.body && e.body.data) || {};
          const code = errData.code;
          const vaultMissing =
            code === "partner_customer_required" ||
            code === "console_partner_not_configured" ||
            /verification customer|partner vault|not configured/i.test(msg);
          if (vaultMissing) {
            failSave(
              "Verification vault is not ready yet. Check CONSOLE_PARTNER_API_KEY_ID on the API, then reopen Verification.",
              true
            );
            return;
          }
          /* Browser abort/blip ("Failed to fetch") is common under debounced
             autosave races; a later PATCH often 200s. Soft-fail — do not toast. */
          if (/failed to fetch|networkerror|load failed|aborted/i.test(msg)) {
            this.setState({ kybSaved: "Save interrupted — retrying as you type…" });
            return;
          }
          failSave("Could not save KYB profile: " + msg, false);
        });
    }, 700);
  }

  async xKybEnsureSession(countryIso, opts) {
    const redirect = (typeof window !== "undefined" && window.location && window.location.origin)
      ? (window.location.origin + "/?kyb=1")
      : "https://console.elementpay.net/?kyb=1";
    const iso = (countryIso || kybCountryIso((this.state.kyb || {}).country) || "KE").toUpperCase();
    const accountType = ((this.state.kyb || {}).type === "Individual") ? "individual" : "business";
    await api.kybSession(redirect, iso, accountType);
    if (opts && opts.bootstrapOnly) return null;
    return api.kybStatus();
  }

  async xKybPollRegistry(maxAttempts) {
    const attempts = maxAttempts == null ? 12 : maxAttempts;
    const sessionId = this.state.realUserEmail || this.state.authEmail || "";
    const baselineKyb = Object.assign({}, this.state.kyb || KYB_BLANK);
    const baselinePeople = (this.state.kybPeople || []).slice();
    const sameSession = () =>
      (this.state.realUserEmail || this.state.authEmail || "") === sessionId && !!this.state.apiConnected;
    try {
      for (let i = 0; i < attempts; i++) {
        await new Promise((r) => setTimeout(r, 8000));
        if (!sameSession()) return null;
        const st = await api.kybStatus();
        if (!sameSession()) return null;
        const hk = (st && st.hosted_kyc) || {};
        if (hk.status && hk.status !== "pending_registry") {
          const customer = (st && st.customer) || {};
          const hydrated = kybHydrateFromCustomer(customer, baselineKyb);
          const peopleChanged = JSON.stringify(this.state.kybPeople || []) !== JSON.stringify(baselinePeople);
          const people = peopleChanged
            ? (this.state.kybPeople || [])
            : (hydrated.people.length ? hydrated.people : (this.state.kybPeople || baselinePeople));
          const nextKyb = kybMergePreferLocal(hydrated.kyb, this.state.kyb, baselineKyb);
          const approved = !!(st && st.go_live && st.go_live.kyb_approved);
          this.setState({
            kyb: nextKyb,
            kybPeople: people,
            kybDocs: kybDocsFromServer(customer, nextKyb.type, people, this.state.kybDocs, sessionId),
            kybRegistryPending: false,
            kybSaved: "Registry prefill applied",
            acct: kybAcctFromStatus(st),
            liveApproved: approved || this.state.liveApproved,
          });
          this.xToast(hydrated.kyb.legalName
            ? ("Prefill ready: " + hydrated.kyb.legalName)
            : "Registry check finished — review your details.");
          return st;
        }
      }
      if (sameSession()) {
        this.setState({ kybRegistryPending: false, kybSaved: "" });
        this.xToast("Registry is still pending — refresh status in a minute.");
      }
      return null;
    } catch (e) {
      if (sameSession()) {
        this.setState({ kybRegistryPending: false, kybSaved: "" });
        this.xToast("Registry status check failed: " + (e.message || ""));
      }
      return null;
    }
  }

  async xKybPollIdentity(maxAttempts) {
    /* After Smile redirect (?kyb=1), webhook may lag. Poll JWT /kyc/status until
       verified — do not treat redirect query status as authority. */
    const attempts = maxAttempts == null ? 20 : maxAttempts;
    if (!this.state.apiConnected) return false;
    if (this._kybIdentityPollRunning) return false;
    const sessionGen = this._kybSessionGen || 0;
    this._kybIdentityPollRunning = true;
    /* Use running (not sent) so the UI shows Verifying and hides new-link CTAs. */
    this.setState({ kybId: this.state.kybId === "done" ? "done" : "running", kybSaved: "Checking identity…" });
    try {
      for (let i = 0; i < attempts; i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, 3000));
        if (!this.state.apiConnected) return false;
        if ((this._kybSessionGen || 0) !== sessionGen) return false;
        const d = await api.get("/kyc/status");
        if ((this._kybSessionGen || 0) !== sessionGen) return false;
        if (d && d.verified) {
          this.setState({ kybId: "done", kybSaved: "Identity verified" });
          this.xToast("Identity check passed.");
          return true;
        }
        const last = String((d && (d.last_link_status || d.lastLinkStatus)) || "").toLowerCase();
        if (last === "failed" && !(d && d.pending_link)) {
          this.setState({ kybId: "failed", kybSaved: "Identity check not approved" });
          this.xToast(
            "Identity check did not pass. Try again — Smile sandbox often rejects with no face match."
          );
          return false;
        }
      }
      if ((this._kybSessionGen || 0) !== sessionGen) return false;
      /* Smile "Submission Complete" is not ElementPay verified. Surface failed
         so the step does not look like it was never started. */
      this.setState({ kybId: "failed", kybSaved: "Identity check not approved" });
      this.xToast(
        "Identity check did not pass (or the webhook has not arrived). Try again — Smile sandbox often rejects with no face match."
      );
      return false;
    } catch (e) {
      if ((this._kybSessionGen || 0) !== sessionGen) return false;
      /* Leave link-pending chrome, not a new-link affordance. */
      if (this.state.kybId === "running") {
        this.setState({ kybId: "sent", kybSaved: "Could not refresh identity status" });
      }
      this.xToast("Could not check identity status: " + ((e && e.message) || ""));
      return false;
    } finally {
      this._kybIdentityPollRunning = false;
    }
  }

  async xKybRefreshFromServer() {
    /* Prefer token over apiConnected — setState flush races left the flag false
       while epEnterConsole had already painted "Loading saved verification…". */
    if (!this.state.apiConnected && !getAccessToken()) {
      this.setState({ kybHydrated: true, kybSaved: "Sign in to load verification" });
      return null;
    }
    const sessionGen = this._kybSessionGen || 0;
    /* One hydrate per session generation — sign-out clears inflight so the next
       login does not await a dead promise from the previous account. */
    if (this._kybRefreshInflight && this._kybRefreshInflight.gen === sessionGen) {
      return this._kybRefreshInflight.promise;
    }
    const baselineKyb = Object.assign({}, this.state.kyb || KYB_BLANK);
    const baselinePeople = (this.state.kybPeople || []).slice();
    const cacheEmail = this.state.realUserEmail || this.state.authEmail || "";
    const alreadyHydrated = !!this.state.kybHydrated;
    this.setState({ kybSaved: "Loading saved verification…" });
    const promise = (async () => {
    let painted = false;
    const statusWithTimeout = () => Promise.race([
      api.kybStatus(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("KYB status timed out")), 20000)),
    ]);
    try {
      /* Status-first: paint the vault GET even when session bootstrap fails.
         Session is only needed to create a missing vault row / refresh hosted meta. */
      let st = null;
      try {
        st = await statusWithTimeout();
      } catch (statusErr) {
        if ((this._kybSessionGen || 0) !== sessionGen) return null;
        const msg = String((statusErr && statusErr.message) || "");
        const errCode = statusErr && statusErr.body && statusErr.body.data && statusErr.body.data.code;
        const needsVault =
          /verification customer|partner_customer_required|Link a verification/i.test(msg)
          || errCode === "partner_customer_required";
        if (!needsVault) throw statusErr;
        await this.xKybEnsureSession(undefined, { bootstrapOnly: true });
        if ((this._kybSessionGen || 0) !== sessionGen) return null;
        st = await statusWithTimeout();
      }
      if ((this._kybSessionGen || 0) !== sessionGen) return null;
      let customer = kybCustomerFromStatus(st);
      let vaultRich = kybVaultIsRich(customer);
      /* Unhydrated boot only: if GET is an empty shell, use last rich package from
         this browser session. Never clobber an already-hydrated newer draft. */
      if (!vaultRich && !alreadyHydrated) {
        const cached = kybReadVaultCache(cacheEmail);
        if (cached && kybVaultIsRich(cached)) {
          customer = cached;
          vaultRich = true;
        }
      } else if (vaultRich) {
        kybWriteVaultCache(cacheEmail, customer);
      }
      /* Only bootstrap session when there is no package yet — never after a rich
         GET (avoids linking a blank merchant_* shell over a filled vault). */
      if (!vaultRich) {
        Promise.resolve(this.xKybEnsureSession(undefined, { bootstrapOnly: true })).catch(() => {});
      }
      const hydrated = kybHydrateFromCustomer(customer, baselineKyb);
      const acct = kybAcctFromStatus(st);
      const approved = !!(st && st.go_live && st.go_live.kyb_approved);
      const registryPending = !!(st && st.hosted_kyc && st.hosted_kyc.status === "pending_registry");
      let kycVerified = false;
      let ksPendingLink = false;
      let ksLastLinkStatus = "";
      try {
        const ks = await api.get("/kyc/status");
        if ((this._kybSessionGen || 0) !== sessionGen) return null;
        kycVerified = !!(ks && ks.verified);
        ksPendingLink = !!(ks && ks.pending_link);
        ksLastLinkStatus = String((ks && (ks.last_link_status || ks.lastLinkStatus)) || "").toLowerCase();
      } catch (e) { /* identity poll is best-effort on hydrate */ }
      if ((this._kybSessionGen || 0) !== sessionGen) return null;
      /* Baseline merge keeps mid-flight edits; unchanged businesses/me seed still
         yields to server because seed === baseline. */
      const peopleChanged = JSON.stringify(this.state.kybPeople || []) !== JSON.stringify(baselinePeople);
      const nextPeople = peopleChanged
        ? (this.state.kybPeople || [])
        : (hydrated.people.length ? hydrated.people : (this.state.kybPeople || baselinePeople));
      const nextKyb = kybMergePreferLocal(hydrated.kyb, this.state.kyb, baselineKyb);
      const structureLocked = kybVaultHasStructure(customer) || !!this.state.kybStructureLocked;
      const savedLabel = vaultRich
        ? "All changes saved"
        : "Vault empty on server - start filling or re-link package";
      const findingsPack = kybFindingsFromStatus(st);
      const patch = {
        kyb: nextKyb,
        acct,
        kybRegistryPending: registryPending,
        kybDocs: kybDocsFromServer(
          customer,
          nextKyb.type,
          nextPeople,
          this.state.kybDocs,
          cacheEmail
        ),
        liveApproved: approved || this.state.liveApproved,
        kybHydrated: true,
        kybStructureLocked: structureLocked,
        kybSaved: savedLabel,
        kybPeople: nextPeople,
        kybRejectFindings: (acct === "rejected" || acct === "moreinfo") ? findingsPack.items : [],
        kybRejectSummary: (acct === "rejected" || acct === "moreinfo") ? findingsPack.summary : "",
      };
      if (kycVerified) patch.kybId = "done";
      else if (ksPendingLink) patch.kybId = this.state.kybId === "done" ? "done" : "sent";
      else if (ksLastLinkStatus === "failed") patch.kybId = "failed";
      else if (this.state.kybId === "sent" || this.state.kybId === "running") patch.kybId = "failed";
      this.setState(patch);
      painted = true;
      if (vaultRich) this.xToast("Saved verification loaded");
      else this.xToast("Verification vault has no saved business package yet.");
      if (registryPending && !this._kybRegistryPollRunning) {
        this._kybRegistryPollRunning = true;
        this.xKybPollRegistry()
          .catch((e) => {
            this.setState({ kybRegistryPending: false, kybSaved: "" });
            this.xToast("Registry status check failed: " + ((e && e.message) || ""));
          })
          .finally(() => { this._kybRegistryPollRunning = false; });
      }
      return st;
    } catch (e) {
      if ((this._kybSessionGen || 0) !== sessionGen) return null;
      const msg = String((e && e.message) || "");
      const authish = /not authenticated|session expired|no refresh token|could not validate|invalid or expired token/i.test(msg);
      /* Cache only seeds an unhydrated wizard — never replace a newer draft. */
      const cached = (!alreadyHydrated) ? kybReadVaultCache(cacheEmail) : null;
      if (cached && kybVaultIsRich(cached)) {
        const hydrated = kybHydrateFromCustomer(cached, baselineKyb);
        const people = hydrated.people.length ? hydrated.people : (this.state.kybPeople || []);
        this.setState({
          kyb: kybMergePreferLocal(hydrated.kyb, this.state.kyb, baselineKyb),
          kybPeople: people,
          kybDocs: kybDocsFromServer(
            cached,
            hydrated.kyb.type,
            people,
            this.state.kybDocs,
            cacheEmail
          ),
          kybHydrated: true,
          kybStructureLocked: true,
          kybSaved: "Showing cached package (status GET failed)",
        });
        painted = true;
        this.xToast("Could not refresh verification (" + msg + "). Showing last loaded package.");
        return null;
      }
      this.setState({ kybHydrated: true, kybSaved: "Could not load saved verification" });
      painted = true;
      this.xToast(
        authish
          ? "Session expired — sign in again to load verification."
          : ("Could not load KYB status: " + msg)
      );
      return null;
    } finally {
      /* Session-gen early returns must not leave the chrome stuck on Loading. */
      if (!painted && (this._kybSessionGen || 0) === sessionGen) {
        this.setState({ kybHydrated: true, kybSaved: "Could not load saved verification" });
      }
    }
    })();
    this._kybRefreshInflight = { gen: sessionGen, promise: promise };
    promise.finally(() => {
      if (this._kybRefreshInflight && this._kybRefreshInflight.promise === promise) {
        this._kybRefreshInflight = null;
      }
    });
    return promise;
  }

  async xKybRegistryLookup() {
    const s = this.state;
    if (!s.apiConnected) { this.xToast("Sign in to look up the business registry."); return; }
    const kd = s.kyb || KYB_BLANK;
    const iso = kybCountryIso(kd.country);
    if (!KYB_REGISTRY_ISO.has(iso)) {
      this.xToast("Registry assist is available for Kenya, Nigeria, and South Africa.");
      return;
    }
    const reg = (kd.regNo || "").trim();
    if (!reg) { this.xToast("Enter a registration number first."); return; }
    this.setState({ kybRegistryPending: true, kybSaved: "Looking up registry…" });
    try {
      await this.xKybEnsureSession(iso);
      const res = await api.kybRegistryLookup(reg, {
        businessType: kybTypeToBusinessType(kd.type),
        postalCode: (kd.postalCode || "").trim() || (iso === "KE" ? "00000" : undefined),
        postalAddress: (kd.postalAddress || "").trim() || (iso === "KE" ? "0000" : undefined),
      });
      if (res && res.pending) {
        this.xToast("Registry lookup started — waiting for results…");
        if (!this._kybRegistryPollRunning) {
          this._kybRegistryPollRunning = true;
          await this.xKybPollRegistry()
            .catch((e) => {
              this.setState({ kybRegistryPending: false, kybSaved: "" });
              this.xToast("Registry status check failed: " + ((e && e.message) || ""));
            })
            .finally(() => { this._kybRegistryPollRunning = false; });
        }
        return;
      }
      const customer = (res && res.customer) || {};
      const hydrated = kybHydrateFromCustomer(customer, this.state.kyb || KYB_BLANK);
      this.setState({
        kyb: hydrated.kyb,
        kybPeople: hydrated.people.length ? hydrated.people : this.state.kybPeople,
        kybRegistryPending: false,
        kybSaved: "Registry prefill applied",
      });
      this.xToast(hydrated.kyb.legalName ? ("Prefill ready: " + hydrated.kyb.legalName) : "Registry prefill applied.");
    } catch (e) {
      this.setState({ kybRegistryPending: false, kybSaved: "Registry lookup failed" });
      const code = e && e.body && e.body.data && e.body.data.code;
      if (code === "registry_not_enabled") {
        this.xToast("Registry assist is not enabled for this country — upload documents instead.");
      } else {
        this.xToast("Registry lookup failed: " + (e.message || ""));
      }
    }
  }

  xBal(s) { const d = s.xDebit || {}; const tu = {}; (s.topups || []).forEach(t => { tu[t.cur] = (tu[t.cur] || 0) + t.amt; });
    /* Real per-currency balances come from the partner-account rail, which is not
       wired yet. Signed in against a real backend we report zero rather than the
       design's sample balances — a fake balance reads as spendable money. */
    /* sessionBooting: same as connected — never flash Acme sample balances. */
    const live = !!(s.apiConnected || s.sessionBooting);
    const seedKes = live ? 0 : Math.round(4812300 * HOME.f); const seedUsdc = live ? 0 : 68496.73;
    return { TU: tu, KES: (tu[HOME.cur] || 0) + seedKes - (d[HOME.cur] || 0), USDC: seedUsdc + (tu.USDC || 0) - (d.USDC || 0) }; }

  xLimits(s, all) { const sb = !!s.demoSandbox; const per = sb ? HOME.thr : HOME.per; const day = sb ? HOME.thr * 5 : HOME.day; const used = (all || []).filter(p => p.date === "Nov 7" && ["Failed", "Refunded"].indexOf(p.status) < 0 && (typeof p.party === "number" || p.party === "own")).reduce((t, p) => t + p.send / XUSD[XCOR[p.corr].from] * XUSD[HOME.cur], 0); return { per, day, used, tier: sb ? "Sandbox limits" : "Tier 2 · placeholder, editable in Settings" }; }




  xSales(s) {
    const acct = s.acct || "live"; const sbx = !!s.demoSandbox; const zero = !!s.xEmpty || (!(acct === "live" || acct === "paused") && !sbx); const mult = sbx ? 0.1 : 1;
    if (zero) return [];
    if (s.apiConnected || s.sessionBooting) return (s.salesNew || []);
    const LNK = id => "lnk_" + id;
    const base = CATPAY.map((x, i) => ({ id: x.id, prod: CAT[x.pi].id, pname: CAT[x.pi].name, cur: x.cur, amt: x.amt * mult, day: x.day, date: x.date, m: x.m, st: (s.salesOv || {})[x.id] || x.st, cust: x.cust, src: i % 10 === 4 ? "INV-" + (1031 + Math.floor(i / 10)) : LNK(CAT[x.pi].id), method: ["M-Pesa", "Card", "M-Pesa", "USDC", "Bank transfer"][i % 5] }));
    const custom = [["Walk-in counter", 2500], ["Walk-in counter", 7800], ["Deposit link", 50000], ["Walk-in counter", 1200], ["Deposit link", 25000], ["Walk-in counter", 4400], ["Deposit link", 80000], ["Walk-in counter", 3100]].map(([src, a], i) => { const day = 38 - i * 4; return { id: "cp_" + (9100 - i), prod: null, pname: "Custom amount", cur: HOME.cur, amt: Math.round(a * HOME.f) * mult, day, date: day > 31 ? "Nov " + (day - 31) : "Oct " + day, m: day > 31 ? 5 : 4, st: (s.salesOv || {})["cp_" + (9100 - i)] || "Paid", cust: ["Walk-in", "Kibera Agent Network", "Guest payer"][i % 3], src: src === "Walk-in counter" ? "lnk_walkin" : "lnk_deposit", method: i % 2 ? "Card" : "M-Pesa" }; });
    return (s.salesNew || []).concat(base, custom);
  }






  ctVals(r) {
    const s = this.state, out = {}, V = s.view;
    const toast = m => this.xToast(m); const set = o => this.setState(o);
    const go = (view, extra) => () => this.setState(Object.assign({ view }, extra || {}));
    out.navBensClick = go("bens"); const on = ["bens", "bendetail"].indexOf(V) >= 0; out.navBensStyle = this.navBtn(on, false, false); out.navBensCurrent = on ? "page" : "false"; out.navBensBadge = ""; out.navBensBadgeStyle = "display: none";
    out.isCT = V === "contacts" && !s.ctSel; out.isCTD = V === "contacts" && !!s.ctSel;
    if (V !== "contacts" && !s.ctAdd && !s.ctNew) return out;
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const pill = (bg, fg) => "display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + bg + "; color: " + fg;
    const E = !!s.xEmpty;
    const bens = r.__bens || []; const all = r.__all || []; const sales = this.xSales(s);
    const kH = (n, c) => n / (XUSD[c] || 1) * XUSD[HOME.cur];
    const fmt = n => HOME.cur + " " + Math.round(n).toLocaleString("en-US");
    const hues = ["#4339ca", "#0f766e", "#b45309", "#be123c", "#7c3aed", "#0369a1", "#15803d"];
    const ava = n => { let x = 0; for (const ch of n) x = (x * 31 + ch.charCodeAt(0)) % 997; return "width: 36px; height: 36px; flex-shrink: 0; border-radius: 12px; display: grid; place-items: center; color: #fff; font-size: 12.5px; font-weight: 600; background: " + hues[x % hues.length]; };
    const ini = n => n.split(/\s+/).filter(w => /[A-Za-z]/.test(w[0] || "")).slice(0, 2).map(w => w[0]).join("").toUpperCase();
    const flag = c => c === "usdc" ? "display: inline-block; width: 16px; height: 12px; border-radius: 2px; background: #2775ca" : "display: inline-block; flex-shrink: 0; width: 16px; height: 12px; border-radius: 2px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat var(--surface); background-image: url(" + EP_FLAG_URL(c) + ")";
    const INVS = [["INV-1040", "Westlands Logistics", "KES", 57000, "Sent", "Nov 20"], ["INV-1041", "Kano Textile House", "NGN", 220000, "Viewed", "Nov 15"], ["INV-1042", "Ruaka Hardware", "KES", 64000, "Overdue", "Nov 1"]].concat((s.invNew || []).map(i => [i.id, i.client, i.cur, i.lines.reduce((t, l) => t + Number(l[1]), 0), i.st, i.due])).map(([id, client, cur, amt, st, due]) => ({ id, client, cur, amt, st: (s.invSt || {})[id] || st, due })).filter(i => ["Sent", "Viewed", "Overdue"].indexOf(i.st) >= 0);
    const M = {};
    const add = (name, o) => { const k = name.trim().toLowerCase(); M[k] = Object.assign(M[k] || { name, pay: false, payIn: false, bi: null, cc: HOME.cc, country: HOME.country, email: "", phone: "" }, o); return M[k]; };
    if (!E) {
      bens.forEach((b, i) => add(b.name, { pay: true, bi: i, cc: b.cc, country: b.countryName, status: b.status, rail: b.rail, acct: b.acct, cur: b.cur }));
      if (!s.apiConnected) {
        XREM.forEach(x => add(x.name, { payIn: true, cc: x.cc, country: x.countryName, curIn: x.cur, since: x.created }));
        sales.forEach(x => { if (x.cust && x.cust !== "Walk-in" && x.cust !== "Guest payer" && x.cust !== "Test payer") add(x.cust, { payIn: true }); });
        INVS.forEach(i => add(i.client, { payIn: true }));
      }
    }
    (s.realClients || []).forEach(c => add(c.name, { payIn: true, cc: c.cc, country: c.country, email: c.email, phone: c.phone }));
    (s.clientsNew || []).forEach(c => add(c.name, { payIn: true, cc: c.cc, country: c.country, email: c.email, phone: c.phone, isNew: true }));
    const list = Object.keys(M).map(k => { const c = M[k];
      const paid = c.bi != null ? all.filter(p => p.party === c.bi && p.status === "Settled") : [];
      const outT = paid.reduce((t, p) => t + kH(p.send, XCOR[p.corr].from), 0);
      const rem = XREM.find(x => x.name === c.name);
      const sIn = sales.filter(x => x.cust === c.name && x.st === "Paid");
      const inT = sIn.reduce((t, x) => t + kH(x.amt, x.cur), 0) + (rem ? kH(rem.total, rem.cur) * (s.demoSandbox ? 0.1 : 1) : 0);
      const owes = INVS.filter(i => i.client === c.name); const owT = owes.reduce((t, i) => t + kH(i.amt, i.cur), 0); const overdue = owes.some(i => i.st === "Overdue");
      const last = paid[0] ? paid[0].date : (sIn[0] ? sIn[0].date : rem ? rem.last : "");
      return Object.assign(c, { outT, inT, owT, overdue, owes, last, paidN: paid.length, inN: sIn.length + (rem ? rem.pays : 0), both: c.pay && c.payIn }); });
    const nPay = list.filter(c => c.pay).length, nIn = list.filter(c => c.payIn).length, nBoth = list.filter(c => c.both).length;
    const owAll = list.reduce((t, c) => t + c.owT, 0), ovN = list.filter(c => c.overdue).length;
    const tab = s.ctTab || "all";
    out.ctTiles = [["pay", "You pay", String(nPay), fmt(list.reduce((t, c) => t + c.outT, 0)) + " paid out"], ["in", "Pay you", String(nIn), fmt(list.reduce((t, c) => t + c.inT, 0)) + " received"], ["owes", "Owe you", fmt(owAll), ovN + " overdue"]].map(([k, l, v, n]) => ({ label: l, value: v, note: n, onClick: () => set({ ctTab: tab === k ? "all" : k }), style: "flex: 1 1 180px; min-width: 0; display: flex; flex-direction: column; gap: 4px; align-items: flex-start; padding: 16px 18px; border-radius: 16px; cursor: pointer; text-align: left; color: var(--ink); border: 1px solid " + (tab === k ? INDIGO : "var(--border)") + "; background: " + (tab === k ? TINT : "var(--panel)"), dot: "width: 8px; height: 8px; border-radius: 999px; background: " + (k === "pay" ? "var(--indigo)" : k === "in" ? "var(--ok-text)" : "var(--warn-text)") }));
    out.ctTabs = [["all", "All", list.length], ["pay", "You pay", nPay], ["in", "Pay you", nIn], ["both", "Both", nBoth], ["owes", "Owe you", list.filter(c => c.owT > 0).length]].map(([k, l, n]) => ({ label: l + " · " + n, onClick: () => set({ ctTab: k }), style: "padding: 7px 12px; border: 0; border-radius: 8px; cursor: pointer; white-space: nowrap; font-size: 12.5px; font-weight: 600; background: " + (tab === k ? "var(--panel-solid)" : "transparent") + "; color: " + (tab === k ? "var(--ink)" : "var(--muted)") + (tab === k ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "") }));
    out.ctQ = s.ctQ || ""; out.setCtQ = e => set({ ctQ: e.target.value });
    const q = (s.ctQ || "").toLowerCase();
    const vis = list.filter(c => (tab === "all" || (tab === "pay" && c.pay) || (tab === "in" && c.payIn) || (tab === "both" && c.both) || (tab === "owes" && c.owT > 0)) && (!q || (c.name + " " + c.country).toLowerCase().includes(q))).sort((a, b) => (b.overdue ? 1 : 0) - (a.overdue ? 1 : 0) || b.owT - a.owT || (b.outT + b.inT) - (a.outT + a.inT));
    out.ctRows = vis.map(c => ({ name: c.name, ini: ini(c.name), ava: ava(c.name), flag: flag(c.cc), country: c.country, roleOut: c.pay, roleIn: c.payIn, pend: c.status === "Pending",
      fig: c.owT > 0 ? fmt(c.owT) : c.pay ? fmt(c.outT) : fmt(c.inT), figNote: c.owT > 0 ? (c.overdue ? "Overdue" : "Owes you") : c.pay ? "You paid" : "Paid you", figStyle: MONO + "font-size: 13px; font-weight: 600; white-space: nowrap; color: " + (c.overdue ? "var(--bad-text)" : c.owT > 0 ? "var(--warn-text)" : "var(--ink)"),
      last: c.last ? "Last " + c.last : "No activity yet", onClick: () => set({ ctSel: c.name }) }));
    out.ctHas = vis.length > 0; out.ctEmpty = !out.ctHas; out.ctEmptyNote = list.length ? "No contact matches this view." : "Add the people you pay and the people who pay you. One list for both.";
    out.ctFooter = vis.length + " of " + list.length + " contacts";
    out.ctGuests = E ? 0 : sales.filter(x => x.cust === "Guest payer" || x.cust === "Walk-in").length; out.ctGuestShow = out.ctGuests > 0;
    out.ctGuestNote = out.ctGuests + " payments came from people without a contact. Save a payer as a contact from any receipt.";
    out.ctAddOpen = !!s.ctAdd; out.ctAddToggle = () => set({ ctAdd: !s.ctAdd });
    out.ctAddPay = () => { this.setState({ ctAdd: false }); (r.rcOpenAct || (() => {}))(); };
    out.ctAddIn = () => this.setState({ ctAdd: false, ctNew: { name: "", email: "", phone: "", cc: HOME.cc } });
    const CN = s.ctNew; out.ctNewOpen = !!CN;
    if (CN) { out.ctn = CN; out.ctnSet = e => this.setState(st => ({ ctNew: Object.assign({}, st.ctNew, { [e.target.dataset.k]: e.target.value }) })); out.ctnClose = () => set({ ctNew: null });
      const CS = [["ke", "Kenya"], ["ng", "Nigeria"], ["tz", "Tanzania"], ["ug", "Uganda"], ["gh", "Ghana"], ["gb", "United Kingdom"], ["us", "United States"]];
      out.ctnCountries = CS.map(([cc, n]) => ({ label: n, onClick: () => this.setState(st => ({ ctNew: Object.assign({}, st.ctNew, { cc }) })), style: "white-space: nowrap; padding: 6px 11px; border-radius: 999px; cursor: pointer; font-size: 12.5px; font-weight: 600; border: 1px solid " + (CN.cc === cc ? INDIGO : "var(--border-strong)") + "; background: " + (CN.cc === cc ? TINT : "var(--panel)") + "; color: " + (CN.cc === cc ? "var(--indigo-text)" : "var(--ink)") }));
      const ok = CN.name.trim().length >= 2 && (CN.email || CN.phone);
      out.ctnStyle = "padding: 11px 16px; border-radius: 9px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13.5px; font-weight: 600; flex: 1; " + (ok ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed");
      out.ctnSave = () => { if (!ok) { toast("Add a name and an email or phone"); return; } const c0 = CS.find(x => x[0] === CN.cc) || CS[0];
        if (s.apiConnected) {
          api.createContact({ display_name: CN.name.trim(), role: "pays_you", email: CN.email || null, phone: CN.phone || null, country: (c0[0] || "ke").toUpperCase() })
            .then(() => { this.setState({ ctNew: null, ctSel: CN.name.trim(), view: "contacts" }); this.epLoadData(); toast(CN.name + " added. Send them an invoice or a payment link."); })
            .catch(e => toast("Could not add client: " + (e.message || "")));
          return;
        }
        this.setState(st => ({ clientsNew: (st.clientsNew || []).concat([{ name: CN.name.trim(), email: CN.email, phone: CN.phone, cc: c0[0], country: c0[1] }]), ctNew: null, ctSel: CN.name.trim(), view: "contacts" })); toast(CN.name + " added. Send them an invoice or a payment link."); };
    }
    const C = list.find(c => c.name === s.ctSel);
    if (C) {
      out.ct = { name: C.name, ini: ini(C.name), ava: ava(C.name).replace("36px; height: 36px", "56px; height: 56px").replace("font-size: 12.5px", "font-size: 18px"), flag: flag(C.cc), country: C.country, roleOut: C.pay, roleIn: C.payIn, email: C.email || (C.payIn ? "accounts@" + C.name.toLowerCase().replace(/[^a-z]/g, "").slice(0, 12) + ".com" : ""), since: C.since || "2026" };
      out.ctBack = () => set({ ctSel: null });
      out.ctMoney = [["You paid them", fmt(C.outT), C.paidN + " payments", C.pay], ["They paid you", fmt(C.inT), C.inN + " payments", C.payIn], ["They owe you", fmt(C.owT), C.overdue ? "Overdue" : C.owes.length + " open invoices", C.payIn]].filter(x => x[3]).map(([l, v, n]) => ({ label: l, value: v, note: n, style: "flex: 1 1 160px; min-width: 0; display: flex; flex-direction: column; gap: 3px; padding: 14px 16px; border-radius: 14px; background: var(--panel); border: 1px solid " + (l === "They owe you" && C.overdue ? "var(--bad-text)" : "var(--border)") }));
      const acts = [];
      if (C.pay) acts.push(["Pay", () => this.xOpenWiz({ ben: C.bi }), true]);
      if (C.payIn) { acts.push(["New invoice", () => { (r.piNew || (() => {}))(); setTimeout(() => this.setState(st => st.ie ? { ie: Object.assign({}, st.ie, { client: C.name, email: out.ct.email }) } : null), 0); }, !C.pay]); acts.push(["Payment link", () => (r.plNew || (() => {}))(), false]); if (C.owT > 0) acts.push(["Send reminder", () => toast("Reminder sent to " + C.name + " for " + fmt(C.owT)), false]); }
      acts.push(["Statement", () => toast(C.name.toLowerCase().replace(/[^a-z]+/g, "-") + "-statement-nov-2026.pdf downloaded"), false]);
      if (!C.pay) acts.push(["Add payout account", () => (r.rcOpenAct || (() => {}))(), false]);
      out.ctActs = acts.map(([label, onClick, primary]) => ({ label, onClick, style: primary ? "padding: 10px 16px; border-radius: 10px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap" : "padding: 9px 14px; border-radius: 10px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap" }));
      out.ctAcctShow = C.pay; out.ctAcct = { rail: C.rail || "", acct: C.acct || "", st: C.status || "", stStyle: C.status === "Verified" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--warn-bg)", "var(--warn-text)") };
      const T = [];
      if (C.bi != null) all.filter(p => p.party === C.bi).slice(0, 8).forEach(p => { const k = xcalc(p.corr, p.send, p.j, p.fee); T.push({ d: p.date, dir: "out", title: "You paid · " + p.id, amt: "− " + xfmt(p.send, k.c.from), note: p.status + " · they received " + xfmt(k.recv, k.c.to), go: go("xdetail", { xpSel: p.id }) }); });
      sales.filter(x => x.cust === C.name).slice(0, 8).forEach(x => T.push({ d: x.date, dir: "in", title: (x.src.indexOf("INV-") === 0 ? "Paid " + x.src : "Paid via link") + " · " + x.pname, amt: "+ " + xfmt(x.amt, x.cur), note: x.st + " · " + x.method, go: () => {} }));
      C.owes.forEach(i => T.push({ d: i.due, dir: "owe", title: i.id + " · " + i.st, amt: xfmt(i.amt, i.cur), note: "Due " + i.due, go: go("pinv") }));
      const dn = d => { const m = /^(Nov|Oct|Sep|Dec) (\d+)/.exec(d || ""); return m ? ({ Sep: 0, Oct: 31, Nov: 62, Dec: 92 })[m[1]] + +m[2] : 0; };
      out.ctTimeline = T.sort((a, b) => dn(b.d) - dn(a.d)).map(t => Object.assign(t, { dot: "width: 30px; height: 30px; flex-shrink: 0; border-radius: 10px; display: grid; place-items: center; font-size: 13px; font-weight: 600; " + (t.dir === "out" ? "background: var(--indigo-tint); color: var(--indigo-text)" : t.dir === "in" ? "background: var(--ok-bg); color: var(--ok-text)" : "background: var(--warn-bg); color: var(--warn-text)"), icon: t.dir === "out" ? "↗" : t.dir === "in" ? "↙" : "◷", amtStyle: MONO + "font-size: 12.5px; font-weight: 600; white-space: nowrap; color: " + (t.dir === "in" ? "var(--ok-text)" : "var(--ink)") }));
      out.ctTlHas = out.ctTimeline.length > 0; out.ctTlEmpty = !out.ctTlHas;
      out.ctNote = (s.ctNotes || {})[C.name] || ""; out.setCtNote = e => set({ ctNotes: Object.assign({}, s.ctNotes, { [C.name]: e.target.value }) });
    }
    if (V === "contacts") { out.viewTitle = C ? C.name : "Contacts"; out.hasHeaderAction = false; }
    return out;
  }

  gpVals(r) {
    const s = this.state, out = {}, V = s.view;
    const toast = m => this.xToast(m);
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const chip = on => "white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 999px; cursor: pointer; font-size: 12.5px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const card = on => "display: flex; flex-direction: column; gap: 3px; align-items: flex-start; flex: 1 1 140px; min-width: 0; padding: 11px 12px; border-radius: 10px; text-align: left; cursor: pointer; color: var(--ink); border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)");
    const acct = s.acct || "live"; const verified = !!s.demoSandbox || acct === "live" || acct === "paused";
    /* KYB gates live money only — sandbox stays open so a merchant can build and
       test the whole integration before verifying. Same policy the backend
       already applies: compliance_service skips limit checks outside live, and
       api_routes only demands kyc_verified for live keys. `verified` still means
       "KYB approved" and is what the Live/Test labels below key off. */
    const canAct = this.xSandboxEnv() || verified;
    const brand = s.brandColor || "#4339ca"; const bname = s.brandName != null ? s.brandName : "Your business"; const mark = (bname || "A").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
    out.gpBrand = { bg: "radial-gradient(120% 70% at 15% 0%, " + brand + "2e, transparent 60%), radial-gradient(90% 70% at 100% 100%, " + brand + "22, transparent 65%), var(--surface-soft)", hero: "background: linear-gradient(160deg, " + brand + ", " + brand + "cc); color: #fff; padding: 16px 18px 22px; display: flex; flex-direction: column; gap: 12px", payBtn: "display: block; text-align: center; padding: 14px; border-radius: 14px; color: #fff; font-size: 14px; font-weight: 600; background: " + brand + "; box-shadow: 0 10px 22px -10px " + brand, tint: brand + "14", tint2: brand + "26", name: bname, mark, markStyle: "width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; color: #fff; font-size: 12px; font-weight: 600; background: " + brand, pay: "display: block; text-align: center; padding: 12px; border-radius: 10px; color: #fff; font-size: 13.5px; font-weight: 600; background: " + brand, accent: brand };
    const cats = (s.xEmpty || s.apiConnected || s.sessionBooting ? [] : CAT).concat(s.catNew || []).filter(p => ((s.catSt || {})[p.id] || p.st) === "Active");
    /* Link / invoice corridors: partner catalog when live; never USD/EUR until Nuvion. */
    const curs = (s.apiConnected
      ? linkCurrencyOptions(s.realPartnerCatalog, HOME.cur, MARKETS)
      : [HOME.cur, "NGN", "TZS", "KES", "UGX", "GHS", "RWF"].filter((c, i, a) => a.indexOf(c) === i));
    const conv = (v, from, to) => v / (XUSD[from] || 1) * (XUSD[to] || 1);
    const methods = [[HOME.mobile, "Push prompt to their phone"], ["Card", "Visa, Mastercard · 3-D Secure"], ["Bank transfer", "Pay with a reference"], ["USDC", "Stellar or Base"]];
    let seed = 11; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const qr = Array.from({ length: 289 }, (_, i) => { const x = i % 17, y = Math.floor(i / 17); const fin = (a, b) => x >= a && x < a + 5 && y >= b && y < b + 5 && (x === a || x === a + 4 || y === b || y === b + 4 || (x === a + 2 && y === b + 2)); const inF = (a, b) => x >= a && x < a + 5 && y >= b && y < b + 5; const on = fin(0, 0) || fin(12, 0) || fin(0, 12) || (!inF(0, 0) && !inF(12, 0) && !inF(0, 12) && rnd() > 0.52); return { style: "display: block; aspect-ratio: 1; background: " + (on ? "#1f2226" : "transparent") }; });
    out.gpQr2 = qr;
    /* ---------- payment link editor ---------- */
    const LE = s.le;
    out.plNew = () => {
      if (!canAct) { toast("Verification required"); return; }
      if (s.apiConnected && !s.realWalletCount) {
        toast("Set a settlement wallet address and network in Wallets before creating payment links");
        return;
      }
      const cur = HOME.cur;
      const cc = resolveCountryIso(cur, s.realPartnerCatalog, MARKETS);
      const settleNetRaw = String((s.realSettlement && s.realSettlement.network) || (s.realStablecoinWallet && s.realStablecoinWallet.network) || "base").toLowerCase();
      const settleNet = (settleNetRaw === "polygon" || settleNetRaw === "matic" || settleNetRaw === "base") ? (settleNetRaw === "matic" ? "polygon" : settleNetRaw) : "base";
      const openLe = (partnerMethods) => this.setState({
        view: "checkout",
        le: {
          stage: "edit", kind: "custom", prod: (cats[0] || {}).id, title: "", desc: "", amt: "", open: false,
          cur, payerCur: [cur], reuse: "Reusable", exp: "No expiry", collect: ["Name"],
          lock: "30 seconds", pcur: cur, pm: 0, partnerMethods: partnerMethods || [], country: cc,
          settleNetwork: settleNet,
        },
      });
      if (s.apiConnected && cc) {
        api.partnerPaymentMethods({ country: cc, currency: cur, orderType: "OnRamp" })
          .then((d) => {
            const rows = activeMethodRows(d, "OnRamp");
            const types = rows.map((r) => r.type).filter(Boolean);
            this.setState({ realPartnerMethodsOnRamp: d || null });
            openLe(types.length ? types : ["mobile_money"]);
          })
          .catch(() => openLe(["mobile_money"]));
        return;
      }
      openLe(["mobile_money"]);
    };
    out.leOpen = !!LE;
    if (LE) {
      const set2 = o2 => this.setState(st => ({ le: Object.assign({}, st.le, o2) }));
      const M = LE.methods || [0, 2, 3];
      out.leDev = LE.dev || "phone"; out.leIsPhone = out.leDev === "phone"; out.leIsDesk = out.leDev === "desk";
      out.leDevs = [["phone", "M7 2.5h10v19H7z"], ["desk", "M3 4.5h18v12H3zM9 20.5h6M12 16.5v4"]].map(([k, d]) => ({ path: d, onClick: () => set2({ dev: k }), style: "width: 38px; height: 34px; border-radius: 9px; border: 0; cursor: pointer; display: grid; place-items: center; color: var(--ink); background: " + (out.leDev === k ? "var(--surface)" : "transparent") }));
      out.leDdOpen = !!LE.dd; out.leDdToggle = () => set2({ dd: !LE.dd });
      const Pp = cats.find(p => p.id === LE.prod);
      out.leDdLabel = LE.kind === "product" && Pp ? Pp.name : LE.kind === "custom" && LE.picked ? "Custom price" : "Pick a product or set a price"; out.leDdMuted = !(LE.picked || LE.kind === "product");
      out.leDdItems = [{ label: "Set a custom price", note: "Any amount, any title", onClick: () => set2({ kind: "custom", picked: true, dd: false }) }].concat(cats.map(p => ({ label: p.name, note: xfmt(p.prices[0][1], p.prices[0][0]) + (p.prices.length > 1 ? " +" + (p.prices.length - 1) : ""), onClick: () => set2({ kind: "product", prod: p.id, picked: true, dd: false }) })));
      out.leShowCustom = LE.kind === "custom" && !!LE.picked;
      out.leMOpen = !!LE.mOpen; out.leMToggle = () => set2({ mOpen: !LE.mOpen });
      out.leMSummary = (s.apiConnected && Array.isArray(LE.partnerMethods))
        ? (LE.partnerMethods.length ? LE.partnerMethods.map(methodLabel).join(", ") : "None")
        : (M.length ? M.map(i => methods[i][0]).join(", ") : "None");
      { const tk = on => "width: 18px; height: 18px; flex-shrink: 0; border-radius: 5px; display: grid; place-items: center; color: #fff; font-size: 12px; font-weight: 600; " + (on ? "background: var(--indigo)" : "border: 1.5px solid var(--border-strong); background: var(--panel)");
        const tg = t => "display: inline-flex; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; background: " + (t === "Live" ? "var(--ok-bg)" : "var(--surface)") + "; color: " + (t === "Live" ? "var(--ok-text)" : "var(--muted)");
        const it = (i, sub, tag) => { const on = M.indexOf(i) >= 0; return { label: methods[i][0], sub, tag, tagStyle: tg(tag), tick: tk(on), mark: on ? "✓" : "", onClick: () => set2({ methods: on ? M.filter(x => x !== i) : M.concat([i]).sort() }) }; };
        const partnerGroups = linkMethodGroups(s.realPartnerMethodsOnRamp, HOME.country);
        if (s.apiConnected && partnerGroups.length) {
          const selected = LE.partnerMethods || [];
          out.leMGroups = partnerGroups.concat([{
            head: "Crypto",
            key: "stablecoin",
            items: [{ type: "stable_usdc", label: "USDC", sub: "Stablecoin on allowlisted chains", tag: "Live", networks: [] }],
          }]).map((g) => ({
            head: g.head,
            items: g.items.map((item) => {
              const on = selected.indexOf(item.type) >= 0;
              return {
                label: item.label,
                sub: item.sub,
                tag: item.tag,
                tagStyle: tg(item.tag),
                tick: tk(on),
                mark: on ? "✓" : "",
                onClick: () => {
                  const next = on
                    ? selected.filter((x) => x !== item.type)
                    : selected.concat([item.type]);
                  set2({ partnerMethods: next });
                  const pick = next[next.length - 1] || item.type;
                  if (pick && pick !== "stable_usdc") {
                    const cc = LE.country || resolveCountryIso(LE.cur || HOME.cur, s.realPartnerCatalog, MARKETS);
                    this.epLoadPartnerRequirements(cc, LE.cur || HOME.cur, "OnRamp", pick);
                  }
                },
              };
            }),
          }));
          out.lePartnerReqs = s.realPartnerReqs;
          out.lePartnerReqsNote = s.realPartnerReqs
            ? "Requirements loaded for " + (LE.country || "") + " · " + ((LE.partnerMethods || [])[0] || "rail")
            : "";
        } else {
          out.leMGroups = [["Mobile money", [it(0, HOME.country + " · prompt on the payer's phone", HOME.cur === "KES" ? "Live" : "Pilot")]], ["Bank transfer", [it(2, "Local bank, pay with a reference", "Pilot")]], ["Cards", [it(1, "Visa and Mastercard", "Roadmap")]], ["Crypto", [it(3, "USDC and USDT", "Live")]]].map(([head, items]) => ({ head, items }));
        }
      }
      { const cm = LE.curMode || "auto"; const chipS = on => "padding: 8px 13px; border-radius: 999px; font-size: 12.5px; font-weight: 600; cursor: pointer; border: 1.5px solid " + (on ? "var(--indigo)" : "var(--border)") + "; background: " + (on ? "color-mix(in srgb, var(--indigo) 10%, var(--panel-solid))" : "var(--panel-solid)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
        out.leCurModes = [["auto", "Payer's country"], ["fixed", "Link currency only"], ["pick", "Payer picks"]].map(([k, l]) => ({ label: l, style: chipS(cm === k), onClick: () => set2({ curMode: k, payerCur: k === "auto" ? curs : k === "fixed" ? [LE.cur] : LE.payerCur }) }));
        out.leMTiles = out.leMGroups.reduce((acc, g) => acc.concat(g.items), []).map(m => Object.assign({}, m, { tile: "display: flex; flex-direction: column; align-items: flex-start; gap: 7px; padding: 13px; border-radius: 14px; cursor: pointer; box-sizing: border-box; min-width: 0; border: 1.5px solid " + (m.mark ? "var(--indigo)" : "var(--border)") + "; background: " + (m.mark ? "color-mix(in srgb, var(--indigo) 8%, var(--panel-solid))" : "var(--panel-solid)") + "; color: var(--ink)" })); }
      out.leEditing = !!LE.editing; out.leCreating = !LE.editing;
      out.leTitle = LE.editing ? "Edit payment link" : "New payment link";
      out.leIntro = LE.editing ? "Changes apply to new payments. Payments already made are not affected." : "One link, paid in the payer's currency, settled in yours.";
      out.leSaveLabel = LE.editing ? "Save changes" : "Create payment link";
      if (LE.editing) { const id0 = LE.editing; out.leSave = () => {
        if (s.apiConnected) {
          const amtRaw = String(LE.amt || "").trim();
          if (/^-/.test(amtRaw.replace(/[\s,]/g, ""))) { toast("Amount must be positive"); return; }
          const amtEntered = amtRaw.length > 0;
          const amtN = Number(amtRaw.replace(/[^0-9.]/g, ""));
          /* Open-amount links hydrate with an empty amount; allow title/redirect
             edits without forcing a fixed price. Reject only when the merchant
             typed a non-positive amount. */
          if (amtEntered && !(amtN > 0) && !LE.open) { toast("Add a fixed amount"); return; }
          const settleNetwork = String(LE.settleNetwork || "base").toLowerCase();
          const payload = {
            title: (LE.title || "").trim() || undefined,
            amount: amtN > 0 ? amtN : undefined,
            currency: LE.cur || undefined,
            kind: LE.reuse === "Reusable" ? "reusable" : "one_time",
            success_url: (LE.redirect || "").trim() || "",
            settle_network: settleNetwork === "polygon" ? "polygon" : "base",
          };
          api.updatePaymentLink(id0, payload)
            .then(() => { this.setState({ le: null }); this.epLoadData(); toast("Link updated. New payments use the changes."); })
            .catch(e => toast("Could not update link: " + (e.message || "")));
          return;
        }
        this.setState(st => ({ le: null, linksNew: (st.linksNew || []).map(l => l.id === id0 ? Object.assign({}, l, { name: LE.title || l.name }) : l), linkEdits: Object.assign({}, st.linkEdits, { [id0]: { name: LE.title } }) })); toast("Link updated. New payments use the changes.");
      }; }
      if (s.apiConnected && Array.isArray(LE.partnerMethods)) {
        const selected = LE.partnerMethods || [];
        const rows = activeMethodRows(s.realPartnerMethodsOnRamp, "OnRamp");
        const avail = [];
        rows.forEach((r) => {
          const t = r && r.type;
          if (t && avail.indexOf(t) < 0) avail.push(t);
        });
        selected.forEach((t) => { if (t && t !== "stable_usdc" && avail.indexOf(t) < 0) avail.push(t); });
        if (!avail.length) avail.push("mobile_money");
        out.leMChips = avail.map((t) => {
          const on = selected.indexOf(t) >= 0;
          let label = methodLabel(t);
          if (String(t).toLowerCase() === "mobile_money") {
            label = ((MARKETS[LE.cur] || {}).wallet) || HOME.mobile || label;
          }
          return {
            label,
            style: chip(on),
            onClick: () => {
              const next = on ? selected.filter((x) => x !== t) : selected.concat([t]);
              set2({ partnerMethods: next });
              if (!on) {
                const cc = LE.country || resolveCountryIso(LE.cur || HOME.cur, s.realPartnerCatalog, MARKETS);
                this.epLoadPartnerRequirements(cc, LE.cur || HOME.cur, "OnRamp", t);
              }
            },
          };
        });
      } else {
        /* Demo path: skip Card until card rails ship. */
        out.leMChips = [0, 2].map((i) => ({ label: methods[i][0], style: chip(M.indexOf(i) >= 0), onClick: () => set2({ methods: M.indexOf(i) >= 0 ? M.filter(x => x !== i) : M.concat([i]).sort() }) }));
      }
      out.leCurOptions = curs.map((c) => {
        const m = MARKETS[c];
        return { value: c, label: m && m.country ? (c + " · " + m.country) : c };
      });
      const tick = on => "width: 18px; height: 18px; flex-shrink: 0; border-radius: 5px; display: grid; place-items: center; color: #fff; font-size: 12px; font-weight: 600; " + (on ? "background: var(--indigo); border: 0" : "border: 1.5px solid var(--border-strong); background: var(--panel)");
      out.leChecks = [["Name", "Name"]].map(([k, l]) => ({ label: l, tick: tick(true), mark: "✓", onClick: () => {} }));
      out.leFeeTick = tick(!!LE.fee); out.leFeeMark = LE.fee ? "✓" : ""; out.leFeeToggle = () => set2({ fee: !LE.fee });
      out.leCurMode = LE.curMode || "auto"; out.setLeCurMode = e => set2({ curMode: e.target.value, payerCur: e.target.value === "auto" ? curs : e.target.value === "fixed" ? [LE.cur] : LE.payerCur });
      out.leRedirOpen = !!LE.redirOpen; out.leRedirToggle = () => set2({ redirOpen: !LE.redirOpen }); out.leRedirSummary = LE.redirect ? LE.redirect : "none";
      out.leAdvOpen = !!LE.adv; out.leAdvToggle = () => set2({ adv: !LE.adv }); out.leAdvSummary = (LE.redirect ? "Redirect" : "Receipt") + " · " + LE.reuse + " · " + LE.exp;
      out.leChecks3 = [];
      out.leGoBrand = () => this.setState({ le: null, view: "settings", settingsTab: "branding" });
      out.leFeeShow = !!LE.fee;
    }
    if (LE) {
      const set = o => this.setState(st => ({ le: Object.assign({}, st.le, o) }));
      /* The overlay's back control is labelled "← Payment links", and a freshly
         created link belongs in that list, so closing lands there rather than
         leaving the console on checkout. */
      out.leClose = () => this.setState({ le: null, view: "plinks" });
      out.leEdit = LE.stage === "edit"; out.leShare = LE.stage === "share";
      out.le = LE;
      out.leSet = (e) => {
        const k = e.target.dataset.k;
        const val = e.target.value;
        if (k === "cur") {
          const cc = resolveCountryIso(val, s.realPartnerCatalog, MARKETS);
          set({ cur: val, country: cc, partnerMethods: [], pcur: val, payerCur: [val] });
          if (s.apiConnected && cc) {
            this.epRefreshPartnerCorridor(val, "OnRamp", { force: true }).then((d) => {
              const rows = activeMethodRows(d, "OnRamp");
              const types = rows.map((r) => r.type).filter(Boolean);
              if (types.length) this.setState((st) => ({ le: Object.assign({}, st.le, { partnerMethods: types }) }));
            });
          }
          return;
        }
        set({ [k]: val });
      };
      const hasP = cats.length > 0; out.leHasProds = hasP;
      out.leKinds = [["custom", "Custom amount"], ["product", "Catalog product"]].filter(x => x[0] === "custom" || hasP).map(([k, l]) => ({ label: l, style: chip(LE.kind === k), onClick: () => set({ kind: k }) }));
      out.leIsCustom = LE.kind === "custom"; out.leIsProd = LE.kind === "product" && hasP;
      { const seg = on => "flex: 1; padding: 7px 8px; border: 0; border-radius: 8px; font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; " + (on ? "background: var(--panel-solid); color: var(--ink); box-shadow: 0 1px 3px rgba(20,24,28,0.16)" : "background: transparent; color: var(--muted)");
        /* Open amounts are not supported by payment-requests / PayPage yet — hide for live sessions. */
        const openAmt = !s.apiConnected && !!LE.open;
        const mFixed = LE.kind === "custom" && !openAmt, mOpen = LE.kind === "custom" && openAmt, mProd = LE.kind === "product" && hasP;
        const modes = [{ label: "Fixed price", style: seg(mFixed), onClick: () => set({ kind: "custom", picked: true, open: false }) }];
        if (!s.apiConnected) modes.push({ label: "Payer decides", style: seg(mOpen), onClick: () => set({ kind: "custom", picked: true, open: true }) });
        out.leModes = modes;
        out.leModeFixed = mFixed; out.leModeOpen = mOpen; out.leModeProd = false; }
      out.leProds = cats.map(p => ({ label: p.name, note: xfmt(p.prices[0][1], p.prices[0][0]), style: card(LE.prod === p.id), onClick: () => set({ prod: p.id }) }));
      out.leOpenAmt = !s.apiConnected && !!LE.open; out.leOpenToggle = () => { if (s.apiConnected) { toast("Open amounts are not available yet — set a fixed price."); return; } set({ open: !LE.open }); };
      out.leOpenTrack = "position: relative; width: 34px; height: 20px; flex-shrink: 0; border-radius: 999px; background: " + (out.leOpenAmt ? "var(--indigo)" : "var(--border-strong)"); out.leOpenKnob = "position: absolute; top: 2px; left: " + (out.leOpenAmt ? "16px" : "2px") + "; width: 16px; height: 16px; border-radius: 999px; background: #fff";
      out.lePayerCurs = curs.map(c => ({ label: c + (c === "KES" && HOME.cur === "KES" ? "" : c === HOME.cur ? "" : " · Pilot"), style: chip(LE.payerCur.indexOf(c) >= 0), onClick: () => set({ payerCur: LE.payerCur.indexOf(c) >= 0 ? (LE.payerCur.length > 1 ? LE.payerCur.filter(x => x !== c) : LE.payerCur) : LE.payerCur.concat([c]) }) }));
      /* Corridor currency for partner methods (collect OnRamp). */
      out.leCorridorCurs = curs.map(c => ({
        label: c + maturitySuffix(c),
        style: chip((LE.cur || HOME.cur) === c),
        onClick: () => {
          const cc = resolveCountryIso(c, s.realPartnerCatalog, MARKETS);
          set({ cur: c, country: cc, partnerMethods: [], pcur: c, payerCur: [c] });
          this.epRefreshPartnerCorridor(c, "OnRamp", { force: true, toast: true }).then((d) => {
            const rows = activeMethodRows(d, "OnRamp");
            const types = rows.map((r) => r.type).filter(Boolean);
            if (types.length) this.setState(st => ({ le: Object.assign({}, st.le, { partnerMethods: types }) }));
          });
        },
      }));
      out.leReuse = ["Reusable", "Single use"].map(x => ({ label: x, style: chip(LE.reuse === x), onClick: () => set({ reuse: x }) }));
      out.leExp = ["No expiry", "24 hours", "7 days", "30 days"].map(x => ({ label: x, style: chip(LE.exp === x), onClick: () => set({ exp: x }) }));
      out.leLock = ["30 seconds", "5 minutes", "15 minutes"].map(x => ({ label: x, style: chip(LE.lock === x), onClick: () => set({ lock: x }) }));
      /* Lean collect: merchant partner_customer_id covers KYC/order requirements;
         checkout only needs payer name for the receipt / ledger. */
      out.leShowAskFor = false;
      out.leCollectNote = "Name only for your records. Order requirements use this business's customer profile.";
      out.leCollect = ["Name"].map(x => ({ label: x, style: chip(true), onClick: () => {} }));
      out.leCollectMin = out.leCollect;
      out.leCollectMore = [];
      const P = cats.find(p => p.id === LE.prod);
      const baseCur = LE.kind === "product" && P ? P.prices[0][0] : LE.cur; const baseAmt = LE.kind === "product" && P ? P.prices[0][1] : Number(String(LE.amt).replace(/[^0-9.]/g, "")) || 0;
      const pcur = LE.payerCur.indexOf(LE.pcur) >= 0 ? LE.pcur : LE.payerCur[0];
      const pAmt = P && LE.kind === "product" ? ((P.prices.find(x => x[0] === pcur) || [])[1] || conv(baseAmt, baseCur, pcur)) : conv(baseAmt, baseCur, pcur);
      const openAmt = out.leOpenAmt;
      const slugBiz = ((bname || "business").toLowerCase().replace(/[^a-z0-9]/g, "") || "business");
      const slugLink = (() => { const src = LE.kind === "product" && P ? P.name : (LE.title || "link"); const words = src.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean); let out2 = ""; for (const w of words) { if ((out2 ? out2.length + 1 : 0) + w.length > 24) break; out2 = out2 ? out2 + "-" + w : w; } return out2 || words[0] || "link"; })();
      const previewPath = "/" + slugBiz + "/l/" + slugLink;
      const previewHost = (typeof window !== "undefined" && window.location && window.location.host) || "";
      out.lePrev = { title: LE.kind === "product" && P ? P.name : (LE.title || "Payment title"), desc: LE.kind === "product" ? "" : LE.desc, amt: openAmt && LE.kind === "custom" ? "" : baseAmt ? xfmt(pAmt, pcur) : xfmt(0, pcur), isOpen: openAmt && LE.kind === "custom", lock: "Rate locked for " + LE.lock + " at checkout", url: (previewHost || "your-console") + previewPath };
      out.lePrevCurs = LE.payerCur.map(c => ({ label: c, style: "padding: 4px 10px; border-radius: 999px; border: 1px solid " + (c === pcur ? brand : "#d6d9dd") + "; background: " + (c === pcur ? brand : "#fff") + "; color: " + (c === pcur ? "#fff" : "#1f2226") + "; font-size: 12px; font-weight: 600; cursor: pointer", onClick: () => set({ pcur: c }) }));
      out.lePrevCurShow = LE.payerCur.length > 1;
      out.lePrevMethods = methods.map(([n, d], i) => ({ hide: (LE.methods || [0, 2, 3]).indexOf(i) < 0, n, d, badge: "width: 36px; height: 32px; flex-shrink: 0; border-radius: 9px; display: grid; place-items: center; color: #fff; font-size: 8.5px; font-weight: 800; white-space: nowrap; background: " + ["#00a651", "#1a1f71", "#475569", "#2775ca"][i], btx: [({ "M-Pesa": "MPESA", "MTN MoMo": "MOMO", "OPay": "OPAY" })[HOME.mobile] || "MOMO", "VISA", "BANK", "USDC"][i], style: "display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid " + ((LE.pm || 0) === i ? brand : "#e3e5e8") + "; background: #fff; cursor: pointer; text-align: left; color: #1f2226", dot: "width: 14px; height: 14px; border-radius: 999px; flex-shrink: 0; box-sizing: border-box; border: " + ((LE.pm || 0) === i ? "4px solid " + brand : "1.5px solid #c9ccd1"), onClick: () => set({ pm: i }) }));
      out.lePrevMethods = out.lePrevMethods.filter(m => !m.hide);
      out.lePrevFields = [{ label: "Payer name" }];
      out.leFeeAmt = baseAmt ? xfmt(pAmt * 0.015, pcur) : xfmt(0, pcur); out.leTotal = baseAmt ? xfmt(pAmt * (LE.fee ? 1.015 : 1), pcur) : xfmt(0, pcur);
      const mOk = s.apiConnected && Array.isArray(LE.partnerMethods)
        ? LE.partnerMethods.length > 0
        : (LE.methods || [0, 2, 3]).length > 0;
      const priceOk = LE.kind === "product" ? !!P : (openAmt || baseAmt > 0);
      const ok = (LE.kind === "product" ? !!P : !!LE.title && priceOk) && mOk && !(s.apiConnected && !(baseAmt > 0));
      out.leErr = !ok ? (!mOk ? "Pick at least one way to pay" : LE.kind === "product" ? "Pick a product" : !LE.title ? "Name the link. Payers see it." : "Add a fixed amount") : "";
      { const stp = [["Name", !!LE.title || (LE.kind === "product" && !!P)], ["Price", s.apiConnected ? baseAmt > 0 : priceOk], ["Methods", mOk]];
        out.leSteps = stp.map(([l, d]) => ({ label: (d ? "✓ " : "") + l, bar: "flex: 1; height: 4px; border-radius: 999px; background: " + (d ? "var(--indigo)" : "var(--border)"), txt: "font-size: 12px; font-weight: 600; color: " + (d ? "var(--indigo-text)" : "var(--muted)") }));
        const showSees = baseAmt > 0 && !(openAmt && LE.kind === "custom");
        out.lePayerSeesShow = showSees && LE.payerCur.length > 0;
        out.lePayerSees = LE.payerCur.map(c => ({ cur: c, amt: xfmt(conv(baseAmt, baseCur, c), c) }));
        const linkSettleNet = String(LE.settleNetwork || "base").toLowerCase();
        out.leSettleNetwork = linkSettleNet;
        out.leSettleNetOpts = ["base", "polygon"].map((n) => ({
          label: n === "base" ? "Base" : "Polygon",
          style: chip(linkSettleNet === n),
          onClick: () => set2({ settleNetwork: n }),
        }));
        out.leSettleTxt = "USDC lands on " + (linkSettleNet === "polygon" ? "Polygon" : "Base") + " · rate locked for " + LE.lock + " at checkout."; }
      out.leSaveStyle = "padding: 11px 18px; border-radius: 9px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13.5px; font-weight: 600; white-space: nowrap; " + (ok ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed");
      const _edSave = out.leSave; out.leSave = LE.editing ? _edSave : () => { if (!ok) { toast(out.leErr); return; }
        if (s.apiConnected) {
          if (!s.realWalletCount) {
            toast("Set a settlement wallet address and network in Wallets before creating payment links");
            return;
          }
          if (!(baseAmt > 0)) {
            toast("Add a fixed amount");
            return;
          }
          const methodTypes = (LE.partnerMethods || []).filter(Boolean);
          const settleNetwork = String(LE.settleNetwork || "base").toLowerCase();
          api.createPaymentLink({
            title: out.lePrev.title,
            amount: Number(baseAmt),
            currency: baseCur,
            kind: LE.reuse === "Reusable" ? "reusable" : "one_time",
            payment_method_types: methodTypes.length ? methodTypes : undefined,
            country: resolveCountryIso(baseCur, s.realPartnerCatalog, MARKETS) || undefined,
            success_url: (LE.redirect || "").trim() || undefined,
            settle_network: settleNetwork === "polygon" ? "polygon" : "base",
          })
            .then(d => { const path = d && d.public_path; this.epLoadData(); this.setState(st => ({ le: Object.assign({}, st.le, { stage: "share", id: String(d && d.id), realUrl: path ? window.location.origin + path : null }) })); toast("Payment link created"); })
            .catch(e => {
              if (/no collect profile for this account/i.test(e.message || "")) {
                this.setState({ profileSetupRequired: true, profileSetupError: "", profileSetupBusy: false });
                return;
              }
              if (/settlement/i.test(e.message || "")) {
                toast(e.message || "Set settlement in Wallets first");
                return;
              }
              toast("Could not create link: " + (e.message || ""));
            });
          return;
        }
        const id = "lnk_n" + (s.linksNew || []).length; this.setState(st => ({ linksNew: (st.linksNew || []).concat([{ id, name: out.lePrev.title, prod: LE.kind === "product" && P ? P.id : null, amtLabel: openAmt ? "Payer enters amount · " + baseCur : xfmt(baseAmt, baseCur), st: "Active", created: "Nov 2026", expiry: LE.exp === "No expiry" ? "None" : LE.exp, reusable: LE.reuse === "Reusable" }]), le: Object.assign({}, st.le, { stage: "share", id }) })); };
      const origin = (typeof window !== "undefined" && window.location && window.location.origin) || "";
      out.leUrl = (LE && LE.realUrl) ? LE.realUrl : (origin ? origin + previewPath : previewPath);
      const shareMsg = "Pay " + bname + " · " + out.lePrev.title + ": " + out.leUrl;
      const openShare = (href) => { try { window.open(href, "_blank", "noopener,noreferrer"); } catch (e) {} };
      out.leShareBtns = [
        ["Copy link", () => { try { navigator.clipboard.writeText(out.leUrl); } catch (e) {} toast("Link copied"); }],
        ["WhatsApp", () => openShare("https://wa.me/?text=" + encodeURIComponent(shareMsg))],
        ["SMS", () => { try { window.location.href = "sms:?&body=" + encodeURIComponent(shareMsg); } catch (e) { toast("SMS is available on mobile"); } }],
        ["Email", () => { try { window.location.href = "mailto:?subject=" + encodeURIComponent("Payment for " + (out.lePrev.title || "you")) + "&body=" + encodeURIComponent(shareMsg); } catch (e) {} }],
        ["Download QR", () => {
          try {
            const data = qrDataUrl(out.leUrl, { size: 512 });
            const a = document.createElement("a");
            a.href = data;
            a.download = (slugLink || "payment-link") + "-qr.svg";
            document.body.appendChild(a);
            a.click();
            a.remove();
            toast("QR downloaded");
          } catch (e) { toast("Could not download QR"); }
        }],
      ].map(([label, onClick]) => ({ label, onClick }));
      out.leAnother = () => set({ stage: "edit", title: "", amt: "", desc: "" });
    }
    /* ---------- invoice editor ---------- */
    const IE = s.ie;
    out.piNew = () => { if (!canAct) { toast("Verification required"); return; } this.setState({ ie: { stage: "edit", client: "", email: "", cur: HOME.cur, issue: "Nov 8, 2026", due: "Net 14 · Nov 22, 2026", lines: [["", "1", ""]], tax: "0", notes: "Thank you for your business.", remind: true, via: ["Email"], cat: false } }); };
    out.ieOpen = !!IE;
    if (IE) { const v0 = IE.view || "doc"; out.ieDocView = v0 === "doc"; out.ieEmailView = v0 === "email"; out.ieViews = [["doc", "Invoice"], ["email", "Email"]].map(([k, l]) => ({ label: l, onClick: () => this.setState(st => ({ ie: Object.assign({}, st.ie, { view: k }) })), style: "padding: 6px 12px; border: 0; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600; background: " + (v0 === k ? "var(--surface)" : "transparent") + "; color: " + (v0 === k ? "var(--ink)" : "var(--muted)") })); }
    if (IE) {
      const set = o => this.setState(st => ({ ie: Object.assign({}, st.ie, o) }));
      out.ieClose = () => this.setState({ ie: null }); out.ieEdit = IE.stage === "edit"; out.ieShare = IE.stage === "share";
      out.ie = IE; out.ieSet = e => set({ [e.target.dataset.k]: e.target.value });
      out.ieCurs = curs.map(c => ({ label: c, style: chip(IE.cur === c), onClick: () => set({ cur: c }) }));
      out.ieDues = ["Due on receipt · Nov 8, 2026", "Net 7 · Nov 15, 2026", "Net 14 · Nov 22, 2026", "Net 30 · Dec 8, 2026"].map(x => ({ label: x.split(" · ")[0], style: chip(IE.due === x), onClick: () => set({ due: x }) }));
      const n = v => Number(String(v || "").replace(/[^0-9.]/g, "")) || 0;
      out.ieLines = IE.lines.map((l, i) => ({ d: l[0], q: l[1], p: l[2], tot: n(l[1]) * n(l[2]) ? xfmt(n(l[1]) * n(l[2]), IE.cur) : "", setD: e => set({ lines: IE.lines.map((x, j) => j === i ? [e.target.value, x[1], x[2]] : x) }), setQ: e => set({ lines: IE.lines.map((x, j) => j === i ? [x[0], e.target.value, x[2]] : x) }), setP: e => set({ lines: IE.lines.map((x, j) => j === i ? [x[0], x[1], e.target.value] : x) }), canRm: IE.lines.length > 1, rm: () => set({ lines: IE.lines.filter((x, j) => j !== i) }) }));
      out.ieAdd = () => set({ lines: IE.lines.concat([["", "1", ""]]) });
      out.ieMoreOpen = !!IE.more; out.ieMoreToggle = () => set({ more: !IE.more }); out.ieMoreSummary = (IE.via.join(", ") || "Link only") + (IE.remind ? " · reminders on" : "") + " · note";
      out.ieCatAvail = false; out.ieCatOpen = !!IE.cat && cats.length > 0; out.ieCatToggle = () => set({ cat: !IE.cat }); out.ieCatLabel = IE.cat ? "Hide catalog" : "Add from catalog";
      out.ieCats = cats.slice(0, 8).map(p => ({ label: p.name, style: chip(false), onClick: () => { set({ cat: false }); const pr = p.prices.find(x => x[0] === IE.cur); const amt = pr ? pr[1] : Math.round(conv(p.prices[0][1], p.prices[0][0], IE.cur)); set({ lines: IE.lines.filter(l => l[0]).concat([[p.name, "1", String(amt)]]) }); } }));
      const sub = IE.lines.reduce((t, l) => t + n(l[1]) * n(l[2]), 0); const tax = sub * n(IE.tax) / 100;
      out.ieSub = xfmt(sub, IE.cur); out.ieTax = xfmt(tax, IE.cur); out.ieTotal = xfmt(sub + tax, IE.cur); out.ieTaxShow = n(IE.tax) > 0; out.ieTaxPct = n(IE.tax) + "%";
      const no = "INV-" + (1044 + (s.invNew || []).length);
      out.ieNo = no; out.ieClientIni = (IE.client || "?").trim().slice(0, 1).toUpperCase() || "?"; out.ieSteps = [["Client", !!IE.client.trim() && /.+@.+/.test(IE.email || "")], ["Items", IE.lines.some(l => n(l[1]) * n(l[2]) > 0)], ["Terms", !!IE.due]].map(([l, d]) => ({ label: (d ? "✓ " : "") + l, bar: "flex: 1; height: 4px; border-radius: 999px; background: " + (d ? "var(--indigo)" : "var(--border)"), txt: "font-size: 12px; font-weight: 600; color: " + (d ? "var(--indigo-text)" : "var(--muted)") })); out.ieDueDate = IE.due.split(" · ")[1] || IE.due; out.ieDueTerm = IE.due.split(" · ")[0];
      out.iePrevLines = IE.lines.filter(l => l[0] || n(l[2])).map(l => ({ d: l[0] || "Item", q: l[1] || "1", p: n(l[2]) ? xfmt(n(l[2]), IE.cur) : "", t: xfmt(n(l[1]) * n(l[2]), IE.cur) }));
      out.iePrevEmpty = out.iePrevLines.length === 0;
      out.ieLink = "pay.elementpay.net/i/" + no;
      out.ieRemindTrack = "position: relative; width: 34px; height: 20px; flex-shrink: 0; border-radius: 999px; background: " + (IE.remind ? "var(--indigo)" : "var(--border-strong)"); out.ieRemindKnob = "position: absolute; top: 2px; left: " + (IE.remind ? "16px" : "2px") + "; width: 16px; height: 16px; border-radius: 999px; background: #fff"; out.ieRemindToggle = () => set({ remind: !IE.remind });
      out.ieVia = ["Email", "WhatsApp", "SMS"].map(x => ({ label: x, style: chip(IE.via.indexOf(x) >= 0), onClick: () => set({ via: IE.via.indexOf(x) >= 0 ? IE.via.filter(y => y !== x) : IE.via.concat([x]) }) }));
      const ok = !!IE.client && sub > 0;
      out.ieErr = !IE.client ? "Add who you are billing" : sub <= 0 ? "Add at least one priced line" : ""; out.ieErrShow = !!out.ieErr && (IE.client || sub > 0);
      const btn = (p, d) => (p ? "padding: 11px 18px; border-radius: 9px; border: 0; background: var(--indigo); color: var(--on-indigo);" : "padding: 11px 14px; border-radius: 9px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink);") + " font-size: 13px; font-weight: 600; white-space: nowrap; " + (d ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
      out.ieSendStyle = btn(true, !ok); out.ieDraftStyle = btn(false, !ok);
      const save = st0 => () => { if (!ok) { toast(out.ieErr); return; }
        if (s.apiConnected) {
          const items = IE.lines.filter(l => l[0] || n(l[2])).map(l => ({ description: l[0] || "Item", quantity: Number(n(l[1])) || 1, unit_price: Number(n(l[2])) || 0 }));
          const due = new Date(out.ieDueDate); const dueIso = isNaN(due) ? null : due.toISOString();
          api.createInvoice(Object.assign({ customer_name: IE.client, customer_email: IE.email || null, currency: IE.cur, items, tax_rate: Number(IE.tax) || 0, notes: IE.notes || null }, dueIso ? { due_at: dueIso } : {}))
            .then(d => {
              const invId = d && d.id;
              const label = (d && (d.number || d.invoice_number)) || no;
              const after = sent => { this.epLoadData(); this.setState(st => ({ ie: st0 === "Draft" ? null : Object.assign({}, st.ie, { stage: "share", no: label }) })); toast(label + (st0 === "Draft" ? " saved as draft" : sent ? " sent" : " saved as draft — add a client email to send it")); };
              if (st0 !== "Draft" && invId != null) { api.sendInvoice(invId).then(() => after(true)).catch(() => after(false)); } else after(st0 !== "Draft");
            })
            .catch(e => toast("Could not create invoice: " + (e.message || "")));
          return;
        }
        this.setState(st => ({ invNew: (st.invNew || []).concat([{ id: no, client: IE.client, cur: IE.cur, due: out.ieDueDate.replace(", 2026", ""), lines: IE.lines.filter(l => l[0] || n(l[2])).map(l => [l[0] || "Item", n(l[1]) * n(l[2])]), st: st0 }]), ie: st0 === "Draft" ? null : Object.assign({}, st.ie, { stage: "share", no }) })); toast(no + (st0 === "Draft" ? " saved as draft" : " sent")); };
      out.ieSend = save("Sent"); out.ieDraft = save("Draft");
      out.ieSentNote = "Sent to " + (IE.email || IE.client) + " by " + (IE.via.join(", ") || "link") + "." + (IE.remind ? " Reminders go 3 days before, on the due date and 7 days after." : "");
      out.ieCopy = () => { try { navigator.clipboard.writeText("https://" + out.ieLink); } catch (e) {} toast("Pay link copied"); };
    }
    /* ---------- embed ---------- */
    out.navEmbedClick = () => this.setState({ view: "pembed" }); out.navEmbedStyle = this.navBtn(V === "pembed", false, false); out.navEmbedCurrent = V === "pembed" ? "page" : "false";
    out.navWalkClick = () => this.setState({ view: "paybill" }); out.navWalkStyle = this.navBtn(V === "paybill", false, false); out.navWalkCurrent = V === "paybill" ? "page" : "false";
    out.isPE = V === "pembed";
    if (V === "pembed") {
      const E2 = s.em || { type: "button", src: "fixed", amt: "5000", cur: HOME.cur, label: "Pay with ElementPay", theme: "Light", prod: (cats[0] || {}).id, codeTab: "HTML", env: "Test", domains: [], dom: "" };
      const set = o => this.setState(st => ({ em: Object.assign({}, st.em || E2, o) }));
      out.em = E2; out.emSet = e => set({ [e.target.dataset.k]: e.target.value });
      out.emTypes = [["button", "Pay button", "Opens checkout over your page"], ["inline", "Inline checkout", "Sits inside your page"], ["hosted", "Hosted redirect", "Sends the payer to a checkout page"]].map(([k, l, d]) => ({ label: l, note: d, style: card(E2.type === k), onClick: () => set({ type: k }) }));
      out.emSrcs = [["fixed", "Fixed amount"], ["payer", "Payer enters amount"]].map(([k, l]) => ({ label: l, style: "flex: 1; padding: 10px 8px; border: 0; border-radius: 10px; font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; " + (E2.src === k ? "background: var(--panel-solid); color: var(--ink); box-shadow: 0 1px 4px rgba(20,24,28,0.16)" : "background: transparent; color: var(--muted)"), onClick: () => set({ src: k }) }));
      out.emIsFixed = E2.src === "fixed"; out.emIsProd = E2.src === "product" && cats.length > 0;
      out.emProds = cats.map(p => ({ label: p.name, style: chip(E2.prod === p.id), onClick: () => set({ prod: p.id }) }));
      out.emThemes = ["Light", "Dark"].map(x => ({ label: x, style: chip(E2.theme === x), onClick: () => set({ theme: x }) }));
      out.emEnvs = ["Test", "Live"].map(x => ({ label: x + (x === "Live" && !verified ? " · needs verification" : ""), style: chip(E2.env === x), onClick: () => { if (x === "Live" && !verified) { toast("Verification required"); return; } set({ env: x }); } }));
      const P = cats.find(p => p.id === E2.prod);
      const amtTxt = E2.src === "payer" ? "Payer enters amount" : E2.src === "product" && P ? xfmt(P.prices[0][1], P.prices[0][0]) : xfmt(Number(String(E2.amt).replace(/[^0-9.]/g, "")) || 0, E2.cur);
      const dark = E2.theme === "Dark";
      out.emPrev = { title: E2.src === "product" && P ? P.name : "Order #1042", amt: amtTxt, label: E2.label || "Pay", btn: "display: inline-flex; align-items: center; gap: 8px; padding: 12px 18px; border-radius: 10px; border: 0; color: #fff; font-size: 14px; font-weight: 600; background: " + brand, box: "border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 10px; border: 1px solid " + (dark ? "#2b3036" : "#e3e5e8") + "; background: " + (dark ? "#16191d" : "#fff") + "; color: " + (dark ? "#f1f3f5" : "#1f2226") };
      const dv = E2.dev || "desk"; out.emDevs = [["desk", "Desktop"], ["phone", "Phone"]].map(([k, l]) => ({ label: l, onClick: () => set({ dev: k }), style: "padding: 6px 12px; border: 0; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600; background: " + (dv === k ? "var(--surface)" : "transparent") + "; color: " + (dv === k ? "var(--ink)" : "var(--muted)") }));
      out.emFrame = dv === "phone" ? "align-self: center; width: 300px; max-width: 100%; border-radius: 34px; border: 9px solid #15181c; background: #fff; overflow: hidden; box-shadow: 0 30px 60px -28px rgba(20,24,28,0.5)" : "border-radius: 12px; border: 1px solid var(--border); background: #fff; overflow: hidden; box-shadow: 0 30px 60px -30px rgba(20,24,28,0.35)";
      const segS = on => "flex: 1; padding: 7px 12px; border: 0; border-radius: 8px; cursor: pointer; font-size: 12.5px; font-weight: 600; white-space: nowrap; background: " + (on ? "var(--panel-solid)" : "transparent") + "; color: " + (on ? "var(--ink)" : "var(--muted)") + (on ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "");
      out.emTypeSeg = [["button", "Pay button"], ["inline", "Inline"], ["hosted", "Redirect"]].map(([k, l]) => ({ label: l, onClick: () => set({ type: k }), style: segS(E2.type === k) }));
      out.emTypeNote = { button: "A button that opens checkout over your page.", inline: "Checkout sits inside your page.", hosted: "Sends the payer to our checkout page and back." }[E2.type];
      out.emThemeSeg = ["Light", "Dark"].map(x => ({ label: x, onClick: () => set({ theme: x }), style: segS(E2.theme === x) }));
      out.emEnvSeg = ["Test", "Live"].map(x => ({ label: x + (x === "Live" && !verified ? " · verify first" : ""), onClick: () => { if (x === "Live" && !verified) { toast("Verification required"); return; } set({ env: x }); }, style: segS(E2.env === x) }));
      out.emSrcVal = E2.src; out.setEmSrc = e => set({ src: e.target.value }); out.emHasProds = cats.length > 0;
      out.emProdOpts = cats.map(p => ({ id: p.id, name: p.name + " · " + xfmt(p.prices[0][1], p.prices[0][0]) })); out.setEmProd = e => set({ prod: e.target.value });
      out.emAdvOpen = !!E2.adv; out.emAdvToggle = () => set({ adv: !E2.adv }); out.emAdvSummary = E2.env + " key · " + E2.domains.length + " domain" + (E2.domains.length === 1 ? "" : "s");
      out.emIsBtn = E2.type === "button"; out.emIsInline = E2.type === "inline"; out.emIsHosted = E2.type === "hosted";
      out.emModal = !!s.emModal; out.emTry = () => this.setState({ emModal: true }); out.emTryClose = () => this.setState({ emModal: false });
      out.emMethods = methods.map(([n2]) => ({ n: n2 }));
      const key = E2.env === "Live" ? "pk_live_7c41a9d0" : "pk_test_19d0f2b8";
      const amtAttr = E2.src === "payer" ? 'data-amount="open"' : E2.src === "product" && P ? 'data-product="' + P.id + '"' : 'data-amount="' + (Number(String(E2.amt).replace(/[^0-9.]/g, "")) || 0) + '" data-currency="' + E2.cur + '"';
      const codes = { HTML: '<script src="https://js.elementpay.net/v1/checkout.js"><\/script>\n<' + (E2.type === "inline" ? 'div id="ep-checkout"' : 'button class="ep-pay"') + '\n  data-key="' + key + '"\n  ' + amtAttr + '\n  data-mode="' + E2.type + '"\n  data-theme="' + E2.theme.toLowerCase() + '">' + (E2.type === "inline" ? "</div>" : (E2.label || "Pay") + "</button>"), React: 'import { Checkout } from "@elementpay/react";\n\n<Checkout\n  publicKey="' + key + '"\n  mode="' + E2.type + '"\n  ' + amtAttr.replace(/data-/g, "").replace(/"(\d+)"/, "{$1}") + '\n  theme="' + E2.theme.toLowerCase() + '"\n  onSuccess={(p) => confirmOnServer(p.id)}\n/>', Server: '// Confirm on your server before you fulfil the order\nconst res = await fetch(\n  "https://api.elementpay.net/v1/payments/" + id,\n  { headers: { Authorization: "Bearer " + process.env.EP_SECRET_KEY } }\n);\nconst p = await res.json();\nif (p.status === "settled") fulfil(p.reference);' };
      out.emCodeTabs = Object.keys(codes).map(t => ({ label: t, onClick: () => set({ codeTab: t }), style: "padding: 6px 12px; border: 0; border-radius: 7px; cursor: pointer; font-size: 12px; font-weight: 600; background: " + (E2.codeTab === t ? "var(--panel)" : "transparent") + "; color: " + (E2.codeTab === t ? "var(--ink)" : "var(--muted)") }));
      out.emCode = codes[E2.codeTab] || codes.HTML;
      out.emCopy = () => { try { navigator.clipboard.writeText(out.emCode); } catch (e) {} toast(E2.codeTab + " snippet copied"); };
      out.emDomains = (E2.domains || []).map(d => ({ d, rm: () => set({ domains: E2.domains.filter(x => x !== d) }), st: "Waiting for first load", stStyle: "font-size: 12px; font-weight: 600; color: var(--muted)" }));
      out.emDom = E2.dom || ""; out.setEmDom = e => set({ dom: e.target.value });
      out.emAddDom = () => { const v = (E2.dom || "").trim().replace(/^https?:\/\//, ""); if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(v)) { toast("Enter a domain like shop.example.com"); return; } set({ domains: E2.domains.concat([v]), dom: "" }); toast(v + " added. Checkout only loads on listed domains."); };
      const sales = this.xSales(s); out.emStat = sales.filter(x => x.method === "Card" || x.method === "USDC").length + " payments came through embedded checkout in the last 30 days";
      out.viewTitle = "Embed on site"; out.hasHeaderAction = false;
    }
    return out;
  }

  rcVals(r) {
    const s = this.state, out = {}, V = s.view, RC = s.rc;
    const toast = m => this.xToast(m);
    const scope = s.scope || "both";
    const open = from => () => this.setState({ rc: { cc: HOME.cc, method: "", f: {}, type: "Business", name: "", nick: "", email: "", check: "", from: from || "bens", ccOpen: false, touched: {} } });
    out.rcOpenAct = open("bens"); out.benAddOpen = false; out.nwAddOpen = false; out.nwAddToggle = open("nw");
    if (V === "bens") { out.hasHeaderAction = true; out.headerActionLabel = "Add recipient"; out.headerAction = open("bens"); }
    out.rcOpen = !!RC; if (!RC) return out;
    const set = o => this.setState(st => ({ rc: Object.assign({}, st.rc, o) }));
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const pill = (bg, fg) => "display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + bg + "; color: " + fg;
    const tag = t => t === "Live" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--surface)", "var(--muted)");
    const flag = c => c === "usdc" ? "display: inline-grid; place-items: center; flex-shrink: 0; width: 22px; height: 22px; border-radius: 999px; background: #2775ca; color: #fff; font-size: 12px; font-weight: 600" : "display: inline-block; flex-shrink: 0; width: 22px; height: 16px; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat var(--surface); background-image: url(" + EP_FLAG_URL(c) + ")";
    const CTRY = { ke: ["Kenya", "KES", "+254"], ng: ["Nigeria", "NGN", "+234"], tz: ["Tanzania", "TZS", "+255"], ug: ["Uganda", "UGX", "+256"], rw: ["Rwanda", "RWF", "+250"], gh: ["Ghana", "GHS", "+233"], za: ["South Africa", "ZAR", "+27"], mw: ["Malawi", "MWK", "+265"], bw: ["Botswana", "BWP", "+267"], cn: ["China", "CNY", ""], gb: ["United Kingdom", "GBP", ""], de: ["Germany · euro area", "EUR", ""], usdc: ["Stablecoin wallet", "USDC", ""] };
    const ph = cc => (CTRY[cc] || [])[2] + " 7XX XXX XXX";
    const RM = {
      ke: [["mpesa", "M-Pesa phone", "Instant", [["phone", "Phone number", ph("ke"), 9]]], ["paybill", "M-Pesa Paybill", "Instant", [["biz", "Paybill number", "522533", 5], ["ref", "Account number at that Paybill", "ACC-22", 2]]], ["till", "M-Pesa Till", "Instant", [["till", "Till number", "832909", 5]]], ["bank", "Bank account", "Same day", [["bank", "Bank", "", 0, ["Equity Bank", "KCB Bank", "NCBA", "Co-operative Bank", "Stanbic Kenya"]], ["acct", "Account number", "0123456789012", 10]]]],
      ng: [["nip", "Bank account (NUBAN)", "Under 30 min", [["bank", "Bank", "", 0, ["GTBank", "Access Bank", "Zenith Bank", "First Bank", "UBA"]], ["acct", "10-digit NUBAN", "0123456789", 10]]], ["opay", "OPay wallet", "Instant", [["phone", "Phone number", "+234 8XX XXX XXXX", 10]]]],
      tz: [["mpesa", "M-Pesa Tanzania", "Instant", [["phone", "Phone number", ph("tz"), 9]]], ["bank", "Bank account", "Same day", [["bank", "Bank", "", 0, ["CRDB Bank", "NMB Bank", "Stanbic Tanzania"]], ["acct", "Account number", "0150XXXXXXXX", 10]]]],
      ug: [["momo", "MTN MoMo", "Instant", [["phone", "Phone number", ph("ug"), 9]]], ["airtel", "Airtel Money", "Instant", [["phone", "Phone number", ph("ug"), 9]]], ["bank", "Bank account", "Same day", [["bank", "Bank", "", 0, ["Stanbic Uganda", "Centenary Bank", "dfcu Bank"]], ["acct", "Account number", "9030XXXXXXX", 9]]]],
      rw: [["momo", "MTN MoMo", "Instant", [["phone", "Phone number", ph("rw"), 9]]], ["bank", "Bank account", "Same day", [["bank", "Bank", "", 0, ["Bank of Kigali", "Equity Rwanda", "I&M Rwanda"]], ["acct", "Account number", "", 9]]]],
      gh: [["momo", "MTN MoMo", "Instant", [["phone", "Phone number", "+233 2X XXX XXXX", 9]]], ["bank", "Bank account", "Same day", [["bank", "Bank", "", 0, ["GCB Bank", "Ecobank Ghana", "Stanbic Ghana"]], ["acct", "Account number", "", 10]]]],
      za: [["payshap", "PayShap (phone or ShapID)", "Instant", [["phone", "Phone number", ph("za"), 9]]], ["eft", "Bank account (EFT)", "Same day", [["bank", "Bank", "", 0, ["Standard Bank", "FNB", "Absa", "Nedbank", "Capitec"]], ["acct", "Account number", "1234567890", 10]]]],
      mw: [["airtel", "Airtel Money", "Instant", [["phone", "Phone number", ph("mw"), 9]]], ["tnm", "TNM Mpamba", "Instant", [["phone", "Phone number", ph("mw"), 9]]], ["bank", "Bank account", "Same day", [["bank", "Bank", "", 0, ["National Bank of Malawi", "Standard Bank Malawi", "FDH Bank"]], ["acct", "Account number", "", 10]]]],
      bw: [["orange", "Orange Money", "Instant", [["phone", "Phone number", ph("bw"), 8]]], ["bank", "Bank account", "Same day", [["bank", "Bank", "", 0, ["First National Bank Botswana", "Stanbic Botswana", "Absa Botswana"]], ["acct", "Account number", "", 10]]]],
      cn: [["cnaps", "Bank card or account", "Same business day", [["bank", "Bank", "", 0, ["Bank of China", "ICBC", "China Construction Bank", "Agricultural Bank of China"]], ["acct", "Card or account number", "6222 0000 0000 0000", 16]]], ["alipay", "Alipay", "Roadmap", null]],
      gb: [["fps", "UK bank account", "Under 2 hours", [["sort", "Sort code", "20-00-00", 6], ["acct", "Account number", "12345678", 8]]]],
      de: [["sepa", "IBAN", "Next business day", [["iban", "IBAN", "DE89 3704 0044 0532 0130 00", 20], ["bic", "BIC (optional)", "COBADEFFXXX", 0]]]],
      usdc: [["wallet", "Wallet address", "Under 1 minute", [["net", "Network", "", 0, USDC_CHAINS], ["addr", "Address", "G… or 0x…", 20]]]]
    };
    const ccs = [HOME.cc].concat(["ke", "ng", "tz", "ug", "rw", "gh", "za", "mw", "bw", "cn", "gb", "de", "usdc"].filter(c => c !== HOME.cc)).filter(c => scope === "both" || (scope === "local" ? c === HOME.cc || c === "usdc" : c !== HOME.cc));
    const cc = ccs.indexOf(RC.cc) >= 0 ? RC.cc : ccs[0];
    const ct = CTRY[cc] || CTRY[ccs[0]] || CTRY.ke; const live = cc === "ke" && HOME.cur === "KES";
    out.rcCountry = { name: ct[0], cur: ct[1], flag: flag(cc), tx: cc === "usdc" ? "$" : "" };
    out.rcCcToggle = () => set({ ccOpen: !RC.ccOpen }); out.rcCcOpen = !!RC.ccOpen;
    out.rcCcs = ccs.map(c => ({ name: CTRY[c][0], cur: CTRY[c][1], flag: flag(c), tx: c === "usdc" ? "$" : "", note: c === HOME.cc ? "Home" : "", check: c === cc ? "✓" : "", style: "display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border: 0; border-radius: 8px; text-align: left; cursor: pointer; color: var(--ink); background: " + (c === cc ? "var(--indigo-tint)" : "transparent"), onClick: () => set({ cc: c, method: "", f: {}, check: "", ccOpen: false }) }));
    const ms = RM[cc] || [];
    const m = ms.find(x => x[0] === RC.method && x[3]) || ms.find(x => x[3]);
    out.rcMethods = ms.map(x => ({ label: x[1], note: x[3] ? x[2] : "Roadmap", tag: x[3] ? (live && x[0] !== "bank" ? "Live" : live ? "Live" : "Pilot") : "Roadmap", tagStyle: tag(x[3] && live ? "Live" : "Pilot"), style: "display: flex; flex-direction: column; gap: 3px; align-items: flex-start; flex: 1 1 140px; min-width: 0; padding: 11px 12px; border-radius: 10px; text-align: left; color: var(--ink); cursor: " + (x[3] ? "pointer" : "not-allowed; opacity: 0.5") + "; border: 1px solid " + (m && m[0] === x[0] ? INDIGO : "var(--border-strong)") + "; background: " + (m && m[0] === x[0] ? TINT : "var(--panel)"), onClick: () => { if (x[3]) set({ method: x[0], f: {}, check: "" }); } }));
    const F = RC.f || {};
    const digits = v => String(v || "").replace(/[^0-9A-Za-z]/g, "").length;
    out.rcFields = (m ? m[3] : []).map(([k, label, placeholder, min, opts]) => { const v = F[k] || ""; const bad = !!v && min && digits(v) < min; return { k, label, placeholder, val: v, isSel: !!opts, isIn: !opts, opts: (opts || []).map(o => ({ o })), hint: bad ? "Looks too short. Check the " + label.toLowerCase() + "." : k === "phone" ? "Include the country code." : k === "addr" ? "Check the network matches the address." : "", hintStyle: "font-size: 12px; font-weight: " + (bad ? "600" : "500") + "; color: " + (bad ? "var(--bad-text)" : "var(--faint)"), inStyle: "padding: 10px 12px; border: 1px solid " + (bad ? "var(--bad-text)" : "var(--border-strong)") + "; border-radius: 8px; background: var(--panel); font-size: 13.5px; color: var(--ink); box-sizing: border-box; width: 100%; " + (k === "bank" || k === "net" ? "" : MONO), set: e => set({ f: Object.assign({}, F, { [k]: e.target.value }), check: "" }) }; });
    const fieldsOk = !!m && m[3].every(([k, , , min, opts]) => opts ? !!F[k] || true : !min || digits(F[k]) >= min);
    const selOk = !!m && m[3].filter(x => x[4]).every(x => !!F[x[0]]);
    out.rcTypes = ["Business", "Individual"].map(t => ({ label: t, onClick: () => set({ type: t, check: "" }), style: "flex: 1; padding: 8px 12px; border: 0; border-radius: 7px; cursor: pointer; font-size: 12.5px; font-weight: 600; background: " + (RC.type === t ? "var(--panel)" : "transparent") + "; color: " + (RC.type === t ? "var(--ink)" : "var(--muted)") + (RC.type === t ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "") }));
    out.rcName = RC.name; out.setRcName = e => set({ name: e.target.value, check: "" });
    out.rcNick = RC.nick; out.setRcNick = e => set({ nick: e.target.value });
    out.rcEmail = RC.email; out.setRcEmail = e => set({ email: e.target.value });
    out.rcNameLabel = RC.type === "Business" ? "Registered business name" : "Full name as on the account";
    const ready = fieldsOk && selOk && RC.name.trim().length >= 3;
    const mask = () => { const v = m ? (F.acct || F.phone || F.till || F.biz || F.iban || F.addr || "") : ""; const t = String(v).replace(/\s/g, ""); return t.length > 4 ? "••••" + t.slice(-4) : t; };
    out.rcPrev = { name: RC.name || "Recipient name", sub: (m ? m[1] : "Payout method") + (mask() ? " · " + mask() : "") + (F.bank ? " · " + F.bank : "") + (F.net ? " · " + F.net : ""), cur: ct[1] };
    const sugg = RC.type === "Business" && RC.name && !/\b(ltd|limited|co|plc|llc|gmbh|inc)\b/i.test(RC.name) ? RC.name.trim() + " Ltd" : "";
    out.rcCheckLabel = RC.check === "running" ? "Checking…" : RC.check ? "Check again" : "Verify account";
    out.rcCheckStyle = "padding: 10px 14px; border-radius: 9px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 13px; font-weight: 600; white-space: nowrap; " + (ready ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed");
    out.rcCheck = () => { if (!ready) { toast("Fill in the account details and name first"); return; } set({ check: "running" }); /* Against a real backend the name check is not wired end-to-end yet (it needs the contact + destination to exist first), so do not claim the account name was verified. */ if (s.apiConnected) { setTimeout(() => this.setState(st => ({ rc: st.rc ? Object.assign({}, st.rc, { check: "unchecked" }) : null })), 300); return; } setTimeout(() => this.setState(st => ({ rc: st.rc ? Object.assign({}, st.rc, { check: sugg ? "close" : cc === "usdc" ? "wallet" : "exact" }) : null })), 1200); };
    out.rcRes = RC.check === "exact" || RC.check === "close" || RC.check === "wallet" || RC.check === "unchecked";
    out.rcResTitle = RC.check === "unchecked" ? "Name not checked" : RC.check === "exact" ? "✓ Name matches the account" : RC.check === "close" ? "Close match" : RC.check === "wallet" ? "✓ Address is valid on " + (F.net || "the network") : "";
    out.rcResNote = RC.check === "unchecked" ? "We could not verify this account name yet. Send a small test payment before paying in full." : RC.check === "exact" ? "The account is registered to " + RC.name + "." : RC.check === "close" ? "The account is registered to " + sugg + ". Paying a different name can delay the payout." : RC.check === "wallet" ? "Wallets have no registered name. Send a small test payment first." : "";
    out.rcResStyle = "display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 10px; background: " + (RC.check === "close" || RC.check === "unchecked" ? "var(--warn-bg)" : "var(--ok-bg)") + "; color: " + (RC.check === "close" || RC.check === "unchecked" ? "var(--warn-text)" : "var(--ok-text)");
    out.rcSugg = RC.check === "close"; out.rcUseSugg = () => set({ name: sugg, check: "exact" }); out.rcSuggLabel = "Use “" + sugg + "”";
    out.rcRunning = RC.check === "running";
    const canSave = ready && (RC.check === "exact" || RC.check === "close" || RC.check === "wallet" || RC.check === "unchecked");
    out.rcSaveStyle = "padding: 11px 16px; border-radius: 9px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13.5px; font-weight: 600; white-space: nowrap; flex: 1 1 180px; " + (canSave ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed");
    out.rcPayStyle = "padding: 11px 14px; border-radius: 9px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 13px; font-weight: 600; white-space: nowrap; " + (canSave ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed");
    out.rcSaveNote = canSave ? "New recipients wait 24 hours before the first payout (placeholder, editable in Settings)." : "Verify the account to save.";
    const save = pay => () => { if (!canSave) return;
      if (s.apiConnected) {
        const kind = (m && m[0]) === "momo" || (F.phone && !F.acct) ? "mobile_money" : cc === "usdc" || F.addr ? "stablecoin" : "bank";
        api.createContact({ display_name: RC.name.trim(), role: "you_pay", email: RC.email || null, country: (cc || "ke").toUpperCase() })
          .then(c => api.addDestination(c.id, {
            kind,
            currency: ct[1] || null,
            country: (cc || "ke").toUpperCase(),
            phone: F.phone || null,
            account_number: F.acct || F.iban || F.till || F.biz || null,
            account_name: RC.name.trim(),
            network_name: F.bank || F.net || null,
            address: F.addr || null,
            make_default: true,
          }).catch(() => null))
          .then(() => { this.setState({ rc: null }); this.epLoadData(); toast(RC.name.trim() + " saved."); })
          .catch(e => toast("Could not save recipient: " + (e.message || "")));
        return;
      }
      const bens = r.__bens || []; const idx = bens.length; const nb = { name: RC.name.trim(), cc, countryName: ct[0], cur: ct[1], rail: m[1] + (F.bank ? " · " + F.bank : "") + (F.net ? " · " + F.net : ""), acct: mask() || "••••", status: "Pending", match: RC.check === "close" ? "Close match: " + sugg : RC.check === "wallet" ? "Address valid" : "Exact match", type: RC.type, email: RC.email, nick: RC.nick }; this.setState(st => Object.assign({ benNew: (st.benNew || []).concat([nb]), rc: null }, RC.from === "nw" && st.nw ? { nw: Object.assign({}, st.nw, { ben: idx, step: 2 }) } : {})); toast(nb.name + " saved. First payout opens after the 24-hour cooling-off."); if (pay && RC.from !== "nw") setTimeout(() => this.xOpenWiz({ ben: idx }), 50); };
    out.rcSave = save(false); out.rcSavePay = save(true); out.rcPayShow = RC.from !== "nw";
    out.rcSaveLabel = RC.from === "nw" ? "Save and continue" : "Save recipient";
    out.rcClose = () => set === null ? null : this.setState({ rc: null });
    out.rcTitle = RC.from === "nw" ? "New recipient" : "Add recipient";
    return out;
  }

  obVals(r) {
    const s = this.state, out = {}, O = s.ob;
    { const bk = s.tfBk || "email"; const seg = on => "padding: 7px 12px; border: 0; border-radius: 7px; cursor: pointer; font-size: 12.5px; font-weight: 600; white-space: nowrap; background: " + (on ? "var(--panel)" : "transparent") + "; color: " + (on ? "var(--ink)" : "var(--muted)") + (on ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "");
      /* Real MFA state from GET /auth/mfa/status; enrolment via
         POST /auth/mfa/totp/enrol -> /activate. */
      const mfa = s.realMfa;
      out.tfApp = s.apiConnected
        ? (mfa && mfa.enabled ? ("set up " + String(mfa.activated_at || "").slice(0, 10)) : "not set up")
        : (s.tfAppNew ? "set up today" : "set up Sep 2026");
      out.tfEnrolSecret = s.mfaEnrolSecret || "";
      out.tfEnrolOpen = !!s.mfaEnrolSecret;
      out.tfEnrolCode = s.mfaEnrolCode || "";
      out.setTfEnrolCode = e => this.setState({ mfaEnrolCode: e.target.value });
      out.tfEnrolCancel = () => this.setState({ mfaEnrolSecret: "", mfaEnrolCode: "", mfaEnrolPassword: "" });
      out.tfEnrolPassword = s.mfaEnrolPassword || "";
      out.setTfEnrolPassword = e => this.setState({ mfaEnrolPassword: e.target.value });
      out.tfEnrolConfirm = () => {
        const code = (s.mfaEnrolCode || "").trim();
        if (!code) { this.xToast("Enter the 6-digit code from your authenticator."); return; }
        /* Turning on a second factor is security-critical, so the backend also
           demands the account password alongside the first code. */
        const pw = (s.mfaEnrolPassword || "").trim();
        if (!pw) { this.xToast("Enter your account password to confirm."); return; }
        api.mfaActivateTotp(code, pw)
          .then(() => { this.setState({ mfaEnrolSecret: "", mfaEnrolCode: "", mfaEnrolPassword: "" }); this.epLoadData(); this.xToast("Two-step verification is on."); })
          .catch(e => this.xToast("Could not activate: " + (e.message || "code rejected")));
      };
      out.tfReplace = () => {
        if (s.apiConnected) {
          api.mfaEnrolTotp()
            .then(d => { const sec = d && (d.secret || d.otpauth_uri); this.setState({ mfaEnrolSecret: sec || "", mfaEnrolCode: "" }); this.xToast(sec ? "Add this secret to your authenticator, then enter a code to confirm." : "Enrolment started."); })
            .catch(e => this.xToast("Could not start enrolment: " + (e.message || "")));
          return;
        }
        this.setState({ tfAppNew: true }); this.xToast("Scan the new QR code, then enter a code. Your old app stops working.");
      };
      out.tfOpts = [["email", "Email code"], ["whatsapp", "WhatsApp code"]].map(([k, l]) => ({ label: l, style: seg(bk === k), onClick: () => { this.setState({ tfBk: k }); this.xToast("Backup set to " + l.toLowerCase() + ". Confirmed with your authenticator."); } }));
      out.tfDest = bk === "email" ? (s.realUserEmail || s.authEmail || "your email") : "WhatsApp · not configured";
      out.tfBackupNote = bk === "email" ? "A 6-digit code sent to your email" : "A 6-digit code sent on WhatsApp";
      out.tfTest = () => { if (s.apiConnected) { if (bk !== "email") { this.xToast("WhatsApp is not connected yet — use the email backup."); return; } api.post("/auth/mfa/email/send", {}).then(() => this.xToast("Test code sent to " + (s.realUserEmail || s.authEmail || "your email") + ".")) .catch(e => this.xToast("Could not send a code: " + (e.message || ""))); return; } this.xToast("Test code sent " + (bk === "email" ? "to your email" : "on WhatsApp") + ". It expires in 10 minutes."); };
      out.tfWhen = ["Sign in on a new device", "Withdraw or pay out", "Create live API keys", "Change bank or payout details", "Invite a teammate"]; }
    { const base = r.navOverviewStyle || ""; const cur = k => !!r["nav" + k + "Current"] && r["nav" + k + "Current"] !== "false";
      const mk = (key, kids) => { const act = kids.some(cur); const ng = s.navGrp || {}; const open = ng[key] != null ? ng[key] : act;
        return { open, toggle: () => this.setState(st => ({ navGrp: Object.assign({}, st.navGrp, { [key]: !open }) })), chev: "flex-shrink: 0; transition: transform 0.15s; transform: rotate(" + (open ? 90 : 0) + "deg)", style: "display: flex; align-items: center; gap: 10px; flex: 0 0 100%; padding: 8px 10px; border: 0; border-radius: 8px; background: transparent; cursor: pointer; font-size: 13.5px; font-weight: " + (act && !open ? 600 : 500) + "; color: " + (act ? "var(--rail-text)" : "var(--rail-dim)") }; };
      /* Invoices / Catalog / Subscriptions / Reports parked — Links + Embed under Get paid. */
      out.ng_gp = mk("gp", ["Links", "Embed"]); out.ng_ct = mk("ct", ["Rem", "Bens"]);
      out.showNavInvoices = false;
      out.showNavCat = false;
      out.showNavBilling = false;
      out.showNavReports = false;
      out.showNavPartners = false;
      out.showNavDevelopers = false;
      out.showNavConnect = false;
    }
    { const NA = s.na; const acct = s.acct || "live"; const ok = !!s.demoSandbox || this.xSandboxEnv() || acct === "live" || acct === "paused";
      out.naOpenAct = () => { if (!ok) { this.xToast("Verification required"); return; } this.setState({ na: { cur: "", name: "" } }); };
      out.naOpen = !!NA; out.naClose = () => this.setState({ na: null });
      if (NA) {
        /* Local (fiat) currencies cannot be opened. Stablecoin accounts stay selectable. */
        const OPTS = [[HOME.cur, HOME.cc, HOME.curName, "Coming soon", "Coming soon"], ["NGN", "ng", "Nigerian naira", "Coming soon", "Coming soon"], ["TZS", "tz", "Tanzanian shilling", "Coming soon", "Coming soon"], ["UGX", "ug", "Ugandan shilling", "Coming soon", "Coming soon"], ["RWF", "rw", "Rwandan franc", "Coming soon", "Coming soon"], ["GHS", "gh", "Ghanaian cedi", "Coming soon", "Coming soon"], ["USD", "us", "US dollar", "Coming soon", "Coming soon"], ["USDC", "usdc", USDC_CHAINS_LABEL, "Live", "No monthly fee · network fees apply"]].filter((o, i, a) => a.findIndex(x => x[0] === o[0]) === i);
        const pick = OPTS.find(o => o[0] === NA.cur);
        const soonMsg = () => this.xToast("Local currency accounts are coming soon.");
        out.naOpts = OPTS.map(([c, cc, n, tag, fee]) => { const dis = tag !== "Live"; const on = !dis && NA.cur === c; const showTag = dis ? "Coming soon" : tag; return { label: c + " · " + n, sub: dis ? "Coming soon" : fee, tag: showTag, tagStyle: "padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: " + (showTag === "Live" ? "var(--ok-bg)" : "var(--surface)") + "; color: " + (showTag === "Live" ? "var(--ok-text)" : "var(--muted)"), flag: cc === "usdc" ? "width: 24px; height: 24px; border-radius: 999px; flex-shrink: 0; background: center/contain no-repeat url(" + TOKEN_LOGO.USDC + ")" : "width: 24px; height: 17px; border-radius: 3px; flex-shrink: 0; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat url(" + EP_FLAG_URL(cc) + ")", ftx: "", style: "display: flex; align-items: center; gap: 11px; width: 100%; padding: 10px 12px; border-radius: 10px; text-align: left; color: var(--ink); box-sizing: border-box; border: 1.5px solid " + (on ? "var(--indigo)" : "var(--border)") + "; background: " + (on ? "var(--indigo-tint)" : "var(--panel-solid)") + (dis ? "; opacity: 0.55; cursor: not-allowed" : "; cursor: pointer"), onClick: () => { if (dis) { soonMsg(); return; } this.setState({ na: Object.assign({}, NA, { cur: c, name: NA.name || (c === "USDC" ? "USDC account" : c + " account") }) }); } }; });
        out.naName = NA.name || ""; out.setNaName = e => this.setState({ na: Object.assign({}, NA, { name: e.target.value }) });
        out.naFee = pick && pick[3] === "Live" ? pick[4] : (pick ? "Coming soon" : "Pick a currency");
        const can = !!pick && pick[3] === "Live" && !!(NA.name || "").trim();
        out.naGoStyle = "flex: 1; padding: 10px 16px; border-radius: 9px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13px; font-weight: 700; " + (can ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed");
        out.naGo = () => { if (!can || !pick || pick[3] !== "Live") { if (pick && pick[3] !== "Live") soonMsg(); return; } this.setState(st => ({ na: null, accNew: (st.accNew || []).concat([{ cur: pick[0], cc: pick[1], name: NA.name, tag: pick[3], chains: pick[0] === "USDC" ? USDC_CHAINS.slice() : [] }]) })); this.xToast(NA.name + " added. It shows in Accounts with a zero balance."); }; } }
    { const acct = s.acct || "live"; const locked = !(acct === "live" || acct === "paused"); const env = locked ? "sandbox" : (s.keyEnv || "live");
      const seg = on => "flex: 1; padding: 8px 12px; border: 0; border-radius: 7px; cursor: pointer; font-size: 12.5px; font-weight: 700; white-space: nowrap; background: " + (on ? "var(--panel)" : "transparent") + "; color: " + (on ? "var(--ink)" : "var(--muted)") + (on ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "");
      out.keyEnvs = [["sandbox", "Sandbox · ep_test_"], ["live", locked ? "Live · 🔒" : "Live · ep_live_"]].map(([k, l]) => ({ label: l, style: seg(env === k) + (k === "live" && locked ? "; opacity: 0.55" : ""), onClick: () => { if (k === "live" && locked) { this.xToast("Live keys unlock after verification"); return; } this.setState({ keyEnv: k }); } }));
      out.keyLiveLocked = locked;
      out.keyLockNote = acct === "review" ? "Verification is in review. Expected decision by Nov 10, 2026." : acct === "moreinfo" ? "Verification needs more information." : acct === "rejected" ? "Verification was not approved. You can appeal." : "Verification not started.";
      out.keyGoVerify = e => {
        if (e && e.preventDefault) e.preventDefault();
        let stage = s.kybStage || 1;
        if ((s.kyb || {}).type === "Individual" && stage === 2) stage = 1;
        this.setState({ modal: null, kybOpen: true, kybStage: stage });
      }; }
    out.obOpen = !!O && s.screen === "console"; if (!out.obOpen) return out;
    const setO = o => this.setState(st => ({ ob: Object.assign({}, st.ob, o) }));
    const box = on => "display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px 16px; border-radius: 12px; cursor: pointer; text-align: left; font-size: 14px; font-weight: 600; color: var(--ink); box-sizing: border-box; border: 1.5px solid " + (on ? "var(--indigo)" : "var(--border)") + "; background: " + (on ? "var(--indigo-tint)" : "var(--panel-solid)");
    const tick = on => "width: 20px; height: 20px; flex-shrink: 0; border-radius: 6px; display: grid; place-items: center; color: #fff; font-size: 12px; font-weight: 600; " + (on ? "background: var(--indigo)" : "border: 1.5px solid var(--border-strong)");
    const N = 5;
    out.obBars = Array.from({ length: N }, (_, i) => ({ style: "flex: 1; height: 4px; border-radius: 999px; background: " + (i < O.step ? "var(--indigo)" : "var(--surface)") }));
    for (let i = 1; i <= N; i++) out["ob" + i] = O.step === i;
    const sixCC = {}; Object.keys(HOMES).forEach(k => { sixCC[HOMES[k].cc.toUpperCase()] = k; });
    const selCC = O.cc !== undefined ? O.cc : (HOMES[O.country] ? HOMES[O.country].cc.toUpperCase() : "");
    const selRow = COUNTRIES.find(c => c[0] === selCC); const selName = selRow ? selRow[1] : "";
    const abroad = !!selCC && !sixCC[selCC]; const isReg = (O.registered || "yes") === "yes";
    const flagU = code => "width: 24px; height: 17px; flex-shrink: 0; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat url(" + EP_FLAG_URL(code.toLowerCase()) + ")";
    out.obAbroad = abroad; out.obLocal = !abroad;
    out.obRegOpts = [["yes", "Registered company", "Company or partnership on a business registry"], ["no", "Sole proprietor", "Registered business name, one owner, no UBO list"]].map(([v, l, d]) => ({ label: l, sub: d, style: box((O.registered || "yes") === v), onClick: () => setO({ registered: v }) }));
    out.obCountryLabel = isReg ? "Country of registration" : "Where are you based?";
    out.obCountryText = O.open ? (O.q || "") : selName;
    out.obCountryOpen = () => setO({ open: true, q: "" }); out.obCountryType = e => setO({ q: e.target.value, open: true }); out.obCountryClose = () => setO({ open: false });
    out.obListOpen = !!O.open;
    { const q = (O.q || "").trim().toLowerCase(); const match = c => !q || c[1].toLowerCase().indexOf(q) >= 0;
      const pick = c => () => setO({ cc: c[0], q: "", open: false, country: sixCC[c[0]] || "", reg: c[1] });
      const item = c => ({ isHead: false, isItem: true, head: "", label: c[1], sub: sixCC[c[0]] ? sixCC[c[0]] + " · " + HOMES[sixCC[c[0]]].mobile : "", flag: flagU(c[0]), style: "display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border: 0; border-radius: 8px; cursor: pointer; font-size: 14px; font-weight: 600; font-family: inherit; color: var(--ink); background: " + (selCC === c[0] ? "var(--indigo-tint)" : "transparent"), onClick: pick(c) });
      const six = COUNTRIES.filter(c => sixCC[c[0]] && match(c)); const rest = COUNTRIES.filter(c => !sixCC[c[0]] && match(c)).sort((a, b) => a[1].localeCompare(b[1]));
      const head = t => ({ isHead: true, isItem: false, head: t, label: "", sub: "", flag: "", style: "", onClick: () => {} });
      const rows = []; if (six.length) { if (!q) rows.push(head("Local rails")); six.forEach(c => rows.push(item(c))); } if (rest.length) { if (!q) rows.push(head("All countries")); rest.forEach(c => rows.push(item(c))); }
      out.obCountryList = rows; out.obListEmpty = !six.length && !rest.length; }
    out.obCountryNote = !selCC ? "Pick a country to continue." : abroad ? "We support businesses based in " + selName + ". Pick your main market in Africa below. It sets your local currency and rails." : "Local currency " + sixCC[selCC] + ", paid out through " + HOMES[sixCC[selCC]].mobile + " and bank transfer." + (isReg ? "" : " Sole proprietors verify as a business with a shorter ownership step.");
    out.obReg = O.reg || ""; out.setObReg = e => setO({ reg: e.target.value });
    out.obCountries = Object.keys(HOMES).map(k => ({ label: HOMES[k].country, sub: k + " · " + HOMES[k].mobile, flag: "width: 26px; height: 18px; flex-shrink: 0; border-radius: 4px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat url(" + EP_FLAG_URL(HOMES[k].cc) + ")", style: box(O.country === k), onClick: () => setO({ country: k }) }));
    const USES = [["collect", "Collect payments in local currency", "Payment links, invoices, checkout"], ["abroad", "Pay suppliers abroad", "Across Africa and worldwide"], ["remit", "Send money for customers", "Remittance and brokers"], ["stable", "Hold or settle in stablecoins", "USDC and USDT"], ["api", "Build with the API", "Keys, webhooks, sandbox"]];
    const USE_SCOPE = { collect: ["local", "both"], abroad: ["international", "both"], remit: ["international", "both"], stable: ["international", "both"], api: ["local", "international", "both"] };
    const mkt = HOMES[O.country] ? HOMES[O.country].curName : "local currency";
    out.obScopes = [["local", "Local only", "Collect and pay out in " + mkt + ".", "Payment links, invoices, checkout and local payouts. No FX or stablecoins."], ["international", "International only", "Pay and get paid across borders.", "Cross-border payouts, FX and USDC. Needs extra verification: source of funds and trade documents."], ["both", "Both", "Local and cross-border in one account.", "Not sure yet? Pick this. You can narrow it later in Settings."]].map(([v, l, d, n]) => ({ label: l, desc: d, note: n, style: box(O.scope === v).replace("align-items: center", "align-items: flex-start"), onClick: () => setO({ scope: v, uses: O.uses.filter(u => USE_SCOPE[u].indexOf(v) >= 0) }) }));
    out.obUses = USES.filter(([k]) => !O.scope || USE_SCOPE[k].indexOf(O.scope) >= 0).map(([k, l, d]) => { const on = O.uses.indexOf(k) >= 0; return { label: l, sub: d, style: box(on), tick: tick(on), mark: on ? "✓" : "", onClick: () => setO({ uses: on ? O.uses.filter(x => x !== k) : O.uses.concat([k]) }) }; });
    const cur = O.country;
    out.obVols = ["Just starting", "Under USD 10K a month", "USD 10K to 100K", "Over USD 100K a month"].map(v => ({ label: v, style: box(O.vol === v), onClick: () => setO({ vol: v }) }));
    out.obTitle = ["", "Tell us about your business", "How will you use ElementPay?", "What do you want to do?", "Roughly how much will you move?", "Want a hand getting set up?"][O.step];
    out.obSub = ["", "Sets your currency, local rails and limits.", "This decides which pages and wallets you see. You can change it later in Settings.", "Pick all that apply. We set up the console around it.", "Helps us set the right limits. You can change it later.", "Optional. 20 minutes with our team, or go straight in."][O.step];
    const ok = O.step === 1 ? !!selCC && !!O.country : O.step === 2 ? !!O.scope : true;
    out.obNextStyle = "padding: 11px 22px; border-radius: 10px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 14px; font-weight: 600; " + (ok ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed");
    out.obNextLabel = O.step === 5 ? "Go to the console" : "Continue";
    out.obBackShow = O.step > 1; out.obBack = () => setO({ step: O.step - 1 });
    out.obSkipShow = O.step === 4;
    const finish = () => {
      const local = O.uses.indexOf("collect") >= 0;
      const intl = ["abroad", "remit", "stable"].some(x => O.uses.indexOf(x) >= 0);
      const nextType = isReg ? "Registered business" : "Sole proprietor";
      const soleOwner = nextType === "Sole proprietor"
        ? [{ name: "", role: "Owner", own: "100", nat: "", idType: "National ID", idNo: "", dob: "", res: "" }]
        : [];
      this.setState({
        ob: null,
        homeCountry: O.country,
        kyb: Object.assign({}, KYB0, { type: nextType, country: selName }),
        kybPeople: soleOwner.length ? soleOwner : (s.kybPeople || []),
        kybDocs: kybMergeDocs(kybDocsFor(nextType, soleOwner.length ? soleOwner : (s.kybPeople || [])), s.kybDocs || []),
        scope: O.scope || "both",
        builder: O.uses.indexOf("api") >= 0 ? 2 : s.builder,
      });
      this.xToast("Console set up for " + HOMES[O.country].country + ". Verify your business to go live.");
    };
    out.obNext = () => { if (!ok) return; if (O.step < N) setO({ step: O.step + 1 }); else finish(); };
    out.obSkip = () => setO({ step: O.step + 1 });
    out.obDays = ["Mon 9", "Tue 10", "Wed 11", "Thu 12"].map(d => ({ label: d, style: box(O.day === d).replace("padding: 14px 16px", "padding: 10px 12px; justify-content: center"), onClick: () => setO({ day: d, time: "" }) }));
    out.obTimes = ["10:00", "11:30", "14:00", "15:30"].map(t => ({ label: t, style: box(O.time === t).replace("padding: 14px 16px", "padding: 10px 12px; justify-content: center; font-family: var(--font-inter), Inter, system-ui, sans-serif"), onClick: () => setO({ time: t }) }));
    out.obDayPicked = !!O.day; out.obBooked = !!(O.day && O.time);
    out.obBookNote = O.day && O.time ? "Booked for " + O.day + " Nov at " + O.time + " EAT. Invite sent to your email." : "";
    return out;
  }

  waVals(r) {
    const s = this.state, out = {}, W = s.wa;
    /* Deposits, conversions and withdrawals are all test money outside live, so
       they key off the environment rather than KYB (see xSandboxEnv). A *paused*
       account still cannot withdraw in live — that is a payout suspension, not a
       verification gate. */
    const acct = s.acct || "live"; const sbx = !!s.demoSandbox; const sandboxEnv = this.xSandboxEnv();
    const inOk = sbx || sandboxEnv || acct === "live" || acct === "paused"; const outOk = sbx || sandboxEnv || acct === "live"; const convOk = inOk;
    const toast = m => this.xToast(m); const setW = o => this.setState(st => ({ wa: Object.assign({}, st.wa, o) }));
    const open = tab => () => {
      if (tab === "pay") { (r.npClick || (() => {}))(); return; }
      if (tab === "add" ? !inOk : tab === "convert" ? !convOk : !outOk) {
        toast(acct === "paused" && tab === "withdraw" ? "Payouts paused. Withdrawals are off." : "Verification required");
        return;
      }
      /* Reopen Move money on Withdraw with a pending deposit → restore instructions. */
      const pending = tab === "withdraw" ? (this.state.payoutDeposit || null) : null;
      if (pending && pending.address) {
        this._bumpPayoutReq();
        this.setState({
          wa: {
            tab: "withdraw", acc: "fiat", method: "", amt: String(pending.amount != null ? pending.amount : ""),
            dest: "", pin: "", from: HOME.cur, quoted: false,
            stage: "Awaiting deposit · " + (pending.order_id || ""),
            wm: "mobile",
            wcur: (this.state.wa && this.state.wa.wcur) || HOME.cur,
            wcc: (this.state.wa && this.state.wa.wcc) || String(countryFromCurrency(HOME.cur, MARKETS) || HOME.cc || "KE").toUpperCase(),
          },
          coinSel: null,
          partnerQuoteId: null, payoutQuote: null, payoutPreviewToken: null, payoutQuoteExpired: false,
        });
        return;
      }
      this._bumpPayoutReq();
      const waInit = { tab, acc: tab === "add" ? "fiat" : "fiat", method: "", amt: "", dest: "", pin: "", from: HOME.cur, quoted: false, stage: "" };
      if (tab === "withdraw") {
        waInit.wcur = HOME.cur;
        waInit.wcc = String(countryFromCurrency(HOME.cur, MARKETS) || HOME.cc || "KE").toUpperCase();
      }
      this.setState({
        wa: waInit,
        coinSel: null,
        payoutDeposit: null, payoutAcceptPending: false, partnerQuoteId: null, payoutQuote: null, payoutPreviewToken: null, payoutQuoteExpired: false,
      });
    };
    out.waAdd = open("add"); out.waConvert = open("convert"); out.waWithdraw = open("withdraw"); out.waPay = open("pay");
    const btn = (d, primary) => (primary ? "padding: 9px 14px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo);" : "padding: 9px 13px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink);") + " font-size: 13px; font-weight: 600; white-space: nowrap; " + (d ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
    out.waAddStyle = btn(!inOk, true); out.waConvStyle = btn(!convOk); out.waWdStyle = btn(!outOk); out.waPayStyle = btn(!outOk);
    out.waTitle = outOk ? "" : acct === "paused" ? "Payouts paused. Add money and Convert still work." : "Verification required";
    out.waOpen = !!W; if (!W) return out;
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const pill = (bg, fg) => "display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + bg + "; color: " + fg;
    const card = on => "display: flex; flex-direction: column; gap: 2px; align-items: flex-start; flex: 1 1 150px; min-width: 0; padding: 10px 12px; border-radius: 10px; cursor: pointer; text-align: left; color: var(--ink); border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)");
    const kv = (label, value, strong) => ({ label, value: String(value), vStyle: MONO + "white-space: nowrap; font-size: 12.5px; text-align: right; font-weight: " + (strong ? "600" : "600") + "; color: var(--ink)" });
    out.waClose = () => this.setState({ wa: null });
    out.waTabs = [["add", "Add money"], ["convert", "Convert"], ["withdraw", "Withdraw"]].map(([k, l]) => ({
      label: l,
      onClick: () => {
        if ((s.payoutDeposit || s.payoutAcceptPending) && k !== "withdraw") {
          toast(s.payoutDeposit
            ? "Finish the open payout deposit first, or tap Done"
            : "Accept in progress — wait for deposit instructions");
          return;
        }
        setW({ tab: k, method: "", stage: "", quoted: false, pin: "", amt: "" });
        if (!s.payoutDeposit && !s.payoutAcceptPending) {
          this._bumpPayoutReq();
          this.setState({ partnerQuoteId: null, payoutQuote: null, payoutPreviewToken: null, payoutQuoteExpired: false });
        }
      },
      style: "flex: 1; padding: 8px 12px; border: 0; border-radius: 7px; cursor: pointer; font-size: 12.5px; font-weight: 600; white-space: nowrap; background: " + (W.tab === k ? "var(--panel)" : "transparent") + "; color: " + (W.tab === k ? "var(--ink)" : "var(--muted)") + (W.tab === k ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : ""),
    }));
    ["add", "convert", "withdraw"].forEach(t => { out["wa_" + t] = W.tab === t; });
    const bal = this.xBal(s); const d = s.xDebit || {};
    const ACC = s.apiConnected
      ? [["settle", "USDC", "USDC settlement · " + String(((s.realStablecoinWallet || {}).network || "pick network")).toUpperCase(), 0]]
      : [["fiat", HOME.cur, HOME.curName, bal.KES], ["settle", "USDC", "USDC settlement", 0]];
    const A = ACC.find(a => a[0] === W.acc) || ACC[0];
    const amtN = Number(String(W.amt || "").replace(/[^0-9.]/g, "")) || 0;
    out.waAmt = W.amt || ""; out.setWaAmt = e => {
      if (W.tab === "withdraw" && (s.payoutDeposit || s.payoutAcceptPending)) {
        toast(s.payoutDeposit
          ? "Deposit amount is locked until you fund this payout or tap Done"
          : "Accept in progress — wait for deposit instructions");
        return;
      }
      setW({ amt: e.target.value, stage: "", quoted: false });
      if (W.tab === "withdraw") {
        this._bumpPayoutReq();
        this.setState({ partnerQuoteId: null, payoutQuote: null, payoutPreviewToken: null, payoutQuoteExpired: false });
      }
    };
    out.waAccs = (W.tab === "add" ? ACC : ACC.filter(a => a[0] === "fiat" || a[0] === "settle" || a[0] === "stellar")).map(a => ({ label: a[2], note: xfmt(a[3], a[1]), style: card(W.acc === a[0]), onClick: () => setW({ acc: a[0], method: "", stage: "" }) }));
    out.waCur = A[1];
    /* add money */
    const fiat = A[0] === "fiat";
    const MET = fiat ? [["mobile", HOME.mobile + " prompt", "Approve on your phone", true], ["bank", "Bank transfer", "Pay in with a reference", true], ["card", "Card", "Roadmap", false]] : [["deposit", "Deposit " + A[1], A[2].split("· ")[1] + " network only", true]];
    const met = MET.find(m => m[0] === W.method && m[3]) || MET[0];
    out.waMethods = MET.map(m => ({ label: m[1], note: m[2], style: card(met[0] === m[0]) + (m[3] ? "" : "; opacity: 0.5; cursor: not-allowed"), onClick: () => { if (m[3]) setW({ method: m[0], stage: "" }); } }));
    out.waIsMobile = met[0] === "mobile"; out.waIsBank = met[0] === "bank"; out.waIsDep = met[0] === "deposit"; out.waNeedAmt = met[0] !== "deposit";
    out.waBankRows = [kv("Account name", "ElementPay Ltd · client funds"), kv("Account number", "0120457781300"), kv("Reference", "TOPUP-ACME-" + (amtN ? Math.round(amtN) : "")), kv("Amount", amtN ? xfmt(amtN, A[1]) : "Any", true)];
    /* SAFETY: the design hardcoded real-looking deposit addresses here. Funds sent
       to one would be unrecoverable, so show a value that cannot be mistaken for
       an address until a real deposit-inbox feed exists. */
    out.waAddr = (s.realDepositAddresses || {})[A[0]] || "No deposit address yet";
    out.waHasAddr = !!(s.realDepositAddresses || {})[A[0]];
    out.waNet = s.apiConnected ? "your wallet network" : (A[2].split("· ")[1] || ""); out.waAsset = A[1];
    out.waStage = W.stage || ""; out.waStageShow = !!W.stage;
    const credit = (amt, method) => { const t = new Date(); const time = String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0"); this.setState(st => ({ topups: (st.topups || []).concat([{ cur: A[1] === "USDT" ? "USDT" : A[1], amt, method, time }]), wa: Object.assign({}, st.wa, { stage: "Received " + xfmt(amt, A[1]) + ". Your " + A[2] + " balance is updated.", done: true }) })); };
    out.waAddGo = () => { if (met[0] !== "deposit" && !amtN) { toast("Enter an amount"); return; } if (met[0] === "mobile") { setW({ stage: "Prompt sent to " + HOME.dial + "•• ••• 412. Approve it on the phone." }); setTimeout(() => credit(amtN, HOME.mobile), 2200); } else if (met[0] === "bank") { setW({ stage: "Waiting for your transfer. We credit it the moment it lands." }); setTimeout(() => credit(amtN, "Bank transfer"), 2600); } else { setW({ stage: "Watching the " + out.waNet + " network for your deposit…" }); setTimeout(() => credit(amtN || 500, "Deposit on " + out.waNet), 2200); } };
    out.waAddLabel = met[0] === "mobile" ? "Send prompt" : met[0] === "bank" ? "I have sent it" : "Simulate a deposit";
    out.waCopyAddr = () => { if (!out.waHasAddr) { toast("No deposit address yet for this account."); return; } try { navigator.clipboard.writeText(out.waAddr); } catch (e) {} toast("Address copied. " + A[1] + " on " + out.waNet + " only."); };
    /* convert */
    const others = ["KES", "NGN", "TZS", "USD"].filter(x => x !== HOME.cur).slice(0, 3);
    const BAL = { [HOME.cur]: bal.KES, USDC: bal.USDC, USDT: 3858.4 - (d.USDT || 0) + ((bal.TU || {}).USDT || 0) };
    others.forEach(x => { const base = { KES: 962460, NGN: 3418200, TZS: 12904000, USD: 18250 }[x] || 0; BAL[x] = base - (d[x] || 0) + ((bal.TU || {})[x] || 0); });
    const assets = [HOME.cur, "USDC", "USDT"].concat(others);
    const from = assets.indexOf(W.from) >= 0 ? W.from : HOME.cur;
    const to = W.to && W.to !== from && assets.indexOf(W.to) >= 0 ? W.to : (from === "USDC" ? HOME.cur : "USDC");
    const corr = "CV-" + from + "-" + to; const c = XCOR[corr];
    const stage = W.cstage || "edit";
    const j = ((((s.xqJ || 0) * 7) % 5) - 2) * 0.0004 * (stage === "review" ? 1 : 0);
    const side = W.side || "pay";
    const rate1 = xcalc(corr, 100, j).rate;
    const inN = Number(String(W.camt || "").replace(/[^0-9.]/g, "")) || 0;
    const payN = side === "pay" ? inN : inN / (0.995 * rate1);
    const k = xcalc(corr, payN, j);
    const getN = side === "pay" ? k.recv : inN;
    const fmtIn = (v, cur) => v ? (cur === "USDC" || cur === "USDT" || cur === "USD" ? (Math.round(v * 100) / 100).toLocaleString("en-US") : Math.round(v).toLocaleString("en-US")) : "";
    out.cvPay = side === "pay" ? (W.camt || "") : fmtIn(payN, from); out.cvGet = side === "get" ? (W.camt || "") : fmtIn(getN, to);
    out.setCvPay = e => setW({ camt: e.target.value, side: "pay" }); out.setCvGet = e => setW({ camt: e.target.value, side: "get" });
    const iconSt = x => x === "USDC" || x === "USDT" ? "display: inline-grid; place-items: center; flex-shrink: 0; width: 22px; height: 22px; border-radius: 999px; color: #fff; font-size: 12px; font-weight: 600; background: " + (x === "USDT" ? "#26a17b" : "#2775ca") : "display: inline-block; flex-shrink: 0; width: 22px; height: 16px; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat var(--surface); background-image: url(" + EP_FLAG_URL(({ KES: "ke", NGN: "ng", TZS: "tz", UGX: "ug", RWF: "rw", GHS: "gh", USD: "us" }[x] || "ke")) + ")";
    const iconTx = x => x === "USDT" ? "₮" : x === "USDC" ? "$" : "";
    const nm = x => x === "USDC" ? "USD Coin" : x === "USDT" ? "Tether" : x === HOME.cur ? HOME.curName : ({ KES: "Kenyan shilling", NGN: "Nigerian naira", TZS: "Tanzanian shilling", USD: "US dollar" }[x] || x);
    out.cvFrom = { code: from, icon: iconSt(from), tx: iconTx(from), bal: "Balance " + xfmt(BAL[from] || 0, from) };
    out.cvTo = { code: to, icon: iconSt(to), tx: iconTx(to), bal: "Balance " + xfmt(BAL[to] || 0, to) };
    out.cvMax = () => setW({ camt: fmtIn(BAL[from] || 0, from), side: "pay" });
    out.cvFlip = () => setW({ from: to, to: from, camt: "", side: "pay" });
    out.cvPickFrom = () => setW({ cpick: W.cpick === "from" ? null : "from", cq: "" }); out.cvPickTo = () => setW({ cpick: W.cpick === "to" ? null : "to", cq: "" }); out.cvPickClose = () => setW({ cpick: null });
    out.cvPickFromOpen = W.cpick === "from"; out.cvPickToOpen = W.cpick === "to"; out.cvQ = W.cq || ""; out.setCvQ = e => setW({ cq: e.target.value }); const cq = (W.cq || "").toLowerCase();
    out.cvPicking = false; out.cvNotPicking = true; out.cvFromZ = W.cpick === "from" ? "z-index: 3" : "z-index: 0"; out.cvToZ = W.cpick === "to" ? "z-index: 3" : "z-index: 0"; out.cvPickTitle = W.cpick === "from" ? "Convert from" : "Convert to";
    const mk = x => { const pair = W.cpick === "from" ? (x === to ? null : XCOR["CV-" + x + "-" + to]) : (x === from ? null : XCOR["CV-" + from + "-" + x]); const cur = W.cpick === "from" ? from : to; return { code: x, check: x === cur ? "✓" : "", name: nm(x), icon: iconSt(x), tx: iconTx(x), bal: xfmt(BAL[x] || 0, x), tag: pair ? pair.tag : "Same asset", tagStyle: pair && pair.tag === "Live" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--surface)", "var(--muted)"), style: "display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border: 0; border-radius: 8px; text-align: left; cursor: pointer; color: var(--ink); background: " + (x === cur ? "var(--indigo-tint)" : "transparent"), onClick: () => { if (W.cpick === "from") setW({ from: x, to: x === to ? from : to, cpick: null, camt: "" }); else setW({ to: x, from: x === from ? to : from, cpick: null }); } }; };
    const fq = x => !cq || (x + " " + nm(x)).toLowerCase().includes(cq); out.cvPickFiat = [HOME.cur].concat(others).filter(fq).map(mk); out.cvPickCoin = ["USDC", "USDT"].filter(fq).map(mk); out.cvPickFiatHas = out.cvPickFiat.length > 0; out.cvPickCoinHas = out.cvPickCoin.length > 0; out.cvPickNone = !out.cvPickFiatHas && !out.cvPickCoinHas;
    out.cvRate = "1 " + from + " = " + xrate(k.rate || rate1) + " " + to; out.cvTag = c.tag; out.cvTagStyle = c.tag === "Live" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--surface)", "var(--muted)");
    out.cvDetailsOpen = !!W.cdet; out.cvDetailsToggle = () => setW({ cdet: !W.cdet }); out.cvDetailsLabel = W.cdet ? "Hide details" : "Details";
    out.cvRows = [kv("Rate", out.cvRate), kv("Spread", k.sp.toFixed(2) + "% · " + xfmt(k.spreadCost, from)), kv("Fee · 0.5%", xfmt(k.fee, from)), kv("Route", c.rail), kv("Settles", "Instantly, both balances")];
    const availF = BAL[from] || 0;
    const err = !payN ? "" : payN > availF ? "Not enough " + from + ". You have " + xfmt(availF, from) + "." : "";
    out.cvErr = err; out.cvErrShow = !!err;
    out.cvReviewStyle = btn(!payN || !!err, true) + "; width: 100%";
    out.cvReview = () => { if (!payN || err) return; setW({ cstage: "review" }); this.setState({ xqJ: 0, xqCount: 0 }); this.xStartQuote(); };
    out.cvEdit = stage === "edit"; out.cvRev = stage === "review"; out.cvDone = stage === "done";
    const ttl = s.xqTtl == null ? 30 : s.xqTtl;
    out.cvLock = "Rate locked · 0:" + String(ttl).padStart(2, "0"); out.cvLockStyle = pill(ttl <= 8 ? "var(--warn-bg)" : "var(--indigo-tint)", ttl <= 8 ? "var(--warn-text)" : "var(--indigo-text)") + "; " + MONO;
    out.cvLockBar = "display: block; height: 100%; border-radius: 999px; transition: width 1s linear; width: " + (ttl / 30 * 100) + "%; background: " + (ttl <= 8 ? "var(--warn-text)" : "var(--indigo)");
    out.cvRequote = s.xqCount ? "Requoted " + s.xqCount + (s.xqCount === 1 ? " time" : " times") + ". Amounts below are current." : "Requotes automatically at 0:00.";
    out.cvSumPay = xfmt(payN, from); out.cvSumGet = xfmt(getN, to);
    out.cvBack = () => setW({ cstage: "edit" });
    out.cvConfirm = () => { if (!payN || err) return; const s0 = this.state; const id = (s0.demoSandbox ? "XT-" : "XB-") + (24120 + (s0.xpNew || []).length); const t = new Date(); const time = String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0"); const before = { f: BAL[from] || 0, t: BAL[to] || 0 }; this.setState(st => { const dd = Object.assign({}, st.xDebit); dd[from] = (dd[from] || 0) + payN; dd[to] = (dd[to] || 0) - getN; return { xpNew: [{ id, party: "own", corr, send: Math.round(payN * 100) / 100, status: "Settled", date: "Nov 7", time, j, sbx: !!st.demoSandbox, conv: true }].concat(st.xpNew || []), xDebit: dd, wa: Object.assign({}, st.wa, { cstage: "done", crec: { id, pay: xfmt(payN, from), get: xfmt(getN, to), rate: "1 " + from + " = " + xrate(k.rate) + " " + to, fee: xfmt(k.fee, from), nf: xfmt(before.f - payN, from), nt: xfmt(before.t + getN, to), from, to } }) }; }); };
    const R0 = W.crec || {};
    out.cvRec = R0; out.cvRecRows = [kv("Rate", R0.rate || ""), kv("Fee", R0.fee || ""), kv("New " + (R0.from || "") + " balance", R0.nf || "", true), kv("New " + (R0.to || "") + " balance", R0.nt || "", true), kv("Reference", R0.id || "")];
    out.cvAgain = () => setW({ cstage: "edit", camt: "", crec: null });
    out.cvViewTx = () => this.setState({ wa: null, view: "transactions" });
    out.waClose2 = () => this.setState({ wa: null });
    /* withdraw */
    const fromUsdc = A[0] === "stellar";
    const dests = (Array.isArray(r.destRows) ? r.destRows : []).map(x => ({ name: x.name, kind: x.kind, ok: x.st === "Verified", note: x.note })).filter(x => fromUsdc ? String(x.kind || "").indexOf("Crypto") >= 0 || String(x.kind || "").indexOf("Bank") >= 0 : String(x.kind || "").indexOf("Crypto") < 0);
    /* Never offer local KES fiat as a Move-money destination. */
    const destsSafe = dests.filter(x => String(x.kind || "").indexOf("KES") < 0 && String(x.name || "").indexOf("KES") < 0);
    const D = destsSafe.find(x => x.name === W.dest && x.ok) || destsSafe.find(x => x.ok);
    out.waDests = (destsSafe || []).map(x => ({ label: x.name, note: x.ok ? x.kind : x.note || "Cooling off", style: card(D && D.name === x.name) + (x.ok ? "" : "; opacity: 0.5; cursor: not-allowed"), onClick: () => { if (x.ok) setW({ dest: x.name }); else toast("New destinations wait 24 hours (placeholder)"); } }));
    out.waNewDest = () => toast("Local currency destinations are Coming soon");
    const mobileD = D && String(D.kind || "").indexOf("Mobile") >= 0; const cryptoD = D && String(D.kind || "").indexOf("Crypto") >= 0;
    const wk = fromUsdc && !cryptoD ? xcalc("USDC-KE", amtN, 0) : null;
    const wfee = cryptoD ? 1 : mobileD ? Math.round(amtN * 0.005 * 100) / 100 : wk ? wk.fee : Math.round(50 * HOME.f);
    const availW = fromUsdc ? bal.USDC : bal.KES;
    out.waWdRows = [kv("From", A[2] + " · " + xfmt(availW, A[1])), kv("To", D ? D.name : "Pick a destination"), kv("Fee", xfmt(wfee, A[1]))].concat(wk ? [kv("Rate", "1 USDC = " + xrate(wk.rate) + " " + HOME.cur), kv("They receive", xfmt(wk.recv, HOME.cur), true)] : [kv("You receive", xfmt(Math.max(0, amtN - wfee), A[1]), true)], [kv("Arrives", cryptoD ? "Under 1 minute" : mobileD ? "Under 2 minutes" : "Same business day")]);
    const big = amtN / XUSD[A[1] === "USDC" ? "USDC" : HOME.cur] * XUSD[HOME.cur] > Infinity;
    out.waBig = big; out.waBigNote = "Above the approval threshold. A second approver must approve.";
    out.waPin = W.pin === "passkey" ? "" : (W.pin || ""); out.setWaPin = e => setW({ pin: e.target.value.replace(/\D/g, "").slice(0, 6) });
    out.waPasskey = () => setW({ pin: "passkey" }); out.waPasskeyLabel = W.pin === "passkey" ? "✓ Passkey confirmed" : "Use passkey";
    const okW = outOk && amtN > 0 && amtN <= availW && !!D && ((W.pin || "").length >= 4 || W.pin === "passkey");
    out.waWdShort = amtN > availW; out.waWdShortNote = "Above your available " + xfmt(availW, A[1]) + ".";
    out.waWdStyle2 = btn(!okW, true); out.waWdLabel = big ? "Send for second approval" : "Withdraw";
    out.waWdGo = () => { if (!outOk) { toast(acct === "paused" ? "Payouts paused. Withdrawals are off." : "Verification required"); return; } if (!okW) { toast(!D ? "Pick a destination" : "Enter an amount and approve with PIN or passkey"); return; } const s0 = this.state; const id = (s0.demoSandbox ? "XT-" : "XB-") + (24120 + (s0.xpNew || []).length); const t = new Date(); const time = String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0"); const p = { id, party: "own", corr: fromUsdc && !cryptoD ? "USDC-KE" : "LOCAL", send: amtN, status: big ? "Awaiting approval" : "Settling", date: "Nov 7", time, j: 0, sbx: !!s0.demoSandbox, dest: D.name, fee: wk ? undefined : wfee }; this.setState(st => Object.assign({ xpNew: [p].concat(st.xpNew || []), wa: Object.assign({}, st.wa, { pin: "", stage: big ? "Sent for second approval. " + id + " is in Needs you." : "Withdrawal on its way to " + D.name + ". " + id + " is in Transactions.", done: true }) }, big ? {} : { xDebit: Object.assign({}, st.xDebit, { [fromUsdc ? "USDC" : HOME.cur]: ((st.xDebit || {})[fromUsdc ? "USDC" : HOME.cur] || 0) + amtN }) })); if (!big) setTimeout(() => this.setState(st => ({ xpNew: (st.xpNew || []).map(x => x.id === id ? Object.assign({}, x, { status: "Settled" }) : x) })), 2500); };
    out.waPaused = !outOk && W.tab === "withdraw";
    try {
    if (W.tab === "withdraw") {
      const corridors = offrampCorridorsFromCatalog(s.realPartnerCatalog);
      const homeIso = String(countryFromCurrency(HOME.cur, MARKETS) || HOME.cc || "KE").toUpperCase();
      let destCur = String(W.wcur || HOME.cur).toUpperCase();
      let destCc = String(W.wcc || homeIso).toUpperCase();
      const corridorHit = corridors.find(c => c.country === destCc && c.currency === destCur)
        || corridors.find(c => c.currency === destCur)
        || corridors.find(c => c.country === homeIso)
        || corridors[0]
        || { country: homeIso, currency: HOME.cur, name: HOME.country || "Kenya" };
      destCur = corridorHit.currency;
      destCc = corridorHit.country;
      const HC = destCur;
      /* Dial from selected country — never fall back to Kenya when corridor ≠ KE. */
      const ISO_DIAL = { KE: "+254", TZ: "+255", UG: "+256", RW: "+250", GH: "+233", NG: "+234", ZA: "+27", MW: "+265", BW: "+267", ZM: "+260", CI: "+225", CM: "+237", SN: "+221", TG: "+228", BJ: "+229" };
      let destDial = "";
      if (MARKETS[HC] && MARKETS[HC].dial) destDial = String(MARKETS[HC].dial);
      if (!destDial) {
        const mktKeys = Object.keys(MARKETS);
        for (let i = 0; i < mktKeys.length; i++) {
          const m = MARKETS[mktKeys[i]];
          if (m && String(m.iso || "").toUpperCase() === destCc && m.dial) { destDial = String(m.dial); break; }
        }
      }
      if (!destDial && HOMES[HC] && HOMES[HC].dial) destDial = String(HOMES[HC].dial).split(" ")[0];
      if (!destDial) destDial = ISO_DIAL[destCc] || "";
      const wm = W.wm || "mobile";
      const fundRails = offrampFundingRailsFromCatalog(s.realPartnerCatalog, destCc);
      const fundRail = fundRails.find(r => r.id === W.wfrom) || fundRails[0] || null;
      const fc = (fundRail && fundRail.currency) || "USDC";
      const coinIco = c => "width: 22px; height: 22px; flex-shrink: 0; border-radius: 999px; background: center/contain no-repeat url(https://cryptologos.cc/logos/" + (c === "USDC" ? "usd-coin-usdc" : "tether-usdt") + "-logo.svg?v=040)";
      const clearQuote = () => {
        this._bumpPayoutReq();
        this.setState({ partnerQuoteId: null, payoutQuote: null, payoutPreviewToken: null, payoutQuoteExpired: false });
        /* Keep payoutDeposit until Done — never wipe accepted deposit instructions here. */
      };
      const guardDepositEdit = () => {
        if (s.payoutDeposit || s.payoutAcceptPending) {
          toast(s.payoutDeposit
            ? "Finish the open payout deposit first, or tap Done"
            : "Accept in progress — wait for deposit instructions");
          return true;
        }
        return false;
      };
      const corridorChip = on => "display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; cursor: pointer; font-size: 12px; font-weight: 600; color: var(--ink); border: 1.5px solid " + (on ? "var(--indigo)" : "var(--border)") + "; background: " + (on ? "var(--panel-solid)" : "transparent");
      out.wdCorridorsShow = corridors.length > 0;
      out.wdCorridors = (corridors.length ? corridors : [{ country: homeIso, currency: HOME.cur, name: HOME.country || "Kenya" }]).map(c => {
        const on = c.country === destCc && c.currency === destCur;
        const flag = "width: 16px; height: 12px; border-radius: 2px; background: center/cover no-repeat url(" + EP_FLAG_URL(String(c.country || "").toLowerCase()) + ")";
        return {
          label: c.currency,
          note: c.name,
          icon: flag,
          style: corridorChip(on) + ((s.payoutDeposit || s.payoutAcceptPending) ? "; opacity: 0.7" : ""),
          onClick: () => {
            if (guardDepositEdit()) return;
            setW({ wcur: c.currency, wcc: c.country, wprov: "", wphone: "", wacct: "", wacctName: "", wfrom: "" });
            clearQuote();
            if (s.apiConnected) this.epRefreshPartnerCorridor(c.currency, "OffRamp", { country: c.country, force: true, toast: true });
          },
        };
      });
      out.wdFroms = fundRails.map(r => {
        const on = !!(fundRail && fundRail.id === r.id);
        return {
          code: r.label,
          bal: r.sub,
          icon: coinIco(r.currency === "USDC" ? "USDC" : "USDT"),
          tx: "",
          style: "display: flex; align-items: center; gap: 9px; flex: 1 1 140px; min-width: 0; padding: 8px 11px; border-radius: 10px; cursor: pointer; color: var(--ink); border: 1.5px solid " + (on ? "var(--indigo)" : "var(--border)") + "; background: " + (on ? "var(--panel-solid)" : "transparent") + (on ? "; box-shadow: 0 2px 8px -4px rgba(20,24,28,0.25)" : "") + ((s.payoutDeposit || s.payoutAcceptPending) ? "; opacity: 0.7" : ""),
          onClick: () => {
            if (guardDepositEdit()) return;
            setW({ wfrom: r.id, amt: W.amt || "" });
            clearQuote();
          },
        };
      });
      out.wdCur = fc;
      /* Quote-first OffRamp: amount is crypto to send — no ledger Max. */
      out.wdMax = () => toast(s.apiConnected ? "Enter the crypto amount you will send after quote" : "Max is unavailable for funding rails");
      const avail = Infinity;
      const P = { mobile: "M7 2.5h10a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 20V4A1.5 1.5 0 0 1 7 2.5zM10.5 18h3", bank: "M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18", coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9.5c0-1.1 1.3-2 3-2s3 .9 3 2-1.3 1.6-3 2-3 .9-3 2 1.3 2 3 2 3-.9 3-2M12 6v1.5M12 16.5V18" };
      const seg = on => "flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 9px 10px; border: 0; border-radius: 8px; cursor: pointer; font-size: 12.5px; font-weight: 600; white-space: nowrap; background: " + (on ? "var(--panel)" : "transparent") + "; color: " + (on ? "var(--ink)" : "var(--muted)") + (on ? "; box-shadow: 0 1px 3px rgba(20,24,28,0.14)" : "");
      out.wdMethods = [["mobile", "Mobile money"], ["bank", "Bank"], ["coin", "Stablecoin"]].map(([k, l]) => ({
        label: l,
        path: P[k],
        style: seg(wm === k),
        onClick: () => {
          if (guardDepositEdit()) return;
          setW({ wm: k, wprov: "", wprovOpen: false });
          clearQuote();
        },
      }));
      const CAT = { KES: { mobile: [["mpesa", "M-Pesa", "Safaricom", "M", "#1f9d55"], ["airtel", "Airtel Money", "Airtel Kenya", "A", "#e5484d"]], bank: ["Equity Bank", "KCB Bank", "NCBA Bank", "Co-operative Bank", "Stanbic Bank", "Absa Bank Kenya", "I&M Bank", "Diamond Trust Bank", "Family Bank", "Standard Chartered Kenya"] }, NGN: { mobile: [], bank: ["Access Bank", "GTBank", "Zenith Bank", "First Bank", "UBA", "Opay", "Moniepoint", "Kuda"] }, UGX: { mobile: [["mtn", "MTN Mobile Money", "MTN Uganda", "M", "#f5b400"], ["airtel", "Airtel Money", "Airtel Uganda", "A", "#e5484d"]], bank: [] }, TZS: { mobile: [["mpesa", "M-Pesa", "Vodacom", "M", "#1f9d55"], ["tigo", "Mixx by Yas", "Tigo", "Y", "#1d4ed8"]], bank: ["CRDB Bank", "NMB Bank"] } };
      const liveOff = s.apiConnected ? payoutCatalogFromMethods(s.realPartnerMethodsOffRamp, HC) : null;
      const cat = (liveOff && (liveOff.mobile.length || liveOff.bank.length))
        ? { mobile: liveOff.mobile.length ? liveOff.mobile : [["mm", "Mobile money", "Local operator", "M", "#1f9d55"]], bank: liveOff.bank.length ? liveOff.bank : ["Local bank"] }
        : (CAT[HC] || { mobile: [["mm", "Mobile money", "Local operator", "M", "#1f9d55"]], bank: ["Local bank"] });
      const bankBadge = n => "width: 30px; height: 30px; flex-shrink: 0; border-radius: 9px; display: grid; place-items: center; color: var(--ink); font-size: 12px; font-weight: 600; background: var(--surface)";
      const ini = n => n.replace(/Bank|&/g, "").trim().split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
      const COINS = [["usdc_base", "USDC", "Recommended network", "USDC", "#0052FF"], ["usdt_polygon", "USDT", "Alternate network", "USDT", "#8247E5"]];
      let provs = wm === "mobile" ? cat.mobile.map(p => ({ id: p[0], name: p[1], sub: p[2], btx: p[3], badge: "width: 30px; height: 30px; flex-shrink: 0; border-radius: 9px; display: grid; place-items: center; color: #fff; font-size: 12px; font-weight: 600; background: " + p[4], cur: HC }))
        : wm === "bank" ? cat.bank.map(n => ({ id: n, name: n, sub: HC + " · bank transfer", btx: ini(n), badge: bankBadge(n), cur: HC }))
        : COINS.map(c => ({ id: c[0], name: c[1], sub: c[2], btx: "", badge: coinIco(c[3]).replace("22px; height: 22px", "30px; height: 30px"), cur: c[3] }));
      const q = (W.wq || "").toLowerCase(); const shown = q ? provs.filter(p => p.name.toLowerCase().indexOf(q) >= 0) : provs;
      const Pv = provs.find(p => p.id === W.wprov) || provs[0] || { id: "", name: "Not available in " + HOME.country, sub: "", btx: "", badge: bankBadge(""), cur: HC };
      out.wdProv = Pv; out.wdProvOpen = !!W.wprovOpen; out.wdProvToggle = () => setW({ wprovOpen: !W.wprovOpen, wq: "" });
      out.wdProvSearch = wm === "bank" && provs.length > 5; out.wdQ = W.wq || ""; out.setWdQ = e => setW({ wq: e.target.value });
      out.wdProvs = shown.map(p => Object.assign({}, p, {
        check: p.id === Pv.id ? "✓" : "",
        onClick: () => {
          if (guardDepositEdit()) return;
          setW({ wprov: p.id, wprovOpen: false, wq: "" });
          clearQuote();
          if (s.apiConnected && (wm === "mobile" || wm === "bank")) {
            this.epLoadPartnerRequirements(destCc, HC, "OffRamp", wm === "mobile" ? "mobile_money" : "bank");
          }
        },
      }));
      out.wdIsMobile = wm === "mobile"; out.wdIsBank = wm === "bank"; out.wdIsCoin = wm === "coin";
      out.wdDial = String(destDial || "").split(" ")[0];
      out.wdPhone = W.wphone || ""; out.setWdPhone = e => setW({ wphone: e.target.value.replace(/[^0-9 ]/g, "").slice(0, 13) });
      out.wdAcct = W.wacct || ""; out.setWdAcct = e => setW({ wacct: e.target.value.replace(/\D/g, "").slice(0, 18) });
      out.wdAcctName = W.wacctName != null ? W.wacctName : ""; out.setWdAcctName = e => setW({ wacctName: e.target.value });
      out.wdAddr = W.waddr || ""; out.setWdAddr = e => setW({ waddr: e.target.value.trim() });
      out.wdAddrWarn = "Send only to a " + Pv.name + " address. Funds sent on the wrong network can't be recovered.";
      const phoneOk = (W.wphone || "").replace(/\D/g, "").length >= 9;
      const nameOk = !!(out.wdAcctName || "").trim();
      const acctOk = (W.wacct || "").length >= 6 && nameOk;
      const addrOk = /^0x[0-9a-fA-F]{40}$/.test(W.waddr || "");
      const destOk = !!Pv.id && (wm === "mobile" ? (phoneOk && nameOk) : wm === "bank" ? acctOk : addrOk);
      out.wdNameShow = false;
      out.wdNameNote = "";
      const RECENT = ({ mobile: [], bank: [], coin: [] }[wm]) || [];
      out.wdRecentHas = Array.isArray(RECENT) && RECENT.length > 0 && HC === "KES";
      out.wdRecent = (Array.isArray(RECENT) ? RECENT : []).map(([l, o]) => ({ label: l, style: "padding: 5px 10px; border-radius: 999px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap", onClick: () => setW(o) }));
      const D = destOk ? [Pv.id, wm === "mobile" ? Pv.name + " · " + out.wdDial + " " + W.wphone : wm === "bank" ? Pv.name + " ••••" + (W.wacct || "").slice(-4) : Pv.name + " · " + (W.waddr || "").slice(0, 6) + "…" + (W.waddr || "").slice(-4), "", Pv.cur] : null;
      const tc = D ? D[3] : HC; const conv = tc !== fc;
      const rate = conv ? (XUSD[tc] || 1) / (XUSD[fc] || 1) * 0.994 : 1;
      const feeF = wm === "coin" ? 1 * (XUSD[fc] || 1) : wm === "mobile" ? amtN * 0.005 : 50 * HOME.f / (XUSD[HC] || 1) * (XUSD[fc] || 1);
      const recv = Math.max(0, (amtN - feeF) * rate);
      const rowSt = "display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 9px 0";
      const kv2 = (l, v, strong, first) => ({ label: l, value: v, rowStyle: rowSt + (first ? "" : "; border-top: 1px solid var(--line)"), vStyle: MONO + "white-space: nowrap; text-align: right; font-size: " + (strong ? "14px" : "12.5px") + "; font-weight: " + (strong ? 600 : 600) + "; color: var(--ink)" });
      const fmtQuoteAmt = (v, fallbackCur) => {
        if (v == null || v === "") return "—";
        if (typeof v === "object") {
          const n = v.amount != null ? v.amount : (v.value != null ? v.value : null);
          const c = v.currency || fallbackCur || fc;
          return n != null ? xfmt(Number(n), c) : "—";
        }
        if (typeof v === "number") return xfmt(v, fallbackCur || fc);
        return String(v);
      };
      const am = (s.payoutQuote && s.payoutQuote.amounts) || {};
      const liveOk = !!(s.payoutQuote && (s.payoutPreviewToken || s.partnerQuoteId) && !s.payoutQuoteExpired);
      out.wdRows = liveOk
        ? [kv2("Fee", am.fees != null ? fmtQuoteAmt(am.fees, fc) : "—", false, true)].concat(am.rate != null ? [kv2("Rate", String(am.rate))] : [], [kv2("You receive", am.user_receives != null ? fmtQuoteAmt(am.user_receives, HC) : "—", true), kv2("Arrives", wm === "coin" ? "Under 1 minute" : wm === "mobile" ? "Under 2 minutes" : "Same business day")])
        : [kv2("Fee", xfmt(feeF, fc), false, true)].concat(conv ? [kv2("Rate", "1 " + fc + " = " + xrate(rate) + " " + tc)] : [], [kv2("You receive", xfmt(recv, tc), true), kv2("Arrives", wm === "coin" ? "Under 1 minute" : wm === "mobile" ? "Under 2 minutes" : "Same business day")]);
      out.waWdShort = false; out.waWdShortNote = "";
      const alt = s.tfBk === "whatsapp" ? "WhatsApp" : "email"; const viaAlt = !!W.codeAlt;
      out.wdCodeLabel = viaAlt ? "Code sent by " + alt : "Authenticator code"; out.wdCodeSwapLabel = viaAlt ? "Use authenticator" : "Send code by " + alt;
      out.wdCodeSwap = () => { setW({ codeAlt: !viaAlt, code: "" }); if (!viaAlt) toast("Code sent by " + alt + ". It expires in 10 minutes."); };
      out.wdCode = W.code || ""; out.setWdCode = e => setW({ code: e.target.value.replace(/\D/g, "").slice(0, 6) });
      const ok = outOk && amtN > 0 && !!D;
      out.pqYouSend = fmtQuoteAmt(am.user_pays, fc) !== "—" ? fmtQuoteAmt(am.user_pays, fc)
        : (s.payoutQuote && (s.payoutQuote.you_send || s.payoutQuote.amount)) || (amtN ? xfmt(amtN, fc) : "—");
      out.pqNetworkFee = am.fees != null ? fmtQuoteAmt(am.fees, fc)
        : ((s.payoutQuote && (s.payoutQuote.network_fee || s.payoutQuote.fee)) || "—");
      out.pqRecipientGets = am.user_receives != null ? fmtQuoteAmt(am.user_receives, HC)
        : ((s.payoutQuote && (s.payoutQuote.recipient_gets || s.payoutQuote.receive)) || "—");
      out.pqEta = (s.payoutQuote && (s.payoutQuote.eta || s.payoutQuote.delivery)) || (wm === "coin" ? "Under 2 minutes after confirmation" : (liveOk ? "Under 2 minutes after deposit" : "—"));
      const pqLeft = s.payoutQuoteLeft != null ? s.payoutQuoteLeft : (s.payoutQuoteExpiresAt ? Math.max(0, Math.floor((Date.parse(s.payoutQuoteExpiresAt) - Date.now()) / 1000)) : null);
      out.pqCountdown = pqLeft != null ? ("0:" + String(Math.max(0, pqLeft) % 60).padStart(2, "0")) : "";
      if (pqLeft != null && pqLeft >= 60) out.pqCountdown = String(Math.floor(pqLeft / 60)) + ":" + String(pqLeft % 60).padStart(2, "0");
      out.pqExpired = !!s.payoutQuoteExpired || (pqLeft != null && pqLeft <= 0);
      out.pqLive = !!(s.payoutQuote && (s.payoutPreviewToken || s.partnerQuoteId) && !out.pqExpired);
      /* Hide quote panel once deposit instructions are on screen. */
      out.pqShow = !!(s.apiConnected && !s.payoutDeposit && (wm === "coin" || wm === "mobile" || wm === "bank"));
      const _armQuoteTimer = (exp) => {
        clearInterval(this._pqI);
        this._pqI = setInterval(() => {
          this.setState(st => {
            if (!st.payoutQuoteExpiresAt) return null;
            const left = Math.max(0, Math.floor((Date.parse(st.payoutQuoteExpiresAt) - Date.now()) / 1000));
            if (left <= 0) return { payoutQuoteLeft: 0, payoutQuoteExpired: true, payoutQuote: null, payoutPreviewToken: null, partnerQuoteId: null };
            return { payoutQuoteLeft: left };
          });
        }, 1000);
      };
      out.pqRefresh = () => {
        if (s.payoutDeposit || s.payoutAcceptPending) {
          toast(s.payoutDeposit
            ? "Finish the open payout deposit first, or tap Done"
            : "Accept in progress — wait for deposit instructions");
          return;
        }
        if (!amtN) { toast("Enter an amount"); return; }
        const reqToken = this._bumpPayoutReq();
        if (wm === "coin") {
          const chainKey = String(Pv.id || "base").toLowerCase();
          const chain = chainKey.indexOf("base") >= 0 ? "base" : chainKey.indexOf("polygon") >= 0 ? "polygon" : chainKey.indexOf("stellar") >= 0 ? "stellar" : "base";
          const addr = W.waddr || "";
          if (!addr) { toast("Enter destination address"); return; }
          api.payoutQuote(String(amtN), chain, addr).then(d => {
            if (reqToken !== this._payoutReqCurrent()) return;
            const exp = d && d.expires_at;
            this.setState({ payoutQuote: d, payoutPreviewToken: d && d.preview_token, partnerQuoteId: null, payoutQuoteExpiresAt: exp || null, payoutQuoteExpired: false, payoutQuoteLeft: exp ? Math.max(0, Math.floor((Date.parse(exp) - Date.now()) / 1000)) : 30 });
            _armQuoteTimer(exp);
          }).catch(e => { if (reqToken === this._payoutReqCurrent()) toast(e.message || "Quote failed"); });
          return;
        }
        /* Partner OffRamp quote (mobile / bank) via JWT facade. */
        const settle = s.realSettlement || s.realStablecoinWallet || {};
        const refundAddr = String(settle.wallet_address || settle.address || "").trim();
        if (!refundAddr) { toast("Set settlement address + network in Wallets first (used for refunds)"); return; }
        if (wm === "mobile" && !phoneOk) { toast("Enter the phone number"); return; }
        if (wm === "mobile" && !nameOk) { toast("Enter the recipient name"); return; }
        if (wm === "bank" && !acctOk) { toast("Enter the account number and name"); return; }
        if (!fundRails.length || !fundRail || !fundRail.currency || !fundRail.network) {
          toast("No funding asset available for this corridor");
          return;
        }
        const fundToken = String(fundRail.token || "").trim();
        if (!fundToken) {
          toast("Funding asset is missing a token address for this corridor");
          return;
        }
        const bizCid = String(s.realPartnerCustomerId || "").trim();
        if (!bizCid) {
          toast("Business verification is not linked for payouts — contact support");
          return;
        }
        const pmType = wm === "mobile" ? "mobile_money" : "bank";
        const dial = String(out.wdDial || "").replace(/\D/g, "");
        if (wm === "mobile" && !dial) { toast("Dial code unavailable for this country"); return; }
        const phone = "+" + dial + String(W.wphone || "").replace(/\D/g, "");
        const recipName = String(out.wdAcctName || "").trim();
        const pm = { type: pmType, network_id: String(Pv.id || "") };
        if (wm === "mobile") {
          pm.phone_number = phone;
          pm.account_name = recipName;
        }
        if (wm === "bank") {
          pm.account_name = recipName;
          pm.account_number = String(W.wacct || "").trim();
        }
        const fundCur = fundRail.currency;
        const fundNetwork = fundRail.network;
        this.epLoadPartnerRequirements(destCc, HC, "OffRamp", pmType);
        api.partnerQuote({
          order_type: "OffRamp",
          currency: HC,
          country: destCc,
          crypto_amount: amtN,
          token: fundToken,
          asset: { currency: fundCur, network: fundNetwork, token: fundToken },
          refund_address: refundAddr,
          customer_id: bizCid,
          payment_method: pm,
        }).then((d) => {
          if (reqToken !== this._payoutReqCurrent()) return;
          const exp = d && (d.expires_at || (d.quote && d.quote.expires_at));
          const qid = d && (d.quote_id || (d.quote && d.quote.quote_id));
          this.setState({
            payoutQuote: d,
            payoutPreviewToken: null,
            partnerQuoteId: qid || null,
            payoutQuoteExpiresAt: exp || null,
            payoutQuoteExpired: false,
            payoutQuoteLeft: exp ? Math.max(0, Math.floor((Date.parse(exp) - Date.now()) / 1000)) : 60,
          });
          _armQuoteTimer(exp);
          toast(qid ? ("Quote ready · " + qid) : "Quote ready");
        }).catch((e) => { if (reqToken === this._payoutReqCurrent()) toast((e && e.message) || "Partner quote failed"); });
      };
      const needPartnerQuote = s.apiConnected && (wm === "mobile" || wm === "bank");
      const dep = s.payoutDeposit || null;
      out.wdFundShow = !!(dep && dep.address);
      out.wdFundAddr = dep && dep.address || "";
      out.wdFundAmt = dep ? String(dep.amount != null ? dep.amount : "") : "";
      out.wdFundCur = dep && dep.currency || "";
      out.wdFundNet = dep && dep.network || "";
      out.wdFundExpiry = dep && dep.expires_at ? String(dep.expires_at) : "";
      out.wdFundOrder = dep && dep.order_id || "";
      out.wdFundWarn = out.wdFundShow
        ? ("Only send " + out.wdFundCur + " on " + out.wdFundNet + ". Wrong asset or network cannot be recovered.")
        : "";
      out.wdFundCopy = () => {
        if (!out.wdFundAddr) return;
        try { navigator.clipboard.writeText(out.wdFundAddr); } catch (e) {}
        toast("Deposit address copied. " + out.wdFundCur + " on " + out.wdFundNet + " only.");
      };
      if (out.wdFundShow) {
        out.waStage = "Awaiting deposit · send exact " + out.wdFundAmt + " " + out.wdFundCur + " on " + out.wdFundNet
          + (out.wdFundOrder ? (" · " + out.wdFundOrder) : "");
        out.waStageShow = true;
      } else if (s.payoutAcceptPending) {
        out.waStage = "Accepting quote — deposit address next";
        out.waStageShow = true;
      }
      const confirmOk = out.wdFundShow || (!s.payoutAcceptPending && ok && !(s.apiConnected && wm === "coin" && !out.pqLive) && !(needPartnerQuote && !s.partnerQuoteId));
      out.wdConfirmDisabled = !out.wdFundShow && (s.payoutAcceptPending || (s.apiConnected && wm === "coin" && !out.pqLive) || (needPartnerQuote && !s.partnerQuoteId));
      out.wdGoStyle = "width: 100%; padding: 13px 16px; border-radius: 10px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 14px; font-weight: 600; " + (confirmOk ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed");
      out.wdGoLabel = out.wdFundShow ? "Done" : (s.payoutAcceptPending ? "Accepting…" : (amtN > 0 ? "Withdraw " + xfmt(amtN, fc) : "Withdraw"));
      out.wdGo = () => {
        if (out.wdFundShow) {
          this._bumpPayoutReq();
          this.setState({ wa: null, payoutDeposit: null, payoutAcceptPending: false, payoutQuote: null, partnerQuoteId: null, payoutPreviewToken: null, payoutQuoteExpired: false });
          this.epLoadData();
          return;
        }
        if (s.payoutAcceptPending) { toast("Accept in progress — wait for deposit instructions"); return; }
        if (!outOk) { toast(acct === "paused" ? "Payouts paused. Withdrawals are off." : "Verification required"); return; }
        if (s.apiConnected && wm === "coin" && !out.pqLive) { toast(out.pqExpired ? "Quote expired — refresh" : "Get a live quote first"); return; }
        if (needPartnerQuote && !s.partnerQuoteId) { toast(out.pqExpired ? "Quote expired — refresh" : "Get a live quote first"); return; }
        if (!ok) { toast(!(amtN > 0) ? "Enter an amount" : wm === "mobile" ? "Enter the phone number" : wm === "bank" ? "Enter the account number and name" : "Enter a valid 0x wallet address"); return; }
        if (s.apiConnected && wm === "coin" && s.payoutPreviewToken) {
          const key = "pq-" + Date.now();
          const reqToken = this._payoutReqCurrent();
          api.payoutExecute(s.payoutPreviewToken, key).then(() => {
            if (reqToken !== this._payoutReqCurrent()) return;
            toast("Payout submitted");
            this._bumpPayoutReq();
            this.setState({ wa: null, payoutQuote: null, payoutPreviewToken: null, payoutDeposit: null, payoutAcceptPending: false });
            this.epLoadData().then(res => { if (res) this.epEnterConsole(res); });
          }).catch(e => { if (reqToken === this._payoutReqCurrent()) toast(e.message || "Payout failed"); });
          return;
        }
        if (s.apiConnected && s.partnerQuoteId && (wm === "mobile" || wm === "bank")) {
          const reqToken = this._payoutReqCurrent();
          const waSnap = this.state.wa ? Object.assign({}, this.state.wa) : null;
          const qid = s.partnerQuoteId;
          const fundCur = (fundRail && fundRail.currency) || fc;
          const fundNetwork = (fundRail && fundRail.network) || "";
          const sendAmt = amtN;
          this.setState({ payoutAcceptPending: true });
          api.partnerAccept(qid, {})
            .then((d) => {
              const accepted = (d && d.accepted) || {};
              const pi = accepted.payment_instructions || {};
              const order = (d && d.order) || {};
              const oid = order.order_id || d.order_id || d.id || qid;
              const addr = String(pi.wallet_address || order.wallet_address || "").trim();
              const cur = String(pi.currency || fundCur).toUpperCase();
              const net = String(pi.network || fundNetwork).toUpperCase();
              const amount = pi.amount != null ? pi.amount : (order.amount_crypto != null ? order.amount_crypto : sendAmt);
              /* Always surface payment_instructions even if corridor token drifted mid-flight. */
              if (!addr) {
                toast("Payout accepted · " + oid + " — waiting for deposit instructions");
                this.setState({ payoutAcceptPending: false, partnerQuoteId: null, payoutQuote: null, payoutPreviewToken: null });
                this.epLoadData();
                return;
              }
              toast("Send " + amount + " " + cur + " on " + net);
              const deposit = {
                address: addr,
                amount: amount,
                currency: cur,
                network: net,
                expires_at: pi.expires_at || accepted.expires_at || null,
                order_id: oid,
              };
              const patch = {
                payoutAcceptPending: false,
                partnerQuoteId: null,
                payoutPreviewToken: null,
                payoutQuote: null,
                payoutDeposit: deposit,
              };
              /* Prefer snap at accept time so deposit UI stays on the accepted corridor. */
              if (waSnap) {
                patch.wa = Object.assign({}, waSnap, {
                  stage: "Awaiting deposit · " + oid,
                  amt: String(amount),
                });
              } else if (this.state.wa) {
                patch.wa = Object.assign({}, this.state.wa, {
                  stage: "Awaiting deposit · " + oid,
                  amt: String(amount),
                });
              }
              this.setState(patch);
              this.epLoadData();
            })
            .catch((e) => {
              this.setState({ payoutAcceptPending: false });
              if (reqToken === this._payoutReqCurrent()) toast((e && e.message) || "Accept failed");
            });
          return;
        }
        const s0 = this.state; const id = (s0.demoSandbox ? "XT-" : "XB-") + (24120 + (s0.xpNew || []).length); const t = new Date(); const time = String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0"); const key = fc === HC ? HC : fc;
        this.setState(st => ({ xpNew: [{ id, party: "own", corr: conv ? "USDC-KE" : "LOCAL", send: amtN, status: "Settling", date: "Nov 8", time, j: 0, sbx: !!s0.demoSandbox, dest: D[1], fee: feeF }].concat(st.xpNew || []), xDebit: Object.assign({}, st.xDebit, { [key]: ((st.xDebit || {})[key] || 0) + amtN }), wa: Object.assign({}, st.wa, { code: "", amt: "", stage: xfmt(recv, tc) + " on its way to " + D[1] + ". " + id + " is in Transactions.", done: true }) }));
        setTimeout(() => this.setState(st => ({ xpNew: (st.xpNew || []).map(x => x.id === id ? Object.assign({}, x, { status: "Settled" }) : x) })), 2500); };
    }
    } catch (err) {
      console.error("Withdraw panel error", err);
      out.wdError = "Could not load withdraw destinations.";
      out.wdRecent = [];
      out.wdRecentHas = false;
      out.wdProvs = [];
      out.waDests = [];
    }
    return out;
  }

  nwVals(r) {
    const s = this.state, out = {}, N = s.nw;
    out.nwOpen = !!N; if (!N) return out;
    const toast = m => this.xToast(m); const setN = o => this.setState(st => ({ nw: Object.assign({}, st.nw, o) }));
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const pill = (bg, fg) => "display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + bg + "; color: " + fg;
    const chipSt = on => "white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 999px; cursor: pointer; font-size: 12.5px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const btn1 = d => "padding: 11px 16px; border-radius: 9px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13.5px; font-weight: 600; white-space: nowrap; flex: 1 1 200px; " + (d ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
    const kv = (label, value, strong) => ({ label, value: String(value), vStyle: MONO + "overflow-wrap: anywhere; min-width: 0; font-size: 12.5px; text-align: right; font-weight: " + (strong ? "600" : "600") + "; color: var(--ink)" });
    const flagSt = c => c === "usdc" ? "display: inline-grid; place-items: center; flex-shrink: 0; width: 22px; height: 16px; border-radius: 3px; background: #2775ca; color: #fff; font-size: 12px; font-weight: 600" : "display: inline-block; flex-shrink: 0; width: 22px; height: 16px; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat var(--surface); background-image: url(" + EP_FLAG_URL(c) + ")";
    const acct = s.acct || "live"; const sbx = !!s.demoSandbox; const blocked = acct !== "live" && !sbx && !this.xSandboxEnv(); const scope = s.scope || "both";
    const bens = r.__bens || []; const all = r.__all || [];
    const kes = n => HOME.cur + " " + Math.round(n).toLocaleString("en-US");
    const toH = (n, c) => n / XUSD[c] * XUSD[HOME.cur];
    out.nwClose = () => this.setState({ nw: null });
    out.nwSteps = ["Who", "How much", "Review", "Sent"].map((l, i) => ({ label: (i + 1) + ". " + l, style: "flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: " + (i + 1 <= N.step ? "var(--indigo-text)" : "var(--faint)"), bar: "display: block; height: 3px; border-radius: 999px; background: " + (i + 1 <= N.step ? "var(--indigo)" : "var(--surface)") }));
    for (let i = 1; i <= 4; i++) out["nw" + i] = N.step === i;
    const q = (N.q || "").toLowerCase();
    const pool = bens.map((b, i) => ({ b, i })).filter(({ b }) => b.status !== "Blocked" && (scope === "both" || (scope === "local") === (b.cur === HOME.cur)) && (CUR2COR[b.cur] || b.cur === HOME.cur));
    const lastDay = i => { const p = all.find(x => x.party === i); return p ? p.date : ""; };
    out.nwQ = N.q || ""; out.setNwQ = e => setN({ q: e.target.value });
    const match = pool.filter(({ b }) => (b.name + " " + b.countryName + " " + b.cur + " " + b.acct).toLowerCase().includes(q));
    const pick = i => () => setN({ ben: i, own: null, step: 2, q: "" });
    out.nwRecips = q ? match.slice(0, 6).map(({ b, i }) => ({ name: b.name, sub: b.countryName + " · " + b.rail + " · " + b.cur, last: lastDay(i) || "New", flag: flagSt(b.cc), onClick: pick(i) })) : [];
    out.nwHasQ = !!q; out.nwRecipsEmpty = !!q && match.length === 0;
    out.nwMatchNote = match.length > 6 ? "Showing 6 of " + match.length + ". Keep typing to narrow." : match.length + (match.length === 1 ? " match" : " matches");
    out.nwKey = e => { if (e.key === "Enter" && q && match[0]) pick(match[0].i)(); };
    const recent = pool.filter(({ i }) => lastDay(i)).sort((a, b2) => { const d = x => { const t = lastDay(x.i); return t.indexOf("Nov") === 0 ? 31 + +t.slice(4) : +t.slice(4); }; return d(b2) - d(a); }).slice(0, 4);
    out.nwRecent = q ? [] : recent.map(({ b, i }) => ({ name: b.name, cur: b.cur, flag: flagSt(b.cc), onClick: pick(i) })); out.nwRecentShow = !q && recent.length > 0;
    out.nwCount = pool.length + " recipients"; out.nwBrowse = () => this.setState({ nw: null, view: "bens" });
    out.nwAddOpen = !!N.add; out.nwAddToggle = () => setN({ add: N.add ? null : { name: "", cc: HOME.cc, acct: "" } });
    const AD = N.add || {}; out.nwAdd = AD; out.nwAddSet = e => setN({ add: Object.assign({}, AD, { [e.target.dataset.k]: e.target.value }) });
    const CC = [[HOME.cc, HOME.country, HOME.cur]].concat(scope === "local" ? [] : [["cn", "China", "CNY"], ["gb", "United Kingdom", "GBP"], ["de", "Germany", "EUR"]]);
    out.nwAddCountries = CC.map(([cc, n]) => ({ label: n, style: chipSt(AD.cc === cc), onClick: () => setN({ add: Object.assign({}, AD, { cc }) }) }));
    out.nwAddSave = () => { if (!AD.name || !AD.acct) { toast("Add the registered name and account"); return; } const c0 = CC.find(x => x[0] === AD.cc) || CC[0]; const nb = { name: AD.name, cc: c0[0], countryName: c0[1], cur: c0[2], rail: c0[2] === HOME.cur ? LOCALRAIL[HOME.cur] : (LOCALRAIL[c0[2]] || "Bank transfer"), acct: "••••" + AD.acct.replace(/\s/g, "").slice(-4), status: "Pending", match: "Exact match" }; const idx = bens.length; this.setState(st => ({ benNew: (st.benNew || []).concat([nb]), nw: Object.assign({}, st.nw, { ben: idx, add: null, step: 2 }) })); toast(AD.name + " added. Name check passed. First payout waits 24 hours (placeholder)."); };
    out.nwOwnOpts = (scope === "local" ? [["withdraw", "Withdraw USDC to " + HOME.cur]] : [["convert", "Convert " + HOME.cur + " to USDC"], ["withdraw", "Withdraw USDC to " + HOME.cur]]).map(([kk, l]) => ({ label: l, style: chipSt(false), onClick: () => setN({ own: kk, ben: null, step: 2 }) }));
    out.nwSenderOn = !!N.sender; out.nwSenderToggle = () => setN({ sender: N.sender ? null : { name: "", id: "", rel: "Customer" } }); out.nwSenderLabel = N.sender ? "Remove sender" : "Sending for a customer? Add sender details";
    const SD = N.sender || {}; out.nwSender = SD; out.nwSenderSet = e => setN({ sender: Object.assign({}, SD, { [e.target.dataset.k]: e.target.value }) });
    out.nwGoLinks = () => this.setState({ nw: null, view: "plinks" });
    const ben = N.ben != null ? bens[N.ben] : null;
    const corr = N.own === "convert" ? "KE-USDC" : N.own === "withdraw" ? "USDC-KE" : ben ? (ben.cur === HOME.cur ? "LOCAL" : CUR2COR[ben.cur]) : null;
    if (!corr || !XCOR[corr]) return out;
    const c = XCOR[corr]; const cross = corr !== "LOCAL" && !N.own;
    const j = ((((s.xqJ || 0) * 7) % 5) - 2) * 0.0004 * (N.step >= 3 ? 1 : 0);
    const amtN = Number(String(N.amt || "").replace(/[^0-9.]/g, "")) || 0;
    const k0 = xcalc(corr, 100, j); const rate = k0.rate;
    const send = N.mode === "recv" ? (amtN / rate + c.flat) / 0.995 : amtN;
    const k = xcalc(corr, send, j);
    out.nwWho = { name: ben ? ben.name : N.own === "convert" ? "Your USDC wallet" : "Your " + HOME.cur + " account", sub: ben ? ben.countryName + " · " + ben.rail + " · " + ben.acct : c.name, flag: flagSt(ben ? ben.cc : c.tc), tag: c.tag, tagStyle: c.tag === "Live" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--surface)", "var(--muted)"), pend: !!ben && ben.status === "Pending" };
    out.nwChange = () => setN({ step: 1, ben: null, own: null });
    out.nwModes = [["send", "You send"], ["recv", "They receive"]].map(([m, l]) => ({ label: l, onClick: () => setN({ mode: m }), style: "flex: 1; padding: 8px 12px; border: 0; border-radius: 7px; cursor: pointer; font-size: 12.5px; font-weight: 600; white-space: nowrap; background: " + ((N.mode || "send") === m ? "var(--panel)" : "transparent") + "; color: " + ((N.mode || "send") === m ? "var(--ink)" : "var(--muted)") + ((N.mode || "send") === m ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "") }));
    out.nwAmt = N.amt || ""; out.setNwAmt = e => setN({ amt: e.target.value }); out.nwAmtCur = N.mode === "recv" ? c.to : c.from;
    out.nwLive = [kv("Indicative rate", "1 " + c.from + " = " + xrate(k.rate) + " " + c.to), kv("Fee", xfmt(k.fee, c.from)), kv(N.mode === "recv" ? "You send" : "They receive", N.mode === "recv" ? xfmt(send, c.from) : xfmt(k.recv, c.to), true), kv("Arrives", c.eta)];
    out.nwCutoff = c.cutoff; out.nwCross = cross;
    const bal = this.xBal(s); const avail = c.from === "USDC" ? bal.USDC : bal.KES;
    const short = send > avail;
    out.nwFunds = [["balance", "From balance", "Available " + xfmt(avail, c.from)], ["bank", "Bank transfer", "Instructions after approval"]].map(([kk, l, n]) => ({ label: l, note: n, style: "display: flex; flex-direction: column; gap: 2px; align-items: flex-start; flex: 1 1 180px; padding: 11px 13px; border-radius: 10px; cursor: pointer; text-align: left; color: var(--ink); border: 1px solid " + ((N.fund || "balance") === kk ? INDIGO : "var(--border-strong)") + "; background: " + ((N.fund || "balance") === kk ? TINT : "var(--panel)"), onClick: () => setN({ fund: kk }) }));
    out.nwShort = short && (N.fund || "balance") === "balance" && amtN > 0; out.nwShortNote = "Balance is " + xfmt(avail, c.from) + ". Switch to bank transfer or top up first.";
    const lim = this.xLimits(s, all); const kA = toH(send, c.from); const over = kA > lim.per || kA + lim.used > lim.day;
    out.nwLimit = "Limits: " + kes(lim.per) + " per payment · " + kes(Math.max(0, lim.day - lim.used)) + " left today"; out.nwOver = over && amtN > 0; out.nwOverNote = kA > lim.per ? "Above the per-payment limit." : "Above what is left of today's limit.";
    out.nwPurpose = N.purpose; out.setNwPurpose = e => setN({ purpose: e.target.value });
    out.nwInvLabel = N.inv ? "✓ INV-0931.pdf attached" : "+ Attach invoice"; out.nwInvStyle = chipSt(!!N.inv); out.nwInvToggle = () => setN({ inv: !N.inv });
    const ok2 = amtN > 0 && !over && !(short && (N.fund || "balance") === "balance");
    const ttl = s.xqTtl == null ? 30 : s.xqTtl;
    out.nwLock = "Rate locked · 0:" + String(ttl).padStart(2, "0"); out.nwLockStyle = pill(ttl <= 8 ? "var(--warn-bg)" : "var(--indigo-tint)", ttl <= 8 ? "var(--warn-text)" : "var(--indigo-text)") + "; " + MONO;
    out.nwLockBar = "display: block; height: 100%; border-radius: 999px; transition: width 1s linear; width: " + (ttl / 30 * 100) + "%; background: " + (ttl <= 8 ? "var(--warn-text)" : "var(--indigo)");
    out.nwRequote = s.xqCount ? "Requoted " + s.xqCount + (s.xqCount === 1 ? " time" : " times") + ". Rate now " + xrate(k.rate) + "." : "Requotes automatically at 0:00.";
    out.nwReview = [kv("To", out.nwWho.name)].concat(N.sender && N.sender.name ? [kv("On behalf of", N.sender.name + (N.sender.id ? " · ID " + N.sender.id : ""))] : [], [kv("You send", xfmt(send, c.from), true), kv("Rate", "1 " + c.from + " = " + xrate(k.rate) + " " + c.to), kv("Fee", xfmt(k.fee, c.from)), kv("Spread", k.sp.toFixed(2) + "% · " + xfmt(k.spreadCost, c.from)), kv("They receive", xfmt(k.recv, c.to), true), kv("Funding", (N.fund || "balance") === "balance" ? "From balance" : "Bank transfer"), kv("Arrives", c.eta)], cross ? [kv("Purpose", N.purpose)] : []);
    const big = toH(send, c.from) > Infinity;
    out.nwBig = big; out.nwBigNote = "Above " + kes(Infinity) + ". A second approver must approve. Funding waits for them.";
    out.nwBlocked = blocked; out.nwBlockedNote = acct === "paused" ? "Payouts are paused on this account." : "Verification required.";
    out.nwPin = N.pin === "passkey" ? "" : (N.pin || ""); out.setNwPin = e => setN({ pin: e.target.value.replace(/\D/g, "").slice(0, 6) });
    out.nwPasskey = () => { setN({ pin: "passkey" }); toast("Passkey confirmed"); }; out.nwPasskeyLabel = N.pin === "passkey" ? "✓ Passkey confirmed" : "Use passkey";
    const ok3 = ((N.pin || "").length >= 4 || N.pin === "passkey") && !blocked && !N.busy;
    const np = (s.xpNew || []).find(p => p.id === N.id);
    out.nwId = N.id || ""; out.nwStatus = np ? np.status : ""; out.nwStatusStyle = np ? pill(XST[np.status].bg, XST[np.status].fg) : "";
    out.nwWait = !!np && np.status === "Awaiting approval"; out.nwBank = !!np && np.status === "Awaiting funds";
    out.nwBankRows = [kv("Account name", "ElementPay Ltd · client funds"), kv("Account number", "0120457781300"), kv("Reference", "EP-" + (N.id || "")), kv("Amount", xfmt(send, c.from), true)];
    out.nwPaid = () => this.xTrack(N.id);
    const trk = { "Awaiting approval": -1, "Awaiting funds": 0, "Converting": 1, "Settling": 2, "Settled": 4 }[np ? np.status : "Awaiting funds"];
    out.nwTrack = ["Funds received", cross || N.own ? "Converted" : "Debited from balance", "Paid out on " + c.rail, "Delivered"].map((label, i) => ({ label, dot: "width: 12px; height: 12px; margin-top: 3px; flex-shrink: 0; border-radius: 999px; box-sizing: border-box; " + (i < trk ? "background: var(--indigo)" : i === trk ? "border: 2px solid var(--indigo); animation: ep-pulse 1.6s ease-in-out infinite" : "border: 2px solid var(--border-strong)"), lstyle: "font-size: 13px; font-weight: " + (i <= trk ? "600" : "500") + "; color: " + (i <= trk ? "var(--ink)" : "var(--faint)") }));
    out.nwTrackShow = !!np && !out.nwWait && !out.nwBank;
    out.nwView = () => this.setState({ nw: null, view: "xdetail", xpSel: N.id });
    out.nwBackShow = N.step === 2 || N.step === 3; out.nwBack = () => setN({ step: N.step - 1, pin: "" });
    out.nwPrimShow = N.step >= 2;
    out.nwPrimLabel = N.step === 2 ? "Review" : N.step === 3 ? (N.busy ? "Approving…" : big ? "Approve and send for second approval" : "Approve and send") : "View payment";
    out.nwPrimStyle = btn1(N.step === 2 ? !ok2 : N.step === 3 ? !ok3 : false);
    out.nwPrim = () => {
      if (N.step === 2) { if (!ok2) return; setN({ step: 3 }); this.xStartQuote(); return; }
      if (N.step === 3) { if (!ok3) return; setN({ busy: true }); setTimeout(() => { const s0 = this.state; const id = (s0.demoSandbox ? "XT-" : "XB-") + (24120 + (s0.xpNew || []).length); const d = new Date(); const time = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); const fromBal = (N.fund || "balance") === "balance"; const cur0 = c.from === "USDC" ? "USDC" : HOME.cur; const p = { id, party: N.own ? "own" : N.ben, corr, send: Math.round(send * 100) / 100, status: big ? "Awaiting approval" : "Awaiting funds", date: "Nov 7", time, j, sbx: !!s0.demoSandbox, dir: N.own || (corr === "LOCAL" ? "local" : "pay") }; this.setState(st => Object.assign({ xpNew: [p].concat(st.xpNew || []), nw: Object.assign({}, st.nw, { step: 4, busy: false, id }) }, fromBal && !big ? { xDebit: Object.assign({}, st.xDebit, { [cur0]: ((st.xDebit || {})[cur0] || 0) + send }) } : {})); if (fromBal && !big) this.xTrack(id); }, 1100); return; }
      if (N.step === 4) out.nwView();
    };
    out.nwDoneShow = N.step === 4;
    return out;
  }

  lVals(r) {
    const s = this.state, V = s.view, out = {};
    const toast = m => this.xToast(m); const set = o => this.setState(o);
    const pill = (bg, fg) => "display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + bg + "; color: " + fg;
    const pl = k => ({ ok: pill("var(--ok-bg)", "var(--ok-text)"), warn: pill("var(--warn-bg)", "var(--warn-text)"), bad: pill("var(--bad-bg)", "var(--bad-text)"), ind: pill("var(--indigo-tint)", "var(--indigo-text)"), neu: pill("var(--surface)", "var(--muted)") })[k];
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const chipSt = on => "white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; cursor: pointer; font-size: 12px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const btn1 = d => "padding: 9px 14px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13px; font-weight: 600; white-space: nowrap; " + (d ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
    const kv = (label, value, mono, strong) => ({ label, value: String(value), vStyle: (mono ? MONO + "white-space: nowrap; " : "") + "font-size: " + (mono ? "12.5px" : "13px") + "; text-align: right; font-weight: " + (strong ? "600" : "600") + "; color: var(--ink)" });
    const K = v => HOME.cur + " " + Math.round(v * HOME.f).toLocaleString("en-US");
    const acct = s.acct || "live"; const sbx = !!s.demoSandbox; const verified = sbx || acct === "live" || acct === "paused"; const E = !!s.xEmpty;
    const canAct = this.xSandboxEnv() || verified;  /* see xSandboxEnv: KYB gates live only */
    const sales = this.xSales(s); const keq = x => x.amt * (GKE[x.cur] || 1);
    const gt = s.gt || {};
    const T = (id, cols, rows, o) => { const st = gt[id] || {}; const q = (st.q || "").toLowerCase(); const ch = st.chip || "All"; const upd = x => this.setState(s0 => ({ gt: Object.assign({}, s0.gt, { [id]: Object.assign({}, (s0.gt || {})[id], x) }) })); let vis = rows.filter(r0 => (ch === "All" || r0.status === ch) && (!q || (r0.search || "").toLowerCase().includes(q))); if (st.sort) { const k = st.sort, d = st.dir === "desc" ? -1 : 1; vis = vis.slice().sort((a, b) => (a.v[k] > b.v[k] ? 1 : a.v[k] < b.v[k] ? -1 : 0) * d); }
      return { q: st.q || "", setQ: e => upd({ q: e.target.value }), chips: (o.chips || []).length ? ["All"].concat(o.chips).map(c => ({ label: c + " · " + (c === "All" ? rows.length : rows.filter(r0 => r0.status === c).length), onClick: () => upd({ chip: c }), style: chipSt(ch === c) })) : [], cols: cols.map(([k, label, al]) => ({ label: label + (st.sort === k ? (st.dir === "desc" ? " ↓" : " ↑") : ""), onClick: () => upd({ sort: k, dir: st.sort === k && st.dir !== "desc" ? "desc" : "asc" }), style: "text-align: " + (al || "left") + "; padding: 10px 14px; font-size: 12px; font-weight: 600; color: var(--faint); background: var(--surface-soft); white-space: nowrap; cursor: pointer" })), rows: vis.map(r0 => ({ onClick: r0.onClick || (() => {}), cells: cols.map(([k, , al]) => { const c = r0.c[k] || {}; return { text: c.t != null ? String(c.t) : "", flag: "display: none", span: c.p ? c.p : ((c.m ? MONO + "font-size: 12.5px; " : "font-size: 13px; ") + (c.b ? "font-weight: 600; " : "") + (c.mu ? "color: var(--muted); " : "") + "white-space: nowrap"), td: "padding: 11px 14px; border-top: 1px solid var(--line); vertical-align: middle; text-align: " + (al || "left"), isBtn: !!c.btn, btn: c.btn || "", bStyle: "padding: 5px 10px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 12px; font-weight: 600; cursor: pointer; margin-left: 6px", act: e => { if (e && e.stopPropagation) e.stopPropagation(); c.act && c.act(); } }; }) })), has: vis.length > 0, empty: vis.length === 0, emptyTitle: rows.length ? "Nothing matches" : o.emptyTitle, emptyNote: rows.length ? "Clear the search or pick another filter." : o.emptyNote, footer: vis.length + " of " + rows.length + " " + o.noun, exportCsv: () => toast(o.file + ".csv exported · " + vis.length + " rows") }; };
    const go = (view, extra) => () => this.setState(Object.assign({ view }, extra || {}));
    /* Parked screens — keep handlers for deep links but hide rail entries. */
    out.showNavInvoices = false;
    out.showNavCat = false;
    out.showNavBilling = false;
    out.showNavReports = false;
    out.showNavPartners = false;
    out.showNavDevelopers = false;
    out.showNavConnect = false;
    if (V === "pinv" || V === "reports" || V === "partners" || V === "keys" || V === "devtools" || V === "connect" || V === "reference" || V === "billing" || V === "catalog") {
      if (!this._navParkRedirectQueued) {
        this._navParkRedirectQueued = true;
        Promise.resolve().then(() => {
          this._navParkRedirectQueued = false;
          if (["pinv", "reports", "partners", "keys", "devtools", "connect", "reference", "billing", "catalog"].indexOf(this.state.view) >= 0) {
            this.setState({ view: "overview" });
          }
        });
      }
    }
    out.navLinksClick = go("plinks"); out.navInvoicesClick = go("plinks");
    out.navCatClick = go("overview");
    out.navLinksStyle = this.navBtn(V === "plinks", false, false); out.navLinksCurrent = V === "plinks" ? "page" : "false";
    out.navInvoicesStyle = this.navBtn(false, false, false); out.navInvoicesCurrent = "false";
    if (V === "plinks" || V === "pinv") { out.navEmbedStyle = this.navBtn(false, false, false); }
    const cats = (E || s.apiConnected || s.sessionBooting) ? (s.catNew || []) : CAT.concat(s.catNew || []).filter(p => (s.catDel || []).indexOf(p.id) < 0).map(p => Object.assign({}, p, { st: (s.catSt || {})[p.id] || p.st }));
    const hasProds = cats.some(p => p.st === "Active");
    const prodOf = id => cats.find(p => p.id === id);
    /* links */
    out.isPL = V === "plinks";
    /* The backend's `payable` flag only covers link state (status, expiry,
       max uses) — not whether the merchant can receive money. Without a payout
       wallet every collect attempt fails at the STK call, so say so here rather
       than let a customer find out. */
    out.plIntro = (s.apiConnected && s.realWalletCount === 0)
      ? "Set a settlement wallet address and network in Wallets before creating payment links — collect needs that destination."
      : "One link, paid in any currency, settled in yours. Payments land in Transactions.";
    const LINKS = s.realLinks != null ? s.realLinks.concat(s.linksNew || []).map(l => Object.assign({}, l, { st: (s.linkSt || {})[l.id] || l.st })) : E ? [] : CAT.filter((p, i) => sales.some(x => x.prod === p.id) || p.st === "Active").map(p => ({ id: "lnk_" + p.id, name: p.name, prod: p.id, st: p.st === "Archived" ? (p.sku === "PKG-050" ? "Active" : "Inactive") : "Active", created: p.created, expiry: p.type === "Recurring" ? "None" : "Dec 31, 2026", reusable: true })).concat([{ id: "lnk_walkin", name: "Walk-in counter", prod: null, amtLabel: "Open amount · KES", st: "Active", created: "Feb 2026", expiry: "None", reusable: true }, { id: "lnk_deposit", name: "Deposit link", prod: null, amtLabel: "Open amount · KES", st: "Active", created: "May 2026", expiry: "None", reusable: true }]).concat(s.linksNew || []).map(l => Object.assign({}, l, { st: (s.linkSt || {})[l.id] || l.st }));
    const lpays = l => sales.filter(x => x.src === l.id);
    const lpayN = l => s.apiConnected ? Number(l.paidCount || 0) : lpays(l).length;
    /* Live volume comes from API paid_volume (amount × healed paid_count). */
    const lvol = l => {
      if (s.apiConnected) {
        const vol = Number(l.paidVolume || 0);
        const cur = l.currency || HOME.cur;
        return vol * (GKE[cur] || 1);
      }
      return lpays(l).filter(x => x.st === "Paid").reduce((t, x) => t + keq(x), 0);
    };
    const lvolLabel = v => (v ? K(v) : "None");
    const priceLabel = l => { if (!l.prod) return l.amtLabel || "Custom amount"; const p = prodOf(l.prod); return p ? p.name + " · " + xfmt(p.prices[0][1], p.prices[0][0]) + (p.prices.length > 1 ? " +" + (p.prices.length - 1) : "") : "Product"; };
    const totL = LINKS.reduce((t, l) => t + lvol(l), 0);
    const totPays = s.apiConnected ? LINKS.reduce((t, l) => t + lpayN(l), 0) : sales.filter(x => x.src.indexOf("lnk_") === 0).length;
    out.plKpis = [["Active links", String(LINKS.filter(l => l.st === "Active").length), LINKS.length + " total"], ["Payments", String(totPays), "From links"], ["Volume", K(totL), "Paid, " + HOME.cur + " equivalent"], ["Average payment", K(Math.round(totL / Math.max(1, totPays))), "Per payment, " + HOME.cur + " equivalent"]].map(([label, value, note]) => ({ label, value, note }));
    out.plT = T("plT", [["name", "Name"], ["pricing", "Pricing"], ["st", "Status"], ["pays", "Payments", "right"], ["vol", "Volume", "right"], ["link", "Link"], ["created", "Created"], ["exp", "Expiry"]], LINKS.map(l => ({ status: l.st, search: l.name + " " + priceLabel(l), v: { name: l.name, pricing: priceLabel(l), st: l.st, pays: lpayN(l), vol: lvol(l), link: l.id, created: l.created, exp: l.expiry }, onClick: () => set({ plSel: l.id }), c: { name: { t: l.name, b: 1 }, pricing: { t: priceLabel(l), mu: 1 }, st: { t: l.st, p: pl(l.st === "Active" ? "ok" : "neu") }, pays: { t: lpayN(l), m: 1 }, vol: { t: lvolLabel(lvol(l)), m: 1 }, link: (() => { /* Real links are keyed by public_path; the design id-slice assumed the mock "lnk_xxxx" shape and produced an empty slug plus a dead copy URL. */ const real = s.apiConnected && l._publicPath ? (window.location.origin + l._publicPath) : null; const shown = real ? real.replace(/^https?:\/\//, "") : ("pay.elementpay.net/" + String(l.id || "").slice(4, 14)); const full = real || ("https://pay.elementpay.net/" + l.id); return { t: shown, m: 1, mu: 1, btn: "Copy", act: () => { try { navigator.clipboard.writeText(full); } catch (e) {} toast("Link copied"); } }; })(), created: { t: l.created, mu: 1 }, exp: { t: l.expiry, mu: 1 } } })), { chips: ["Active", "Inactive"], noun: "links", file: "payment-links", emptyTitle: "No payment links", emptyNote: "Create a link for a catalog product or a custom amount and share it anywhere." });
    const L = LINKS.find(l => l.id === s.plSel);
    out.plDOpen = !!L; out.plDClose = () => set({ plSel: null });
    if (L) { const lp = lpays(L); const payN = lpayN(L); const plHost = (typeof window !== "undefined" && window.location && window.location.host) || ""; out.plD = { name: L.name, pricing: priceLabel(L), st: L.st, stStyle: pl(L.st === "Active" ? "ok" : "neu"), url: (s.apiConnected && L._publicPath) ? (window.location.origin + L._publicPath).replace(/^https?:\/\//, "") : (plHost ? plHost + "/l/" + L.id : L.id), vol: lvolLabel(lvol(L)), n: payN + " payments", deact: L.st === "Active" ? "Deactivate" : "Activate" }; out.plDPays = lp.slice(0, 8).map(x => ({ t: x.date + " · " + x.cust, a: xfmt(x.amt, x.cur), st: x.st, sts: pl(x.st === "Paid" ? "ok" : "neu") })); out.plDPaysHas = lp.length > 0; out.plDEdit = () => { const p = prodOf(L.prod); const amtStr = (L.amount != null && Number(L.amount) > 0) ? String(L.amount) : ""; this.setState({ plSel: null, le: { stage: "edit", editing: L.id, kind: p ? "product" : "custom", picked: true, prod: L.prod || (cats[0] || {}).id, title: p ? "" : L.name, desc: "", amt: amtStr, open: !p && !s.apiConnected && !(Number(L.amount) > 0), cur: L.currency || HOME.cur, payerCur: [L.currency || HOME.cur], reuse: L.reusable === false ? "Single use" : "Reusable", exp: L.expiry === "None" ? "No expiry" : (L.expiry || "No expiry"), collect: ["Name"], lock: "30 seconds", pcur: L.currency || HOME.cur, pm: 0, redirect: L.successUrl || "", redirOpen: !!(L.successUrl), adv: !!(L.successUrl), settleNetwork: (L.settleNetwork === "polygon" || L.settleNetwork === "base") ? L.settleNetwork : (String((s.realSettlement && s.realSettlement.network) || "base").toLowerCase() === "polygon" ? "polygon" : "base") } }); }; out.plDDeact = () => { const next = L.st === "Active" ? "Inactive" : "Active"; if (s.apiConnected) { api.updatePaymentLink(L.id, { status: next === "Active" ? "active" : "inactive" }).then(() => { this.epLoadData(); toast(next === "Active" ? "Link active" : "Link deactivated"); }).catch(e => toast("Could not change the link: " + (e.message || ""))); return; } set({ linkSt: Object.assign({}, s.linkSt, { [L.id]: next }) }); toast(next === "Active" ? "Link active" : "Link deactivated"); }; out.plDPay = () => { const p = prodOf(L.prod); const id = "sp_" + Date.now().toString().slice(-6); set({ salesNew: [{ id, prod: L.prod, pname: p ? p.name : "Custom amount", cur: p ? p.prices[0][0] : "KES", amt: p ? p.prices[0][1] : 5000, day: 38, date: "Nov 8", m: 5, st: "Paid", cust: "Test payer", src: L.id, method: "M-Pesa" }].concat(s.salesNew || []) }); toast("Test payment recorded. It now shows in Transactions and Reports."); }; }
    const LF = s.plF; out.plFOpen = false; out.plFClose = () => set({ plF: null });
    out.plNewStyle = btn1(!canAct);  /* plNew itself is defined in gpVals, which runs later in renderVals and wins; it targets the full-screen editor overlay. Defining a second one here only created a silent no-op. */
    if (LF) { const fs = o => set({ plF: Object.assign({}, LF, o) }); out.plf = LF; out.plfSet = e => fs({ [e.target.dataset.k]: e.target.value });
      out.plfKindsShow = !hasProds ? [] : [["product", "Catalog product"], ["custom", "Custom amount"]].map(([k, l]) => ({ label: l, style: chipSt(LF.kind === k), onClick: () => fs({ kind: k }) })); out.plfHasProds = hasProds; out.plfKindToggle = () => fs({ kind: LF.kind === "product" ? "custom" : "product" }); out.plfKindLabel = LF.kind === "product" ? "Use a custom amount instead" : "Use a catalog product instead"; out.plfIsProd = hasProds && LF.kind === "product"; out.plfIsCustom = !hasProds || LF.kind === "custom";
      out.plfProds = cats.filter(p => p.st === "Active").map(p => ({ label: p.name, style: chipSt(LF.prod === p.id), onClick: () => fs({ prod: p.id }) }));
      const p = prodOf(LF.prod); out.plfProdPrices = p ? p.prices.map(x => kv(x[0] + " · " + maturityTag(x[0]), xfmt(x[1], x[0]), true)) : [];
      out.plfReuse = ["Reusable", "Single use"].map(x => ({ label: x, style: chipSt(LF.reuse === x), onClick: () => fs({ reuse: x }) })); out.plfLock = ["30 seconds", "5 minutes", "15 minutes"].map(x => ({ label: x, style: chipSt(LF.lock === x), onClick: () => fs({ lock: x }) })); out.plfExp = ["No expiry", "7 days", "30 days"].map(x => ({ label: x, style: chipSt(LF.exp === x), onClick: () => fs({ exp: x }) })); out.plfPayer = ["KES", "NGN", "TZS", "USD"].map(x => ({ label: x + maturitySuffix(x), style: chipSt(LF.payerCur.indexOf(x) >= 0), onClick: () => fs({ payerCur: LF.payerCur.indexOf(x) >= 0 ? LF.payerCur.filter(y => y !== x) : LF.payerCur.concat([x]) }) }));
      const ok = LF.kind === "product" ? !!p : !!LF.name; out.plfStyle = btn1(!ok) + "; flex: 1";
      out.plfSave = () => { if (!ok) { toast("Pick a product or name the link"); return; }
        if (s.apiConnected) {
          if (!s.realWalletCount) {
            toast("Set a settlement wallet address and network in Wallets before creating payment links");
            return;
          }
          const cur = LF.cur || "KES";
          const amtN = Number(LF.amt);
          if (!(amtN > 0)) { toast("Add a fixed amount"); return; }
          const settleRaw = String((s.realSettlement && s.realSettlement.network) || (LF.settleNetwork) || "base").toLowerCase();
          const settleNetwork = settleRaw === "polygon" || settleRaw === "matic" ? "polygon" : "base";
          api.createPaymentLink({
            title: LF.kind === "product" ? p.name : LF.name,
            amount: amtN,
            currency: cur,
            kind: LF.reuse === "Reusable" ? "reusable" : "one_time",
            country: ((MARKETS[cur] || {}).iso || "").toUpperCase() || undefined,
            settle_network: settleNetwork,
          })
            .then(() => { set({ plF: null }); this.epLoadData(); toast("Link created. It is in the list."); })
            .catch(e => {
              if (/no collect profile for this account/i.test(e.message || "")) {
                this.setState({ profileSetupRequired: true, profileSetupError: "", profileSetupBusy: false });
                return;
              }
              if (/settlement/i.test(e.message || "")) {
                toast(e.message || "Set settlement in Wallets first");
                return;
              }
              toast("Could not create link: " + (e.message || ""));
            });
          return;
        }
        const id = "lnk_n" + (s.linksNew || []).length; set({ plF: null, linksNew: (s.linksNew || []).concat([{ id, name: LF.kind === "product" ? p.name : LF.name, prod: LF.kind === "product" ? p.id : null, amtLabel: LF.amt ? xfmt(Number(LF.amt) || 0, LF.cur) : "Open amount · " + LF.cur, st: "Active", created: "Nov 2026", expiry: LF.exp === "No expiry" ? "None" : LF.exp, reusable: LF.reuse === "Reusable" }]) }); toast("Link created. It is in the list with the product name."); }; }
    /* invoices */
    out.isPI = V === "pinv";
    const paidInv = {}; sales.filter(x => x.src.indexOf("INV-") === 0).forEach(x => { (paidInv[x.src] = paidInv[x.src] || []).push(x); });
    const INV = s.realInvoices != null ? s.realInvoices.concat(s.invNew || []).map(i => Object.assign({}, i, { st: (s.invSt || {})[i.id] || i.st, total: i.lines.reduce((t, l) => t + Number(l[1]), 0) })) : E ? [] : Object.keys(paidInv).map(k => { const xs = paidInv[k]; return { id: k, client: xs[0].cust, cur: xs[0].cur, lines: xs.map(x => [x.pname, x.amt]), st: xs.every(x => x.st === "Refunded") ? "Void" : "Paid", due: xs[0].date, paidOn: xs[0].date }; }).concat([{ id: "INV-1040", client: "Westlands Logistics", cur: "KES", lines: [["Shipping consolidation", 42000], ["Customs clearance fee", 15000]], st: "Sent", due: "Nov 20" }, { id: "INV-1041", client: "Kano Textile House", cur: "NGN", lines: [["Bulk packaging cartons (100)", 220000]], st: "Viewed", due: "Nov 15" }, { id: "INV-1042", client: "Ruaka Hardware", cur: "KES", lines: [["Solar lantern (case of 20)", 64000]], st: "Overdue", due: "Nov 1" }, { id: "INV-1043", client: "Ikeja Retail Collective", cur: "USD", lines: [["Export desk retainer", 350]], st: "Draft", due: "Dec 1" }]).concat(s.invNew || []).map(i => Object.assign({}, i, { st: (s.invSt || {})[i.id] || i.st, total: i.lines.reduce((t, l) => t + Number(l[1]), 0) }));
    const IS = { Draft: "neu", Sent: "ind", Viewed: "ind", Paid: "ok", Overdue: "bad", Void: "neu" };
    const out_ = INV.filter(i => ["Sent", "Viewed", "Overdue"].indexOf(i.st) >= 0);
    out.piKpis = [["Outstanding", K(out_.reduce((t, i) => t + i.total * (GKE[i.cur] || 1), 0)), out_.length + " invoices"], ["Overdue", String(INV.filter(i => i.st === "Overdue").length), "Past the due date"], ["Paid", K(INV.filter(i => i.st === "Paid").reduce((t, i) => t + i.total * (GKE[i.cur] || 1), 0)), INV.filter(i => i.st === "Paid").length + " invoices, in Transactions"], ["Drafts", String(INV.filter(i => i.st === "Draft").length), ""]].map(([label, value, note]) => ({ label, value, note }));
    out.piT = T("piT", [["id", "Invoice"], ["client", "Client"], ["amt", "Amount", "right"], ["st", "Status"], ["due", "Due"], ["lines", "Line items"]], INV.map(i => ({ status: i.st, search: i.id + " " + i.client, v: { id: i.id, client: i.client, amt: i.total * (GKE[i.cur] || 1), st: i.st, due: i.due, lines: i.lines.length }, onClick: () => set({ piSel: i.id }), c: { id: { t: i.id, m: 1 }, client: { t: i.client, b: 1 }, amt: { t: xfmt(i.total, i.cur), m: 1 }, st: { t: i.st, p: pl(IS[i.st]) }, due: { t: i.due, mu: 1 }, lines: { t: i.lines.map(l => l[0]).join(", "), mu: 1 } } })), { chips: ["Draft", "Sent", "Viewed", "Paid", "Overdue", "Void"], noun: "invoices", file: "invoices", emptyTitle: "No invoices", emptyNote: "Create an invoice from catalog products or free text. Each one carries a pay link." });
    const I = INV.find(i => i.id === s.piSel);
    out.piDOpen = !!I; out.piDClose = () => set({ piSel: null });
    if (I) { out.piDPdf = () => toast(I.id + ".pdf downloaded" + (I.st === "Paid" ? " · marked Paid" : ""));
      out.piDCopy = () => { try { navigator.clipboard.writeText("https://pay.elementpay.net/i/" + I.id); } catch (e) {} toast("Invoice link copied"); };
      out.piDView = () => set({ piCv: I.id });
      out.piD = { id: I.id, client: I.client, st: I.st, stStyle: pl(IS[I.st]), total: xfmt(I.total, I.cur), link: "pay.elementpay.net/i/" + I.id, canPay: ["Sent", "Viewed", "Overdue"].indexOf(I.st) >= 0 }; out.piDLines = I.lines.map(l => kv(l[0], xfmt(Number(l[1]), I.cur), true)); out.piDTimeline = ["Created", I.st !== "Draft" ? "Sent to " + I.client : "", ["Viewed", "Paid", "Overdue"].indexOf(I.st) >= 0 ? "Viewed by payer" : "", I.st === "Paid" ? "Paid " + (I.paidOn || "") : I.st === "Overdue" ? "Overdue since " + I.due : ""].filter(Boolean).map(t => ({ t }));
      out.piDSim = () => { const id = "sp_" + Date.now().toString().slice(-6); set({ invSt: Object.assign({}, s.invSt, { [I.id]: "Paid" }), salesNew: I.lines.map((l, j) => { const p = cats.find(c => c.name === l[0]); return { id: id + j, prod: p ? p.id : null, pname: l[0], cur: I.cur, amt: Number(l[1]), day: 38, date: "Nov 8", m: 5, st: "Paid", cust: I.client, src: I.id, method: "Bank transfer" }; }).concat(s.salesNew || []) }); toast(I.id + " paid. Transactions and Reports updated."); };
      out.piDSend = () => { if (s.apiConnected) { if (!I._id) { toast("This invoice is local only — reload and try again."); return; } api.sendInvoice(I._id).then(() => { this.epLoadData(); toast("Invoice sent to " + I.client); }).catch(e => toast("Could not send the invoice: " + (e.message || "add a client email first"))); return; } set({ invSt: Object.assign({}, s.invSt, { [I.id]: "Sent" }) }); toast("Invoice sent to " + I.client); }; out.piDIsDraft = I.st === "Draft"; }
    const CV = INV.find(i => i.id === s.piCv);
    out.cvOpen = !!CV; out.cvClose = () => set({ piCv: null });
    if (CV) {
      const paid = CV.st === "Paid"; const bn = s.brandName != null ? s.brandName : "Your business"; const bc = s.brandColor || "#4339ca";
      out.cv = { id: CV.id, client: CV.client, total: xfmt(CV.total, CV.cur), due: CV.due, paid, open: !paid && CV.st !== "Void" && CV.st !== "Draft", stamp: paid ? "PAID · " + (CV.paidOn || "Nov 8") + ", 2026" : "", name: bn, mark: bn.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase(), markStyle: "width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; color: #fff; font-size: 12px; font-weight: 600; background: " + bc, payStyle: "padding: 12px 18px; border-radius: 12px; border: 0; color: #fff; font-size: 13.5px; font-weight: 600; cursor: pointer; background: " + bc, ref: "EP-" + CV.id.replace("INV-", "") + "-" + (CV.lines.length * 7 + 31), bar: "height: 5px; background: " + bc };
      out.cvLines = CV.lines.map(l => ({ d: l[0], a: xfmt(Number(l[1]), CV.cur) }));
      out.cvPdf = () => toast(CV.id + ".pdf downloaded" + (paid ? " with the Paid stamp" : ""));
      out.cvPay = () => { set({ piCv: null }); out.piDSim && out.piDSim(); };
    }
    const IF = s.piF; out.piFOpen = false; out.piFClose = () => set({ piF: null });
    out.piNewStyle = btn1(!canAct); out.piNew = () => { if (!canAct) { toast("Verification required"); return; } set({ piF: { client: "", cur: "KES", due: "Nov 30", lines: [["", ""]] } }); };
    if (IF) { const fs = o => set({ piF: Object.assign({}, IF, o) }); out.pif = IF; out.pifSet = e => fs({ [e.target.dataset.k]: e.target.value });
      out.pifLines = IF.lines.map((l, i) => ({ d: l[0], a: l[1], setD: e => fs({ lines: IF.lines.map((x, j) => j === i ? [e.target.value, x[1]] : x) }), setA: e => fs({ lines: IF.lines.map((x, j) => j === i ? [x[0], e.target.value] : x) }), rm: () => fs({ lines: IF.lines.filter((x, j) => j !== i) }), canRm: IF.lines.length > 1 }));
      out.pifAdd = () => fs({ lines: IF.lines.concat([["", ""]]) });
      out.pifCatAvail = hasProds; out.pifCatOpen = hasProds && !!IF.catOpen; out.pifCatToggle = () => fs({ catOpen: !IF.catOpen }); out.pifCatLabel = IF.catOpen ? "Hide catalog" : "Pick from catalog";
      out.pifPick = cats.filter(p => p.st === "Active").slice(0, 7).map(p => ({ label: p.name, style: chipSt(false), onClick: () => { const pr = p.prices.find(x => x[0] === IF.cur) || p.prices[0]; fs({ cur: IF.lines.some(l => l[0]) ? IF.cur : pr[0], lines: IF.lines.filter(l => l[0]).concat([[p.name, String(pr[1])]]) }); } }));
      out.pifPickShow = hasProds && IF.catOpen ? out.pifPick : [];
      const tot = IF.lines.reduce((t, l) => t + (Number(String(l[1]).replace(/[^0-9.]/g, "")) || 0), 0); out.pifTotal = xfmt(tot, IF.cur);
      const ok = !!IF.client && tot > 0; out.pifStyle = btn1(!ok) + "; flex: 1";
      out.pifSave = st => () => { if (!ok) { toast("Add a client and at least one priced line"); return; }
        if (s.apiConnected) {
          const items = IF.lines.filter(l => l[0]).map(l => ({ description: l[0], quantity: 1, unit_price: Number(String(l[1]).replace(/[^0-9.]/g, "")) || 0 }));
          api.createInvoice({ customer_name: IF.client, currency: IF.cur || "KES", items })
            .then(d => { const label = (d && (d.number || d.invoice_number)) || "Invoice"; const after = sent => { set({ piF: null }); this.epLoadData(); toast(label + (st === "Sent" ? (sent ? " sent" : " saved as draft — add a client email to send it") : " saved as draft")); }; if (st === "Sent" && d && d.id != null) { api.sendInvoice(d.id).then(() => after(true)).catch(() => after(false)); } else after(false); })
            .catch(e => toast("Could not create invoice: " + (e.message || "")));
          return;
        }
        const id = "INV-" + (1044 + (s.invNew || []).length); set({ piF: null, invNew: (s.invNew || []).concat([{ id, client: IF.client, cur: IF.cur, due: IF.due, lines: IF.lines.filter(l => l[0]).map(l => [l[0], Number(String(l[1]).replace(/[^0-9.]/g, "")) || 0]), st }]) }); toast(id + (st === "Sent" ? " sent" : " saved as draft")); };
      out.pifSend = out.pifSave("Sent"); out.pifDraft = out.pifSave("Draft"); }
    const actP = cats.filter(p => p.st === "Active");
    const ep = actP.find(p => p.id === s.embedProd) || actP[0];
    out.embProds = actP.map(p => ({ label: p.name, style: chipSt(ep && p.id === ep.id), onClick: () => set({ embedProd: p.id }) }));
    out.embHas = !!ep && !E && hasProds; out.embOpen = !!s.embOpen; out.embToggle = () => set({ embOpen: !s.embOpen }); out.embToggleLabel = s.embOpen ? "Hide" : "Show";
    if (ep) { const pr = ep.prices.find(x => x[0] === HOME.cur) || ep.prices[0]; out.embSnip = '<div id="ep-checkout"></div>\n<script src="https://js.elementpay.net/v1/checkout.js"\n  data-product="' + ep.id + '"\n  data-amount="' + pr[1] + '"\n  data-currency="' + pr[0] + '"><\/script>'; out.embMeta = ep.name + " · " + xfmt(pr[1], pr[0]) + " · " + sales.filter(x => x.prod === ep.id && x.st === "Paid").length + " paid so far"; out.embCopy = () => { try { navigator.clipboard.writeText(out.embSnip); } catch (e) {} toast("Snippet copied for " + ep.name); }; }
    const xb = (r.__all || []);
    out.keyAct = E ? [] : [["Production server", "Payments and payouts", xb.filter(p => p.party !== "own").length, xb.filter(p => p.party !== "own" && p.status === "Settled").length], ["Storefront", "Payment links and invoices", sales.length, sales.filter(x => x.st === "Paid").length], ["Payout bot", "Withdrawals and conversions", xb.filter(p => p.party === "own").length, xb.filter(p => p.party === "own" && p.status === "Settled").length]].map(([k, d, n, ok]) => ({ k, d, n: n + " requests", ok: ok + " settled or paid" }));
    out.keyActHas = out.keyAct.length > 0;
    if (V === "plinks") { out.viewTitle = "Payment links"; out.hasHeaderAction = false; }
    if (V === "pinv") { out.viewTitle = "Invoices"; out.hasHeaderAction = false; }
    return out;
  }

  gVals(r) {
    const s = this.state, V = s.view, out = {};
    const toast = m => this.xToast(m);
    const close = { palette: false, gsMenu: false, demoMenu: false, bellOpen: false, fbOpen: false, wsOpen: false };
    const set = o => this.setState(o);
    const pill = (bg, fg) => "display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + bg + "; color: " + fg;
    const PP = { ok: ["var(--ok-bg)", "var(--ok-text)"], warn: ["var(--warn-bg)", "var(--warn-text)"], bad: ["var(--bad-bg)", "var(--bad-text)"], ind: ["var(--indigo-tint)", "var(--indigo-text)"], neu: ["var(--surface)", "var(--muted)"] };
    const pl = k => pill(PP[k][0], PP[k][1]);
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const flagSt = c => "display: inline-block; flex-shrink: 0; width: 20px; height: 14px; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat var(--surface); background-image: url(" + EP_FLAG_URL(c) + ")";
    const kv = (label, value, mono, strong) => ({ label, value: String(value), vStyle: (mono ? MONO + "white-space: nowrap; " : "") + "font-size: " + (mono ? "12.5px" : "13px") + "; text-align: right; overflow-wrap: anywhere; font-weight: " + (strong ? "600" : "600") + "; color: var(--ink)" });
    const tabSt = on => "display: inline-flex; align-items: center; gap: 7px; padding: 7px 11px; border-radius: 8px; cursor: pointer; white-space: nowrap; font-size: 12.5px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const chipSt = on => "display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; cursor: pointer; white-space: nowrap; font-size: 12px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const btn1 = dis => "padding: 9px 14px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13px; font-weight: 600; white-space: nowrap; " + (dis ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
    const btn2 = dis => "padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 12.5px; font-weight: 600; white-space: nowrap; " + (dis ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
    const K = n => HOME.cur + " " + Math.round(n * HOME.f).toLocaleString("en-US");
    const KM = n => Math.abs(n * HOME.f) >= 1e6 ? HOME.cur + " " + (n * HOME.f / 1e6).toFixed(2) + "M" : K(n);
    const acct = s.acct || "live"; const sbx = !!s.demoSandbox; const E = !!s.xEmpty;
    const verified = sbx || acct === "live" || acct === "paused"; const paused = acct === "paused" && !sbx; const mult = sbx ? 0.1 : 1;
    const canAct = this.xSandboxEnv() || verified;  /* see xSandboxEnv: KYB gates live only */
    const gateT = canAct ? "" : "Verification required";
    const TB = (key, list, def) => { const cur = s[key] || def; return { cur, tabs: list.map(([id, l]) => ({ label: l, onClick: () => set({ [key]: id }), style: tabSt(cur === id) })) }; };
    const BARS = (vals, labels, color, fmtF) => { const mx = Math.max(1, ...vals); return vals.map((v, i) => ({ label: labels[i], title: labels[i] + " · " + fmtF(v), style: "display: block; width: 100%; border-radius: 4px 4px 0 0; min-height: 2px; background: " + (i === vals.length - 1 ? "var(--indigo)" : color) + "; height: " + Math.round(v / mx * 100) + "%" })); };
    const gt = s.gt || {};
    const T = (id, cols, rows, o) => {
      const st = gt[id] || {}; const q = (st.q || "").toLowerCase(); const ch = st.chip || "All";
      const upd = x => this.setState(s0 => ({ gt: Object.assign({}, s0.gt, { [id]: Object.assign({}, (s0.gt || {})[id], x) }) }));
      let vis = rows.filter(r0 => (ch === "All" || r0.status === ch) && (!q || (r0.search || "").toLowerCase().includes(q)));
      if (st.sort) { const k = st.sort, d = st.dir === "desc" ? -1 : 1; vis = vis.slice().sort((a, b) => { const x = a.v[k], y = b.v[k]; return (x > y ? 1 : x < y ? -1 : 0) * d; }); }
      const chips = o.chips || [];
      return {
        q: st.q || "", setQ: e => upd({ q: e.target.value }),
        chips: chips.length ? ["All"].concat(chips).map(c => ({ label: c + " · " + (c === "All" ? rows.length : rows.filter(r0 => r0.status === c).length), onClick: () => upd({ chip: c }), style: chipSt(ch === c) })) : [],
        cols: cols.map(([k, label, al]) => ({ label: label + (st.sort === k ? (st.dir === "desc" ? " ↓" : " ↑") : ""), onClick: () => upd({ sort: k, dir: st.sort === k && st.dir !== "desc" ? "desc" : "asc" }), style: "text-align: " + (al || "left") + "; padding: 10px 14px; font-size: 12px; font-weight: 600; color: var(--faint); background: var(--surface-soft); white-space: nowrap; cursor: pointer; user-select: none" })),
        rows: vis.map(r0 => ({ onClick: r0.onClick || (() => {}), cells: cols.map(([k, , al]) => { const c = r0.c[k] || {}; return { text: c.t != null ? String(c.t) : "", flag: c.f ? flagSt(c.f) : "display: none", span: c.p ? c.p : ((c.m ? MONO + "font-size: 12.5px; " : "font-size: 13px; ") + (c.b ? "font-weight: 600; " : "") + (c.mu ? "color: var(--muted); " : "") + "white-space: nowrap"), td: "padding: 11px 14px; border-top: 1px solid var(--line); vertical-align: middle; text-align: " + (al || "left"), isBtn: !!c.btn, btn: c.btn || "", bStyle: btn2(!!c.dis) + "; padding: 5px 10px; font-size: 12px; margin-left: 6px", act: e => { if (e && e.stopPropagation) e.stopPropagation(); if (!c.dis && c.act) c.act(); } }; }) })),
        has: vis.length > 0, empty: vis.length === 0,
        emptyTitle: rows.length ? "Nothing matches" : o.emptyTitle, emptyNote: rows.length ? "Clear the search or pick another filter." : o.emptyNote,
        footer: vis.length + " of " + rows.length + " " + o.noun, exportCsv: () => toast(o.file + ".csv exported · " + vis.length + " rows")
      };
    };

    /* shared page states */
    const growView = ["partners", "connect", "billing", "catalog"].indexOf(V) >= 0;
    if (growView && this._glv !== V) { this._glv = V; setTimeout(() => this.setState({ gLoad: true }), 0); setTimeout(() => this.setState({ gLoad: false }), 650); }
    if (!growView) this._glv = null;
    const net = s.net || "ok";
    out.gSkel = (!!s.gLoad || net === "slow") && net !== "error"; out.gErr = net === "error"; out.gOk = !out.gSkel && !out.gErr;
    out.gRetry = () => { this.setState({ net: "ok", gLoad: true }); setTimeout(() => this.setState({ gLoad: false }), 650); };
    out.gSbxShow = sbx; out.gGateShow = !canAct; out.gPausedShow = paused;
    const segSt = on => "white-space: nowrap; padding: 6px 9px; border-radius: 7px; cursor: pointer; font-size: 12px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    out.demoGroups = (r.demoGroups || []).concat([
      { label: "Partner status", opts: [["none", "Not applied"], ["pending", "Pending"], ["approved", "Approved"], ["suspended", "Suspended"]].map(([v, l]) => ({ label: l, style: segSt((s.ptStatus || "approved") === v), onClick: () => set({ ptStatus: v }) })) },
      { label: "Network (Grow pages)", opts: [["ok", "Normal"], ["slow", "Loading"], ["error", "Error"]].map(([v, l]) => ({ label: l, style: segSt(net === v), onClick: () => set({ net: v }) })) }
    ]);
    const G = (k, label, badge) => { const on = V === k; out["nav" + label + "Style"] = this.navBtn(on, false, false); out["nav" + label + "Current"] = on ? "page" : "false"; out["nav" + label + "Click"] = () => this.setState(Object.assign({ view: k, cnSel: null, bsSel: null, catSel: null }, close)); out["nav" + label + "Badge"] = badge; out["nav" + label + "BadgeStyle"] = "margin-left: auto; font-size: 12px; font-weight: 600; padding: " + (badge ? "2px 7px" : "0") + "; border-radius: 999px; background: var(--surface); color: var(--rail-dim)"; };
    /* Partners / Linked accounts / Billing / Catalog parked. */
    out.navConnectClick = () => this.setState(Object.assign({ view: "overview" }, close));
    out.navBillingClick = () => this.setState(Object.assign({ view: "overview" }, close));
    out.navCatClick = () => this.setState(Object.assign({ view: "overview" }, close));
    out.navPartnersClick = () => this.setState(Object.assign({ view: "overview" }, close));
    out.isPartners = false; out.isConnectV = false; out.isBillingV = false; out.isCat = false; out.isCatD = false;
    out.showNavPartners = false;
    out.showNavConnect = false;
    out.showNavDevelopers = false;
    out.showNavCat = false;
    out.showNavBilling = false;
    out.gConfirmOpen = !!s.gcf; out.gConfirm = s.gcf || {}; out.gConfirmClose = () => set({ gcf: null });
    out.gConfirmGo = () => { const c = s.gcf; set({ gcf: null }); if (c && c.act) c.act(); };
    const confirm = (title, body, cta, act) => set({ gcf: { title, body, cta, act } });

    /* ============ PARTNERS ============ */
    out.isGP = V === "partners";
    const pst = s.ptStatus || "approved";
    out.gpNot = pst === "none"; out.gpPend = pst === "pending"; out.gpAppr = pst === "approved" || pst === "suspended"; out.gpSusp = pst === "suspended";
    out.gpIntro = out.isGP && pst === "none" && !s.ptIntroSeen && out.gOk; out.gpIntroClose = () => set({ ptIntroSeen: true });
    const ap = s.ap || { name: "Your business", country: "Kenya", link: "https://acme.co", how: ["Clients"], band: "1 to 5", cur: "KES", tax: "", terms: false };
    out.ap = ap; out.apOpen = !!s.apOpen;
    out.apOpenAct = () => set({ apOpen: true, ptIntroSeen: true }); out.apClose = () => set({ apOpen: false });
    const apSet = o => { this.setState(st => ({ ap: Object.assign({}, st.ap || ap, o), apSaved: "Saving…" })); clearTimeout(this._apT); this._apT = setTimeout(() => set({ apSaved: "Draft saved" }), 600); };
    out.apSaved = s.apSaved || "Draft saved";
    out.apSetF = e => apSet({ [e.target.dataset.k]: e.target.value });
    out.apHow = ["Clients", "Community", "Agency", "Developer", "Other"].map(x => ({ label: x, style: chipSt(ap.how.indexOf(x) >= 0), onClick: () => apSet({ how: ap.how.indexOf(x) >= 0 ? ap.how.filter(y => y !== x) : ap.how.concat([x]) }) }));
    out.apBands = ["1 to 5", "6 to 20", "21 to 50", "Over 50"].map(x => ({ label: x, style: chipSt(ap.band === x), onClick: () => apSet({ band: x }) }));
    out.apTermsToggle = () => apSet({ terms: !ap.terms });
    const apErr = !ap.name ? "Add your name or business name" : !ap.link ? "Add a website or social link" : !ap.how.length ? "Pick at least one way you plan to refer" : !ap.terms ? "Accept the partner terms" : "";
    out.apErr = apErr; out.apErrShow = !!apErr; out.apSubmitStyle = btn1(!!apErr);
    out.apSubmit = () => { if (apErr) return; set({ apOpen: false, ptStatus: "pending", ptIntroSeen: true }); toast("Application submitted. We reply by email."); };
    out.gpPendNote = "Submitted Nov 8, 2026 as " + ap.name + ". We review the application and reply by email. Your referral link activates on approval.";
    const rate = Number(String(s.ptRate || "20").replace(/[^0-9.]/g, "")) || 0;
    out.ptRate = s.ptRate || "20"; out.setPtRate = e => set({ ptRate: e.target.value });
    const refs = (E || s.apiConnected ? [] : GP).concat((s.ptInv || []).map((em, i) => ({ id: "ref_n" + i, name: em, cc: "ke", country: "Kenya", cur: "KES", st: "Invited", on: "Nov 8", start: -1, fees: [0, 0, 0, 0, 0, 0] }))).filter(x => (s.ptRevoked || []).indexOf(x.id) < 0);
    const pcur = s.ptCur || "All";
    const conv = (v, c) => pcur === "All" ? v * GKE[c] : (c === pcur ? v : 0);
    const fm = v => pcur === "All" ? K(v) : xfmt(v, pcur);
    const feeM = GMON.map((m, k) => refs.reduce((t, x) => t + conv(x.fees[k] * mult, x.cur), 0));
    const earnM = feeM.map(v => v * rate / 100);
    const LED = [];
    ["KES", "NGN", "USD"].forEach(c => { for (let k = 0; k < 5; k++) { const f = refs.filter(x => x.cur === c).reduce((t, x) => t + x.fees[k] * mult, 0); if (f) LED.push({ d: k + 1, date: GMON[k + 1] + " 1", desc: "Commission on " + GMON[k] + " fees", ty: "Commission", c, amt: f * rate / 100 }); } });
    if (!E) { LED.push({ d: 4.6, date: "Sep 18", desc: "Clawback · refund at Lekki Freight Brokers", ty: "Clawback", c: "NGN", amt: -6200 * mult }); LED.push({ d: 5.6, date: "Oct 20", desc: "Adjustment · late attribution, Eldoret Agro Exports", ty: "Adjustment", c: "KES", amt: 1800 * mult }); [[3.2, "Aug 5", 12000], [4.2, "Sep 5", 15000], [5.2, "Oct 5", 18000]].forEach(([d, date, a]) => LED.push({ d, date, desc: "Payout to Bank ••••8841", ty: "Payout", c: "KES", amt: -a * mult })); }
    (s.ptPaid || []).forEach(p => LED.push({ d: 7, date: "Nov 8", desc: "Payout to " + (s.ptMethod || "your payout destination"), ty: "Payout", c: p.c, amt: -p.amt }));
    LED.sort((a, b) => a.d - b.d);
    const balc = {}; LED.forEach(e => { balc[e.c] = (balc[e.c] || 0) + e.amt; e.after = balc[e.c]; });
    const paidK = LED.filter(e => e.ty === "Payout").reduce((t, e) => t - e.amt * GKE[e.c], 0);
    const payK = Object.keys(balc).reduce((t, c) => t + balc[c] * GKE[c], 0);
    const pendK = refs.reduce((t, x) => t + x.fees[5] * mult * GKE[x.cur], 0) * rate / 100;
    const minK = 5000;
    const cnt = st => refs.filter(x => x.st === st).length;
    const live = cnt("Live") + cnt("Lapsed"), ver = cnt("Verified") + live, sign = cnt("Signed up") + ver;
    out.gpRateBanner = "Your share of fees: Rate to be confirmed. Figures below use a placeholder rate of " + rate + "% for this prototype.";
    out.gpCurs = ["All", "KES", "NGN", "USD"].map(c => ({ label: c === "All" ? "All, " + HOME.cur + " equivalent" : c, style: chipSt(pcur === c), onClick: () => set({ ptCur: c }) }));
    out.gpKpis = [["Referred businesses", String(refs.length), cnt("Invited") + " invited, not signed up"], ["Verified", String(ver), "Passed business verification"], ["Live", String(live), "Sent at least one payment"], ["Fees generated", fm(feeM.reduce((a, b) => a + b, 0)), "Jun to Nov"], ["Your earnings", K(payK), "Payable · " + K(pendK) + " pending · " + K(paidK) + " paid"]].map(([label, value, note]) => ({ label, value, note }));
    const fun = [["Invited", refs.length], ["Signed up", sign], ["Verified", ver], ["Live", live]];
    out.gpFunnel = fun.map(([l, n], i) => ({ label: l, n: String(n), drop: i === 0 ? "" : fun[i - 1][1] ? Math.round((1 - n / fun[i - 1][1]) * 100) + "% drop-off" : "", bar: "display: block; height: 100%; border-radius: 6px; background: " + (i === 3 ? "var(--indigo)" : "var(--indigo-soft)") + "; width: " + (refs.length ? Math.max(2, n / refs.length * 100) : 0) + "%" }));
    const pch = s.ptChart || "fees";
    out.gpChartTabs = [["fees", "Fees generated"], ["earn", "Your earnings"]].map(([k, l]) => ({ label: l, style: chipSt(pch === k), onClick: () => set({ ptChart: k }) }));
    const cv = pch === "fees" ? feeM : earnM;
    out.gpChart = BARS(cv, GMON, "var(--indigo-soft)", fm); out.gpChartTotal = fm(cv.reduce((a, b) => a + b, 0)); out.gpChartEmpty = cv.every(v => !v); out.gpChartHas = !out.gpChartEmpty;
    const canPayout = canAct && !paused && pst === "approved" && payK >= minK && !E;
    out.gpNext = { amt: K(Math.max(0, payK)), date: "Dec 5, 2026", method: s.ptMethod || "Not set", st: paused ? "Paused" : payK < minK ? "Below minimum" : "Scheduled" };
    out.gpNextSt = paused ? pl("bad") : payK < minK ? pl("warn") : pl("ok");
    out.gpReqStyle = btn1(!canPayout); out.gpReqTitle = !canAct ? "Verification required" : paused ? "Payouts paused" : payK < minK ? "Below the minimum of " + K(minK) + " (placeholder, editable in Settings)" : "";
    out.gpReq = () => { if (!canPayout) { toast(out.gpReqTitle || "Not available"); return; } set({ ptPaid: (s.ptPaid || []).concat(Object.keys(balc).filter(c => balc[c] > 0).map(c => ({ c, amt: balc[c] }))) }); toast("Payout requested: " + K(payK) + " equivalent to " + (s.ptMethod || "Bank ••••8841")); };
    out.gpMethods = [];
    out.gpStmt = () => toast("partner-statement-oct-2026.pdf downloaded");
    const linkOk = pst === "approved";
    const utm = s.ptUtm || "";
    const rfg = s.realReferral;
    /* Real share link from GET /users/me/referral; the design hardcoded a sample. */
    out.gpLink = ((s.apiConnected && rfg && rfg.share_link) ? (window.location.origin + rfg.share_link) : "https://elementpay.net/r/acme-7k2") + (utm ? "?utm_source=" + encodeURIComponent(utm) : "");
    out.gpUtm = utm; out.setGpUtm = e => set({ ptUtm: e.target.value });
    out.gpCopyStyle = btn2(!linkOk); out.gpCopy = () => { if (!linkOk) { toast(pst === "suspended" ? "Link is off while the account is suspended" : "Link activates on approval"); return; } try { navigator.clipboard.writeText(out.gpLink); } catch (e) {} toast(s.apiConnected && rfg ? "Referral link copied · code " + rfg.code : "Referral link copied"); };
    out.gpShare = [["Email", "Subject: Pay suppliers abroad from Kenya\n\nWe use ElementPay to pay suppliers and collect from customers across Africa. Sign up with this link: "], ["WhatsApp", "We pay suppliers abroad and collect regionally with ElementPay. Join with my link: "], ["LinkedIn", "Cross-border payments for African businesses, settled on stablecoin rails. Try ElementPay: "]].map(([l, t]) => ({ label: l, style: btn2(!linkOk) + "; padding: 5px 10px; font-size: 12px", onClick: () => { if (!linkOk) { toast("Link activates on approval"); return; } try { navigator.clipboard.writeText(t + out.gpLink); } catch (e) {} toast(l + " message copied"); } }));
    let seed = 7; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    out.gpQr = Array.from({ length: 289 }, (_, i) => { const x = i % 17, y = Math.floor(i / 17); const fin = (a, b) => x >= a && x < a + 5 && y >= b && y < b + 5 && (x === a || x === a + 4 || y === b || y === b + 4 || (x === a + 2 && y === b + 2)); const inF = (a, b) => x >= a && x < a + 5 && y >= b && y < b + 5; const on = fin(0, 0) || fin(12, 0) || fin(0, 12) || (!inF(0, 0) && !inF(12, 0) && !inF(0, 12) && rnd() > 0.52); return { style: "display: block; aspect-ratio: 1; background: " + (on && linkOk ? "#1f2226" : on ? "#c9ccd1" : "transparent") }; });
    out.gpInviteStyle = btn1(!canAct || pst !== "approved"); out.gpInviteTitle = !canAct ? "Verification required" : pst !== "approved" ? "Not available while suspended" : "";
    out.gpInvOpen = !!s.ptInvOpen; out.gpInvClose = () => set({ ptInvOpen: false });
    out.gpInviteAct = () => { if (!canAct || pst !== "approved") { toast(out.gpInviteTitle); return; } set({ ptInvOpen: true }); };
    out.gpEmails = s.ptEmails || ""; out.setGpEmails = e => set({ ptEmails: e.target.value });
    out.gpNote = s.ptNote != null ? s.ptNote : "We moved our supplier payments to ElementPay this year. Worth a look."; out.setGpNote = e => set({ ptNote: e.target.value });
    const ems = (s.ptEmails || "").split(/[\s,;]+/).filter(x => /.+@.+\..+/.test(x));
    out.gpEmailCount = ems.length ? ems.length + " valid email" + (ems.length === 1 ? "" : "s") : "Add one or more emails, separated by commas or new lines";
    out.gpSendStyle = btn1(!ems.length);
    out.gpSend = () => { if (!ems.length) return; set({ ptInv: (s.ptInv || []).concat(ems), ptInvOpen: false, ptEmails: "" }); toast("Invites sent to " + ems.length + " business" + (ems.length === 1 ? "" : "es")); };
    const gpTB = TB("ptTab", [["overview", "Overview"], ["refs", "Referred businesses"], ["earn", "Earnings and payouts"], ["assets", "Assets"], ["terms", "Terms"]], "overview");
    out.gpTabs = gpTB.tabs; ["overview", "refs", "earn", "assets", "terms"].forEach(t => { out["gpT_" + t] = gpTB.cur === t; });
    const SP = { Invited: "neu", "Signed up": "ind", Verified: "ind", Live: "ok", Lapsed: "warn" };
    const fRef = x => x.start >= 0 ? GMON[x.start] + " 2026" : "None";
    out.gpRefT = T("gpRef", [["name", "Business"], ["country", "Country"], ["st", "Status"], ["on", "Referred"], ["first", "First payment"], ["fees", "Fees generated", "right"], ["earn", "Your earnings", "right"], ["act", ""]], refs.map(x => { const f = x.fees.reduce((a, b) => a + b, 0) * mult; return { status: x.st, search: x.name + " " + x.country, v: { name: x.name, country: x.country, st: x.st, on: x.on, first: x.start, fees: f * GKE[x.cur], earn: f * GKE[x.cur] }, onClick: () => set({ ptSel: x.id }), c: { name: { t: x.name, b: 1 }, country: { t: x.country, f: x.cc, mu: 1 }, st: { t: x.st, p: pl(SP[x.st]) }, on: { t: x.on, mu: 1 }, first: { t: fRef(x), mu: 1 }, fees: { t: f ? xfmt(f, x.cur) : "None", m: 1 }, earn: { t: f ? xfmt(f * rate / 100, x.cur) : "None", m: 1 }, act: x.st === "Invited" ? { btn: "Resend", act: () => toast("Invite resent to " + x.name) } : {} } }; }), { chips: ["Invited", "Signed up", "Verified", "Live", "Lapsed"], noun: "businesses", file: "referred-businesses", emptyTitle: "No referrals yet", emptyNote: "Share your referral link or invite a business by email. Each signup appears here." });
    const sel = refs.find(x => x.id === s.ptSel);
    out.gpDetOpen = !!sel; out.gpDetClose = () => set({ ptSel: null });
    if (sel) {
      const rank = { Invited: 0, "Signed up": 1, Verified: 2, Live: 3, Lapsed: 3 }[sel.st];
      out.gpDet = { name: sel.name, country: sel.country, flag: flagSt(sel.cc), st: sel.st, stStyle: pl(SP[sel.st]), invited: sel.st === "Invited" };
      out.gpDetTimeline = [["Invited", sel.on], ["Signed up", rank >= 1 ? "Within a week" : ""], ["Verified", rank >= 2 ? "Business verification passed" : ""], ["First payment", rank >= 3 ? fRef(sel) : ""]].map(([l, n], i) => ({ label: l, note: i <= rank ? n : "Not yet", dot: "width: 12px; height: 12px; margin-top: 3px; flex-shrink: 0; border-radius: 999px; " + (i <= rank ? "background: var(--indigo)" : "border: 2px solid var(--border-strong)") }));
      out.gpDetBars = BARS(sel.fees.map(v => v * mult), GMON, "var(--indigo-soft)", v => xfmt(v, sel.cur));
      out.gpDetEarn = GMON.map((m, k) => kv(m + " 2026", xfmt(sel.fees[k] * mult * rate / 100, sel.cur), true)).filter((x, k) => sel.fees[k]);
      out.gpDetEarnHas = out.gpDetEarn.length > 0; out.gpDetEarnEmpty = !out.gpDetEarnHas;
      out.gpResend = () => toast("Invite resent to " + sel.name);
      out.gpRevoke = () => confirm("Revoke invite", "The link in the email stops working. You can invite " + sel.name + " again later.", "Revoke invite", () => { set({ ptRevoked: (s.ptRevoked || []).concat([sel.id]), ptSel: null }); toast("Invite revoked"); });
    }
    out.gpLedT = T("gpLed", [["date", "Date"], ["desc", "Description"], ["ty", "Type"], ["c", "Currency"], ["amt", "Amount", "right"], ["after", "Balance after", "right"]], LED.slice().reverse().map(e => ({ status: e.ty, search: e.desc + " " + e.ty, v: { date: e.d, desc: e.desc, ty: e.ty, c: e.c, amt: e.amt * GKE[e.c], after: e.after * GKE[e.c] }, c: { date: { t: e.date, mu: 1 }, desc: { t: e.desc }, ty: { t: e.ty, p: pl(e.ty === "Commission" ? "ok" : e.ty === "Payout" ? "ind" : e.ty === "Clawback" ? "bad" : "neu") }, c: { t: e.c, m: 1 }, amt: { t: (e.amt >= 0 ? "+ " : "− ") + xfmt(Math.abs(e.amt), e.c), m: 1, b: 1 }, after: { t: xfmt(e.after, e.c), m: 1 } } })), { chips: ["Commission", "Adjustment", "Clawback", "Payout"], noun: "entries", file: "partner-ledger", emptyTitle: "No earnings yet", emptyNote: "Commission posts on the 1st of each month for fees your referrals generated the month before." });
    out.gpAssets = [["Message templates", "Email, WhatsApp and LinkedIn text", "Copy"], ["Logo pack", "SVG and PNG, light and dark", "Download"], ["One-page explainer", "PDF for referred businesses", "Download"], ["FAQ for referred businesses", "Fees, verification, corridors", "Download"]].map(([n, d, a]) => ({ name: n, desc: d, cta: a, onClick: () => toast(n + (a === "Copy" ? " copied" : " downloaded")) }));
    out.gpTerms = [kv("Your share", "Rate to be confirmed"), kv("Eligible fees", "Transfer fees and FX spread ElementPay earns on referred accounts"), kv("Attribution window", "90 days from click (placeholder, editable in Settings)"), kv("Refunds and reversals", "Commission on refunded fees is clawed back in the next statement"), kv("Payout schedule", "Monthly on the 5th (placeholder, editable in Settings)"), kv("Minimum payout", K(minK) + " equivalent (placeholder, editable in Settings)"), kv("Contact", "partners@elementpay.net")];

    /* ============ CONNECT ============ */
    out.isGC = V === "connect" && !s.cnSel; out.isGCD = V === "connect" && !!s.cnSel;
    out.cnListShow = !s.cnList; out.cnOnList = !!s.cnList;
    out.cnJoinOpen = !!s.cnJoin; out.cnJoinAct = () => set({ cnJoin: { company: "Your business", use: "Own entities", n: "1 to 10", email: "achieng@acme.co" } }); out.cnJoinClose = () => set({ cnJoin: null });
    out.cnJ = s.cnJoin || {}; out.cnJSet = e => set({ cnJoin: Object.assign({}, s.cnJoin, { [e.target.dataset.k]: e.target.value }) });
    out.cnJoinGo = () => { set({ cnJoin: null, cnList: true }); toast("You are on the design partner list for Connect"); };
    out.bJoinOpen = !!s.bJoin; out.bJoinAct = () => set({ bJoin: { company: "Your business", use: "Monthly retainers", n: "11 to 50", email: "achieng@acme.co" } }); out.bJoinClose = () => set({ bJoin: null });
    out.bJ = s.bJoin || {}; out.bJSet = e => set({ bJoin: Object.assign({}, s.bJoin, { [e.target.dataset.k]: e.target.value }) });
    out.bJoinGo = () => { set({ bJoin: null, bList: true }); toast("You are on the design partner list for Billing"); };
    out.bListShow = !s.bList; out.bOnList = !!s.bList;
    const defPct = Number(String(s.cnDefPct || "2").replace(/[^0-9.]/g, "")) || 0;
    const fees = s.cnFee || {};
    const accs = E ? [] : CN.concat(s.cnNew || []).filter(a => (s.cnRm || []).indexOf(a.id) < 0).map(a => Object.assign({}, a, { st: (s.cnSt || {})[a.id] || a.st, pct: fees[a.id] != null ? Number(fees[a.id]) || 0 : defPct }));
    const pays = E ? [] : CNPAY.map(p => { const a = accs.find(x => x.id === CN[p.acc].id); if (!a) return null; const g = p.gross * mult; const plat = Math.round(g * a.pct / 100); const epf = Math.round(g * 0.01 + 30); const ok = p.st === "Settled"; return Object.assign({}, p, { a, g, plat, epf, fx: p.fx * mult, net: ok ? g - p.fx * mult - plat - epf : 0 }); }).filter(Boolean);
    const ccur = s.cnCur || "All";
    const cf = v => ccur === "USD" ? xfmt(v / 129.2, "USD") : K(v);
    out.cnCurs = ["All", "USD"].map(c => ({ label: c === "All" ? HOME.cur : "USD", style: chipSt(ccur === c), onClick: () => set({ cnCur: c }) }));
    const vol = pays.filter(p => p.st === "Settled").reduce((t, p) => t + p.g, 0);
    const platF = pays.filter(p => p.st === "Settled").reduce((t, p) => t + p.plat, 0);
    const await_ = accs.filter(a => ["Invited", "Information needed", "In review"].indexOf(a.st) >= 0).length;
    out.cnKpis = [["Connected accounts", String(accs.length), accs.filter(a => a.st === "Active").length + " active"], ["Volume routed · 30 days", cf(vol), pays.length + " payments"], ["Platform fees earned", cf(platF), "Default " + defPct + "%"], ["Awaiting onboarding", String(await_), "Invited, information needed or in review"]].map(([label, value, note]) => ({ label, value, note }));
    const ctype = s.cnType || "All";
    out.cnUse = [["Own entity", "Your own entities", "Subsidiaries, branches and regional teams. Each gets its own balances and payouts."], ["Partner", "Your platform", "Sellers, agents and partners who each get an account. You take a platform fee."]].map(([k, l, d]) => ({ label: l, desc: d, style: "display: flex; flex-direction: column; gap: 4px; align-items: flex-start; padding: 14px 16px; border-radius: 12px; text-align: left; cursor: pointer; color: var(--ink); border: 1px solid " + (ctype === k ? INDIGO : "var(--border)") + "; background: " + (ctype === k ? TINT : "var(--panel)"), onClick: () => set({ cnType: ctype === k ? "All" : k }) }));
    const CS = { Invited: "neu", "Information needed": "warn", "In review": "ind", Active: "ok", Restricted: "bad" };
    const vOf = a => pays.filter(p => p.a.id === a.id && p.st === "Settled");
    const openAcc = (id, tab) => () => set({ cnSel: id, cnTab: tab || "overview", cnViewAs: false });
    out.cnAccT = T("cnAcc", [["name", "Name"], ["type", "Type"], ["st", "Onboarding"], ["caps", "Capabilities"], ["curs", "Currencies"], ["vol", "Volume 30 days", "right"], ["fee", "Fees earned", "right"], ["created", "Created"]], accs.filter(a => ctype === "All" || a.type === ctype).map(a => { const vv = vOf(a); const vs = vv.reduce((t, p) => t + p.g, 0), fs = vv.reduce((t, p) => t + p.plat, 0); return { status: a.st, search: a.name + " " + a.country + " " + a.type, v: { name: a.name, type: a.type, st: a.st, caps: a.caps, curs: a.curs, vol: vs, fee: fs, created: a.created }, onClick: openAcc(a.id), c: { name: { t: a.name, b: 1, f: a.cc }, type: { t: a.type, mu: 1 }, st: { t: a.st, p: pl(CS[a.st]) }, caps: { t: a.caps, mu: 1 }, curs: { t: a.curs, m: 1 }, vol: { t: vs ? cf(vs) : "None", m: 1 }, fee: { t: fs ? cf(fs) : "None", m: 1 }, created: { t: a.created, mu: 1 } } }; }), { chips: ["Invited", "Information needed", "In review", "Active", "Restricted"], noun: "accounts", file: "connected-accounts", emptyTitle: "No connected accounts", emptyNote: "Create one for a branch or subsidiary, or invite a partner to onboard." });
    const retried = s.cnRetried || {};
    const att = [];
    accs.filter(a => a.st === "Information needed").forEach(a => att.push(["Onboarding stuck", a.name + " · director ID rejected: image unreadable", "Open", openAcc(a.id, "onboarding")]));
    accs.filter(a => a.st === "In review").forEach(a => att.push(["In review", a.name + " · documents submitted Nov 3", "Open", openAcc(a.id, "onboarding")]));
    CNOUT.forEach(([ai, date, amt, st], i) => { const a = accs.find(x => x.id === CN[ai].id); if (a && st === "Failed" && !retried[i]) att.push(["Payout failed", a.name + " · " + K(amt * mult) + " on " + date, "Retry", openAcc(a.id, "payouts")]); });
    accs.filter(a => a.st === "Restricted").forEach(a => att.push(["Restricted", a.name + " · payouts held pending review", "Open", openAcc(a.id, "settings")]));
    out.cnAtt = att.map(([k, t, c, act]) => ({ kind: k, text: t, cta: c, onClick: act, dot: "width: 8px; height: 8px; margin-top: 6px; flex-shrink: 0; border-radius: 999px; background: " + (k === "Payout failed" || k === "Restricted" ? "var(--bad-text)" : k === "In review" ? "var(--indigo)" : "var(--warn-text)") }));
    out.cnAttHas = att.length > 0; out.cnAttEmpty = !out.cnAttHas;
    out.cnHowOpen = !!s.cnHow; out.cnHowAct = () => set({ cnHow: true }); out.cnHowClose = () => set({ cnHow: false });
    out.cnHowRows = [kv("Customer pays", K(100000), true, true), kv("Platform fee · 2%", "− " + K(2000), true), kv("ElementPay fee · 1% + KES 30 (illustrative)", "− " + K(1030), true), kv("Net to connected account", K(96970), true, true)];
    const cTB = TB("cnPage", [["overview", "Overview"], ["routing", "Routing and fees"], ["dev", "Developer"]], "overview");
    out.cnPageTabs = cTB.tabs; out.cnP_overview = cTB.cur === "overview"; out.cnP_routing = cTB.cur === "routing"; out.cnP_dev = cTB.cur === "dev";
    out.cnCreateStyle = btn1(!canAct); out.cnCreateTitle = gateT;
    const W = s.cnWiz;
    out.cnWizOpen = !!W;
    out.cnCreate = () => { if (!canAct) { toast("Verification required"); return; } set({ cnWiz: { step: 1, type: "Own entity", name: "", country: "Kenya", reg: "", contact: "", email: "", web: "", method: "Invite by email", caps: ["Collect"], curs: ["KES"], dest: "Bank account", pct: String(defPct), fixed: "0", min: "0", max: "", payer: "Connected account" } }); };
    out.cnWizClose = () => set({ cnWiz: null });
    if (W) {
      const ws = o => set({ cnWiz: Object.assign({}, W, o) });
      out.cw = W; out.cwSet = e => ws({ [e.target.dataset.k]: e.target.value });
      const names = ["Type", "Business details", "Onboarding", "Capabilities", "Payout destination", "Platform fee", "Review"];
      out.cwSteps = names.map((n, i) => ({ style: "flex: 1; height: 4px; border-radius: 999px; background: " + (i < W.step ? "var(--indigo)" : "var(--surface)") }));
      out.cwLabel = "Step " + W.step + " of 7 · " + names[W.step - 1];
      for (let i = 1; i <= 7; i++) out["cw" + i] = W.step === i;
      out.cwTypes = [["Own entity", "A subsidiary, branch or regional team you control"], ["Partner", "A seller, agent or partner on your platform"]].map(([k, d]) => ({ label: k, desc: d, style: "display: flex; flex-direction: column; gap: 4px; align-items: flex-start; width: 100%; padding: 13px 14px; border-radius: 10px; text-align: left; cursor: pointer; color: var(--ink); border: 1px solid " + (W.type === k ? INDIGO : "var(--border-strong)") + "; background: " + (W.type === k ? TINT : "var(--panel)"), onClick: () => ws({ type: k, method: k === "Partner" && W.method === "Fill in on their behalf" ? "Invite by email" : W.method }) }));
      out.cwMethods = ["Invite by email", "Hosted onboarding link", "Fill in on their behalf"].map(m => { const dis = m === "Fill in on their behalf" && W.type !== "Own entity"; return { label: m + (dis ? " · own entities only" : ""), style: chipSt(W.method === m) + (dis ? "; opacity: 0.45; cursor: not-allowed" : ""), onClick: () => { if (!dis) ws({ method: m }); } }; });
      out.cwLinkShow = W.method !== "Fill in on their behalf";
      out.cwCaps = ["Collect", "Pay out"].map(c => ({ label: c, style: chipSt(W.caps.indexOf(c) >= 0), onClick: () => ws({ caps: W.caps.indexOf(c) >= 0 ? W.caps.filter(x => x !== c) : W.caps.concat([c]) }) }));
      out.cwCurs = [["KES", "ke", "Live"], ["UGX", "ug", "Pilot"], ["TZS", "tz", "Pilot"], ["NGN", "ng", "Pilot"], ["USD", "us", "Roadmap"]].map(([c, cc, tag]) => ({ label: c + " · " + tag, flag: flagSt(cc), style: chipSt(W.curs.indexOf(c) >= 0), onClick: () => ws({ curs: W.curs.indexOf(c) >= 0 ? W.curs.filter(x => x !== c) : W.curs.concat([c]) }) }));
      out.cwDests = ["Bank account", "Mobile money", "Stablecoin wallet"].map(d => ({ label: d, style: chipSt(W.dest === d), onClick: () => ws({ dest: d }) }));
      out.cwPayers = ["Payer", "Platform", "Connected account"].map(d => ({ label: d, style: chipSt(W.payer === d), onClick: () => ws({ payer: d }) }));
      const g = 100000, pp = Number(W.pct) || 0, fx = Number(W.fixed) || 0;
      let pf = g * pp / 100 + fx; if (Number(W.min)) pf = Math.max(pf, Number(W.min)); if (Number(W.max)) pf = Math.min(pf, Number(W.max));
      const ep = g * 0.01 + 30;
      out.cwSplit = [kv("Sample payment", K(W.payer === "Payer" ? g + pf : g), true, true), kv("Platform fee to you", K(pf), true), kv("ElementPay fee (illustrative)", "− " + K(ep), true), kv("Net to connected account", K(W.payer === "Connected account" ? g - pf - ep : W.payer === "Platform" ? g - ep : g - ep), true, true)];
      out.cwReview = [kv("Type", W.type), kv("Legal name", W.name || "Not set"), kv("Country", W.country), kv("Registration number", W.reg || "Not set", true), kv("Contact", (W.contact || "Not set") + (W.email ? " · " + W.email : "")), kv("Onboarding", W.method), kv("Capabilities", W.caps.join(", ") || "None"), kv("Currencies", W.curs.join(", ")), kv("Payout destination", W.dest), kv("Platform fee", W.pct + "% + " + K(Number(W.fixed) || 0) + " · paid by " + W.payer)];
      const ok = W.step === 2 ? !!(W.name && W.email) : W.step === 4 ? W.caps.length > 0 && W.curs.length > 0 : true;
      out.cwErr = W.step === 2 && !ok ? "Add the legal name and a contact email" : W.step === 4 && !ok ? "Pick at least one capability and currency" : ""; out.cwErrShow = !!out.cwErr;
      out.cwBackShow = W.step > 1; out.cwBack = () => ws({ step: W.step - 1 });
      out.cwNextLabel = W.step === 7 ? "Create connected account" : "Continue"; out.cwNextStyle = btn1(!ok) + "; flex: 1 1 200px";
      out.cwNext = () => { if (!ok) return; if (W.step < 7) { ws({ step: W.step + 1 }); return; } const id = "acct_" + (210 + (s.cnNew || []).length); const ccMap = { Kenya: "ke", Uganda: "ug", Tanzania: "tz", Nigeria: "ng", Rwanda: "rw" }; set({ cnWiz: null, cnNew: (s.cnNew || []).concat([{ id, name: W.name, type: W.type, cc: ccMap[W.country] || "ke", country: W.country, st: W.method === "Fill in on their behalf" ? "In review" : "Invited", caps: W.caps.join(", "), curs: W.curs.join(", "), created: "Nov 2026" }]), cnFee: Object.assign({}, s.cnFee, { [id]: W.pct }) }); toast(W.name + " created. " + (W.method === "Invite by email" ? "Invite sent to " + W.email + "." : W.method === "Hosted onboarding link" ? "Onboarding link copied." : "Submitted for review.")); };
    }
    const A = accs.find(a => a.id === s.cnSel);
    if (s.cnSel && !A && V === "connect") out.isGCD = false, out.isGC = true;
    if (A) {
      const dTB = TB("cnTab", [["overview", "Overview"], ["payments", "Payments"], ["balances", "Balances"], ["payouts", "Payouts"], ["onboarding", "Onboarding"], ["settings", "Settings"]], "overview");
      out.cdTabs = dTB.tabs; ["overview", "payments", "balances", "payouts", "onboarding", "settings"].forEach(t => { out["cd_" + t] = dTB.cur === t; });
      out.cd = { name: A.name, flag: flagSt(A.cc), type: A.type, st: A.st, stStyle: pl(CS[A.st]), caps: A.caps, curs: A.curs, country: A.country };
      out.cdBack = () => set({ cnSel: null });
      out.cdViewAs = !!s.cnViewAs; out.cdViewAsToggle = () => set({ cnViewAs: !s.cnViewAs });
      const ap2 = pays.filter(p => p.a.id === A.id);
      const vs = ap2.filter(p => p.st === "Settled");
      const outs = CNOUT.map((x, i) => ({ i, ai: x[0], date: x[1], amt: x[2] * mult, st: retried[i] ? "Paid" : x[3] })).filter(x => CN[x.ai].id === A.id);
      const netIn = vs.reduce((t, p) => t + p.net, 0), paidOut = outs.filter(x => x.st === "Paid").reduce((t, x) => t + x.amt, 0);
      out.cdKpis = [["Volume 30 days", K(vs.reduce((t, p) => t + p.g, 0))], ["Platform fees", K(vs.reduce((t, p) => t + p.plat, 0))], ["Net to account", K(netIn)], ["Platform fee", A.pct + "%"]].map(([label, value]) => ({ label, value, note: "" }));
      out.cdRecent = ap2.slice(0, 4).map(p => ({ text: p.id + " · " + K(p.g), note: p.date + " · " + p.st }));
      out.cdRecentHas = out.cdRecent.length > 0; out.cdRecentEmpty = !out.cdRecentHas;
      out.cdPayT = T("cdPay", [["id", "Payment"], ["date", "Date"], ["g", "Gross", "right"], ["fx", "FX", "right"], ["plat", "Platform fee", "right"], ["epf", "ElementPay fee", "right"], ["net", "Net to account", "right"], ["st", "Status"]], ap2.map(p => ({ status: p.st, search: p.id, v: { id: p.id, date: p.day, g: p.g, fx: p.fx, plat: p.plat, epf: p.epf, net: p.net, st: p.st }, c: { id: { t: p.id, m: 1 }, date: { t: p.date, mu: 1 }, g: { t: K(p.g), m: 1 }, fx: { t: p.fx ? "− " + K(p.fx) : "None", m: 1, mu: 1 }, plat: { t: "− " + K(p.plat), m: 1 }, epf: { t: "− " + K(p.epf), m: 1 }, net: { t: K(p.net), m: 1, b: 1 }, st: { t: p.st, p: pl(p.st === "Settled" ? "ok" : p.st === "Failed" ? "bad" : "neu") } } })), { chips: ["Settled", "Failed", "Refunded"], noun: "payments", file: "routed-payments", emptyTitle: "No routed payments", emptyNote: "Payments routed to this account by link, reference or customer appear here with the split." });
      const bl = []; let run = 0; vs.slice().reverse().forEach(p => { run += p.net; bl.push({ d: p.date, t: "Routed " + p.id, a: p.net, after: run }); }); outs.filter(x => x.st === "Paid").forEach(x => { run -= x.amt; bl.push({ d: x.date, t: "Payout", a: -x.amt, after: run }); });
      out.cdBal = [{ cur: "KES", avail: K(Math.max(0, netIn - paidOut)), note: "Available" }].concat(A.curs.indexOf("USD") >= 0 ? [{ cur: "USD", avail: xfmt(0, "USD"), note: "Roadmap" }] : []);
      out.cdLed = bl.slice(-8).reverse().map(x => ({ d: x.d, t: x.t, a: (x.a >= 0 ? "+ " : "− ") + K(Math.abs(x.a)), after: K(x.after) }));
      out.cdLedHas = out.cdLed.length > 0; out.cdLedEmpty = !out.cdLedHas;
      const pausedA = !!(s.cnPaused || {})[A.id];
      out.cdSched = pausedA ? "Paused by you" : A.st === "Restricted" ? "Held while restricted" : paused ? "Paused on your account" : "Daily at 16:00 EAT (placeholder, editable)";
      out.cdOuts = outs.map(x => ({ date: x.date, amt: K(x.amt), st: x.st, stStyle: pl(x.st === "Paid" ? "ok" : "bad"), canRetry: x.st === "Failed", retryStyle: btn2(paused) + "; padding: 5px 10px; font-size: 12px", retry: () => { if (paused) { toast("Payouts paused"); return; } set({ cnRetried: Object.assign({}, retried, { [x.i]: true }) }); toast("Payout retried · " + K(x.amt)); } }));
      out.cdOutsHas = out.cdOuts.length > 0; out.cdOutsEmpty = !out.cdOutsHas;
      const docSt = (s.cnDocs || {})[A.id] || {};
      const base = A.st === "Active" || A.st === "Restricted" ? "Accepted" : A.st === "In review" ? "In review" : A.st === "Information needed" ? "Uploaded" : "Missing";
      out.cdDocs = [["Certificate of incorporation"], ["Director ID"], ["Proof of address"], ["Bank or wallet letter"], ["Tax PIN"]].map(([n], i) => { let st = docSt[n] || (A.st === "Information needed" && i === 1 ? "Rejected" : base); return { name: n, st, stStyle: pl(st === "Accepted" ? "ok" : st === "Rejected" ? "bad" : st === "Missing" ? "neu" : st === "In review" ? "warn" : "ind"), reason: st === "Rejected" ? "Image unreadable. Upload a clearer photo of both sides." : "", hasReason: st === "Rejected", canUp: st === "Missing" || st === "Rejected", up: () => { set({ cnDocs: Object.assign({}, s.cnDocs, { [A.id]: Object.assign({}, docSt, { [n]: "Uploaded" }) }) }); toast(n + " uploaded"); } }; });
      out.cdFee = fees[A.id] != null ? String(fees[A.id]) : String(defPct);
      out.setCdFee = e => set({ cnFee: Object.assign({}, s.cnFee, { [A.id]: e.target.value }) });
      out.cdFeePreview = "On " + K(100000) + ": platform fee " + K(100000 * (Number(out.cdFee) || 0) / 100) + ", net to account " + K(100000 - 100000 * (Number(out.cdFee) || 0) / 100 - 1030) + ".";
      out.cdPauseLabel = pausedA ? "Resume payouts" : "Pause payouts";
      out.cdPause = () => { set({ cnPaused: Object.assign({}, s.cnPaused, { [A.id]: !pausedA }) }); toast(pausedA ? "Payouts resumed" : "Payouts paused for " + A.name); };
      out.cdRestrictLabel = A.st === "Restricted" ? "Lift restriction" : "Restrict account";
      out.cdRestrict = () => A.st === "Restricted" ? (set({ cnSt: Object.assign({}, s.cnSt, { [A.id]: "Active" }) }), toast("Restriction lifted")) : confirm("Restrict " + A.name, "Collections stop and payouts are held until you lift the restriction.", "Restrict account", () => { set({ cnSt: Object.assign({}, s.cnSt, { [A.id]: "Restricted" }) }); toast(A.name + " restricted"); });
      out.cdRemove = () => confirm("Remove " + A.name, "The account disconnects from your platform. Its payment history stays in your reports.", "Remove account", () => { set({ cnRm: (s.cnRm || []).concat([A.id]), cnSel: null }); toast(A.name + " removed"); });
    }
    out.cnDefPct = s.cnDefPct || "2"; out.setCnDefPct = e => set({ cnDefPct: e.target.value });
    const ov = s.cnOv || {};
    out.cnOvRows = [["KES → KES", "2"], ["KES → UGX", "2.5"], ["KES → TZS", "2.5"], ["USDC → KES", "1.5"]].map(([c, d]) => ({ c, val: ov[c] != null ? ov[c] : d, tag: c === "USDC → KES" || c === "KES → KES" ? "Live" : "Pilot", tagStyle: c === "USDC → KES" || c === "KES → KES" ? pl("ok") : pl("neu"), set: e => set({ cnOv: Object.assign({}, ov, { [c]: e.target.value }) }) }));
    out.cnCalcAmt = s.cnCalcAmt || "100000"; out.setCnCalcAmt = e => set({ cnCalcAmt: e.target.value });
    out.cnCalcCor = s.cnCalcCor || "KES → KES"; out.setCnCalcCor = e => set({ cnCalcCor: e.target.value });
    { const g = Number(String(out.cnCalcAmt).replace(/[^0-9.]/g, "")) || 0; const row = out.cnOvRows.find(x => x.c === out.cnCalcCor); const pp = Number(row ? row.val : defPct) || 0; const fx = out.cnCalcCor === "KES → KES" ? 0 : g * 0.006; const pf = g * pp / 100; const ep = g * 0.01 + 30; out.cnCalc = [kv("Gross", K(g), true, true), kv("FX spread", fx ? "− " + K(fx) : "None", true), kv("Platform fee · " + pp + "%", "− " + K(pf), true), kv("ElementPay fee (illustrative)", "− " + K(ep), true), kv("Net to connected account", K(g - fx - pf - ep), true, true)]; }
    out.cnRules = [["Payment link", "Links created for a connected account route to it"], ["Reference prefix", "References starting KIB- route to Kibera Agent Network"], ["Customer", "Customers assigned to a branch route to that branch"]].map(([a, b]) => ({ k: a, v: b }));
    out.cnDevOpen = !!s.cnDevOpen; out.cnDevToggle = () => set({ cnDevOpen: !s.cnDevOpen });
    out.cnSnips = [["Create connected account", "POST /v1/connected_accounts\n{ \"type\": \"partner\", \"country\": \"KE\", \"email\": \"ops@kibera.co\" }"], ["Create routed payment", "POST /v1/payments\n{ \"amount\": 100000, \"currency\": \"KES\",\n  \"route_to\": \"acct_205\", \"platform_fee_pct\": 2 }"], ["Get balances", "GET /v1/connected_accounts/acct_205/balances"]].map(([t, c]) => ({ title: t, code: c }));

    /* ============ BILLING ============ */
    out.isGB = V === "billing" && !s.bsSel; out.isGBD = V === "billing" && !!s.bsSel;
    const plans = E ? [] : BPL.concat(s.bpNew || []).map(p => Object.assign({}, p, { arch: (s.bpArch || []).indexOf(p.id) >= 0 }));
    const pById = id => plans.find(p => p.id === id) || BPL[0];
    const mrrOf = p => (p.iv === "Monthly" ? p.price : p.iv === "Quarterly" ? p.price / 3 : p.iv === "Weekly" ? p.price * 4.33 : p.price / 12) * mult;
    const subs = E ? [] : BSUB.concat(s.bsNew || []).map(x => Object.assign({}, x, { st: (s.bsOv || {})[x.id] || x.st, pl: (s.bsPlan || {})[x.id] || x.pl, cancelEnd: !!(s.bsEnd || {})[x.id] }));
    const bcur = s.bCur || "All";
    const bconv = (v, c) => bcur === "All" ? v * GKE[c] : (c === bcur ? v : 0);
    const bf = v => bcur === "All" ? K(v) : xfmt(v, bcur);
    const counted = x => x.st === "Active" || x.st === "Past due";
    const mrrNow = subs.filter(counted).reduce((t, x) => { const p = pById(x.pl); return t + bconv(mrrOf(p), p.cur); }, 0);
    const mrrMonth = k => subs.filter(x => x.start <= k && (x.st === "Active" || x.st === "Past due" || ((x.st === "Canceled" || x.st === "Unpaid") && k < 5) || (x.st === "Paused" && k < 4))).reduce((t, x) => { const p = pById(x.pl); return t + bconv(mrrOf(p), p.cur); }, 0);
    const mm = GMON.map((m, k) => mrrMonth(k));
    const newM = GMON.map((m, k) => subs.filter(x => x.start === k && x.st !== "Trialing").reduce((t, x) => { const p = pById(x.pl); return t + bconv(mrrOf(p), p.cur); }, 0));
    const failedAtt = subs.filter(x => x.st === "Past due").length * 2 + subs.filter(x => x.st === "Unpaid").length * 3;
    const scount = st => subs.filter(x => x.st === st).length;
    const needs = scount("Past due") + scount("Unpaid") + scount("Trialing");
    out.bCurs = ["All", "KES", "USD", "NGN"].map(c => ({ label: c === "All" ? "All, " + HOME.cur + " equivalent" : c, style: chipSt(bcur === c), onClick: () => set({ bCur: c }) }));
    out.bKpis = [["Active subscriptions", String(scount("Active")), scount("Past due") + " past due"], ["Trialing", String(scount("Trialing")), "Converts at trial end"], ["Needs attention", String(needs), "Failed, unpaid or trial ending"], ["Estimated MRR", bf(mrrNow), "Active and past due"], ["Failed collections · 30 days", String(failedAtt), "Payment attempts"], ["Churn · 30 days", subs.length ? (scount("Canceled") / Math.max(1, subs.length) * 100).toFixed(1) + "%" : "0%", scount("Canceled") + " canceled"]].map(([label, value, note]) => ({ label, value, note }));
    out.bMrr = BARS(mm, GMON, "var(--indigo-soft)", bf); out.bMrrTotal = bf(mm[5]); out.bMrrHas = mm.some(v => v > 0); out.bMrrEmpty = !out.bMrrHas;
    out.bMrrLegend = GMON.map((m, k) => ({ m, n: newM[k] ? "+" + bf(newM[k]).replace("KES ", "") : "0" }));
    const sts = ["Active", "Trialing", "Past due", "Unpaid", "Paused", "Canceled"];
    const SB = { Active: "ok", Trialing: "ind", "Past due": "warn", Unpaid: "bad", Paused: "neu", Canceled: "neu" };
    out.bStatus = sts.map(st => ({ label: st, n: String(scount(st)), pill: pl(SB[st]), bar: "display: block; height: 100%; border-radius: 999px; background: " + PP[SB[st]][1] + "; width: " + (subs.length ? scount(st) / subs.length * 100 : 0) + "%" }));
    const openSub = id => () => set({ bsSel: id, bsChg: null });
    const bAtt = [];
    subs.filter(x => x.st === "Past due").forEach(x => bAtt.push(["Failed charge", x.cust + " · " + pById(x.pl).name, "Retry", () => { set({ bsOv: Object.assign({}, s.bsOv, { [x.id]: "Active" }) }); toast("Retry succeeded for " + x.cust); }]));
    subs.filter(x => x.st === "Unpaid").forEach(x => bAtt.push(["Unpaid after 3 attempts", x.cust, "Send reminder", () => toast("Reminder sent to " + x.cust)]));
    subs.filter(x => x.st === "Trialing").slice(0, 2).forEach(x => bAtt.push(["Trial ending Nov 12", x.cust, "Contact payer", () => toast("Email draft opened for " + x.cust)]));
    if (subs.length) { bAtt.push(["Payer approval pending", subs[0].cust + " · mobile money prompt sent Nov 7", "Send reminder", () => toast("Prompt resent to " + subs[0].cust)]); bAtt.push(["Card expiring", subs[1].cust + " · card ends 11/26", "Contact payer", () => toast("Update link sent to " + subs[1].cust)]); bAtt.push(["Rate change", "Export desk is priced in USD and charged in KES. Rate moved 0.8% this month", "Review", () => set({ bTab: "plans" })]); }
    out.bAtt = bAtt.map(([k, t, c, act]) => ({ kind: k, text: t, cta: c, onClick: act }));
    out.bAttHas = bAtt.length > 0; out.bAttEmpty = !out.bAttHas;
    const RT = { "Mobile money prompt": "Pilot", "Card on file": "Roadmap", "Hosted link": "Pilot", "Bank direct debit": "Roadmap" };
    out.bUpT = T("bUp", [["day", "Date"], ["cust", "Customer"], ["plan", "Plan"], ["amt", "Amount", "right"], ["rail", "Method"]], subs.filter(x => x.st === "Active" && x.nextDay <= 22).map(x => { const p = pById(x.pl); return { status: x.st, search: x.cust, v: { day: x.nextDay, cust: x.cust, plan: p.name, amt: p.price * GKE[p.cur], rail: x.rail }, onClick: openSub(x.id), c: { day: { t: "Nov " + x.nextDay, mu: 1 }, cust: { t: x.cust, b: 1 }, plan: { t: p.name, mu: 1 }, amt: { t: xfmt(p.price * mult, p.cur), m: 1 }, rail: { t: x.rail + " · " + RT[x.rail], mu: 1 } } }; }), { noun: "charges", file: "upcoming-charges", emptyTitle: "No charges in the next 14 days", emptyNote: "Charges for active subscriptions show here two weeks ahead." });
    const bTB = TB("bTab", [["overview", "Overview"], ["plans", "Plans"], ["subs", "Subscriptions"], ["invoices", "Invoices"], ["settings", "Settings"]], "overview");
    out.bTabs = bTB.tabs; ["overview", "plans", "subs", "invoices", "settings"].forEach(t => { out["bT_" + t] = bTB.cur === t; });
    out.bPlanT = T("bPlan", [["name", "Plan"], ["price", "Price", "right"], ["iv", "Interval"], ["trial", "Trial"], ["st", "Status"], ["subs", "Subscribers", "right"], ["mrr", "MRR", "right"]], plans.map(p => { const n = subs.filter(x => x.pl === p.id && counted(x)).length; return { status: p.arch ? "Archived" : "Active", search: p.name, v: { name: p.name, price: p.price * GKE[p.cur], iv: p.iv, trial: p.trial, st: p.arch ? 1 : 0, subs: n, mrr: n * mrrOf(p) * GKE[p.cur] }, onClick: () => set({ bpSel: p.id }), c: { name: { t: p.name, b: 1 }, price: { t: xfmt(p.price * mult, p.cur), m: 1 }, iv: { t: p.iv, mu: 1 }, trial: { t: p.trial ? p.trial + " days" : "None", mu: 1 }, st: { t: p.arch ? "Archived" : "Active", p: pl(p.arch ? "neu" : "ok") }, subs: { t: n, m: 1 }, mrr: { t: xfmt(n * mrrOf(p), p.cur), m: 1 } } }; }), { chips: ["Active", "Archived"], noun: "plans", file: "plans", emptyTitle: "No plans yet", emptyNote: "Create a plan with a price, interval and trial. Subscriptions use plans." });
    out.bSubT = T("bSub", [["cust", "Customer"], ["plan", "Plan"], ["amt", "Amount", "right"], ["iv", "Interval"], ["st", "Status"], ["next", "Next charge"], ["rail", "Payment method"], ["mrr", "MRR", "right"]], subs.map(x => { const p = pById(x.pl); return { status: x.st, search: x.cust + " " + p.name, v: { cust: x.cust, plan: p.name, amt: p.price * GKE[p.cur], iv: p.iv, st: x.st, next: counted(x) || x.st === "Trialing" ? x.nextDay : 99, rail: x.rail, mrr: counted(x) ? mrrOf(p) * GKE[p.cur] : 0 }, onClick: openSub(x.id), c: { cust: { t: x.cust, b: 1 }, plan: { t: p.name, mu: 1 }, amt: { t: xfmt(p.price * mult, p.cur), m: 1 }, iv: { t: p.iv, mu: 1 }, st: { t: x.st + (x.cancelEnd ? " · ends" : ""), p: pl(SB[x.st]) }, next: { t: x.st === "Past due" || x.st === "Unpaid" ? "Retry pending" : counted(x) || x.st === "Trialing" ? "Nov " + x.nextDay : "None", mu: 1 }, rail: { t: x.rail + " · " + RT[x.rail], mu: 1 }, mrr: { t: counted(x) ? xfmt(mrrOf(p), p.cur) : "None", m: 1 } } }; }), { chips: sts, noun: "subscriptions", file: "subscriptions", emptyTitle: "No subscriptions", emptyNote: "Create a subscription for a customer on a plan. They approve the payment method once." });
    const INV = []; let ic = 0;
    subs.forEach(x => { const p = pById(x.pl); for (let k = x.start; k <= 5; k++) { if ((x.st === "Canceled" || x.st === "Unpaid") && k === 5) { INV.push({ x, p, k, st: x.st === "Canceled" ? "Void" : "Past due", att: x.st === "Unpaid" ? 3 : 0 }); continue; } if (x.st === "Trialing") break; if (x.st === "Paused" && k >= 4) break; INV.push({ x, p, k, st: k < 5 ? "Paid" : x.st === "Past due" ? "Past due" : "Open", att: k < 5 ? 1 : x.st === "Past due" ? 2 : 0 }); } });
    if ((s.bsNew || []).length) INV.push({ x: subs[subs.length - 1], p: pById(subs[subs.length - 1].pl), k: 5, st: "Draft", att: 0 });
    const inv = INV.slice(-120).reverse().map(o => Object.assign(o, { id: "inv_" + (9000 + (++ic)) }));
    out.bInvT = T("bInv", [["id", "Invoice"], ["cust", "Customer"], ["amt", "Amount", "right"], ["cur", "Currency"], ["st", "Status"], ["due", "Due date"], ["att", "Attempts", "right"]], inv.map(o => ({ status: o.st, search: o.id + " " + o.x.cust, v: { id: o.id, cust: o.x.cust, amt: o.p.price * GKE[o.p.cur], cur: o.p.cur, st: o.st, due: o.k, att: o.att }, onClick: () => set({ biSel: o.id }), c: { id: { t: o.id, m: 1 }, cust: { t: o.x.cust, b: 1 }, amt: { t: xfmt(o.p.price * mult, o.p.cur), m: 1 }, cur: { t: o.p.cur, m: 1, mu: 1 }, st: { t: o.st, p: pl(o.st === "Paid" ? "ok" : o.st === "Past due" ? "bad" : o.st === "Open" ? "ind" : "neu") }, due: { t: GMON[o.k] + " " + (o.k === 5 && (o.st === "Past due") ? Math.min(6, Math.max(1, o.x.nextDay - 14)) : o.x.nextDay), mu: 1 }, att: { t: o.att, m: 1 } } })), { chips: ["Draft", "Open", "Paid", "Past due", "Void"], noun: "invoices", file: "subscription-invoices", emptyTitle: "No invoices", emptyNote: "Each billing cycle creates an invoice with a pay-by-link block." });
    const fq = subs.filter(x => x.st === "Past due" || x.st === "Unpaid"); const fsel = s.bFsel || [];
    out.bFail = fq.map(x => ({ cust: x.cust, plan: pById(x.pl).name, why: x.st === "Unpaid" ? "3 failed attempts · insufficient funds" : "Attempt 2 failed · payer did not approve the prompt", st: x.st, stStyle: pl(SB[x.st]), on: fsel.indexOf(x.id) >= 0, toggle: () => set({ bFsel: fsel.indexOf(x.id) >= 0 ? fsel.filter(y => y !== x.id) : fsel.concat([x.id]) }) }));
    out.bFailHas = fq.length > 0; out.bFailEmpty = !out.bFailHas; out.bFailSel = fsel.length + " selected";
    out.bBulkRetry = () => { if (!fsel.length) { toast("Select at least one"); return; } const o = Object.assign({}, s.bsOv); fsel.forEach(id => { o[id] = "Active"; }); set({ bsOv: o, bFsel: [] }); toast(fsel.length + " retried."); };
    out.bBulkRemind = () => { if (!fsel.length) { toast("Select at least one"); return; } set({ bFsel: [] }); toast("Reminders sent to " + fsel.length + " payers"); };
    const I = inv.find(o => o.id === s.biSel);
    out.biOpen = !!I; out.biClose = () => set({ biSel: null });
    if (I) { const fxLine = I.p.cur !== "KES"; out.bi = { id: I.id, cust: I.x.cust, st: I.st, stStyle: pl(I.st === "Paid" ? "ok" : I.st === "Past due" ? "bad" : "ind") }; out.biLines = [kv(I.p.name + " · " + I.p.iv, xfmt(I.p.price * mult, I.p.cur), true)].concat(fxLine ? [kv("Charged in KES at " + xrate(GKE[I.p.cur]) + " per " + I.p.cur, K(I.p.price * mult * GKE[I.p.cur]), true)] : [], [kv("Total", xfmt(I.p.price * mult, I.p.cur), true, true)]); out.biAtt = Array.from({ length: I.att }, (_, i) => ({ text: "Attempt " + (i + 1) + " · " + GMON[I.k] + " " + (I.k === 5 ? Math.min(7, 1 + i * 3) : Math.min(28, I.x.nextDay + i * 3)), res: I.st === "Paid" ? "Paid" : "Failed · payer did not approve", style: "font-size: 12px; font-weight: 600; color: " + (I.st === "Paid" ? "var(--ok-text)" : "var(--bad-text)") })); out.biAttHas = I.att > 0; out.biLink = "pay.elementpay.net/i/" + I.id; out.biCopy = () => toast("Pay link copied"); }
    const S = subs.find(x => x.id === s.bsSel);
    if (s.bsSel && !S && V === "billing") out.isGBD = false, out.isGB = true;
    if (S) {
      const p = pById(S.pl);
      out.bd = { cust: S.cust, plan: p.name, amt: xfmt(p.price * mult, p.cur) + " / " + p.iv.toLowerCase(), st: S.st + (S.cancelEnd ? " · cancels at period end" : ""), stStyle: pl(SB[S.st]), next: S.st === "Past due" || S.st === "Unpaid" ? "Retry pending" : counted(S) || S.st === "Trialing" ? "Nov " + S.nextDay : "None", rail: S.rail + " · " + RT[S.rail] };
      out.bdBack = () => set({ bsSel: null });
      const tl = [["Created", GMON[S.start] + " 2026"]]; if (p.trial) tl.push(["Trial started", p.trial + " days"]); if (S.st !== "Trialing") tl.push(["First charge", GMON[Math.min(5, S.start + (p.trial ? 1 : 0))] + " · paid"]); if (S.st === "Past due" || S.st === "Unpaid") { tl.push(["Charge failed", "Nov " + Math.max(1, Math.min(6, S.nextDay - 14)) + " · payer did not approve"]); tl.push(["Retry scheduled", "In 3 days (placeholder schedule)"]); } if (S.st === "Paused") tl.push(["Paused", "Oct 2026"]); if (S.st === "Canceled") tl.push(["Canceled", "Oct 2026"]);
      out.bdTimeline = tl.map(([l, n]) => ({ label: l, note: n }));
      out.bdInv = inv.filter(o => o.x.id === S.id).slice(0, 6).map(o => ({ id: o.id, when: GMON[o.k], amt: xfmt(o.p.price * mult, o.p.cur), st: o.st, stStyle: pl(o.st === "Paid" ? "ok" : o.st === "Past due" ? "bad" : "ind"), open: () => set({ biSel: o.id }) }));
      out.bdInvHas = out.bdInv.length > 0; out.bdInvEmpty = !out.bdInvHas;
      out.bdFailed = S.st === "Past due" || S.st === "Unpaid";
      out.bdReminders = "Reminders sent Nov " + Math.min(7, Math.max(1, Math.min(6, S.nextDay - 14)) + 1) + " and Nov " + Math.min(8, Math.max(1, Math.min(6, S.nextDay - 14)) + 2) + ". Retry schedule: day 3, day 5, day 7 (placeholder).";
      out.bdRetry = () => { set({ bsOv: Object.assign({}, s.bsOv, { [S.id]: "Active" }) }); toast("Retry succeeded. " + S.cust + " is active."); };
      out.bdPauseLabel = S.st === "Paused" ? "Resume" : "Pause"; out.bdPauseShow = S.st !== "Canceled";
      out.bdPause = () => { set({ bsOv: Object.assign({}, s.bsOv, { [S.id]: S.st === "Paused" ? "Active" : "Paused" }) }); toast(S.st === "Paused" ? "Subscription resumed" : "Subscription paused"); };
      out.bdEnd = () => { set({ bsEnd: Object.assign({}, s.bsEnd, { [S.id]: true }) }); toast("Cancels at the end of the current period"); };
      out.bdNow = () => confirm("Cancel now", S.cust + " loses access today.", "Cancel subscription", () => { set({ bsOv: Object.assign({}, s.bsOv, { [S.id]: "Canceled" }) }); toast("Subscription canceled"); });
      out.bdChg = () => set({ bsChg: { plan: S.pl } }); out.bdChgOpen = !!s.bsChg; out.bdChgClose = () => set({ bsChg: null });
      if (s.bsChg) { const np = pById(s.bsChg.plan); const daysLeft = Math.max(1, S.nextDay - 8); const cyc = 30; const credit = p.price * (daysLeft / cyc) * GKE[p.cur]; const charge = np.price * (daysLeft / cyc) * GKE[np.cur]; out.bdChgPlans = plans.filter(x => !x.arch).map(x => ({ label: x.name + " · " + xfmt(x.price, x.cur), style: chipSt(s.bsChg.plan === x.id), onClick: () => set({ bsChg: { plan: x.id } }) })); out.bdPror = [kv("Days left in cycle", daysLeft + " of " + cyc), kv("Credit for unused " + p.name, "− " + K(credit), true), kv("Charge for " + np.name, K(charge), true), kv("Due today", K(Math.max(0, charge - credit)), true, true), kv("Next full charge", "Nov " + S.nextDay + " · " + xfmt(np.price, np.cur), true)]; out.bdChgGo = () => { set({ bsPlan: Object.assign({}, s.bsPlan, { [S.id]: np.id }), bsChg: null }); toast("Plan changed to " + np.name); }; }
    }
    const bp = plans.find(x => x.id === s.bpSel);
    out.bpOpen = !!bp; out.bpClose = () => set({ bpSel: null });
    if (bp) { out.bpD = { name: bp.name, price: xfmt(bp.price * mult, bp.cur) + " / " + bp.iv.toLowerCase(), arch: bp.arch }; out.bpSubs = subs.filter(x => x.pl === bp.id).slice(0, 8).map(x => ({ cust: x.cust, st: x.st, stStyle: pl(SB[x.st]) })); out.bpHist = [kv("Nov 2026", xfmt(bp.price, bp.cur), true), kv("Mar 2026", xfmt(Math.round(bp.price * 0.9), bp.cur), true)]; out.bpArchLabel = bp.arch ? "Restore" : "Archive"; out.bpArch = () => { set({ bpArch: bp.arch ? (s.bpArch || []).filter(x => x !== bp.id) : (s.bpArch || []).concat([bp.id]), bpSel: null }); toast(bp.name + (bp.arch ? " restored" : " archived. Existing subscribers keep it.")); }; }
    out.bGateStyle = btn1(!canAct); out.bGateTitle = gateT;
    const PF = s.bpForm;
    out.bpfOpen = !!PF;
    out.bpCreate = () => { if (!canAct) { toast("Verification required"); return; } set({ bpForm: { name: "", desc: "", iv: "Monthly", mode: "Fixed in one currency", cur: "KES", price: "", trial: "0", setup: "0", tax: "" }, bTab: "plans" }); };
    out.bpfClose = () => set({ bpForm: null });
    if (PF) { const fs = o => set({ bpForm: Object.assign({}, PF, o) }); out.bpf = PF; out.bpfSet = e => fs({ [e.target.dataset.k]: e.target.value }); out.bpfIvs = ["Weekly", "Monthly", "Quarterly", "Yearly"].map(x => ({ label: x, style: chipSt(PF.iv === x), onClick: () => fs({ iv: x }) })); out.bpfModes = ["Fixed in one currency", "Fixed per currency", "Priced in KES, converted at charge"].map(x => ({ label: x, style: chipSt(PF.mode === x), onClick: () => fs({ mode: x }) })); const pr = Number(String(PF.price).replace(/[^0-9.]/g, "")) || 0; out.bpfPrev = { name: PF.name || "Plan name", price: pr ? xfmt(pr, PF.cur) + " / " + PF.iv.toLowerCase() : "Set a price", trial: Number(PF.trial) ? PF.trial + "-day free trial" : "No trial", setup: Number(PF.setup) ? "Setup fee " + xfmt(Number(PF.setup), PF.cur) : "" }; const ok = !!(PF.name && pr); out.bpfStyle = btn1(!ok); out.bpfSave = () => { if (!ok) { toast("Add a name and a price"); return; } set({ bpNew: (s.bpNew || []).concat([{ id: "pl_n" + (s.bpNew || []).length, name: PF.name, cur: PF.cur, price: pr, iv: PF.iv, trial: Number(PF.trial) || 0 }]), bpForm: null }); toast(PF.name + " created"); }; }
    const SF = s.bsForm;
    out.bsfOpen = !!SF;
    out.bsCreate = () => { if (!canAct) { toast("Verification required"); return; } set({ bsForm: { step: 1, cust: "", plan: "pl_1", start: "Today", trial: "Plan default", collect: "Send a hosted link" }, bTab: "subs" }); };
    out.bsfClose = () => set({ bsForm: null });
    if (SF) { const fs = o => set({ bsForm: Object.assign({}, SF, o) }); out.bsf = SF; out.bsfSet = e => fs({ [e.target.dataset.k]: e.target.value }); const nm = ["Customer", "Plan", "Start and trial", "Payment method", "Review"]; out.bsfLabel = "Step " + SF.step + " of 5 · " + nm[SF.step - 1]; out.bsfSteps = nm.map((n, i) => ({ style: "flex: 1; height: 4px; border-radius: 999px; background: " + (i < SF.step ? "var(--indigo)" : "var(--surface)") })); for (let i = 1; i <= 5; i++) out["bsf" + i] = SF.step === i; out.bsfCusts = BCUST.slice(0, 6).map(c => ({ label: c, style: chipSt(SF.cust === c), onClick: () => fs({ cust: c }) })); out.bsfPlans = plans.filter(x => !x.arch).map(x => ({ label: x.name + " · " + xfmt(x.price, x.cur) + " / " + x.iv.toLowerCase(), style: chipSt(SF.plan === x.id), onClick: () => fs({ plan: x.id }) })); out.bsfStarts = ["Today", "Dec 1, 2026", "Jan 1, 2027"].map(x => ({ label: x, style: chipSt(SF.start === x), onClick: () => fs({ start: x }) })); out.bsfTrials = ["Plan default", "No trial", "14 days", "30 days"].map(x => ({ label: x, style: chipSt(SF.trial === x), onClick: () => fs({ trial: x }) })); out.bsfCollects = [["Send a hosted link", "Pilot"], ["Payer approves on mobile money each cycle", "Pilot"], ["Card on file", "Roadmap"]].map(([x, t]) => ({ label: x + " · " + t, style: chipSt(SF.collect === x), onClick: () => fs({ collect: x }) })); const np = pById(SF.plan); out.bsfReview = [kv("Customer", SF.cust || "Not set"), kv("Plan", np.name), kv("Price", xfmt(np.price, np.cur) + " / " + np.iv.toLowerCase(), true), kv("Start", SF.start), kv("Trial", SF.trial === "Plan default" ? (np.trial ? np.trial + " days" : "None") : SF.trial), kv("Payment method", SF.collect)]; const ok = SF.step === 1 ? !!SF.cust : true; out.bsfBackShow = SF.step > 1; out.bsfBack = () => fs({ step: SF.step - 1 }); out.bsfNextLabel = SF.step === 5 ? "Send to customer" : "Continue"; out.bsfNextStyle = btn1(!ok) + "; flex: 1 1 200px"; out.bsfNext = () => { if (!ok) return; if (SF.step < 5) { fs({ step: SF.step + 1 }); return; } const id = "sub_n" + (s.bsNew || []).length; const tr = SF.trial === "No trial" ? 0 : SF.trial === "Plan default" ? np.trial : 1; set({ bsForm: null, bsNew: (s.bsNew || []).concat([{ id, cust: SF.cust, pl: SF.plan, st: tr ? "Trialing" : "Active", start: 5, rail: SF.collect.indexOf("Card") === 0 ? "Card on file" : SF.collect.indexOf("Payer") === 0 ? "Mobile money prompt" : "Hosted link", nextDay: 22 }]) }); toast("Subscription created. " + SF.cust + " gets a link to approve the payment method."); }; }
    const bs = s.bSet || {};
    out.bSetRows = [["retry", "Retry schedule", "Day 3, day 5, day 7"], ["remind", "Reminder emails", "1 day before charge, on failure"], ["grace", "Grace period", "7 days"], ["cancelN", "Cancel after failed attempts", "4"], ["fx", "FX handling", "Convert at charge time, rate shown on invoice"], ["tax", "Tax lines", "None"], ["brand", "Invoice and portal branding", "Uses Settings > Branding"]].map(([k, l, d]) => ({ label: l, val: bs[k] != null ? bs[k] : d, set: e => set({ bSet: Object.assign({}, bs, { [k]: e.target.value }) }) }));
    out.bSetSave = () => toast("Billing settings saved. Values are placeholders.");
    out.bPortalOpen = !!s.bPortal; out.bPortalAct = () => set({ bPortal: true }); out.bPortalClose = () => set({ bPortal: false });
    out.bRails = [["Mobile money prompt each cycle", "The payer approves a prompt every cycle. No silent pulls.", "Pilot"], ["Hosted pay link", "We email and SMS a link each cycle.", "Pilot"], ["Card on file", "Charged automatically on the cycle date.", "Roadmap"], ["Bank direct debit", "Where a market supports mandates.", "Roadmap"]].map(([n, d, t]) => ({ name: n, desc: d, tag: t, tagStyle: t === "Pilot" ? pl("neu") : pl("neu") }));


    /* ============ CATALOG ============ */
    out.isCat = V === "catalog" && !s.catSel; out.isCatD = V === "catalog" && !!s.catSel;
    const ctag = s.catTag == null ? "Soon" : s.catTag;
    out.catTagShow = !!ctag; out.catTagText = ctag;
    G("catalog", "Cat", ctag);
    const kats = E ? [] : CAT.concat(s.catNew || []).filter(p => (s.catDel || []).indexOf(p.id) < 0).map(p => Object.assign({}, p, { st: (s.catSt || {})[p.id] || p.st, prices: (s.catPr || {})[p.id] || p.prices }));
    const kpay = this.xSales(s).filter(x => x.prod).map(x => Object.assign({}, x, { p: kats.find(c => c.id === x.prod) })).filter(x => x.p);
    const curTag = c => c === "USD" ? "Roadmap" : maturityTag(c);
    const kcur = s.catCur || "All";
    const kconv = (v, c) => kcur === "All" ? v * (GKE[c] || 1) : (c === kcur ? v : 0);
    const kf = v => kcur === "All" ? K(v) : xfmt(v, kcur);
    const rev = p => kpay.filter(x => x.p.id === p.id && x.st === "Paid" && x.day >= 9).reduce((t, x) => t + kconv(x.amt, x.cur), 0);
    const pays30 = p => kpay.filter(x => x.p.id === p.id && x.day >= 9).length;
    const totRev = kats.reduce((t, p) => t + rev(p), 0);
    const top = kats.slice().sort((a, b) => rev(b) - rev(a))[0];
    out.catCurs = ["All", "KES", "USD", "NGN", "TZS"].map(c => ({ label: c === "All" ? "All, " + HOME.cur + " equivalent" : c, style: chipSt(kcur === c), onClick: () => set({ catCur: c }) }));
    out.catKpis = [["Active products", String(kats.filter(p => p.st === "Active").length), kats.length + " in catalog"], ["Payments · 30 days", String(kats.reduce((t, p) => t + pays30(p), 0)), kpay.filter(x => x.st === "Refunded").length + " refunded"], ["Revenue · 30 days", kf(totRev), "Paid, net of refunds"], ["Top product", top && rev(top) ? top.name : "None", top && rev(top) ? kf(rev(top)) : ""]].map(([label, value, note]) => ({ label, value, note }));
    const ftype = s.catType || "Any", fcur = s.catFCur || "Any", fcat = s.catCat || "Any";
    out.catType = ftype; out.setCatType = e => set({ catType: e.target.value }); out.catFCur = fcur; out.setCatFCur = e => set({ catFCur: e.target.value }); out.catCat = fcat; out.setCatCat = e => set({ catCat: e.target.value });
    const canEdit = canAct;
    const SPC = { Active: "ok", Draft: "neu", Archived: "warn" };
    const thumbC = ["#4339ca", "#0f766e", "#b45309", "#be123c", "#475569"];
    const linkOf = p => ["Storefront checkout", "Wholesale link"].filter((x, i) => (p.id.charCodeAt(7) + i) % 2 === 0 || p.st === "Active").slice(0, p.st === "Active" ? 2 : 0);
    out.catT = T("cat", [["name", "Name"], ["pricing", "Pricing"], ["type", "Type"], ["st", "Status"], ["pays", "Payments", "right"], ["rev", "Revenue", "right"], ["created", "Created"], ["act", ""]], kats.filter(p => (ftype === "Any" || p.type === ftype) && (fcur === "Any" || p.prices.some(x => x[0] === fcur)) && (fcat === "Any" || p.cat === fcat)).map(p => ({ status: p.st, search: p.name + " " + p.sku, v: { name: p.name, pricing: p.prices[0][1] * (GKE[p.prices[0][0]] || 1), type: p.type, st: p.st, pays: pays30(p), rev: rev(p), created: p.created }, onClick: () => set({ catSel: p.id, catTab: "overview" }), c: { name: { t: p.name + " · " + p.sku, b: 1 }, pricing: { t: xfmt(p.prices[0][1], p.prices[0][0]) + (p.prices.length > 1 ? " +" + (p.prices.length - 1) + " currenc" + (p.prices.length > 2 ? "ies" : "y") : "") + (p.mode === "Converted" ? " · converted" : ""), m: 1 }, type: { t: p.type, mu: 1 }, st: { t: p.st, p: pl(SPC[p.st]) }, pays: { t: pays30(p), m: 1 }, rev: { t: rev(p) ? kf(rev(p)) : "None", m: 1 }, created: { t: p.created, mu: 1 }, act: p.st === "Active" ? { btn: "Create link", act: () => { if (!canEdit) { toast("Verification required"); return; } this.setState({ modal: "newlink", linkStep: 1 }); toast("Payment link started from " + p.name); } } : {} } })), { chips: ["Active", "Draft", "Archived"], noun: "products", file: "catalog", emptyTitle: "No products yet", emptyNote: "Create your first product to start selling, or import a CSV of your catalog." });
    out.catCreateStyle = btn1(!canEdit); out.catCreateTitle = gateT;
    const blankF = { name: "", desc: "", sku: "", cat: "Goods", type: "One-time", interval: "Monthly", mode: "Fixed", prices: [["KES", ""]], fxPayer: "Merchant", tax: "", taxPct: "", setup: "", avail: "All supported", inv: false, stock: "", low: "5", fields: ["Payer name", "Email"], st: "Draft", imgs: 0 };
    out.catNew = () => { if (!canEdit) { toast("Verification required"); return; } set({ catF: Object.assign({}, blankF), catDone: null }); };
    const F2 = s.catF;
    out.catFOpen = !!F2 || !!s.catDone; out.catFClose = () => set({ catF: null, catDone: null });
    out.catDoneShow = !!s.catDone; out.catFormShow = !!F2;
    if (s.catDone) { out.catDoneName = s.catDone; out.catDoneLink = () => { set({ catDone: null, modal: "newlink", linkStep: 1 }); }; out.catDoneInv = () => { set({ catDone: null, modal: "invoice" }); toast("Invoice started with " + s.catDone + " as a line item"); }; out.catDoneEmbed = () => { try { navigator.clipboard.writeText('<script src="https://js.elementpay.net/v1/checkout.js" data-product="prod_new"><\/script>'); } catch (e) {} toast("Embed code copied"); }; }
    if (F2) {
      const fs = o => { this.setState(st => ({ catF: Object.assign({}, st.catF, o), catSaved: "Saving draft…" })); clearTimeout(this._cfT); this._cfT = setTimeout(() => set({ catSaved: "Draft saved" }), 600); };
      out.cf = F2; out.cfSet = e => fs({ [e.target.dataset.k]: e.target.value }); out.catSaved = s.catSaved || "Draft not saved yet";
      out.cfCats = ["Goods", "Services", "Digital"].map(x => ({ label: x, style: chipSt(F2.cat === x), onClick: () => fs({ cat: x }) }));
      out.cfTypes = ["One-time", "Recurring"].map(x => ({ label: x, style: chipSt(F2.type === x), onClick: () => fs({ type: x }) }));
      out.cfRec = F2.type === "Recurring";
      out.cfIvs = ["Weekly", "Monthly", "Quarterly", "Yearly"].map(x => ({ label: x, style: chipSt(F2.interval === x), onClick: () => fs({ interval: x }) }));
      out.cfModes = [["Fixed", "Fixed per currency"], ["Converted", "Priced in KES, converted at checkout"]].map(([k2, l]) => ({ label: l, style: chipSt(F2.mode === k2), onClick: () => fs({ mode: k2, prices: k2 === "Converted" ? [["KES", (F2.prices[0] || [])[1] || ""]] : F2.prices }) }));
      out.cfFixed = F2.mode === "Fixed"; out.cfConv = F2.mode === "Converted";
      out.cfImgs = [0, 1, 2, 3].map(i => ({ label: i < F2.imgs ? "Image " + (i + 1) : "+", style: "display: grid; place-items: center; aspect-ratio: 1; border-radius: 10px; cursor: pointer; font-size: 12px; font-weight: 600; border: 1px " + (i < F2.imgs ? "solid transparent; color: #fff; background: " + thumbC[i] : "dashed var(--border-strong); color: var(--muted); background: var(--surface-soft)"), onClick: () => fs({ imgs: Math.max(F2.imgs, i + 1) }) }));
      out.cfRows = F2.prices.map((pr, i) => ({ i, cur: pr[0], amt: pr[1], tag: curTag(pr[0]), tagStyle: curTag(pr[0]) === "Live" ? pl("ok") : pl("neu"), setCur: e => fs({ prices: F2.prices.map((x, j) => j === i ? [e.target.value, x[1]] : x) }), setAmt: e => fs({ prices: F2.prices.map((x, j) => j === i ? [x[0], e.target.value] : x) }), canRm: F2.prices.length > 1, rm: () => fs({ prices: F2.prices.filter((x, j) => j !== i) }) }));
      out.cfAddRow = () => { const used = F2.prices.map(x => x[0]); const nx = ["KES", "USD", "NGN", "TZS"].find(c => used.indexOf(c) < 0); if (nx) fs({ prices: F2.prices.concat([[nx, ""]]) }); else toast("All supported currencies added"); };
      const base = Number(String((F2.prices[0] || [])[1] || "").replace(/[^0-9.]/g, "")) || 0;
      out.cfPreview = F2.prices.filter(x => Number(String(x[1]).replace(/[^0-9.]/g, ""))).map(x => xfmt(Number(String(x[1]).replace(/[^0-9.]/g, "")), x[0])).join(" · ") || "Set a price";
      out.cfFx = [["Merchant", "You absorb the spread"], ["Payer", "Added to the payer price"]].map(([k2, l]) => ({ label: l, style: chipSt(F2.fxPayer === k2), onClick: () => fs({ fxPayer: k2 }) }));
      const sp = 0.006; const pay = v => F2.fxPayer === "Payer" ? v * (1 + sp) : v;
      out.cfConvRows = [["NGN", 1540 / 129.2], ["TZS", 2585 / 129.2], ["USD", 1 / 129.2]].map(([c, r]) => kv("Payer in " + c, base ? xfmt(pay(base * r), c) : "Set a KES price", true));
      out.cfAvail = ["All supported", "Kenya", "Nigeria", "Tanzania", "Uganda", "Ghana"].map(x => ({ label: x, style: chipSt(F2.avail === x || (Array.isArray(F2.avail) && F2.avail.indexOf(x) >= 0)), onClick: () => fs({ avail: x }) }));
      out.cfInvLabel = F2.inv ? "On" : "Off"; out.cfInvToggle = () => fs({ inv: !F2.inv }); out.cfInv = !!F2.inv;
      out.cfInvTrack = "position: relative; width: 34px; height: 20px; flex-shrink: 0; border-radius: 999px; background: " + (F2.inv ? "var(--indigo)" : "var(--border-strong)"); out.cfInvKnob = "position: absolute; top: 2px; left: " + (F2.inv ? "16px" : "2px") + "; width: 16px; height: 16px; border-radius: 999px; background: #fff";
      out.cfFields = ["Payer name", "Email", "Phone", "Country", "Shipping address", "Custom field 1", "Custom field 2", "Custom field 3"].map(x => ({ label: x, style: chipSt(F2.fields.indexOf(x) >= 0), onClick: () => fs({ fields: F2.fields.indexOf(x) >= 0 ? F2.fields.filter(y => y !== x) : F2.fields.concat([x]) }) }));
      out.cfSts = ["Draft", "Active"].map(x => ({ label: x, style: chipSt(F2.st === x), onClick: () => fs({ st: x }) }));
      out.cfThumb = "width: 44px; height: 44px; border-radius: 10px; flex-shrink: 0; background: " + (F2.imgs ? thumbC[0] : "var(--surface)");
      const err = !F2.name ? "Add a product name" : !base ? "Add a price in the first currency" : "";
      out.cfErr = err; out.cfErrShow = !!err; out.cfSaveStyle = btn1(!!err) + "; flex: 1";
      out.cfSave = () => { if (err) return; const id = "prod_n" + (s.catNew || []).length; set({ catNew: (s.catNew || []).concat([{ id, name: F2.name, sku: F2.sku || "NEW-" + (100 + (s.catNew || []).length), cat: F2.cat, type: F2.type, st: F2.st, mode: F2.mode, prices: F2.prices.filter(x => Number(String(x[1]).replace(/[^0-9.]/g, ""))).map(x => [x[0], Number(String(x[1]).replace(/[^0-9.]/g, ""))]), stock: F2.inv ? Number(F2.stock) || 0 : 0, created: "Nov 2026", interval: F2.type === "Recurring" ? F2.interval : "" }]), catF: null, catDone: F2.name }); };
    }
    out.catImpOpen = !!s.catImp; out.catImpAct = () => { if (!canEdit) { toast("Verification required"); return; } set({ catImp: "start" }); }; out.catImpClose = () => set({ catImp: null });
    out.catImpStart = s.catImp === "start"; out.catImpVal = s.catImp === "validated";
    out.catImpTpl = () => toast("catalog-template.csv downloaded · columns: name, sku, type, price_kes, price_usd, price_ngn, price_tzs");
    out.catImpUse = () => set({ catImp: "validated" });
    const IMP = [["Ceramic mug (box of 12)", "MUG-12", "4800", "38", "", ""], ["Logo embroidery", "SRV-EMB", "2500", "", "", ""], ["Tote bag", "", "900", "7", "", ""], ["Freight quote review", "SRV-FQR", "6000", "", "72000", ""]];
    out.catImpRows = IMP.map(([n, sku, k, u, ng]) => ({ n, sku: sku || "Missing", prices: ["KES " + k, u ? "USD " + u : "", ng ? "NGN " + ng : ""].filter(Boolean).join(" · "), ok: !!sku, msg: sku ? "Ready" : "SKU is required", style: sku ? pl("ok") : pl("bad") }));
    out.catImpSum = "4 rows · 3 ready · 1 error";
    out.catImpErr = () => toast("catalog-import-errors.csv downloaded · 1 row");
    out.catImpGo = () => { set({ catImp: null, catNew: (s.catNew || []).concat(IMP.filter(x => x[1]).map(([n, sku, k, u, ng], i) => ({ id: "prod_i" + i + (s.catNew || []).length, name: n, sku, cat: "Goods", type: "One-time", st: "Draft", mode: "Fixed", prices: [["KES", +k]].concat(u ? [["USD", +u]] : [], ng ? [["NGN", +ng]] : []), stock: 0, created: "Nov 2026", interval: "" }))) }); toast("3 products imported as drafts. 1 row skipped."); };
    out.catExport = () => toast("catalog.csv exported · " + kats.length + " products");
    const P = kats.find(p => p.id === s.catSel);
    if (s.catSel && !P && V === "catalog") out.isCatD = false, out.isCat = true;
    if (P) {
      const ptb = TB("catTab", [["overview", "Overview"], ["pricing", "Pricing"], ["payments", "Payments"], ["links", "Links and invoices"], ["settings", "Settings"]], "overview");
      out.cdpTabs = ptb.tabs; ["overview", "pricing", "payments", "links", "settings"].forEach(t => { out["cp_" + t] = ptb.cur === t; });
      const pp = kpay.filter(x => x.p.id === P.id); const paid = pp.filter(x => x.st === "Paid");
      out.cp = { name: P.name, sku: P.sku, st: P.st, stStyle: pl(SPC[P.st]), type: P.type + (P.interval ? " · " + P.interval.toLowerCase() : ""), thumb: "width: 56px; height: 56px; border-radius: 12px; flex-shrink: 0; background: " + thumbC[P.name.length % 5], price: P.prices.map(x => xfmt(x[1], x[0])).join(" · "), rec: P.type === "Recurring", mode: P.mode === "Converted" ? "Priced in KES, converted at checkout" : "Fixed per currency" };
      out.cpBack = () => set({ catSel: null });
      const pr = paid.reduce((t, x) => t + kconv(x.amt, x.cur), 0);
      out.cpKpis = [["Payments", String(pp.length), "All time"], ["Revenue", kf(pr), "Paid"], ["Average order", paid.length ? kf(pr / paid.length) : "None", ""], ["Refund rate", pp.length ? Math.round(pp.filter(x => x.st === "Refunded").length / pp.length * 100) + "%" : "0%", ""]].map(([label, value, note]) => ({ label, value, note }));
      const pm = GMON.map((m, k) => paid.filter(x => x.m === k).reduce((t, x) => t + kconv(x.amt, x.cur), 0));
      out.cpChart = BARS(pm, GMON, "var(--indigo-soft)", kf); out.cpChartTotal = kf(pm.reduce((a, b) => a + b, 0)); out.cpChartHas = pm.some(v => v > 0); out.cpChartEmpty = !out.cpChartHas;
      out.cpPrices = P.prices.map(x => ({ cur: x[0], amt: xfmt(x[1], x[0]), tag: curTag(x[0]), tagStyle: curTag(x[0]) === "Live" ? pl("ok") : pl("neu") }));
      const sched = (s.catSched || {})[P.id] || (P.sku === "PKG-100" ? "KES 19,500 from Dec 1, 2026" : P.sku === "RET-EXP" ? "KES 48,000 from Jan 1, 2027" : "");
      out.cpSched = sched; out.cpSchedShow = !!sched; out.cpSchedNone = !sched;
      out.cpSchedAmt = s.cpSchedAmt || ""; out.setCpSchedAmt = e => set({ cpSchedAmt: e.target.value });
      out.cpSchedGo = () => { const v = Number(String(s.cpSchedAmt || "").replace(/[^0-9.]/g, "")); if (!v) { toast("Enter the new KES price"); return; } if (!canEdit) { toast("Verification required"); return; } set({ catSched: Object.assign({}, s.catSched, { [P.id]: xfmt(v, P.prices[0][0]) + " from Dec 1, 2026" }), cpSchedAmt: "" }); toast("Price change scheduled"); };
      out.cpHist = [["Nov 2, 2026", "Grace Wanjiru", "Added NGN price"], ["Aug 14, 2026", "Achieng Odhiambo", "Changed KES price"], [P.created, "Achieng Odhiambo", "Created product"]].map(([d, w, a]) => ({ d, w, a }));
      out.cpEditPrice = s.cpEditPrice != null ? s.cpEditPrice : String(P.prices[0][1]); out.setCpEditPrice = e => set({ cpEditPrice: e.target.value });
      out.cpEditGo = () => { if (!canEdit) { toast("Verification required"); return; } const v = Number(String(s.cpEditPrice || "").replace(/[^0-9.]/g, "")); if (!v) return; set({ catPr: Object.assign({}, s.catPr, { [P.id]: [[P.prices[0][0], v]].concat(P.prices.slice(1)) }), cpEditPrice: null }); toast("Price updated. Open links show the new price."); };
      out.cpPayT = T("cpPay", [["date", "Date"], ["cust", "Customer"], ["amt", "Amount paid", "right"], ["cur", "Currency"], ["set", "Settlement amount", "right"], ["st", "Status"]], pp.map(x => ({ status: x.st, search: x.id + " " + x.cust, v: { date: x.day, cust: x.cust, amt: x.amt * (GKE[x.cur] || 1), cur: x.cur, set: x.amt, st: x.st }, onClick: () => toast(x.id + " · " + x.cust + " · " + xfmt(x.amt, x.cur)), c: { date: { t: x.date, mu: 1 }, cust: { t: x.cust, b: 1 }, amt: { t: xfmt(x.amt, x.cur), m: 1 }, cur: { t: x.cur, m: 1, mu: 1 }, set: { t: x.st === "Paid" ? xfmt(Math.round(x.amt * 0.99), x.cur) : "None", m: 1 }, st: { t: x.st, p: pl(x.st === "Paid" ? "ok" : "neu") } } })), { chips: ["Paid", "Refunded"], noun: "payments", file: "product-payments", emptyTitle: "No payments yet", emptyNote: "Payments from links and invoices that use this product appear here." });
      const lk = P.st === "Archived" ? [] : linkOf(P);
      out.cpLinks = lk.map(n => ({ name: n, kind: "Payment link · active", count: pp.length + " payments" })).concat(pp.length ? [{ name: "Invoice INV-10" + (P.id.slice(-2)), kind: "Invoice · paid", count: "1 line item" }] : []);
      out.cpLinksHas = out.cpLinks.length > 0; out.cpLinksEmpty = !out.cpLinksHas;
      out.cpNewLink = () => { if (!canEdit) { toast("Verification required"); return; } set({ modal: "newlink", linkStep: 1 }); };
      out.cpNewInv = () => { if (!canEdit) { toast("Verification required"); return; } set({ modal: "invoice" }); toast(P.name + " added as a line item"); };
      out.cpDup = () => { if (!canEdit) { toast("Verification required"); return; } set({ catNew: (s.catNew || []).concat([Object.assign({}, P, { id: "prod_d" + (s.catNew || []).length, name: P.name + " (copy)", st: "Draft", created: "Nov 2026" })]) }); toast("Duplicated as a draft"); };
      out.cpArchLabel = P.st === "Archived" ? "Restore" : "Archive";
      out.cpArch = () => P.st === "Archived" ? (set({ catSt: Object.assign({}, s.catSt, { [P.id]: "Active" }) }), toast("Restored")) : confirm("Archive " + P.name, lk.length ? lk.length + " active payment link" + (lk.length > 1 ? "s use" : " uses") + " this product. They stop accepting payments when you archive it." : "It disappears from checkout. Payment history stays.", "Archive product", () => { set({ catSt: Object.assign({}, s.catSt, { [P.id]: "Archived" }) }); toast(P.name + " archived"); });
      out.cpCanDel = pp.length === 0; out.cpDelNote = pp.length ? "This product has payments. Archive it instead of deleting." : "";
      out.cpDel = () => confirm("Delete " + P.name, "This cannot be undone.", "Delete product", () => { set({ catDel: (s.catDel || []).concat([P.id]), catSel: null }); toast("Product deleted"); });
      out.cpDevOpen = !!s.cpDevOpen; out.cpDevToggle = () => set({ cpDevOpen: !s.cpDevOpen });
      out.cpSnips = [["Create product", "POST /v1/products\n{ \"name\": \"" + P.name + "\", \"sku\": \"" + P.sku + "\",\n  \"prices\": [{ \"currency\": \"KES\", \"amount\": " + P.prices[0][1] + " }] }"], ["List products", "GET /v1/products?status=active"], ["Create payment link from product", "POST /v1/payment_links\n{ \"product_id\": \"" + P.id + "\" }"]].map(([t, c]) => ({ title: t, code: c }));
      out.cpLow = P.stock > 0 && P.stock <= 10; out.cpStock = P.stock ? P.stock + " in stock" + (P.stock <= 10 ? " · low" : "") : "";
    }
    /* Product sales has no export endpoint either — advertise it as coming soon
       rather than toasting a filename that was never produced. */
    out.repCards = (r.repCards || []).concat([{
      name: "Product sales", note: "Revenue by product and currency · coming soon",
      fmts: ["CSV", "XLSX", "PDF"].map(x => ({ label: x, title: "Product sales exports are not available yet", onClick: () => toast("Product sales exports are not available yet."), style: "padding: 5px 10px; border: 0; border-radius: 6px; cursor: not-allowed; opacity: 0.4; font-size: 12px; font-weight: 600; background: transparent; color: var(--muted)" })),
      genLabel: "Generate",
      genStyle: "padding: 7px 13px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 12.5px; font-weight: 600; white-space: nowrap; opacity: 0.45; cursor: not-allowed",
      generate: () => toast("Product sales exports are not available yet. Transactions exports as CSV today."),
      schedLabel: "Scheduled delivery · coming soon",
      schedStyle: "padding: 0; border: 0; background: transparent; cursor: default; text-align: left; font-size: 12px; font-weight: 600; color: var(--faint)",
      sched: () => toast("Scheduled email delivery is not available yet.")
    }]);
    out.demoGroups = (out.demoGroups || []).concat([{ label: "Catalog tag", opts: [["Soon", "Soon"], ["Pilot", "Pilot"], ["", "None"]].map(([v, l]) => ({ label: l, style: segSt(ctag === v), onClick: () => set({ catTag: v }) })) }]);
    /* titles + header */
    const TT = { partners: ["Refer and earn", pst === "approved" ? "Copy referral link" : "", pst === "approved" ? out.gpCopy : null], catalog: [P ? P.name : "Catalog", P ? "" : "Import CSV", P ? null : out.catImpAct], connect: [A ? A.name : "Linked accounts", A ? "" : "How it works", A ? null : out.cnHowAct], billing: [S ? S.cust : "Subscriptions", S ? "" : "Payer portal preview", S ? null : out.bPortalAct] }[V];
    if (TT) { out.viewTitle = TT[0]; out.hasHeaderAction = !!TT[2]; out.headerActionLabel = TT[1]; out.headerAction = TT[2] || (() => {}); }
    return out;
  }

  xVals2(r) {
    const s = this.state; const V = s.view; const out = {};
    const toast = m => this.xToast(m);
    const close = { palette: false, gsMenu: false, demoMenu: false, bellOpen: false, fbOpen: false, wsOpen: false, txColsOpen: false };
    const go = (view, extra) => () => this.setState(Object.assign({ view }, close, extra || {}));
    const pill = (bg, fg) => "display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + bg + "; color: " + fg;
    const tagSt = t => t === "Live" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--surface)", "var(--muted)");
    const flagSt = c => c === "usdc" ? "display: inline-grid; place-items: center; flex-shrink: 0; width: 20px; height: 14px; border-radius: 3px; background: #2775ca; color: #fff; font-size: 12px; font-weight: 600; line-height: 1" : "display: inline-block; flex-shrink: 0; width: 20px; height: 14px; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat var(--surface); background-image: url(" + EP_FLAG_URL(c) + ")";
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const kv = (label, value, mono, strong) => ({ label, value: String(value), vStyle: (mono ? MONO + "white-space: nowrap; " : "") + "font-size: " + (mono ? "12.5px" : "13px") + "; text-align: right; overflow-wrap: anywhere; font-weight: " + (strong ? "600" : "600") + "; color: var(--ink)" });
    const tabSt = on => "display: inline-flex; align-items: center; gap: 7px; padding: 7px 11px; border-radius: 8px; cursor: pointer; white-space: nowrap; font-size: 12.5px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const cntSt = on => "font-size: 12px; font-weight: 600; padding: 1px 6px; border-radius: 999px; background: " + (on ? "rgba(67,57,202,0.14)" : "var(--surface)") + "; color: " + (on ? "var(--indigo-text)" : "var(--muted)");
    const chipSt = on => "white-space: nowrap; display: inline-flex; align-items: center; gap: 7px; padding: 6px 11px; border-radius: 999px; cursor: pointer; font-size: 12.5px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const kes = n => HOME.cur + " " + Math.round(n).toLocaleString("en-US");
    const kesM = n => Math.abs(n) >= 1e6 ? HOME.cur + " " + (n / 1e6).toFixed(2) + "M" : kes(n);
    const btn1 = dis => "padding: 10px 15px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13px; font-weight: 600; white-space: nowrap; " + (dis ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
    const btn2 = dis => "padding: 9px 13px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 12.5px; font-weight: 600; white-space: nowrap; " + (dis ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
    const noop = () => {};
    const acct = s.acct || "live"; const sbx = !!s.demoSandbox; const liveOk = acct === "live" || acct === "paused"; const E = !!s.xEmpty;
    /* Taking a payment outside live only moves test money, so it follows the
       environment rather than KYB (see xSandboxEnv). */
    const payOk = sbx || this.xSandboxEnv() || acct === "live"; const inOk = sbx || this.xSandboxEnv() || liveOk; const zero = E || (!liveOk && !sbx);
    /* Balances come from the partner-account rail, which is not wired yet. Against
       a real backend show zero rather than the design's sample balances — kept
       separate from `zero` so the demo-only empty-state copy does not change. */
    const balZero = zero || !!s.apiConnected;
    const blockMsg = acct === "paused" ? "Payouts paused" : "Verification required";
    const all = r.__all || []; const party = r.__party || (() => ""); const allBens = r.__bens || []; const row = r.__row;
    const kybIndiv2 = ((s.kyb || {}).type === "Individual");
    const openKyb = st => () => {
      let stage = st || s.kybStage || 1;
      if (kybIndiv2 && stage === 2) stage = 1;
      this.setState(Object.assign({ kybOpen: true, kybStage: stage }, close));
    };
    const openAppeal = () => this.setState(Object.assign({ appealOpen: true }, close));
    const rejectFindingsEarly = Array.isArray(s.kybRejectFindings) ? s.kybRejectFindings : [];
    const rejectSummaryEarly = String(s.kybRejectSummary || "").trim();
    const fixStageFromFindings = rejectFindingsEarly.length
      ? kybFindingStage(rejectFindingsEarly[0])
      : 1;

    if (this._lv !== V) { const first = this._lv === undefined; this._lv = V; if (!first) setTimeout(() => { try { window.scrollTo(0, 0); document.querySelectorAll("[data-ep-main]").forEach(el => { el.scrollTop = 0; }); } catch (e) {} this.setState(Object.assign({ toast: null, settingsDirty: false, catF: null, catDone: null, catImp: null, coinSel: null, ptSel: null }, V !== "catalog" ? { catSel: null } : {}, close)); }, 0); }

    /* menus */
    out.gsCount = String(r.gsLabel || "").split("· ")[1] || "";
    out.anyMenu = !!(s.demoMenu || s.gsMenu || s.bellOpen || s.fbOpen || s.wsOpen || s.txColsOpen);
    out.closeMenus = () => this.setState(close);
    out.demoToggle = () => this.setState(Object.assign({}, close, { demoMenu: !s.demoMenu }));
    out.gsToggle = () => this.setState(Object.assign({}, close, { gsMenu: !s.gsMenu }));

    /* global new payment */
    out.npDisabled = !payOk; out.npTitle = payOk ? "New payment" : blockMsg;
    out.npStyle = btn1(!payOk);
    out.npClick = payOk ? () => this.xOpenWiz() : () => toast(blockMsg + ". " + (acct === "paused" ? "Collections keep working." : (kybIndiv2 ? "Complete identity verification to take live payments." : "Complete business verification to take live payments.")));
    out.openWizard = out.npClick;

    /* developers merge — nav parked; keep page logic for reinstate */
    const devOn = false;
    out.labelKeys = "Developers"; out.navKeysStyle = this.navBtn(devOn, false, false); out.navKeysCurrent = "false"; out.navKeysClick = go("overview");
    out.navKeysBadge = ""; out.navKeysBadgeStyle = "margin-left: auto; font-size: 12px; font-weight: 600; padding: 0; border-radius: 999px; background: transparent; color: var(--bad-text)";
    const dt = s.devTab || "webhooks";
    out.devTabs = [["keys", "API keys"], ["webhooks", "Webhooks"], ["apps", "Connected apps"], ["limits", "IP allowlist and limits"]].map(([id, l]) => { const soon = id === "apps" || id === "limits"; if (soon) return { label: l + " · Soon", onClick: () => this.xToast(l + " is coming soon"), style: tabSt(false) + "; opacity: 0.5; cursor: default" }; const on = id === "keys" ? V === "keys" : V === "devtools" && dt === id; return { label: l, onClick: id === "keys" ? go("keys") : go("devtools", { devTab: id }), style: tabSt(on) }; });
    if (V === "devtools" && (dt === "apps" || dt === "limits")) { this.state.devTab = "webhooks"; }
    out.dev_apps = V === "devtools" && dt === "apps";
    out.navKybShow = acct !== "live";
    out.gsShow = (r.gsItems || []).some(g => !g.mark);
    out.goBulk = go("bulk"); out.goPartners = go("overview"); out.goBilling = go("overview");
    out.whHas = !E; out.whEmpty = E;
    if (E) { out.whRows = []; out.whDeliveries = []; out.whFailing = false; out.logRows = []; out.evRows = (r.evRows || []).slice(0, (s.simEvents || []).length); }
    out.evHas = (out.evRows || r.evRows || []).length > 0; out.evEmpty = !out.evHas;
    out.logHas = (out.logRows || r.logRows || []).length > 0; out.logEmpty = !out.logHas;

    /* status card + banner overrides — keep Individual copy free of CR12 / director demo text.
       xVals sets the base strings; these only refine review timing / appeal CTA. */
    if (acct === "review") {
      out.ovActNote = "Submitted. Live payouts open when the review passes.";
      out.banNote = "Submitted. Payouts stay off until the review passes. Sandbox works as normal.";
    }
    if (acct === "moreinfo") {
      out.ovActTitle = "More information required";
      out.ovActNote = rejectSummaryEarly
        || (kybIndiv2
          ? "We need clearer documents or a corrected detail before we can finish verification."
          : "We need clearer documents or corrected business details before we can finish verification.");
      out.ovActCta = "Fix items";
    }
    if (acct === "rejected") {
      out.ovActNote = rejectSummaryEarly
        || "Verification did not pass. Fix the items below and resubmit.";
      out.ovActCta = "Fix and resubmit";
      out.banAct = openKyb(fixStageFromFindings);
    }
    out.ovActAct = acct === "rejected"
      ? openKyb(fixStageFromFindings)
      : acct === "moreinfo" ? openKyb(3) : acct === "review" ? openKyb(5) : openKyb();
    out.ovMetaLabel = sbx ? "Sandbox data" : !liveOk ? "Sandbox data · live volume shows after verification" : "All currencies in " + HOME.cur + " equivalent";

    /* appeal — secondary path when the merchant cannot fix findings themselves */
    out.appealOpen = !!s.appealOpen; out.appealClose = () => this.setState({ appealOpen: false });
    out.appealDocLabel = s.appealDoc ? "✓ certificate-of-incorporation-2026.pdf" : "+ Upload corrected document";
    out.appealDocStyle = chipSt(!!s.appealDoc); out.appealDocToggle = () => this.setState({ appealDoc: !s.appealDoc });
    out.appealNote = s.appealNote || ""; out.setAppealNote = e => this.setState({ appealNote: e.target.value });
    out.appealOk = !!s.appealDoc; out.appealStyle = btn1(!s.appealDoc);
    out.appealSubmit = () => { if (!s.appealDoc) return; this.setState({ appealOpen: false, acct: "review", appealDoc: false, appealNote: "" }); toast("Appeal submitted. Status: in review."); };

    /* overview: chart, next payout, recent.
       Live path uses collect orders (realTx) — same source as Gross/Net —
       not the empty payout demo list. */
    const bal = this.xBal(s);
    const thr = Number(String(s.awThreshold || HOME.thr.toLocaleString("en-US")).replace(/[^0-9]/g, "")) || 0;
    const nextAmt = Math.max(0, (balZero ? 0 : bal.KES) - thr);
    /* Balances ride the partner-account rail, which is not wired yet. Showing the
       design's sample balance to a real signed-in merchant reads as real money, so
       hide the card entirely when we are on live data. */
    out.nextPayHas = !zero && !!s.awOn && !s.apiConnected; out.nextPayEmpty = !out.nextPayHas;
    out.nextPayAmt = acct === "paused" ? "Paused" : kes(nextAmt);
    out.nextPayNote = acct === "paused" ? "Automatic withdrawals resume when payouts resume." : "Balance above " + kes(thr) + " goes to " + (s.awDest || "Not set") + ".";
    out.nextPayWhen = (s.awSchedule || "Weekly, Monday") + " · next run Mon, Nov 9 07:00";
    out.nextPayEdit = go("wallets");
    out.goXb = go("xborder");
    const ovFlagTx = c => c === "usdc" ? "$" : "";
    const ovHomeAmt = (x) => {
      const cur = String((x && x.cur) || "").toUpperCase();
      const amt = Number((x && x.amt) || 0);
      if (!cur || !Number.isFinite(amt)) return null;
      const fx = XUSD[cur];
      const homeFx = XUSD[HOME.cur];
      if (!fx || !homeFx) return null;
      return amt / fx * homeFx;
    };
    if (s.apiConnected) {
      const liveTx = s.realTx || [];
      const paid = liveTx.filter(x => x.st === "Paid");
      const dayStarts = Array.from({ length: 14 }, (_, i) => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - (13 - i));
        return d;
      });
      const vol = dayStarts.map(start => {
        const end = new Date(start); end.setDate(end.getDate() + 1);
        return paid.reduce((t, x) => {
          const raw = x.createdAt ? new Date(x.createdAt) : null;
          if (!raw || isNaN(raw) || raw < start || raw >= end) return t;
          const v = ovHomeAmt(x);
          return v == null ? t : t + v;
        }, 0);
      });
      const mx = Math.max(1, ...vol);
      out.ovChart = dayStarts.map((d, i) => {
        const label = d.toLocaleString("en-US", { month: "short", day: "numeric" });
        return { label, title: label + " · " + kesM(vol[i]) + " settled", style: "display: block; width: 100%; border-radius: 4px 4px 0 0; min-height: 2px; background: " + (i === 13 ? "var(--indigo)" : "var(--indigo-soft)") + "; height: " + Math.round(vol[i] / mx * 100) + "%" };
      });
      out.ovChartTotal = kesM(vol.reduce((a, b) => a + b, 0));
      out.ovChartEmpty = vol.every(v => v === 0); out.ovChartHas = !out.ovChartEmpty;
      const recentSrc = liveTx.slice().sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      }).slice(0, 5);
      const stMap = { Paid: "Settled", Failed: "Failed", Refunded: "Refunded", Pending: "Settling" };
      out.ovRecent = recentSrc.map(x => {
        const status = stMap[x.st] || "Settling";
        const st = XST[status] || XST.Settled;
        const fc = (HOME.cc || "ke").toLowerCase();
        const recv = (x.cryptoAmt != null && Number.isFinite(Number(x.cryptoAmt)))
          ? (Number(x.cryptoAmt).toFixed(2) + " " + (x.token || "USDC"))
          : "—";
        return {
          id: x.id,
          when: (x.date || "") + (x.time && x.time !== "—" ? ", " + x.time : ""),
          party: x.who || x.method || "Customer",
          dir: x.dirIn ? "in" : "out",
          fromFlag: flagSt(fc), fromTx: ovFlagTx(fc),
          toFlag: flagSt("usdc"), toTx: ovFlagTx("usdc"),
          pair: (x.cur || HOME.cur) + " → " + (x.token || "USDC"),
          sent: xfmt(x.amt, x.cur || HOME.cur),
          recv,
          rate: x.rate != null ? String(x.rate) : "—",
          fee: x.fee != null ? xfmt(x.fee, x.cur || HOME.cur) : "—",
          status,
          icon: st.icon,
          pillStyle: pill(st.bg, st.fg),
          open: go("transactions", { txSelId: x.id, txOpen: true }),
        };
      });
      out.ovRecentHas = out.ovRecent.length > 0; out.ovRecentEmpty = !out.ovRecentHas;
    } else {
      const dayOf = d => d.indexOf("Nov") === 0 ? 31 + +d.slice(4) : +d.slice(4);
      const days = Array.from({ length: 14 }, (_, i) => 25 + i);
      const vol = days.map(d => all.filter(p => p.status === "Settled" && dayOf(p.date) === d).reduce((t, p) => t + p.send / XUSD[XCOR[p.corr].from] * XUSD[HOME.cur], 0));
      const mx = Math.max(1, ...vol);
      out.ovChart = days.map((d, i) => ({ label: d > 31 ? "Nov " + (d - 31) : "Oct " + d, title: (d > 31 ? "Nov " + (d - 31) : "Oct " + d) + " · " + kesM(vol[i]) + " settled", style: "display: block; width: 100%; border-radius: 4px 4px 0 0; min-height: 2px; background: " + (i === 13 ? "var(--indigo)" : "var(--indigo-soft)") + "; height: " + Math.round(vol[i] / mx * 100) + "%" }));
      out.ovChartTotal = kesM(vol.reduce((a, b) => a + b, 0));
      out.ovChartEmpty = vol.every(v => v === 0); out.ovChartHas = !out.ovChartEmpty;
      out.ovRecent = row ? all.slice(0, 5).map(row) : []; out.ovRecentHas = out.ovRecent.length > 0; out.ovRecentEmpty = !out.ovRecentHas;
    }

    /* transactions (unified) */
    const CK = this.xSales(s).map(x => ({ id: x.id, src: x.src.indexOf("INV-") === 0 ? "Invoice " + x.src : x.pname + " · link", payer: x.cust, m: x.method, amt: x.amt, fee: Math.round(x.amt * (x.method === "Card" ? 0.029 : 0.01)), st: x.st, date: x.date, time: "1" + (x.day % 8) + ":" + String((x.day * 7) % 60).padStart(2, "0"), day: x.day, cur: x.cur }));
    const CK_OLD = false ? [] : Array.from({ length: 0 }, (_, i) => {
      const day = 38 - Math.floor(i * 13 / 23); const m = [HOME.mobile, "Card", HOME.mobile, "USDC", HOME.mobile, "Bank transfer"][i % 6];
      const amt = Math.round([5000, 12500, 2400, 64000, 7450, 15000, 3200, 28000][i % 8] * HOME.f / (sbx ? 10 : 1)); const fee = Math.round(amt * (m === "Card" ? 0.029 : m === "USDC" ? 0.005 : 0.01));
      const id = (sbx ? "CT-" : "CK-") + (8841 - i);
      const st = (s.ckOver || {})[id] || (i === 2 ? "Pending" : i === 9 ? "Failed" : i === 15 ? "Refunded" : "Paid");
      return { id, src: ["Storefront checkout", "Invoice INV-" + (1042 - i), "Wholesale link", "Storefront checkout"][i % 4], payer: HOME.dial + "•• ••" + String(4192 + i * 37).slice(-4), m, amt, fee, st, date: day > 31 ? "Nov " + (day - 31) : "Oct " + day, time: String(9 + (i % 9)).padStart(2, "0") + ":" + String((i * 7) % 60).padStart(2, "0"), day };
    });
    const CKP = { Paid: ["var(--ok-bg)", "var(--ok-text)", "✓"], Pending: ["var(--warn-bg)", "var(--warn-text)", "◷"], Failed: ["var(--bad-bg)", "var(--bad-text)", "✕"], Refunded: ["var(--surface)", "var(--muted)", "↺"] };
    const humanMethod = (m) => {
      const s0 = String(m || "").toLowerCase();
      if (s0.indexOf("mpesa") >= 0 || s0.indexOf("m-pesa") >= 0) return "M-Pesa";
      if (s0.indexOf("bank") >= 0) return "Bank";
      if (s0.indexOf("card") >= 0 || s0.indexOf("visa") >= 0) return "Card";
      if (s0.indexOf("usdc") >= 0 || s0.indexOf("usdt") >= 0 || s0.indexOf("stable") >= 0 || s0.indexOf("cctp") >= 0) return "Stablecoin";
      if (s0.indexOf("collection") >= 0) return "M-Pesa";
      if (s0.indexOf("payout") >= 0) return "Bank";
      return m || "—";
    };
    const assetLabel = (tok) => {
      const u = String(tok || "").toUpperCase();
      if (u.indexOf("USDC") >= 0) return "USDC";
      if (u.indexOf("USDT") >= 0) return "USDT";
      return tok || "USDC";
    };
    /* Transactions: signed-in = real orders only. Demo XPAY/CK rows stay out of
       the merchant path (see docs/DEFERRED_FEATURES.md). */
    const TX = s.apiConnected ? (s.realTx || []).map(x => {
      const tokAmt = x.cryptoAmt != null ? Number(x.cryptoAmt).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + " " + assetLabel(x.token) : null;
      const label = x.dirIn ? "Checkout payment" : "Payout";
      const who = (x.who && x.who !== "—") ? x.who : (x.dirIn ? "Customer" : "Recipient");
      const ratePair = x.rate != null ? ("1 " + assetLabel(x.token) + " = " + x.cur + " " + Number(x.rate).toLocaleString("en-US", { maximumFractionDigits: 2 })) : "—";
      const stKey = x.st === "Paid" ? "Completed" : x.st;
      const pillKey = stKey === "Completed" ? "Paid" : stKey;
      return {
        id: x.id, ty: label, abroad: false, dir: x.dirIn ? "In" : "Out", who, method: humanMethod(x.method),
        corr: "—", corrName: "", sent: (x.dirIn ? "+ " : "− ") + xfmt(x.amt, x.cur), recv: tokAmt || xfmt(x.amt, x.cur),
        rate: ratePair, fee: x.fee != null ? xfmt(x.fee, x.cur) : "—", settle: tokAmt || "—",
        cur: x.cur, cur2: tokAmt ? assetLabel(x.token) : x.cur, st: stKey,
        icon: (CKP[pillKey] || CKP.Pending)[2],
        pillStyle: pill((CKP[pillKey] || CKP.Pending)[0], (CKP[pillKey] || CKP.Pending)[1]) + "; font-size: 12px; font-weight: 500",
        date: x.date, time: x.time, day: x.day, createdAt: x.createdAt || null,
        desc1: label + " · " + who, desc2: String(x.id || "").slice(-8),
        failReason: x.failReason || null,
        open: () => this.setState({ txSelId: x.id, txOpen: true, drawerTech: false }),
      };
    }).sort((a, b) => b.day - a.day || (b.time > a.time ? 1 : b.time < a.time ? -1 : 0)) : [];
    out.isTransactions = false; out.isTxX = V === "transactions";
    out.navTransactionsBadge = TX.length ? String(TX.length) : "";
    out.navTransactionsBadgeStyle = "margin-left: auto; font-size: 12px; font-weight: 600; padding: " + (TX.length ? "2px 7px" : "0") + "; border-radius: 999px; background: " + (TX.length ? (V === "transactions" ? "rgba(67,57,202,0.12)" : "var(--surface)") : "transparent") + "; color: " + (V === "transactions" ? "var(--indigo-text)" : "var(--rail-dim)");
    const tv = s.txView || "all"; const tt = s.txType || "All"; const tr = s.txRange || "Last 30 days";
    const fS = s.txStatus || "Any", fD = s.txDir || "Any", fC = s.txCur || "Any", fK = s.txCorr || "Any", fM = s.txMethod || "Any";
    const tq = (s.txQ || "").trim().toLowerCase();
    const txFromMs = s.txDateFrom ? Date.parse(s.txDateFrom + "T00:00:00Z") : null;
    const txToMs = s.txDateTo ? Date.parse(s.txDateTo + "T23:59:59Z") : null;
    const txVis = TX.filter(t => {
      if (tv === "abroad" && !t.abroad) return false;
      if (tt !== "All" && t.ty !== tt && !(tt === "Checkout" && String(t.ty).indexOf("Checkout") === 0) && !(tt === "Cross-border" && t.abroad)) return false;
      if (tr === "Today" && t.day !== 38) return false;
      if (tr === "Last 7 days" && t.day < 32) return false;
      if (fS !== "Any" && t.st !== fS) return false;
      if (fD !== "Any" && t.dir !== fD) return false;
      if (fC !== "Any" && t.cur !== fC && t.cur2 !== fC) return false;
      if (fK !== "Any" && t.corrName !== fK) return false;
      if (fM !== "Any" && t.method.indexOf(fM) < 0) return false;
      if (tq && !(t.id + " " + t.who).toLowerCase().includes(tq)) return false;
      if (txFromMs != null || txToMs != null) {
        const created = t.createdAt ? Date.parse(t.createdAt) : null;
        if (created != null && !isNaN(created)) {
          if (txFromMs != null && created < txFromMs) return false;
          if (txToMs != null && created > txToMs) return false;
        } else if (s.apiConnected && (txFromMs != null || txToMs != null)) {
          /* When signed in, prefer server-filtered rows; keep local filter soft. */
        }
      }
      return true;
    });
    out.txTypes = ["All", "Cross-border", "Local payout", "Checkout", "Withdrawal", "Conversion"].filter(t => (s.scope || "both") === "both" || (s.scope === "local" ? t !== "Cross-border" : t !== "Local payout")).map(t => ({ label: t, count: t === "All" ? TX.length : TX.filter(x => x.ty === t).length, onClick: () => this.setState({ txType: t, txView: "all" }), style: tabSt(tt === t && tv === "all"), countStyle: cntSt(tt === t && tv === "all") }));
    out.txRanges = ["Today", "Last 7 days", "Last 30 days", "Last 3 months", "Custom"].map(t => ({ label: t, onClick: t === "Custom" ? () => toast("Pick a start and end date. Custom ranges run up to 13 months.") : () => this.setState({ txRange: t }), style: chipSt(tr === t) }));
    const sv = [["All transactions", { txView: "all", txType: "All", txStatus: "Any" }], ["International payouts", { txView: "abroad", txType: "All", txStatus: "Any" }], ["Checkout collections", { txView: "all", txType: "Checkout", txStatus: "Any" }], ["Failed", { txView: "all", txType: "All", txStatus: "Failed" }]].filter(v => !((s.scope || "both") === "local" && v[0] === "International payouts")).concat((s.txSaved || []).map(v => [v.name, v.f]));
    out.txViews = sv.map(([name, f]) => ({ label: name, onClick: () => this.setState(f), style: chipSt(Object.keys(f).every(k2 => (s[k2] || (k2 === "txView" ? "all" : k2 === "txType" ? "All" : "Any")) === f[k2])) }));
    out.txSaveView = () => { const n = (s.txSaved || []).length + 1; this.setState({ txSaved: (s.txSaved || []).concat([{ name: "My view " + n, f: { txView: tv, txType: tt, txStatus: fS, txRange: tr } }]) }); toast("Saved as My view " + n); };
    ["Status", "Dir", "Cur", "Corr", "Method"].forEach(k2 => { out["tx" + k2] = s["tx" + k2] || "Any"; out["setTx" + k2] = e => this.setState({ ["tx" + k2]: e.target.value }); });
    out.txQ = s.txQ || ""; out.setTxQ = e => this.setState({ txQ: e.target.value });
    /* Default table: Date, Description, Method, Amount, Status (+ chevron). Extra
       columns live in the Columns menu / drawer — hide empty-heavy ones by default. */
    const hid = s.txHidden || ["corr", "rate", "fee", "settle", "id", "ty"];
    ["method", "corr", "rate", "fee", "settle", "id", "ty"].forEach(c => { out["col_" + c] = hid.indexOf(c) < 0; });
    out.txColsToggle = () => this.setState(Object.assign({}, close, { txColsOpen: !s.txColsOpen })); out.txColsOpen = !!s.txColsOpen;
    out.txColChips = [["method", "Method"], ["ty", "Type"], ["id", "Full ID"], ["corr", "Corridor"], ["rate", "FX rate"], ["fee", "Fee"], ["settle", "Settlement amount"]].map(([c, l]) => ({ label: (hid.indexOf(c) < 0 ? "✓ " : "+ ") + l, style: chipSt(hid.indexOf(c) < 0), onClick: () => this.setState({ txHidden: hid.indexOf(c) < 0 ? hid.concat([c]) : hid.filter(x => x !== c) }) }));
    const pageSize = 25;
    const txPage = Math.max(0, Number(s.txPage) || 0);
    const txStart = txPage * pageSize;
    const txPageRows = txVis.slice(txStart, txStart + pageSize);
    const moneyInN = TX.filter(t => t.dir === "In" && t.st !== "Failed");
    const moneyOutN = TX.filter(t => t.dir === "Out" && t.st !== "Failed");
    const failedN = TX.filter(t => t.st === "Failed").length;
    const feeSum = TX.reduce((a, t) => {
      const n = Number(String(t.fee || "").replace(/[^0-9.]/g, ""));
      return a + (isNaN(n) ? 0 : n);
    }, 0);
    const feeCur = (TX.find(t => t.cur) || {}).cur || "KES";
    out.txSummary = [
      { label: "Money in", value: String(moneyInN.length), onClick: () => this.setState({ txDir: "In", txStatus: "Any", txPage: 0, txType: "All" }) },
      { label: "Money out", value: String(moneyOutN.length), onClick: () => this.setState({ txDir: "Out", txStatus: "Any", txPage: 0, txType: "All" }) },
      { label: "Fees", value: feeSum ? xfmt(feeSum, feeCur) : "—", onClick: () => {} },
      { label: "Failed", value: String(failedN), onClick: () => this.setState({ txStatus: "Failed", txDir: "Any", txPage: 0 }) },
    ];
    const tabActive = (f, k) => {
      if (k === "failed") return fS === "Failed";
      if (k === "in") return fD === "In" && fS !== "Failed";
      if (k === "out") return fD === "Out" && fS !== "Failed";
      return fD === "Any" && fS === "Any";
    };
    out.txTabs = [
      ["all", "All", { txDir: "Any", txStatus: "Any" }],
      ["in", "Money in", { txDir: "In", txStatus: "Any" }],
      ["out", "Money out", { txDir: "Out", txStatus: "Any" }],
      ["failed", "Failed", { txDir: "Any", txStatus: "Failed" }],
    ].map(([k, l, f]) => ({
      label: l,
      onClick: () => this.setState(Object.assign({ txPage: 0 }, f)),
      style: tabSt(tabActive(f, k)),
      seg: tabSt(tabActive(f, k)),
    }));
    out.txFilterChips = [
      ["International payouts", { txView: "abroad", txType: "All", txStatus: "Any" }],
      ["Checkout collections", { txView: "all", txType: "Checkout", txStatus: "Any" }],
    ].filter(v => !((s.scope || "both") === "local" && v[0] === "International payouts")).map(([name, f]) => ({
      label: name,
      onClick: () => this.setState(Object.assign({ txPage: 0 }, f)),
      style: chipSt(Object.keys(f).every(k2 => (s[k2] || (k2 === "txView" ? "all" : k2 === "txType" ? "All" : "Any")) === f[k2])),
    }));
    /* Group page rows by Today / Yesterday / full date for sticky headers. */
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const yday = new Date(today); yday.setDate(yday.getDate() - 1);
    const groupLabel = t => {
      const raw = t.createdAt ? Date.parse(t.createdAt) : NaN;
      let d = !isNaN(raw) ? new Date(raw) : null;
      if (!d && t.date) {
        /* Demo dates like "Nov 8" — keep literal. */
        return t.date;
      }
      if (!d) return t.date || "Earlier";
      const day = new Date(d); day.setHours(0, 0, 0, 0);
      if (day.getTime() === today.getTime()) return "Today";
      if (day.getTime() === yday.getTime()) return "Yesterday";
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    };
    const groups = [];
    let cur = null;
    txPageRows.forEach(t => {
      const g = groupLabel(t);
      if (!cur || cur.label !== g) { cur = { label: g, rows: [] }; groups.push(cur); }
      cur.rows.push(Object.assign({}, t, {
        amount: t.sent,
        chevron: "›",
        cardTitle: t.desc1,
        cardAmt: t.sent,
        cardSt: t.st,
      }));
    });
    out.txGroups = groups;
    out.txRows = txPageRows; out.txHas = txPageRows.length > 0; out.txEmpty = !out.txHas;
    out.txEmptyTitle = TX.length ? "No transactions match" : "No transactions yet"; out.txEmptyNote = TX.length ? "Clear a filter or pick another view." : zero && !E ? "Live transactions show here after verification." : "Collections, payments abroad, withdrawals and conversions all land here.";
    const shownFrom = txVis.length ? txStart + 1 : 0;
    const shownTo = Math.min(txStart + pageSize, txVis.length);
    out.txFooter = (txVis.length ? (shownFrom + " to " + shownTo + " of " + txVis.length) : "0") + " transactions";
    out.txPrev = () => this.setState({ txPage: Math.max(0, txPage - 1) });
    out.txNext = () => this.setState({ txPage: (txStart + pageSize < txVis.length) ? txPage + 1 : txPage });
    out.txExport = () => {
      if (s.apiConnected) {
        const opts = {};
        if (s.txDateFrom) opts.from = s.txDateFrom;
        if (s.txDateTo) opts.to = s.txDateTo;
        if (fS && fS !== "Any") opts.status = fS === "Paid" ? "settled" : fS.toLowerCase();
        api.exportOrdersCsv(opts).then(() => toast("Export started")).catch(e => toast(e.message || "Export failed"));
        return;
      }
      toast("transactions-nov-2026.csv exported · " + txVis.length + " rows");
    };
    out.txDateFrom = s.txDateFrom || ""; out.txDateTo = s.txDateTo || "";
    out.setTxDateFrom = e => this.setState({ txDateFrom: e.target.value, txPage: 0 });
    out.setTxDateTo = e => this.setState({ txDateTo: e.target.value, txPage: 0 });
    out.txApplyDates = () => { this.setState({ txPage: 0 }); this.epReloadOrders(); };
    out.txReset = () => this.setState({ txView: "all", txType: "All", txStatus: "Any", txDir: "Any", txCur: "Any", txCorr: "Any", txMethod: "Any", txQ: "", txRange: "Last 30 days", txDateFrom: "", txDateTo: "", txPage: 0 });
    out.xbNote = "Saved view of Transactions: " + all.length + " of " + TX.length + " transactions are international payouts, withdrawals and conversions.";
    out.goTxAbroad = go("transactions", { txView: "abroad", txType: "All" });
    out.xbCutoffNote = "Bank payouts to China funded after 15:00 China time pay out the next business day. " + (HOME.cur === "KES" ? "Corridors other than USDC to Kenya are in pilot." : "All corridors from " + HOME.country + " are in pilot.");
    out.xbShow = (s.scope || "both") !== "local";
    const ck = CK.find(x => x.id === s.ckSel);
    out.ckOpen = !!ck; out.ckClose = () => this.setState({ ckSel: null });
    if (ck) { out.ckTitle = ck.id + " · " + ck.src; out.ckRows = [kv("Status", ck.st), kv("Payer", ck.payer), kv("Method", ck.m), kv("Amount", xfmt(ck.amt, ck.cur), true, true), kv("Fee", xfmt(ck.fee, ck.cur), true), kv("Settlement amount", xfmt(ck.amt - ck.fee, ck.cur), true, true), kv("Date", ck.date + ", " + ck.time)]; out.ckCanRefund = ck.st === "Paid"; out.ckRefund = () => this.setState({ ckSel: null, rf: { kind: "ck", id: ck.id, mode: "full", amt: "", reason: "Customer request", max: ck.amt, cur: ck.cur } }); }

    /* refund / return */
    const rf = s.rf;
    out.rfOpen = !!rf; out.rfClose = () => this.setState({ rf: null });
    if (rf) {
      out.rfTitle = rf.kind === "ck" ? "Refund customer" : rf.col ? "Refund remitter" : "Request return from beneficiary bank";
      out.rfNote = rf.kind === "ck" ? "Goes back to the payer on the method they used." : rf.col ? "Sent back to the remitter's account in their currency at today's rate." : "We ask the receiving bank to return the funds. It can take up to 10 business days and needs the beneficiary's consent.";
      out.rfModes = [["full", "Full"], ["partial", "Partial"]].map(([m, l]) => ({ label: l, onClick: () => this.setState({ rf: Object.assign({}, rf, { mode: m }) }), style: "flex: 1; padding: 8px 12px; border: 0; border-radius: 7px; cursor: pointer; font-size: 12.5px; font-weight: 600; background: " + (rf.mode === m ? "var(--panel)" : "transparent") + "; color: " + (rf.mode === m ? "var(--ink)" : "var(--muted)") }));
      out.rfPartial = rf.mode === "partial"; out.rfAmt = rf.amt || ""; out.setRfAmt = e => this.setState({ rf: Object.assign({}, rf, { amt: e.target.value }) });
      out.rfMax = "Up to " + xfmt(rf.max || 0, rf.cur || "KES");
      out.rfReason = rf.reason; out.setRfReason = e => this.setState({ rf: Object.assign({}, rf, { reason: e.target.value }) });
      const ok = rf.mode === "full" || (Number(String(rf.amt).replace(/[^0-9.]/g, "")) > 0 && Number(String(rf.amt).replace(/[^0-9.]/g, "")) <= (rf.max || 0));
      out.rfStyle = btn1(!ok); out.rfCta = rf.kind === "xb" && !rf.col ? "Send return request" : "Confirm refund";
      out.rfConfirm = () => { if (!ok) return; if (rf.kind === "ck") this.setState(st => ({ rf: null, salesOv: Object.assign({}, st.salesOv, { [rf.id]: "Refunded" }) })); else if (rf.col) this.setState(st => ({ rf: null, xpOver: Object.assign({}, st.xpOver, { [rf.id]: "Refunded" }) })); else this.setState({ rf: null }); toast(rf.kind === "xb" && !rf.col ? "Return request sent for " + rf.id + ". We update the payment when the bank responds." : rf.id + " refunded" + (rf.mode === "partial" ? " in part" : "") + ". Reason: " + rf.reason + "."); };
    }

    /* detail extras */
    const sel = all.find(p => p.id === s.xpSel) || all[0];
    if (sel) {
      const isNew = (s.xpNew || []).some(p => p.id === sel.id); const c = XCOR[sel.corr]; const k = xcalc(sel.corr, sel.send, sel.j, sel.fee);
      const isCol = typeof sel.party === "string" && sel.party[0] === "r"; const outb = typeof sel.party === "number";
      out.xdCanFund = isNew && sel.status === "Awaiting funds" && payOk;
      out.xdFund = () => this.setState({ wiz: { step: 6, dir: sel.dir || (outb ? "pay" : sel.corr === "USDC-KE" ? "withdraw" : "convert"), corr: sel.corr, amt: String(sel.send), mode: "send", ben: outb ? sel.party : null, purpose: "GDS · Payment for goods", inv: true, pin: "", fund: "bal", id: sel.id } });
      out.xdCanApprove = sel.status === "Awaiting approval"; out.xdApprove = () => this.xApprove(sel.id);
      out.xdCanRefund = sel.status === "Settled" && (outb || isCol);
      out.xdRefundLabel = isCol ? "Refund remitter" : "Request return";
      out.xdRefund = () => this.setState({ rf: { kind: "xb", id: sel.id, mode: "full", amt: "", reason: isCol ? "Duplicate payment" : "Paid to wrong account", col: isCol, max: isCol ? k.recv : sel.send, cur: isCol ? c.to : c.from } });
      const ttl = s.xqTtl == null ? 30 : s.xqTtl;
      out.xdLockShow = isNew && sel.status === "Awaiting funds"; out.xdLockLabel = "Quote locked · 0:" + String(ttl).padStart(2, "0");
      out.xdCutoff = c.cutoff; out.xdFormula = "Received = (Sent − Fee) × Rate. Total cost = Fee + Spread (" + k.sp.toFixed(2) + "% of sent).";
      if (sel.status === "Settled") out.popRows = (r.popRows || []).concat([kv("Delivered", sel.date + ", 2026 · " + ((r.xdLegs || [])[4] || {}).time + " EAT", true)]);
    }
    out.xdActions = !!sel;

    /* wizard extras */
    const W = s.wiz;
    if (W) {
      const np = (s.xpNew || []).find(p => p.id === W.id);
      out.wz6Wait = W.step === 6 && !!np && np.status === "Awaiting approval"; out.wz6Fund = W.step === 6 && !out.wz6Wait;
      if (out.wz6Wait) { out.wzPrimLabel = "Done"; out.wzPrim = () => this.setState({ wiz: null }); out.wzPrimDisabled = false; out.wzPrimStyle = btn1(false) + "; flex: 1 1 200px"; out.wzLockShow = false; out.wzTitle = W.id; }
      out.wzLimitShow = W.step === 2 || W.step === 5; out.wzLimitErrShow = !!r.wzLimitErr && (W.step === 2 || W.step === 5);
    }

    /* beneficiaries */
    out.benRows = (r.benRows || []).map(b => Object.assign({}, b, { canPay: b.canPay && payOk && b.cur !== "USDC", pay: e => { if (e && e.stopPropagation) e.stopPropagation(); b.pay(); } }));
    out.awCur = "KES"; out.setAwCur = () => {};
    out.isBenD = V === "bendetail" && allBens[s.benSel] != null;
    if (out.isBenD) {
      const b = allBens[s.benSel]; const st = b.status;
      out.bd = { name: b.name, flag: flagSt(b.cc), country: b.countryName, status: st, pillStyle: st === "Verified" ? pill("var(--ok-bg)", "var(--ok-text)") : st === "Pending" ? pill("var(--warn-bg)", "var(--warn-text)") : pill("var(--bad-bg)", "var(--bad-text)") };
      out.bdRows = [kv("Rail", b.rail), kv("Account", b.acct, true), kv("Currency", b.cur, true), kv("Name check", b.match), kv("Added", "Mar 2026")];
      out.bdBlocked = st === "Blocked"; out.bdPending = st === "Pending";
      const hist = all.filter(p => p.party === s.benSel);
      out.bdHist = row ? hist.map(row) : []; out.bdHistHas = hist.length > 0; out.bdHistEmpty = !out.bdHistHas;
      out.bdCanPay = st !== "Blocked" && payOk && !!CUR2COR[b.cur];
      out.bdPay = () => this.xOpenWiz({ step: 2, dir: b.cur === HOME.cur ? "local" : "pay", corr: CUR2COR[b.cur], ben: s.benSel });
      out.bdBack = go("bens");
    }

    /* wallets */
    out.isWallets = false; out.isWalletsGated = false; out.isWalletsX = V === "wallets";
    const inc = all.filter(p => XCOR[p.corr].to === HOME.cur && p.corr !== "LOCAL" && (p.status === "Converting" || p.status === "Settling")).reduce((t, p) => t + xcalc(p.corr, p.send, p.j, p.fee).recv, 0);
    const held = all.filter(p => XCOR[p.corr].from === HOME.cur && (p.status === "On hold" || p.status === "Awaiting approval")).reduce((t, p) => t + p.send, 0);
    const sw = (s.apiConnected ? s.realStablecoinWallet : null) || {};
    const settleDraft = s.settleDraft || {};
    const swKnown = !!(sw.present != null);
    const swPresent = !!(sw.present && (sw.address || sw.wallet_address));
    const settleNet = (settleDraft.network || sw.network || "").toLowerCase();
    const settleAddr = settleDraft.wallet_address != null ? settleDraft.wallet_address : (sw.address || sw.wallet_address || "");
    const netOpts = (sw.allowed_networks && sw.allowed_networks.length)
      ? sw.allowed_networks
      : ["base", "polygon", "stellar", "arbitrum", "scroll", "evm"];
    /* Not live on-chain — sum of settled collect USDC from ElementPay orders. */
    const settledUsdc = s.apiConnected
      ? (s.realTx || []).filter(x => x.st === "Paid" && String(x.token || "USDC").toUpperCase().indexOf("USDT") < 0)
          .reduce((t, x) => t + (Number(x.cryptoAmt) || 0), 0)
      : 0;
    const settledUsdcLabel = settledUsdc > 0
      ? (settledUsdc >= 1000 ? settledUsdc.toLocaleString("en-US", { maximumFractionDigits: 2 }) : settledUsdc.toFixed(2))
      : "0.00";
    out.stablecoinWallet = swPresent ? {
      name: "USDC settlement",
      asset: "USDC",
      balance: settledUsdcLabel,
      balanceStyle: "font: var(--type-hero-bal); font-variant-numeric: tabular-nums; font-feature-settings: \"cv11\",\"ss01\"",
      caption: "Settled via ElementPay · " + String(settleNet || "network").toUpperCase(),
      address: settleAddr || "",
      network: settleNet,
    } : null;
    out.stablecoinEmpty = s.apiConnected && swKnown && !swPresent;
    out.settleAddr = settleAddr;
    out.setSettleAddr = e => this.setState({ settleDraft: Object.assign({}, settleDraft, { wallet_address: e.target.value }) });
    out.settleNetwork = settleNet;
    /* Backward-compat aliases used by existing one-line markup bindings. */
    out.settleAddress = settleAddr;
    out.setSettleAddress = out.setSettleAddr;
    out.setSettleNetwork = n => this.setState({ settleDraft: Object.assign({}, settleDraft, { network: String(n || "").toLowerCase() }) });
    out.settleNetworkOpts = netOpts.map(n => ({
      label: String(n).toUpperCase(),
      style: chipSt(settleNet === n),
      onClick: () => this.setState({ settleDraft: Object.assign({}, settleDraft, { network: n }) }),
    }));
    out.createStablecoinWallet = (opts) => {
      if (!s.apiConnected) { toast("Sign in to save a settlement wallet"); return; }
      const forceEdit = !!(opts && opts.edit);
      const addr = String((s.settleDraft && s.settleDraft.wallet_address) || settleAddr || "").trim();
      const net = String((s.settleDraft && s.settleDraft.network) || settleNet || "base").trim().toLowerCase();
      this.setState({
        modal: "settle",
        settleEditing: forceEdit || !!swPresent,
        settleBusy: false,
        settleError: "",
        settleDraft: {
          wallet_address: addr,
          network: net || "base",
        },
      });
    };
    out.fiatComingSoon = ["KES", "NGN", "TZS", "UGX", "RWF"].map(c => ({
      cur: c, name: c + " · Coming soon", disabled: true, tag: "Coming soon",
      tagStyle: tagSt("On request"), onClick: () => {},
    }));
    out.fiatRows = out.fiatComingSoon;
    out.coinRows = swPresent ? [{
      cur: "USDC", name: "USDC settlement", chain: String(settleNet || "").toUpperCase(),
      avail: settledUsdcLabel + " USDC",
      addr: settleAddr || "",
    }] : [];
    /* Top-up of custodial balances is deferred; settlement address is the collect destination. */
    out.wTopUpStyle = btn1(true);
    out.wTopUp = () => {
      toast("Add money is coming later — set your settlement address for payment-link collect.");
    };
    /* Aggregator top-up steps: pick chain → deposit address / QR / copy / warning. */
    const tuChains = (s.topUpChains && s.topUpChains.length ? s.topUpChains : s.realTopUpChains) || [];
    out.topUpApiMode = !!(s.apiConnected && s.modal === "topup");
    out.topUpStep = s.topUpStep || 1;
    out.topUpChainCards = (Array.isArray(tuChains) ? tuChains : []).map(c => {
      const id = c.id || c.chain || c.key || c.name;
      const label = c.label || c.name || id;
      const on = (s.topUpChain || "") === id;
      return {
        label, note: c.asset || c.token || "USDC",
        onClick: () => this.setState({ topUpChain: id, topUpDeposit: null, topUpStep: 2 }),
        style: "flex: 1 1 140px; display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: 10px; cursor: pointer; text-align: left; border: 1px solid " + (on ? "var(--indigo)" : "var(--border-strong)") + "; background: " + (on ? "var(--indigo-tint)" : "var(--panel)"),
      };
    });
    out.topUpPickChain = !!out.topUpApiMode && (s.topUpStep || 1) === 1;
    out.topUpShowDeposit = !!out.topUpApiMode && (s.topUpStep || 1) >= 2;
    out.topUpLoadDeposit = () => {
      const chain = s.topUpChain;
      if (!chain) { toast("Pick a network"); return; }
      api.topUpDepositAddress(chain).then(d => {
        const addr = (d && (d.address || d.deposit_address)) || "";
        const memo = (d && (d.memo || d.tag)) || "";
        this.setState({ topUpDeposit: d || {}, topUpStep: 3 });
        toast(addr ? "Deposit address ready" : "No address returned");
      }).catch(e => toast(e.message || "Could not load deposit address"));
    };
    const dep = s.topUpDeposit || {};
    out.topUpAddress = dep.address || dep.deposit_address || "";
    out.topUpMemo = dep.memo || dep.tag || "";
    out.topUpMin = dep.min_amount || dep.minimum || "1.00 USDC";
    out.topUpEta = dep.eta || dep.credit_eta || "Usually under 2 minutes after confirmation";
    out.topUpNetFee = dep.network_fee || dep.fee || "Network fee paid by you on send";
    out.topUpWarning = "Only send USDC on " + (s.topUpChain || "the selected network") + ". Anything else is unrecoverable.";
    out.topUpCopyAddr = () => { try { navigator.clipboard.writeText(out.topUpAddress); } catch (e) {} toast("Address copied"); };
    out.topUpCopyMemo = () => { if (!out.topUpMemo) return; try { navigator.clipboard.writeText(out.topUpMemo); } catch (e) {} toast("Memo copied"); };
    out.topUpQrCells = (() => {
      const seed = String(out.topUpAddress || s.topUpChain || "x");
      const N = 21, cells = [];
      let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const finder = (x < 7 && y < 7) || (x > N - 8 && y < 7) || (x < 7 && y > N - 8);
        let on;
        if (finder) { const fx = x > N - 8 ? x - (N - 7) : x, fy = y > N - 8 ? y - (N - 7) : y; const r = Math.max(Math.abs(fx - 3), Math.abs(fy - 3)); on = r === 3 || r <= 1; }
        else on = ((x * 11 + y * 5 + h) % 3 === 0);
        cells.push({ style: "border-radius: 1px; background: " + (on ? "#12102a" : "transparent") });
      }
      return cells;
    })();
    out.topUpHasAddr = !!out.topUpAddress;
    if (out.topUpApiMode) {
      out.topupSteps = [];
      out.topUpSources = [];
      out.topUpSummary = [];
      out.topUpCta = "";
      out.flowCountries = [];
    }    out.wSendStyle = btn2(!payOk); out.wSend = payOk ? (r.openSend || noop) : () => toast(blockMsg);
    out.wTransferStyle = btn2(!payOk); out.wTransfer = payOk ? (r.openTransfer || r.openSend || noop) : () => toast(blockMsg);
    out.wWithdrawStyle = btn2(!payOk || (s.apiConnected && !swPresent));
    out.wWithdraw = () => {
      if (!payOk) { toast(blockMsg); return; }
      if (s.apiConnected && !swPresent) {
        toast("Set a settlement wallet address and network in Wallets before paying out");
        return;
      }
      if (s.apiConnected) {
        const homeCc = String(countryFromCurrency(HOME.cur, MARKETS) || HOME.cc || "KE").toUpperCase();
        this.epRefreshPartnerCorridor(HOME.cur, "OffRamp", { country: homeCc, force: true, toast: true });
        /* Wallets → Pay out starts a fresh withdrawal (unlike Move money reopen). */
        this._bumpPayoutReq();
        this.setState({
          wa: {
            tab: "withdraw", acc: "settle", amt: "", wm: "mobile", wprov: "", wphone: "", wacct: "", wacctName: "", stage: "",
            wcur: HOME.cur,
            wcc: homeCc,
          },
          payoutDeposit: null,
          payoutAcceptPending: false,
          partnerQuoteId: null,
          payoutQuote: null,
          payoutPreviewToken: null,
          payoutQuoteExpired: false,
        });
        return;
      }
      this.xOpenWiz({ step: 2, dir: "withdraw", corr: "USDC-KE", amt: "5,000" });
    };
    out.wTitle = payOk ? "" : blockMsg;
    out.wPaused = acct === "paused" && !sbx; out.wZero = zero && !E;
    /* One banner on Wallets: merge paused + verification empties. */
    out.wBanShow = !!(out.wPaused || out.wZero);
    out.wBanText = out.wPaused
      ? "Payouts are paused. Send, Withdraw and transfers out are off. Top up and collections keep working."
      : (out.wZero ? "Live balances show once your business is verified and a funding account is open." : "");
    out.wBanStyle = "font-size: 12.5px; font-weight: 600; padding: 11px 14px; border-radius: 10px; background: " + (out.wPaused ? "var(--bad-bg)" : "var(--warn-bg)") + "; color: " + (out.wPaused ? "var(--bad-text)" : "var(--warn-text)");
    out.wPaused = false; out.wZero = false; /* markup uses wBanShow only */
    const LG = [];
    all.forEach(p => { const k = xcalc(p.corr, p.send, p.j, p.fee); const c = k.c; const fin = ["Settled", "Converting", "Settling"].indexOf(p.status) >= 0;
      const ty = typeof p.party === "number" ? "Payouts" : p.party === "own" ? (p.dest || (p.corr === "USDC-KE" && !p.conv) ? "Withdrawals" : "Conversions") : "Payments";
      if (ty === "Payments") LG.push({ date: p.date, time: p.time, desc: "Collection from " + party(p), ty, cur: HOME.cur, amt: fin ? k.recv : 0, st: p.status, id: p.id });
      else { LG.push({ date: p.date, time: p.time, desc: (ty === "Payouts" ? "Payout to " : ty === "Withdrawals" ? "Withdrawal · " : "Conversion · ") + party(p), ty, cur: c.from, amt: fin ? -(p.send - k.fee) : 0, st: p.status, id: p.id }); if (fin) LG.push({ date: p.date, time: p.time, desc: "Fee · " + p.id, ty: "Fees", cur: c.from, amt: -k.fee, st: p.status, id: p.id }); }
    });
    if (!zero) (s.topups || []).forEach(t => LG.unshift({ date: "Nov 8", time: t.time, desc: "Added money · " + t.method, ty: "Payments", cur: t.cur, amt: t.amt, st: "Settled", id: "" }));
    const run = { [HOME.cur]: balZero ? 0 : bal.KES, USDC: balZero ? 0 : bal.USDC };
    LG.forEach(e => { e.after = run[e.cur] || 0; run[e.cur] = (run[e.cur] || 0) - e.amt; });
    const lm = s.lgMonth || "Nov", lc = s.lgCur || "All", lt = s.lgType || "All";
    const lgVis = LG.filter(e => (lm === "All" || e.date.indexOf(lm) === 0) && (lc === "All" || e.cur === lc) && (lt === "All" || e.ty === lt));
    out.lgMonths = [["Nov", "November 2026"], ["Oct", "October 2026"], ["All", "All time"]].map(([m, l]) => ({ label: l, onClick: () => this.setState({ lgMonth: m }), style: chipSt(lm === m) }));
    out.lgCurs = ["All", HOME.cur, "USDC"].map(c => ({ label: c, onClick: () => this.setState({ lgCur: c }), style: chipSt(lc === c) }));
    out.lgTypes = ["All", "Payments", "Payouts", "Conversions", "Fees", "Withdrawals"].map(t => ({ label: t, onClick: () => this.setState({ lgType: t }), style: tabSt(lt === t) }));
    out.lgRows = lgVis.map(e => { const stp = XST[e.st]; const done = e.amt !== 0; return { date: e.date + ", " + e.time, desc: e.desc, ty: e.ty, amt: done ? (e.amt > 0 ? "+ " : "− ") + xfmt(Math.abs(e.amt), e.cur) : "Not moved", amtStyle: MONO + "font-size: 12.5px; font-weight: 600; text-align: right; white-space: nowrap; color: " + (!done ? "var(--faint)" : e.amt > 0 ? "var(--ok-text)" : "var(--ink)"), after: xfmt(e.after, e.cur), st: e.st, pillStyle: pill(stp.bg, stp.fg), open: go("xdetail", { xpSel: e.id }) }; });
    out.lgHas = lgVis.length > 0; out.lgEmpty = !out.lgHas; out.lgFooter = lgVis.length + " of " + LG.length + " movements";
    out.lgExport = f => () => toast("ledger-" + lm.toLowerCase() + "-2026." + f + " exported");
    out.lgCsv = out.lgExport("csv"); out.lgXlsx = out.lgExport("xlsx"); out.lgPdf = out.lgExport("pdf");
    out.awThreshold = s.awThreshold || HOME.thr.toLocaleString("en-US"); out.setAwThreshold = e => this.setState({ awThreshold: e.target.value });
    out.awSchedule = s.awSchedule || "Weekly, Monday"; out.setAwSchedule = e => this.setState({ awSchedule: e.target.value });
    /* No payout destination exists until the merchant adds one — do not name a
       bank account they never configured. */
    out.awDest = s.awDest || "Not set"; out.setAwDest = e => this.setState({ awDest: e.target.value });
    /* Off until the merchant turns it on. Overview already reports "No automatic
       withdrawal scheduled"; defaulting this On contradicted it. */
    out.awOnLabel = s.awOn ? "On" : "Off"; out.awToggle = () => this.setState({ awOn: !s.awOn });
    out.awTrack = "position: relative; width: 34px; height: 20px; flex-shrink: 0; border-radius: 999px; background: " + (s.awOn ? "var(--indigo)" : "var(--border-strong)");
    out.awKnob = "position: absolute; top: 2px; left: " + (s.awOn ? "16px" : "2px") + "; width: 16px; height: 16px; border-radius: 999px; background: #fff";
    out.awSave = () => toast("Automatic withdrawal saved: above KES " + (s.awThreshold || "1,000,000") + ", " + (s.awSchedule || "Weekly, Monday") + ", to " + (s.awDest || "Not set"));
    out.homeCur = HOME.cur; out.homeDest = HOME.dest;
    /* The design listed three "Verified" payout destinations the merchant
       never added. There is no destinations feed yet, so this starts empty. */
    out.destRows = [];
    out.destAdd = () => { this.setState({ destNew: (s.destNew || []).concat(["Bank ••••" + (2210 + (s.destNew || []).length)]) }); toast("Destination added. It can receive payouts after the 24-hour cooling-off."); };

    /* bell + feedback + workspace */
    const NT = [];
    if (s.apiConnected) {
      /* Real feed from GET /users/me/notifications. The verification prompt is
         still derived locally because it reflects KYB state, not a notification. */
      if (acct !== "live") NT.push(["Verification", r.banTitle || "Verification", r.banNote || "", openKyb()]);
      (s.realNotifs || []).forEach(n => NT.push([n.title || "Notification", n.body || n.title || "", n.when || "", () => {}]));
    } else {
        if (acct !== "live") NT.push(["Verification", r.banTitle || "Verification", r.banNote || "", openKyb()]);
    all.filter(p => p.status === "Awaiting approval").forEach(p => NT.push(["Approvals", "Approval needed · " + p.id, xfmt(p.send, XCOR[p.corr].from) + " to " + party(p), go("xdetail", { xpSel: p.id })]));
    all.filter(p => p.status === "Awaiting funds").forEach(p => NT.push(["Quotes", "Quote expired · " + p.id, "We requote when funds land", go("xdetail", { xpSel: p.id })]));
    all.filter(p => p.status === "Failed").slice(0, 2).forEach(p => NT.push(["Payments", p.id + " failed", "Rejected by the receiving bank", go("xdetail", { xpSel: p.id })]));
    all.filter(p => p.status === "Settled").slice(0, 3).forEach(p => NT.push(["Payments", p.id + " delivered", xfmt(xcalc(p.corr, p.send, p.j, p.fee).recv, XCOR[p.corr].to) + " to " + party(p), go("xdetail", { xpSel: p.id })]));
    /* Demo partner/connect/catalog/billing/webhook bell rows removed. */
    }

    const rd = s.nRead || []; const nf = s.nFilter || "All";
    const unread = NT.filter(n => rd.indexOf(n[1]) < 0).length;
    out.bellCount = unread ? String(unread) : ""; out.bellHasCount = unread > 0;
    out.bellToggle = () => this.setState(Object.assign({}, close, { bellOpen: !s.bellOpen })); out.bellOpen = !!s.bellOpen;
    out.bellFilters = ["All", "Payments", "Approvals", "Quotes", "Verification", "Webhooks", "Partners", "Connect", "Billing"].map(f => ({ label: f, onClick: () => this.setState({ nFilter: f }), style: chipSt(nf === f).replace("padding: 6px 11px", "padding: 4px 9px") }));
    const NV = NT.filter(n => nf === "All" || n[0] === nf);
    out.bellItems = NV.map(([kind, title, note, act]) => ({ kind, title, note, dotStyle: "width: 8px; height: 8px; margin-top: 6px; flex-shrink: 0; border-radius: 999px; background: " + (rd.indexOf(title) < 0 ? "var(--indigo)" : "transparent"), onClick: () => { this.setState({ nRead: rd.concat([title]) }); act(); } }));
    out.bellEmpty = NV.length === 0;
    out.bellReadAll = () => this.setState({ nRead: NT.map(n => n[1]) });
    out.fbToggle = () => this.setState(Object.assign({}, close, { fbOpen: !s.fbOpen })); out.fbOpen = !!s.fbOpen;
    out.fbText = s.fbText || ""; out.setFbText = e => this.setState({ fbText: e.target.value });
    out.fbSend = () => { if (!(s.fbText || "").trim()) { toast("Write a line first"); return; } this.setState({ fbOpen: false, fbText: "" }); toast("Sent to the product team. Thank you."); };
    out.wsToggle = () => this.setState(Object.assign({}, close, { wsOpen: !s.wsOpen })); out.wsOpen = !!s.wsOpen;
    /* Linked accounts parked — workspace “add” goes nowhere useful for now. */
    out.wsAdd = () => toast("Linked accounts are coming later.");

    /* settings — keep Identity / Branding / Money / Methods / Notifications only.
       Team, Security, Fees, Data, Compliance, Activity parked (see DEFERRED_FEATURES.md). */
    const SETTINGS_LIVE = { identity: 1, branding: 1, money: 1, methods: 1, alerts: 1 };
    const SETTINGS_PARKED = ["team", "security", "fees", "data", "compliance", "activity"];
    let stb = s.settingsTab || "identity";
    if (V === "settings" && !SETTINGS_LIVE[stb]) {
      stb = "identity";
      if (!this._settingsParkRedirectQueued) {
        this._settingsParkRedirectQueued = true;
        Promise.resolve().then(() => {
          this._settingsParkRedirectQueued = false;
          if (SETTINGS_PARKED.indexOf(this.state.settingsTab) >= 0) this.setState({ settingsTab: "identity" });
        });
      }
    }
    out.settingsTabs = [["identity", "Identity"], ["money", "Money"], ["methods", "Payment methods"], ["alerts", "Notifications"], ["branding", "Branding"]].map(([id, label]) => ({ label, onClick: () => this.setState({ settingsTab: id, settingsDirty: !!this.state.identityDirty }), style: "flex-shrink: 0; padding: 10px 12px; border: 0; border-bottom: 2px solid " + (stb === id ? "var(--indigo)" : "transparent") + "; background: transparent; cursor: pointer; font-size: 13px; white-space: nowrap; font-weight: " + (stb === id ? "600" : "500") + "; color: " + (stb === id ? "var(--ink)" : "var(--muted)") }));
    out.tabTeam = false; out.tabAlerts = V === "settings" && stb === "alerts";
    out.tabCompliance = false; out.tabActivity = false;
    ["team", "security", "fees", "data"].forEach(t => { out["st_" + t] = false; });
    ["alerts", "branding"].forEach(t => { out["st_" + t] = V === "settings" && stb === t; });
    out.settingsDirty = (!!s.settingsDirty && ["identity", "money", "methods", "alerts", "branding"].indexOf(stb) >= 0) || (!!s.identityDirty && V === "settings");
    out.markSettingsDirty = () => { if (!s.settingsDirty) this.setState({ settingsDirty: true }); };
    out.settingsBarClick = e => this.epSettingsBar(e);
    const ROLES = ["Owner", "Admin", "Finance", "Operations", "Developer", "Read-only"];
    out.roleHead = ROLES.map(x => ({ label: x }));
    out.permRows = [["View payments", [1, 1, 1, 1, 1, 1]], ["Create payments", [1, 1, 1, 1, 0, 0]], ["Approve payments", [1, 1, 1, 0, 0, 0]], ["Manage beneficiaries", [1, 1, 1, 1, 0, 0]], ["API keys and webhooks", [1, 1, 0, 0, 1, 0]], ["Manage team", [1, 1, 0, 0, 0, 0]], ["Change settings", [1, 1, 0, 0, 0, 0]]].map(([label, v]) => ({ label, cells: v.map(x => ({ mark: x ? "✓" : "–", style: "text-align: center; padding: 9px 8px; border-top: 1px solid var(--line); font-size: 13px; font-weight: 600; color: " + (x ? "var(--ok-text)" : "var(--faint)") })) }));
    const teamLive = !!(s.apiConnected && s.realTeam && Array.isArray(s.realTeam.members) && s.realTeam.members.length);
    const youEmail = s.realUserEmail || s.authEmail || "";
    out.members = (teamLive
      ? s.realTeam.members.map(m => [m.name || String(m.email || "").split("@")[0] || "Teammate", m.email || "", m.role || "Member", m.status || "Active", m.mfa_enabled])
      : (s.apiConnected || s.sessionBooting ? [[youEmail ? youEmail.split("@")[0] : "You", youEmail, "Owner", "Active"]] : E ? [] : [["Achieng Odhiambo", "achieng@acme.co", "Owner", "Active"], ["Grace Wanjiru", "grace@acme.co", "Finance", "Active"], ["Brian Mutua", "brian@acme.co", "Operations", "Active"], ["Dev team", "dev@acme.co", "Developer", "Active"], ["Wanjiku Kamau", "wanjiku@acme.co", "Read-only", "Invite pending"]])
    ).map(([name, email, role, st, mfaOn]) => ({
      name, email, role, st,
      stStyle: st === "Active" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--warn-bg)", "var(--warn-text)"),
      initials: ((name || email || "?").trim()[0] || "?").toUpperCase(),
      avatarStyle: "width: 30px; height: 30px; border-radius: 999px; flex-shrink: 0; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: var(--indigo-tint); color: var(--indigo-text)",
      roleStyle: "display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 999px; background: var(--surface); color: var(--ink); font-size: 12px; font-weight: 600",
      keys: "—",
      mfa: typeof mfaOn === "boolean" ? (mfaOn ? "On" : "Off") : (s.apiConnected && s.realMfa && youEmail && String(email || "").toLowerCase() === youEmail.toLowerCase() ? (s.realMfa.enabled ? "On" : "Off") : "—"),
      active: st,
    }));
    out.inviteMember = () => this.setState({ modal: "invite" });
    out.apprThr = s.apprThrTxt != null ? s.apprThrTxt : HOME.thr.toLocaleString("en-US");
    out.setApprThr = e => { const v = e.target.value; const n = Number(v.replace(/[^0-9]/g, "")); this.setState({ apprThrTxt: v, apprThreshold: n || 1e6, settingsDirty: true }); };
    out.apprWho = s.apprWho || "Owner"; out.setApprWho = e => this.setState({ apprWho: e.target.value, settingsDirty: true });
    out.apprBulkLabel = s.apprBulk === false ? "Off" : "On"; out.apprBulkToggle = () => this.setState({ apprBulk: s.apprBulk === false, settingsDirty: true });
    out.apprBulkTrack = "position: relative; width: 34px; height: 20px; flex-shrink: 0; border-radius: 999px; background: " + (s.apprBulk === false ? "var(--border-strong)" : "var(--indigo)");
    out.apprBulkKnob = "position: absolute; top: 2px; left: " + (s.apprBulk === false ? "2px" : "16px") + "; width: 16px; height: 16px; border-radius: 999px; background: #fff";
    /* Security tab parked — never show fabricated sessions/logins when signed in. */
    out.sessions = [];
    out.logins = [];
    out.passkeyAdd = () => toast("Passkey added for this device");
    const NOTE = s.notif || {};
    if (s.apiConnected && s.realNotifPrefs) {
      /* Real preferences: GET/PATCH /users/me/notification-preferences. The backend
         owns the category list, so render from it rather than a hardcoded array. */
      const prefs = s.realNotifPrefs.prefs || {};
      const cats = s.realNotifPrefs.categories || {};
      out.notifRows = Object.keys(cats).map(key => ({
        ev: cats[key],
        cells: [["email", "email"], ["in_app", "app"]].map(([field]) => {
          const on = !!((prefs[key] || {})[field]);
          return { label: on ? "On" : "Off", style: chipSt(on).replace("padding: 6px 11px", "padding: 4px 10px"), onClick: () => {
            const next = JSON.parse(JSON.stringify(prefs));
            next[key] = Object.assign({}, next[key], { [field]: !on });
            this.setState({ realNotifPrefs: Object.assign({}, s.realNotifPrefs, { prefs: next }) });
            api.patch("/users/me/notification-preferences", { [key]: { [field]: !on } })
              .catch(e => { this.setState({ realNotifPrefs: s.realNotifPrefs }); this.xToast("Could not save the preference: " + (e.message || "")); });
          } };
        })
      }));
    } else
    out.notifRows = ["Payment delivered", "Payment failed", "Approval needed", "Quote expiring", "Verification update", "Webhook failing", "Payouts paused"].map(ev => ({ ev, cells: ["email", "app"].map(ch => { const key = ev + ":" + ch; const on = NOTE[key] !== false; return { label: on ? "On" : "Off", style: chipSt(on).replace("padding: 6px 11px", "padding: 4px 10px"), onClick: () => this.setState({ notif: Object.assign({}, NOTE, { [key]: !on }), settingsDirty: true }) }; }) }));
    const bc = s.brandColor || "#4339ca";
    out.brandSwatches = ["#4339ca", "#0f766e", "#b45309", "#be123c"].map(c => ({ style: "width: 30px; height: 30px; border-radius: 8px; cursor: pointer; background: " + c + "; border: 2px solid " + (bc === c ? "var(--ink)" : "transparent") + "; box-shadow: 0 0 0 2px var(--panel) inset", onClick: () => this.setState({ brandColor: c, settingsDirty: true }) }));
    out.brandName = s.brandName != null ? s.brandName : (s.realBizName || s.bizName || ""); out.setBrandName = e => this.setState({ brandName: e.target.value, settingsDirty: true });
    out.brandSupport = s.brandSupport != null ? s.brandSupport : (s.realUserEmail || s.authEmail || ""); out.setBrandSupport = e => this.setState({ brandSupport: e.target.value, settingsDirty: true });
    out.brandMark = (out.brandName || "A").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
    out.brandMarkStyle = "width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; color: #fff; font-size: 12px; font-weight: 600; background: " + bc;
    out.brandPayStyle = "display: block; text-align: center; padding: 11px; border-radius: 10px; color: #fff; font-size: 13px; font-weight: 600; background: " + bc;
    out.dataExports = [];

    /* reference: quickstart + try it */
    out.refQuick = [["Authenticate", "curl https://api.elementpay.net/v1/balances \\\n  -H \"Authorization: Bearer $EP_SECRET_KEY\""], ["Create a quote", "curl https://api.elementpay.net/v1/quotes \\\n  -H \"Authorization: Bearer $EP_SECRET_KEY\" \\\n  -d corridor=KES-CNY -d send_amount=500000"], ["Create an order", "curl https://api.elementpay.net/v1/orders \\\n  -H \"Authorization: Bearer $EP_SECRET_KEY\" \\\n  -H \"Idempotency-Key: acme-po-5521\" \\\n  -d quote_id=Q-24120-A -d beneficiary_id=ben_01"], ["Get status", "curl https://api.elementpay.net/v1/orders/XB-24120 \\\n  -H \"Authorization: Bearer $EP_SECRET_KEY\""]].map(([title, code]) => ({ title, code, copy: () => { try { navigator.clipboard.writeText(code); } catch (e) {} toast(title + " copied"); } }));
    out.tryCorr = s.tryCorr || "KE-CN"; out.setTryCorr = e => this.setState({ tryCorr: e.target.value, tryRes: "" });
    out.tryAmt = s.tryAmt || "500000"; out.setTryAmt = e => this.setState({ tryAmt: e.target.value, tryRes: "" });
    out.tryRes = s.tryRes || "Send the request to see a firm quote."; 
    out.trySend = () => { const amt = Number(String(s.tryAmt || "500000").replace(/[^0-9.]/g, "")) || 0; const cid = s.tryCorr || "KE-CN"; const k = xcalc(cid, amt, 0); this.setState({ tryRes: "200 OK · 128 ms\n\n" + JSON.stringify({ id: "Q-" + Math.floor(24120 + Math.random() * 80) + "-A", corridor: k.c.from + "-" + k.c.to, send_amount: amt, send_currency: k.c.from, rate: Number(k.rate.toPrecision(6)), mid_market_rate: k.c.mid, spread_pct: k.sp, fee: k.fee, receive_amount: Math.round(k.recv * 100) / 100, receive_currency: k.c.to, expires_in: 30, status: k.c.tag === "Live" ? "live" : "pilot" }, null, 2) }); };

    /* bulk gating */
    const bs = s.bulkStage || "start";
    if (!payOk && (bs === "validated" || bs === "approved")) { out.bulkCtaStyle = btn1(true); out.bulkCtaAct = () => toast(blockMsg); out.bulkNote = blockMsg + ". You can upload and validate a file. Sending opens " + (acct === "paused" ? "when payouts resume." : "after verification, or in sandbox."); }


    /* wallets v2 + tx v2 + reports + settings */
    const segS = on => "padding: 6px 11px; border: 0; border-radius: 7px; cursor: pointer; white-space: nowrap; font-size: 12.5px; font-weight: " + (on ? "600" : "600") + "; background: " + (on ? "var(--panel)" : "transparent") + "; color: " + (on ? "var(--ink)" : "var(--muted)") + (on ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "");
    out.txViews = out.txViews.map(v => Object.assign({}, v, { seg: segS(v.style.indexOf("var(--indigo-text)") >= 0) }));
    out.txTypes = out.txTypes.map(t => Object.assign({}, t, { value: t.label }));
    out.txTypeVal = s.txType || "All"; out.setTxTypeSel = e => this.setState({ txType: e.target.value, txView: "all" });
    out.txRangeVal = s.txRange || "Last 30 days"; out.setTxRangeSel = e => this.setState({ txRange: e.target.value });
    const nF = ["txStatus", "txDir", "txCur", "txCorr", "txMethod"].filter(k2 => s[k2] && s[k2] !== "Any").length;
    out.txFiltOpen = !!s.txFiltOpen; out.txFiltToggle = () => this.setState({ txFiltOpen: !s.txFiltOpen });
    out.txFiltLabel = "Filters" + (nF ? " · " + nF : ""); out.txFiltStyle = chipSt(!!s.txFiltOpen || nF > 0).replace("padding: 6px 11px", "padding: 7px 12px; border-radius: 8px");
    out.txCorrOpts = ["Any"].concat(Object.keys(XCOR).filter(k2 => k2.indexOf("CV-") !== 0).map(k2 => XCOR[k2].name)).map(label => ({ label }));
    const hk = v => xfmt(v, HOME.cur);
    const swBal = (out.stablecoinWallet && out.stablecoinWallet.balance) || "0.00";
    const swAddr = (out.stablecoinWallet && out.stablecoinWallet.address) || "";
    const totK = s.apiConnected
      ? (Number(String(swBal).replace(/[^0-9.]/g, "")) || 0) * (XUSD[HOME.cur] || 130)
      : (balZero ? 0 : bal.KES);
    out.wTotal = s.apiConnected
      ? (out.stablecoinWallet ? (settledUsdcLabel + " USDC") : "No settlement yet")
      : hk(totK);
    out.wTotalNote = s.apiConnected
      ? (out.stablecoinWallet ? ("Settled via ElementPay · " + String((out.stablecoinWallet.network || "").toUpperCase() || "set") + (swAddr ? (" · " + swAddr.slice(0, 6) + "…" + swAddr.slice(-4)) : "")) : "Set address + network for payment-link collect")
      : "Demo balances";
    const coinI = a => "display: inline-grid; place-items: center; flex-shrink: 0; width: 26px; height: 26px; border-radius: 999px; color: #fff; font-size: 12px; font-weight: 600; background: #2775ca";
    const coming = ["KES", "NGN", "TZS", "UGX", "RWF"].map(c => ({
      title: c, sub: "Coming soon", isFiat: true, isCoin: false, disabled: true,
      avail: "—", inc: "—", held: "—", tag: "Coming soon",
      tagStyle: pill("var(--surface)", "var(--muted)"),
      open: () => {},
      badge: "display: grid; place-items: center; flex-shrink: 0; width: 30px; height: 30px; border-radius: 9px; color: var(--muted); font-size: 12px; font-weight: 600; background: var(--surface)",
      badgeTx: c, ttl: c, name: "Coming soon",
    }));
    const stableRow = out.stablecoinWallet ? [{
      title: "USDC settlement", sub: "Settled via ElementPay · " + String((out.stablecoinWallet.network || "").toUpperCase()), isFiat: false, isCoin: true, asset: "USDC", chain: String((out.stablecoinWallet.network || "")).toUpperCase(),
      avail: settledUsdcLabel + " USDC", inc: "—", held: "—", tag: "Live",
      tagStyle: pill("var(--ok-bg)", "var(--ok-text)"),
      icon: coinI("USDC"), iconTx: "$",
      open: () => this.setState({ coinSel: "sw" }),
      badge: "display: grid; place-items: center; flex-shrink: 0; width: 30px; height: 30px; border-radius: 9px; color: #fff; font-size: 14px; font-weight: 600; background: #2775ca",
      badgeTx: "$", ttl: "USDC settlement", name: "USDC · " + String((out.stablecoinWallet.network || "").toUpperCase()),
      addrFull: swAddr,
    }] : (s.apiConnected ? [{
      title: "USDC settlement", sub: "Address + network required", isFiat: false, isCoin: true, asset: "USDC", chain: "",
      avail: "Not set", inc: "—", held: "—", tag: "Set up",
      tagStyle: pill("var(--warn-bg)", "var(--warn-text)"),
      icon: coinI("USDC"), iconTx: "$",
      open: () => out.createStablecoinWallet(),
      badge: "display: grid; place-items: center; flex-shrink: 0; width: 30px; height: 30px; border-radius: 9px; color: #fff; font-size: 14px; font-weight: 600; background: #2775ca",
      badgeTx: "$", ttl: "USDC settlement", name: "Tap to set address + network",
      addrFull: "",
    }] : []);
    out.acctRows = stableRow.concat(coming);
    /* Do not append self-serve fiat accounts (accNew) — Coming soon only. */    const cs = s.coinSel;
    out.coinOpen = !!cs; out.coinClose = () => this.setState({ coinSel: null });
    if (cs === "sw" && out.stablecoinWallet) {
      out.coin = {
        isCoin: true, title: "USDC settlement", sub: "Settled via ElementPay · " + String((out.stablecoinWallet.network || "").toUpperCase()),
        icon: coinI("USDC"), iconTx: "$", avail: settledUsdcLabel + " USDC", chain: String((out.stablecoinWallet.network || "")).toUpperCase(), asset: "USDC",
        addrFull: swAddr,
      };
      out.coinQr = [];
      out.coinActs = [
        ["Edit settlement", () => { this.setState({ coinSel: null }); out.createStablecoinWallet({ edit: true }); }, false],
        ["Copy address", () => { try { navigator.clipboard.writeText(swAddr); } catch (e) {} toast("Address copied"); }, !swAddr],
        ["Pay out", () => { this.setState({ coinSel: null }); out.wWithdraw(); }, !payOk],
      ].map(([label, fn, dis]) => ({ label, onClick: fn, style: btn2(dis) }));
      out.coinMoves = [];
      out.coinMovesEmpty = true;
    } else if (cs) {
      const isC = cs[0] === "c"; const idx = +cs.slice(1);
      if (isC) { const c = ["USDC", "", Number(String(swBal).replace(/[^0-9.]/g, "")) || 0, swAddr]; out.coin = { isCoin: true, title: "Stablecoin wallet", sub: "USDC", icon: coinI("USDC"), iconTx: "$", avail: swBal, chain: "", asset: "USDC", addrFull: swAddr };
        let sd = idx * 13 + 5; const rn = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
        out.coinQr = Array.from({ length: 289 }, (_, i) => { const x = i % 17, y = Math.floor(i / 17); const fin = (a, b) => x >= a && x < a + 5 && y >= b && y < b + 5 && (x === a || x === a + 4 || y === b || y === b + 4 || (x === a + 2 && y === b + 2)); const inF = (a, b) => x >= a && x < a + 5 && y >= b && y < b + 5; const on = fin(0, 0) || fin(12, 0) || fin(0, 12) || (!inF(0, 0) && !inF(12, 0) && !inF(0, 12) && rn() > 0.52); return { style: "display: block; aspect-ratio: 1; background: " + (on ? "#1f2226" : "transparent") }; });
        out.coinActs = [["Copy address", () => { try { navigator.clipboard.writeText(c[3]); } catch (e) {} toast("Address copied. " + c[0] + " on " + c[1] + " only."); }, false], ["Withdraw to " + HOME.cur, () => this.setState({ coinSel: null, wa: { tab: "withdraw", acc: "stellar", amt: "", from: "USDC", quoted: false, stage: "" } }), !payOk], ["Add " + c[0], () => this.setState({ coinSel: null, wa: { tab: "add", acc: ["base", "stellar", "polygon"][idx], amt: "", from: HOME.cur, quoted: false, stage: "" } }), !inOk], ["Convert", () => this.setState({ coinSel: null, wa: { tab: "convert", acc: "fiat", amt: "", from: HOME.cur, quoted: false, stage: "" } }), !inOk]].map(([label, fn, dis]) => ({ label, onClick: fn, style: btn2(dis) }));
        const mv = LG.filter(e => e.cur === "USDC").slice(0, 6);
        const off = (balZero ? 0 : c[2]) - (mv.length ? mv[0].after : 0);
        out.coinMoves = (c[1] === "Stellar" ? mv : []).map(e => ({ desc: e.desc, date: e.date + ", " + e.time, amt: (e.amt > 0 ? "+ " : "− ") + xfmt(Math.abs(e.amt), "USDC"), after: xfmt(Math.max(0, e.after + off), "USDC") }));
        if (c[1] !== "Stellar" && !zero) out.coinMoves = [{ desc: "Deposit from 0x4a1f…9c3e", date: "Nov 5, 14:12", amt: "+ " + xfmt(c[2] * 0.12, c[0]), after: xfmt(c[2], c[0]) }, { desc: "Conversion to " + HOME.cur, date: "Oct 28, 10:40", amt: "− " + xfmt(c[2] * 0.08, c[0]), after: xfmt(c[2] * 0.88, c[0]) }];
      } else { const f = fiats[idx] || fiats[0] || {}; out.coin = { isCoin: false, title: f.cur, sub: f.name + " · " + f.tag, icon: (f.flag || "").replace("width: 20px; height: 14px", "width: 26px; height: 18px"), iconTx: "", avail: f.avail };
        out.coinActs = [["Statement", f.stmt, false], ["Proof of funds", f.pof, false], ["Add money", () => this.setState({ coinSel: null, wa: { tab: "add", acc: "fiat", amt: "", from: HOME.cur, quoted: false, stage: "" } }), !inOk]].map(([label, fn, dis]) => ({ label, onClick: fn || (() => {}), style: btn2(dis) }));
        out.coinMoves = LG.filter(e => e.cur === f.cur).slice(0, 6).map(e => ({ desc: e.desc, date: e.date + ", " + e.time, amt: e.amt ? (e.amt > 0 ? "+ " : "− ") + xfmt(Math.abs(e.amt), e.cur) : "Not moved", after: xfmt(e.after, e.cur) }));
      }
      out.coinMovesEmpty = !(out.coinMoves || []).length;
    }
    out.lgMonthVal = s.lgMonth || "Nov"; out.setLgMonth = e => this.setState({ lgMonth: e.target.value });
    out.lgCurVal = s.lgCur || "All"; out.setLgCur = e => this.setState({ lgCur: e.target.value });
    out.lgTypes = out.lgTypes.map(t => Object.assign({}, t, { seg: segS(t.style.indexOf("var(--indigo-text)") >= 0) }));
    /* Reconciliation, Performance and Fee schedule rendered fabricated matches,
       percentages and corridor pricing. Held back as "Soon" until each has a
       real feed, and the tab cannot be opened onto an empty shell. */
    const REP_SOON = { rec: true, perf: true, fee: true };
    const rt = REP_SOON[s.repTab] ? "list" : (s.repTab || "list");
    out.repTabs = [["list", "Reports"], ["rec", "Reconciliation"], ["perf", "Performance"], ["fee", "Fee schedule"]].map(([k2, l]) => ({
      label: REP_SOON[k2] ? l + " · Soon" : l,
      seg: segS(rt === k2) + (REP_SOON[k2] ? "; opacity: 0.5; cursor: default" : ""),
      onClick: REP_SOON[k2] ? () => this.xToast(l + " is coming soon.") : () => this.setState({ repTab: k2 })
    }));
    ["list", "rec", "perf", "fee"].forEach(k2 => { out["rep_" + k2] = rt === k2; });
    const sgroups = [
      ["Business", [["identity", "Identity"], ["branding", "Branding"]]],
      ["Money", [["money", "Money"], ["methods", "Payment methods"]]],
      ["Records", [["alerts", "Notifications"]]],
    ];
    const stb2 = SETTINGS_LIVE[s.settingsTab] ? (s.settingsTab || "identity") : "identity";
    const curScope = s.scope || "both";
    const setScope = v => this.setState({ scope: v, settingsDirty: true, identityDirty: true, view: v === "local" && (s.view === "xborder" || s.view === "xdetail") ? "overview" : s.view }, () => { if (v !== "local" && curScope === "local") this.xToast("International enabled. Complete the extra verification to go live on cross-border."); });
    out.scopeCards = [
      ["local", "Local only", "Collect and pay out in " + HOME.cur + " only.", "Hides FX, corridors and cross-border payouts."],
      ["international", "International only", "Cross-border pay-ins and payouts, FX and USDC.", "Hides local checkout and local payouts."],
      ["both", "Both", "Local and cross-border in one account.", "Adds a Local / International filter."]
    ].map(([v, label, desc, hides]) => ({ label, desc, hides, on: curScope === v, onClick: () => setScope(v), style: "text-align: left; display: flex; flex-direction: column; gap: 5px; padding: 12px 13px; border-radius: 10px; cursor: pointer; font-family: inherit; color: var(--ink); border: 1px solid " + (curScope === v ? INDIGO : "var(--border-strong)") + "; background: " + (curScope === v ? TINT : "var(--panel)") }));
    out.scopeUpgradeShow = curScope === "local";
    out.scopeUpgrade = () => setScope("both");
    out.settingsTabs = []; sgroups.forEach(([g, items]) => { out.settingsTabs.push({ isHead: true, isTab: false, head: g }); items.forEach(([id, label]) => out.settingsTabs.push({ isHead: false, isTab: true, label, onClick: () => this.setState({ settingsTab: id, settingsDirty: !!this.state.identityDirty }), style: "flex-shrink: 0; padding: 12px 14px; border: 0; border-bottom: 2px solid " + (stb2 === id ? "var(--indigo)" : "transparent") + "; margin-bottom: -1px; border-radius: 0; cursor: pointer; white-space: nowrap; font-size: 13px; font-weight: " + (stb2 === id ? "600" : "500") + "; background: transparent; color: " + (stb2 === id ? "var(--ink)" : "var(--muted)") })); });
    /* titles */
    const T2 = { transactions: ["Transactions", "Export CSV", out.txExport], wallets: ["Wallets", "", null], keys: ["Developers", null], devtools: ["Developers", null], team: ["Teams", null], bendetail: [out.isBenD ? allBens[s.benSel].name : "Beneficiary", "", null] }[V];
    if (T2) { out.viewTitle = T2[0]; if (T2[1] !== null) { out.hasHeaderAction = !!T2[2]; out.headerActionLabel = T2[1]; out.headerAction = T2[2] || noop; } }
    return out;
  }

  xVals(r) {
    const s = this.state;
    const V = s.view;
    const out = {};
    const go = (view, extra) => () => this.setState(Object.assign({ view, palette: false, gsMenu: false, demoMenu: false }, extra || {}));
    const pill = (bg, fg) => "display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + bg + "; color: " + fg;
    const tagSt = t => t === "Live" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--surface)", "var(--muted)");
    const flagSt = c => c === "usdc"
      ? "display: inline-grid; place-items: center; flex-shrink: 0; width: 20px; height: 14px; border-radius: 3px; background: #2775ca; color: #fff; font-size: 12px; font-weight: 600; line-height: 1"
      : "display: inline-block; flex-shrink: 0; width: 20px; height: 14px; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat var(--surface); background-image: url(" + EP_FLAG_URL(c) + ")";
    const flagTx = c => c === "usdc" ? "$" : "";
    const MONO = "font-family: var(--font-inter), Inter, system-ui, sans-serif; ";
    const kv = (label, value, mono, strong) => ({ label, value: String(value), vStyle: (mono ? MONO + "white-space: nowrap; " : "") + "font-size: " + (mono ? "12.5px" : "13px") + "; text-align: right; overflow-wrap: anywhere; font-weight: " + (strong ? "600" : "600") + "; color: var(--ink)" });
    const tabSt = on => "display: inline-flex; align-items: center; gap: 7px; padding: 7px 11px; border-radius: 8px; cursor: pointer; white-space: nowrap; font-size: 12.5px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const cntSt = on => "font-size: 12px; font-weight: 600; padding: 1px 6px; border-radius: 999px; background: " + (on ? "rgba(67,57,202,0.14)" : "var(--surface)") + "; color: " + (on ? "var(--indigo-text)" : "var(--muted)");
    const toast = m => this.xToast(m);
    const toK = (n, c) => n / XUSD[c] * XUSD[HOME.cur];
    const kes = n => HOME.cur + " " + Math.round(n).toLocaleString("en-US");
    const kesM = n => Math.abs(n) >= 1e6 ? HOME.cur + " " + (n / 1e6).toFixed(2) + "M" : kes(n);
    const btn1 = dis => "padding: 10px 15px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13px; font-weight: 600; white-space: nowrap; " + (dis ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer");
    const cardSt = (on, dis) => "display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; padding: 13px 14px; border-radius: 10px; text-align: left; color: var(--ink); cursor: " + (dis ? "not-allowed; opacity: 0.5" : "pointer") + "; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + (on ? "; box-shadow: 0 0 0 1px var(--indigo) inset" : "");
    const chipSt = on => "white-space: nowrap; display: inline-flex; align-items: center; gap: 7px; padding: 7px 11px; border-radius: 999px; cursor: pointer; font-size: 12.5px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    const dotSt = (kind, pulse) => "width: 14px; height: 14px; margin-top: 2px; flex-shrink: 0; border-radius: 999px; box-sizing: border-box; " +
      (kind === "done" ? "background: var(--indigo)" : kind === "fail" ? "background: var(--bad-text)" : kind === "hold" ? "background: var(--warn-text)" : kind === "ok" ? "background: var(--ok-text)" : kind === "cur" ? "background: var(--panel); border: 2px solid var(--indigo)" : "background: var(--panel); border: 2px solid var(--border-strong)") +
      (pulse ? "; animation: ep-pulse 1.6s ease-in-out infinite" : "");
    const legLbl = (strong, faint) => "font-size: 13px; font-weight: " + (strong ? "600" : "500") + "; color: " + (faint ? "var(--faint)" : "var(--ink)");
    const acct = s.acct || "live";
    /* The payment wizard moves test money outside live, so it follows the
       environment rather than KYB (see xSandboxEnv). */
    const blocked = acct !== "live" && !s.demoSandbox && !this.xSandboxEnv();

    /* nav — Reports / Catalog / Subscriptions / Refer-and-earn / Developers parked. */
    out.showNavReports = false;
    out.showNavPartners = false;
    out.showNavInvoices = false;
    out.showNavCat = false;
    out.showNavBilling = false;
    out.showNavDevelopers = false;
    out.showNavConnect = false;
    if (V === "pinv" || V === "reports" || V === "partners" || V === "keys" || V === "devtools" || V === "connect" || V === "reference" || V === "billing" || V === "catalog") {
      if (!this._navParkRedirectQueued) {
        this._navParkRedirectQueued = true;
        Promise.resolve().then(() => {
          this._navParkRedirectQueued = false;
          if (["pinv", "reports", "partners", "keys", "devtools", "connect", "reference", "billing", "catalog"].indexOf(this.state.view) >= 0) {
            this.setState({ view: "overview" });
          }
        });
      }
    }
    [["Xb", "xborder", ""], ["Bens", "bens", ""], ["Bulk", "bulk", ""], ["Rem", "remitters", ""]].forEach(([k, id, b]) => {
      const on = V === id || (id === "xborder" && V === "xdetail");
      const alert = b === "1";
      out["nav" + k + "Click"] = go(id);
      out["nav" + k + "Style"] = this.navBtn(on, false, false);
      out["nav" + k + "Current"] = on ? "page" : "false";
      out["nav" + k + "Badge"] = b;
      out["nav" + k + "BadgeStyle"] = "margin-left: auto; font-size: 12px; font-weight: 600; padding: " + (b ? "2px 7px" : "0") + "; border-radius: 999px; background: " + (alert ? "var(--bad-bg)" : b ? "var(--surface)" : "transparent") + "; color: " + (alert ? "var(--bad-text)" : on ? "var(--indigo-text)" : "var(--rail-dim)");
    });
    /* Keep click stubs so old bookmarks / palette do not throw. */
    out.navReportsClick = go("overview");
    out.navPartnersClick = go("overview");
    out.navDevClick = go("overview");
    out.navConnectClick = go("overview");
    out.navBillingClick = go("overview");
    out.navCatClick = go("overview");
    out.navKeysClick = go("overview");
    out.navReportsStyle = this.navBtn(false, false, false);
    out.navPartnersStyle = this.navBtn(false, false, false);
    out.navDevStyle = this.navBtn(false, false, false);
    out.navConnectStyle = this.navBtn(false, false, false);
    out.navBillingStyle = this.navBtn(false, false, false);
    out.navCatStyle = this.navBtn(false, false, false);
    out.navKeysStyle = this.navBtn(false, false, false);
    out.navReportsCurrent = "false";
    out.navPartnersCurrent = "false";
    out.navDevCurrent = "false";
    out.navConnectCurrent = "false";
    out.navBillingCurrent = "false";
    out.navCatCurrent = "false";
    out.navKeysCurrent = "false";
    out.navDevBadge = "";
    out.navConnectBadge = "";
    out.navBillingBadge = "";
    out.navCatBadge = "";
    out.navKeysBadge = "";

    /* KYB completeness */
    const kd = s.kyb || (s.apiConnected ? KYB_BLANK : KYB0); const people = s.kybPeople || []; const docs = s.kybDocs || [];
    const stOv = ["live", "paused", "review"].indexOf(acct) >= 0;
    /* Business-only for now: company vs sole proprietor. Individual path is
       parked — migrate leftover Individual drafts to Sole so Review/docs stay
       coherent after Smile return. */
    if (kd.type === "Individual" && !this._kybIndivMigrated) {
      this._kybIndivMigrated = true;
      Promise.resolve().then(() => {
        if ((this.state.kyb || {}).type !== "Individual") return;
        this.setState(st => {
          const nextType = "Sole proprietor";
          const nextPeople = (st.kybPeople && st.kybPeople.length)
            ? st.kybPeople
            : [{ name: (st.kyb && st.kyb.legalName) || "", role: "Owner", own: "100", nat: "", idType: (st.kyb && st.kyb.idType) || "National ID", idNo: (st.kyb && st.kyb.idNo) || "", dob: (st.kyb && st.kyb.incDate) || "", res: (st.kyb && st.kyb.regAddress) || "" }];
          return {
            kyb: Object.assign({}, st.kyb, { type: nextType }),
            kybPeople: nextPeople,
            kybDocs: kybMergeDocs(kybDocsFor(nextType, nextPeople), st.kybDocs || []),
          };
        });
        this.xKybSave && this.xKybSave();
      });
    }
    const kybIndiv = false;
    const kybSole = kd.type === "Sole proprietor" || kd.type === "Individual";
    /* Sole with no owner row cannot be completed once Add person is hidden. */
    if (kybSole && !people.length && !this._kybSoleOwnerSeeded) {
      this._kybSoleOwnerSeeded = true;
      Promise.resolve().then(() => {
        if (!((this.state.kyb || {}).type === "Sole proprietor" || (this.state.kyb || {}).type === "Individual")) return;
        if ((this.state.kybPeople || []).length) return;
        const owner = [{ name: "", role: "Owner", own: "100", nat: "", idType: "National ID", idNo: "", dob: "", res: "" }];
        this.setState({
          kybPeople: owner,
          kybDocs: kybMergeDocs(kybDocsFor("Sole proprietor", owner), this.state.kybDocs || []),
        });
      });
    }
    /* Rejected packages stay editable — do not force Incomplete / fake address copy. */
    const c1 = stOv || !!(kd.legalName && kd.country && (kd.purpose || "").trim() && String(kd.phone || "").trim() && (kybIndiv ? (kd.incDate && kd.regAddress && kd.gender && kd.idNo && kd.idType) : (kd.regNo && kd.band && kd.industry && kd.website && kd.regAddress && kd.incDate)));
    const c2 = stOv || kybIndiv || (
      people.length > 0
      && people.every((p) => {
        const nm = String(p.name || "").trim();
        const idCountry = kybCountryIso(p.nat || kd.country);
        if (!nm || !p.idNo || !p.dob || !kybPersonIsAdult(p.dob)) return false;
        if (kybPersonIdShapeIssue(p, idCountry)) return false;
        if (
          kybSole
          && kd.legalName
          && nm.toLowerCase() === String(kd.legalName || "").trim().toLowerCase()
        ) return false;
        return true;
      })
      && kybOwnershipOk(people, kybSole)
    );
    const fixedCats = (s.kybFixedDocCategories && typeof s.kybFixedDocCategories === "object")
      ? s.kybFixedDocCategories
      : {};
    /* Drop findings the merchant already fixed via Replace+date this session. */
    const rejectFindings = (Array.isArray(s.kybRejectFindings) ? s.kybRejectFindings : []).filter((f) => {
      const fCat = String((f && f.document_category) || "").toLowerCase();
      return !(fCat && fixedCats[fCat]);
    });
    const rejectSummary = rejectFindings.length
      ? rejectFindings.map((f) => f.reason || f.label || f.key).filter(Boolean).join("; ")
      : "";
    const fixStageFromFindings = rejectFindings.length
      ? kybFindingStage(rejectFindings[0])
      : 1;
    /* Gate A POA-date findings should mark the matching checklist row, so Documents
       is not green “Complete” while “What to fix” still lists a proof of address.
       Skip overlay after a successful Replace for that category (date re-sent). */
    const docsForGate = (docs || []).map((d) => {
      if (stOv) return d;
      const cat = String(d.category || kybDocCategory(d.name) || "").toLowerCase();
      if (cat && fixedCats[cat]) return d;
      const hit = rejectFindings.find((f) => kybFindingHitsDoc(f, d));
      if (!hit) return d;
      return Object.assign({}, d, {
        status: "Rejected",
        reason: String(hit.reason || hit.label || "Needs a document date within 90 days").trim(),
      });
    });
    const c3 = stOv || docsForGate.every(d => d.status !== "Missing" && d.status !== "Rejected");
    const c4 = stOv || acct === "moreinfo" || s.kybId === "done";
    /* Ownership does not apply to an individual, so it must not be counted as a
       completed section — that would report progress they never made. */
    const kybFlags = kybIndiv ? [c1, c3, c4] : [c1, c2, c3, c4];
    const kybTotal = kybFlags.length;
    const kybDone = kybFlags.filter(Boolean).length;
    const openKyb = st => () => {
      let stage = st || s.kybStage || 1;
      if (kybIndiv && stage === 2) stage = 1;
      this.setState({ kybOpen: true, kybStage: stage, palette: false, gsMenu: false, demoMenu: false });
      if (s.apiConnected) this.xKybRefreshFromServer();
    };
    const openAppeal = () => this.setState({ appealOpen: true, palette: false, gsMenu: false, demoMenu: false });
    out.openKyb = openKyb();
    out.navKybClick = openKyb(acct === "moreinfo" ? 3 : null);
    out.navKybStyle = this.navBtn(false, true, false);
    const verified = acct === "live" || acct === "paused";
    out.navKybBadge = verified ? "Verified" : acct === "review" ? "In review" : acct === "rejected" ? "Rejected" : acct === "moreinfo" ? "Action needed" : kybDone + " of " + kybTotal + "";
    out.navKybBadgeStyle = "margin-left: auto; font-size: 12px; font-weight: 600; padding: 2px 7px; border-radius: 999px; background: " + (verified ? "var(--ok-bg)" : acct === "review" ? "var(--surface)" : acct === "rejected" ? "var(--bad-bg)" : "var(--warn-bg)") + "; color: " + (verified ? "var(--ok-text)" : acct === "review" ? "var(--muted)" : acct === "rejected" ? "var(--bad-text)" : "var(--warn-text)");

    /* payments */
    const allBens = (s.realBens != null ? s.realBens : XBENS).concat(s.benNew || []);
    const party = p => typeof p.party === "number" ? (allBens[p.party] || {}).name : p.party === "own" && p.dest ? "Your business · " + p.dest : p.party === "own" ? (p.corr === "USDC-KE" ? "Your business · bank ••••8841" : "Your business · USDC wallet") : XREM[+p.party.slice(1)].name;
    const dirOf = p => typeof p.party === "number" ? (p.corr === "LOCAL" ? "Local payout" : "Supplier payment") : p.party === "own" ? (p.dest || p.corr === "USDC-KE" && !p.conv ? "Withdrawal" : "Conversion") : "Collection";
    const over = s.xpOver || {};
    const sbx = !!s.demoSandbox; const liveOk = acct === "live" || acct === "paused";
    const baseList = s.xEmpty || s.apiConnected || s.sessionBooting ? [] : sbx ? XPAY.slice(0, 14).map(p => Object.assign({}, p, { id: p.id.replace("XB", "XT"), send: Math.round(p.send / 10) })) : liveOk ? XPAY : [];
    const scope = s.scope || "both";
    const all = (s.xpNew || []).filter(p => !!p.sbx === sbx).concat(baseList).map(p => over[p.id] ? Object.assign({}, p, { status: over[p.id] }) : p).filter(p => scope === "both" || (scope === "local" ? p.corr === "LOCAL" || p.party === "own" : p.corr !== "LOCAL"));
    out.__all = all; out.__party = party; out.__bens = allBens;
    const row = p => {
      const k = xcalc(p.corr, p.send, p.j, p.fee); const st = XST[p.status];
      return { id: p.id, when: p.date + ", " + p.time, party: party(p), dir: dirOf(p), fromFlag: flagSt(k.c.fc), fromTx: flagTx(k.c.fc), toFlag: flagSt(k.c.tc), toTx: flagTx(k.c.tc), pair: k.c.from + " → " + k.c.to,
        sent: xfmt(p.send, k.c.from), recv: xfmt(k.recv, k.c.to), rate: xrate(k.rate), fee: xfmt(k.fee, k.c.from), rail: k.c.rail, status: p.status, icon: st.icon, pillStyle: pill(st.bg, st.fg), open: go("xdetail", { xpSel: p.id }) };
    };
    const ORDER = ["All", "Awaiting approval", "Awaiting funds", "Converting", "Settling", "Settled", "Failed", "Refunded", "On hold"];
    const flt = s.xpFilter || "All"; const q = (s.xpQ || "").trim().toLowerCase();
    const vis = all.filter(p => (flt === "All" || p.status === flt) && (!q || (p.id + " " + party(p) + " " + XCOR[p.corr].from + " " + XCOR[p.corr].to).toLowerCase().includes(q)));
    out.xpTabs = ORDER.map(t => { const on = t === flt; return { label: t, count: t === "All" ? all.length : all.filter(p => p.status === t).length, onClick: () => this.setState({ xpFilter: t }), style: tabSt(on), countStyle: cntSt(on) }; });
    out.xpQ = s.xpQ || ""; out.setXpQ = e => this.setState({ xpQ: e.target.value });
    out.xpRows = vis.map(row); out.__row = row; out.xpHasRows = vis.length > 0; out.xpEmpty = vis.length === 0;
    out.xpEmptyTitle = all.length ? "No payments match" : "No payments yet";
    out.xpEmptyNote = all.length ? "Clear the search or pick another status." : "Pay a supplier abroad or convert between balances. Each payment shows its quote, settlement legs and proof of payment.";
    out.xpEmptyCta = all.length ? "Clear filters" : "New payment";
    out.xpEmptyAct = all.length ? () => this.setState({ xpFilter: "All", xpQ: "" }) : () => this.xOpenWiz();
    out.xpFooter = vis.length + " of " + all.length + " payments";
    out.xpExport = () => toast("payments-abroad-nov-2026.csv exported · " + vis.length + " rows");
    out.isXb = V === "xborder";

    /* detail */
    const sel = all.find(p => p.id === s.xpSel) || all[0] || null;
    out.isXd = V === "xdetail" && !!sel;
    out.xd = {}; out.xdLegs = []; out.xdAmounts = []; out.xdFx = []; out.xdParties = []; out.xdRefs = []; out.xdAudit = []; out.popRows = [];
    if (sel) {
      const k = xcalc(sel.corr, sel.send, sel.j, sel.fee); const c = k.c; const st = XST[sel.status];
      const hm = sel.time.split(":").map(Number);
      const at = m => { const t = hm[0] * 60 + hm[1] + m; return String(Math.floor(t / 60) % 24).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };
      const off = sel.corr === "KE-CN" ? [0, 3, 5, 34, 37] : [0, 3, 5, 9, 12];
      const reach = { "Awaiting approval": 1, "Awaiting funds": 1, "On hold": 1, "Converting": 2, "Settling": 3, "Settled": 5, "Failed": 3, "Refunded": 3 }[sel.status];
      const failAt = sel.status === "Failed" || sel.status === "Refunded" ? 3 : -1;
      const holdAt = sel.status === "On hold" || sel.status === "Awaiting approval" ? 1 : -1;
      const isCol = typeof sel.party === "string" && sel.party[0] === "r";
      const legNames = [isCol ? "Paid by remitter" : "Created, quote locked", "Funds received", c.from === "USDC" || c.to === "USDC" ? "Converted" : "Converted via USDC", isCol ? "Credited to KES balance" : "Paid out on " + c.rail, isCol ? "Available to spend" : "Delivered to beneficiary"];
      out.xdLegs = legNames.map((label, i) => {
        const done = i < reach && i !== failAt; const fail = i === failAt; const hold = i === holdAt; const cur = i === reach && reach < 5 && !fail && !hold;
        const after = failAt >= 0 && i > failAt;
        return { label, time: done || fail || hold ? at(off[i]) : "",
          note: fail ? "Rejected by the receiving bank: account closed." : hold ? (sel.status === "On hold" ? "On hold. Purpose of payment document requested." : "Waiting for the second approver.") : cur ? "In progress" : after ? "Not reached" : "",
          dotStyle: dotSt(fail ? "fail" : hold ? "hold" : done ? "done" : cur ? "cur" : "todo", cur), labelStyle: legLbl(done || cur || fail || hold, i > reach || after) };
      });
      if (sel.status === "Refunded") out.xdLegs.push({ label: "Refunded to balance", time: at(off[3] + 6), note: xfmt(sel.send, c.from) + " returned, fee waived", dotStyle: dotSt("ok"), labelStyle: legLbl(true) });
      if (sel.status === "Failed") out.xdLegs.push({ label: "Refund to balance", time: "", note: "In progress. Lands within 1 hour.", dotStyle: dotSt("cur", true), labelStyle: legLbl(true) });
      const usdc = k.recv / XUSD[c.to];
      out.xdAmounts = [kv("Sent", xfmt(sel.send, c.from), true, true), kv("Fee", "− " + xfmt(k.fee, c.from), true), kv("Converted", c.from === "USDC" || c.to === "USDC" ? "Direct" : xfmt(usdc, "USDC"), true), kv("Received", xfmt(k.recv, c.to), true, true)];
      out.xdFx = [kv("Our rate", "1 " + c.from + " = " + xrate(k.rate) + " " + c.to, true, true), kv("Mid-market reference", xrate(c.mid), true), kv("Spread", (k.spread * 100).toFixed(2) + "% · " + xfmt(k.spreadCost, c.from), true), kv("Rate locked", sel.date + ", " + sel.time + " for 30 s", true), kv("Transfer fee", "0.50% + " + xfmt(c.flat, c.from), true), kv("Total cost", xfmt(k.fee + k.spreadCost, c.from), true, true)];
      const ben = typeof sel.party === "number" ? allBens[sel.party] : null;
      out.xdParties = [kv("Remitter", isCol ? party(sel) : "Your business, " + HOME.city), kv("Beneficiary", isCol ? "Your business · " + HOME.cur + " balance" : party(sel)), kv("Account", ben ? ben.rail + " · " + ben.acct : isCol ? HOME.cur + " balance" : sel.corr === "USDC-KE" ? "Bank ••••8841" : "USDC wallet, Stellar", true), kv("Corridor", c.name + " · " + c.tag), kv("Purpose code", ben ? "GDS · Payment for goods" : isCol ? "Customer payment" : "Own-account transfer"), kv("Value date", sel.date + ", 2026")];
      const n = sel.id.replace(/\D/g, "");
      out.xdRefs = [kv("Payment ID", sel.id, true), kv("Quote ID", "Q-" + n + "-A", true), kv("Idempotency key", "idem_" + n + "f3a9c1", true)];
      if (reach >= 2 || failAt >= 0) out.xdRefs.push(kv("On-chain tx", "a3f9" + n + "…c21e", true));
      const mp = c.rail.indexOf("M-Pesa") >= 0;
      if (reach >= 4) out.xdRefs.push(kv(mp ? "M-Pesa receipt" : "Bank reference", mp ? "SKF" + n + "QL" : (c.to === "CNY" ? "CNAPS" : c.to === "GBP" ? "FPS" : c.to === "EUR" ? "SEPA" : "NIP") + "-1107-" + n, true));
      out.xdTxShow = reach >= 2 || failAt >= 0;
      let aud = isCol ? [[0, "System", "Payment link paid by " + party(sel)]] : [[0, "Grace Wanjiru · Finance", "Created payment and locked quote"], [1, "Grace Wanjiru · Finance", "Approved with PIN"]];
      
      if (reach >= 2 || holdAt >= 0) aud.push([off[1], "System", "Funds matched to reference EP-" + sel.id]);
      if (holdAt >= 0) aud.push([off[1] + 1, "Compliance", "Requested commercial invoice"]);
      if (over[sel.id] && sel.status !== "On hold" && sel.id === "XB-24114") aud.push([off[1] + 40, "Grace Wanjiru · Finance", "Uploaded INV-0931.pdf, hold released"]);
      if (failAt >= 0) aud.push([off[3], "System", "Payout rejected, refund started"]);
      if (reach >= 5) aud.push([off[4], "System", "Delivery confirmed, proof of payment issued"]);
      out.xdAudit = aud.map(([m, who, what]) => ({ time: at(m), who, what }));
      out.xd = { id: sel.id, status: sel.status, icon: st.icon, pillStyle: pill(st.bg, st.fg), tag: c.tag, tagStyle: tagSt(c.tag), stNote: st.note, recv: xfmt(k.recv, c.to), sent: xfmt(sel.send, c.from), party: isCol ? "Your business" : party(sel), pairLong: c.name, when: sel.date + ", 2026 · " + sel.time + " EAT", popCta: sel.status === "Settled" ? "Download proof of payment" : "Download payment advice" };
      out.xdHold = sel.status === "On hold"; out.xdFail = sel.status === "Failed";
      out.xdFailNote = xfmt(sel.send, c.from) + " is on its way back to your balance. Update the beneficiary's account, then repeat the payment.";
      out.popTitle = sel.status === "Settled" ? "Proof of payment" : "Payment advice";
      out.popSub = sel.status === "Settled" ? "Funds delivered to the beneficiary account below." : "Issued before delivery. Status at time of issue: " + sel.status + ".";
      out.popRows = [kv("Payment ID", sel.id, true), kv("Status", sel.status)].concat(out.xdParties, [kv("Amount sent", xfmt(sel.send, c.from), true, true), kv("FX rate", "1 " + c.from + " = " + xrate(k.rate) + " " + c.to, true), kv("Fees", xfmt(k.fee, c.from), true), kv("Amount received", xfmt(k.recv, c.to), true, true)], out.xdRefs.slice(3));
      out.xdResolve = () => { this.setState(st => ({ xpOver: Object.assign({}, st.xpOver, { [sel.id]: "Converting" }) })); toast("INV-0931.pdf uploaded. Hold released, converting now."); };
      out.xdRepeat = () => this.xOpenWiz({ step: 3, dir: isCol ? "pay" : sel.corr === "LOCAL" ? "local" : sel.party === "own" ? (sel.corr === "USDC-KE" ? "withdraw" : "convert") : "pay", corr: isCol ? "KE-CN" : sel.corr, amt: sel.send.toLocaleString("en-US"), ben: typeof sel.party === "number" ? sel.party : null });
      out.xdDispute = () => toast("Dispute opened for " + sel.id + ". Support will contact you by email.");
    }
    out.xdBack = go("xborder");
    out.xdPop = () => this.setState({ popOpen: true });
    out.popShow = !!s.popOpen && !!sel;
    out.popClose = () => this.setState({ popOpen: false });
    out.popPrint = () => window.print();
    out.popEmail = () => toast("Sent to finance@acme.co and the beneficiary's email on file");
    out.xdEditBen = go("bens");

    /* wizard */
    const W = s.wiz;
    out.wizOpen = !!W;
    const DIRS = [
      { id: "local", label: "Pay someone in " + HOME.country, note: LOCALRAIL[HOME.cur] + " in " + HOME.country, corrs: ["LOCAL"] },
      { id: "pay", label: "Pay a supplier abroad", note: HOME.cur + " out to a bank or wallet in another country", corrs: ["KE-CN", "KE-GB", "KE-EU", "KE-NG", "KE-TZ"] },
      { id: "collect", label: "Collect from a customer abroad", note: "Send a payment link. They pay in their currency.", corrs: [] },
      { id: "convert", label: "Convert", note: HOME.cur + " to USDC at a firm rate", corrs: ["KE-USDC"] },
      { id: "withdraw", label: "Withdraw", note: "USDC to your " + HOME.cur + " account or mobile money", corrs: ["USDC-KE"] }
    ].filter(d => (s.scope || "both") === "both" || ((s.scope === "local") ? ["local", "convert", "withdraw"].indexOf(d.id) >= 0 : d.id !== "local"));
    out.wizClose = () => this.setState({ wiz: null });
    if (W) {
      const set = o => this.setState(st => ({ wiz: Object.assign({}, st.wiz, o) }));
      const dd = DIRS.find(d => d.id === W.dir) || DIRS[0]; const ALLD = { local: ["LOCAL"], pay: ["KE-CN", "KE-GB", "KE-EU", "KE-NG", "KE-TZ"], convert: ["KE-USDC"], withdraw: ["USDC-KE"] };
      const corr = dd.corrs.indexOf(W.corr) >= 0 ? W.corr : dd.corrs[0];
      const c = XCOR[corr];
      const needBen = W.dir === "pay" || W.dir === "local";
      const j = ((((s.xqJ || 0) * 7) % 5) - 2) * 0.0004;
      const amtN = Number(String(W.amt || "").replace(/[^0-9.]/g, "")) || 0;
      const send = W.mode === "recv" ? (amtN / (c.rate * (1 + j)) + c.flat) / 0.995 : amtN;
      const k = xcalc(corr, send, j);
      const big = toK(send, c.from) > Infinity;
      const steps = needBen ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 5, 6, 7];
      const names = { 1: "Direction", 2: "Amount", 3: "Quote", 4: "Beneficiary", 5: "Review and approve", 6: "Fund", 7: "Track" };
      const pos = steps.indexOf(W.step);
      out.wzSteps = steps.map((x, i) => ({ style: "flex: 1; height: 4px; border-radius: 999px; background: " + (i <= pos ? "var(--indigo)" : "var(--surface)") }));
      out.wzStepLabel = "Step " + (pos + 1) + " of " + steps.length + " · " + names[W.step];
      out.wzTitle = W.step === 1 ? "New payment" : W.step >= 6 ? (W.id || "New payment") : dd.label;
      for (let i = 1; i <= 7; i++) out["wz" + i] = W.step === i;
      const ttl = s.xqTtl == null ? 30 : s.xqTtl;
      out.wzLockShow = W.step >= 3 && W.step <= 6;
      out.wzLockLabel = "Rate locked · 0:" + String(ttl).padStart(2, "0");
      out.wzLockStyle = pill(ttl <= 8 ? "var(--warn-bg)" : "var(--indigo-tint)", ttl <= 8 ? "var(--warn-text)" : "var(--indigo-text)");
      out.wzLockBar = "display: block; height: 100%; border-radius: 999px; transition: width 1s linear; width: " + (ttl / 30 * 100) + "%; background: " + (ttl <= 8 ? "var(--warn-text)" : "var(--indigo)");
      out.wzLockNote = "Requotes automatically at 0:00." + (s.xqCount ? " Requoted " + s.xqCount + (s.xqCount === 1 ? " time." : " times.") : "");
      out.wzDirs = DIRS.map(d => ({ label: d.label, note: d.note, tag: (d.id === "withdraw" || d.id === "local") && maturityTag(HOME.cur) === "Live" ? "Live" : d.id === "collect" ? "Payment link" : "Pilot", tagStyle: tagSt((d.id === "withdraw" || d.id === "local") && maturityTag(HOME.cur) === "Live" ? "Live" : "Pilot"), style: cardSt(W.dir === d.id),
        onClick: () => { if (d.id === "collect") { this.setState({ wiz: null, modal: "newlink", linkStep: 1 }); return; } set({ dir: d.id, step: 2, corr: d.corrs[0], amt: d.id === "withdraw" ? "5,000" : d.id === "convert" ? "1,000,000" : W.amt, ben: d.id === "pay" ? W.ben : null }); } }));
      out.wzCorrs = dd.corrs.map(id => { const x = XCOR[id]; return { name: x.name, pair: x.from + " → " + x.to, tag: x.tag, tagStyle: tagSt(x.tag), fromFlag: flagSt(x.fc), fromTx: flagTx(x.fc), toFlag: flagSt(x.tc), toTx: flagTx(x.tc), style: "display: flex; align-items: center; gap: 9px; width: 100%; padding: 10px 12px; border-radius: 10px; cursor: pointer; text-align: left; color: var(--ink); border: 1px solid " + (id === corr ? INDIGO : "var(--border-strong)") + "; background: " + (id === corr ? TINT : "var(--panel)"), onClick: () => set({ corr: id, ben: null }) }; });
      out.wzModes = [["send", "You send"], ["recv", "They receive"]].map(([m, l]) => ({ label: l, onClick: () => set({ mode: m }), style: "flex: 1; padding: 8px 12px; border: 0; border-radius: 7px; cursor: pointer; font-size: 12.5px; font-weight: 600; background: " + ((W.mode || "send") === m ? "var(--panel)" : "transparent") + "; color: " + ((W.mode || "send") === m ? "var(--ink)" : "var(--muted)") + ((W.mode || "send") === m ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "") }));
      out.wzAmt = W.amt || ""; out.setWzAmt = e => set({ amt: e.target.value });
      out.wzAmtCur = W.mode === "recv" ? c.to : c.from;
      out.wzAmtLabel = W.mode === "recv" ? "Amount the beneficiary receives" : "Amount you send";
      out.wzPreview = W.mode === "recv" ? "You send about " + xfmt(send, c.from) : "They receive about " + xfmt(k.recv, c.to);
      out.wzPreviewNote = "Fee " + xfmt(k.fee, c.from) + " · indicative rate 1 " + c.from + " = " + xrate(k.rate) + " " + c.to + " · " + c.eta;
      out.wzRecv = xfmt(k.recv, c.to);
      const jp = (((Math.max(0, (s.xqJ || 0) - 1) * 7) % 5) - 2) * 0.0004;
      out.wzRequoteNote = s.xqCount ? "Rate updated on requote: " + xrate(c.mid * (1 - k.sp / 100) * (1 + jp)) + " → " + xrate(k.rate) : ""; out.wzRequoteShow = !!s.xqCount;
      out.wzCutoff = c.cutoff; out.wzFormula = "Received = (Sent − Fee) × Rate. Total cost = Fee + Spread (" + k.sp.toFixed(2) + "% of sent).";
      out.wzQuote = [kv("Mid-market reference", "1 " + c.from + " = " + xrate(c.mid) + " " + c.to, true), kv("Your rate", "1 " + c.from + " = " + xrate(k.rate) + " " + c.to, true, true), kv("Spread", (k.spread * 100).toFixed(2) + "% · " + xfmt(k.spreadCost, c.from), true), kv("Fee", xfmt(k.fee, c.from), true), kv("You send", xfmt(send, c.from), true, true), kv("Total cost", xfmt(k.fee + k.spreadCost, c.from), true), kv("Delivery", c.eta), kv("Rail", c.rail)];
      out.wzPilot = c.tag !== "Live";
      out.wzRequote = () => { this.setState({ xqJ: (s.xqJ || 0) + 1, xqCount: (s.xqCount || 0) + 1 }); this.xStartQuote(); };
      const bensFor = allBens.map((b, i) => ({ b, i })).filter(x => x.b.cur === c.to);
      out.wzBens = bensFor.map(({ b, i }) => ({ name: b.name, sub: b.rail + " · " + b.acct, flag: flagSt(b.cc), status: b.status, statusStyle: b.status === "Verified" ? pill("var(--ok-bg)", "var(--ok-text)") : b.status === "Pending" ? pill("var(--warn-bg)", "var(--warn-text)") : pill("var(--bad-bg)", "var(--bad-text)"), style: "display: flex; align-items: center; gap: 10px; width: 100%; padding: 11px 12px; border-radius: 10px; text-align: left; color: var(--ink); border: 1px solid " + (W.ben === i ? INDIGO : "var(--border-strong)") + "; background: " + (W.ben === i ? TINT : "var(--panel)") + "; cursor: " + (b.status === "Blocked" ? "not-allowed; opacity: 0.55" : "pointer"), onClick: () => { if (b.status !== "Blocked") set({ ben: i }); } }));
      out.wzNoBens = bensFor.length === 0;
      const selBen = W.ben != null ? allBens[W.ben] : null;
      out.wzBenNote = selBen && selBen.status === "Pending" ? "Name check is still running for this beneficiary. The payment holds until it passes." : "";
      out.wzBenNoteShow = !!out.wzBenNote;
      out.wzAddBen = () => { clearInterval(this._xqI); this.setState({ wiz: null, view: "bens", benAdd: true }); };
      out.wzPurpose = W.purpose; out.setWzPurpose = e => set({ purpose: e.target.value });
      out.wzInvLabel = W.inv ? "✓ INV-0931.pdf attached" : "+ Attach invoice (PDF)";
      out.wzInvStyle = chipSt(!!W.inv); out.wzInvToggle = () => set({ inv: !W.inv });
      out.wzReview = [kv("Direction", dd.label), kv("Corridor", c.name + " · " + c.tag)].concat(needBen ? [kv("Beneficiary", selBen ? selBen.name : "None"), kv("Purpose", W.purpose), kv("Invoice", W.inv ? "INV-0931.pdf" : "Not attached")] : [], [kv("You send", xfmt(send, c.from), true, true), kv("Rate", "1 " + c.from + " = " + xrate(k.rate) + " " + c.to, true), kv("Fee", xfmt(k.fee, c.from), true), kv("They receive", xfmt(k.recv, c.to), true, true), kv("Delivery", c.eta)]);
      out.wzBig = big; out.wzBigNote = "Above " + kes(Infinity) + ". Your approval policy adds a second approver. The payment waits in Awaiting approval until she approves.";
      out.wzBlocked = blocked;
      out.wzBlockedNote = acct === "paused" ? "Payouts are paused on this account. You can review the quote. Approval opens when payouts resume." : "Real payouts open after business verification.";
      out.wzPin = W.pin || ""; out.setWzPin = e => set({ pin: e.target.value.replace(/\D/g, "").slice(0, 6) });
      const fromUsdc = c.from === "USDC";
      out.wzFundOpts = (fromUsdc ? [["bal", "Pay from USDC balance", "Available " + xfmt(this.xBal(s).USDC, "USDC")], ["dep", "Deposit USDC", "Stellar network, memo required"]] : [["bal", "Pay from KES balance", "Available " + kes(this.xBal(s).KES)], ["bank", "Bank transfer", "Pay into the collection account"]]).map(([id, label, note]) => ({ label, note, style: cardSt((W.fund || "bal") === id), onClick: () => set({ fund: id }) }));
      const pid = W.id || "XB-…";
      out.wzId = pid;
      out.wzFundRowsShow = (W.fund || "bal") !== "bal";
      out.wzFundRows = (fromUsdc ? [["Network", "Stellar"], ["Address", "GBEPX4Q2…M7QXK"], ["Memo", pid.replace(/\D/g, "")], ["Amount", xfmt(send, "USDC")]] : [["Account name", "ElementPay Ltd · client funds"], ["Account number", "0120457781300"], ["Reference", "EP-" + pid], ["Amount", xfmt(send, c.from)]]).map(([label, value]) => ({ label, value, copy: () => { try { navigator.clipboard.writeText(value); } catch (e) {} toast(label + " copied"); } }));
      out.wzFundNote = (W.fund || "bal") === "bal" ? "Moves from your balance now. The locked rate applies." : "Fund within 30 minutes. After that we requote at the rate when the funds land. Quote the reference exactly.";
      const np = (s.xpNew || []).find(p => p.id === W.id);
      const trk = { "Awaiting funds": 0, "Converting": 1, "Settling": 2, "Settled": 4 }[np ? np.status : "Awaiting funds"];
      out.wzTrack = ["Funds received", "Converted", "Paid out on " + c.rail, "Delivered"].map((label, i) => ({ label, note: i < trk ? "Done" : i === trk ? "In progress" : "", dotStyle: dotSt(i < trk ? "done" : i === trk ? "cur" : "todo", i === trk), labelStyle: legLbl(i <= trk, i > trk), time: "" }));
      out.wzTrackStatus = np ? np.status : ""; out.wzTrackPill = np ? pill(XST[np.status].bg, XST[np.status].fg) : "";
      out.wzBackShow = W.step > 1 && W.step < 6;
      out.wzBack = () => set({ step: W.step === 5 && !needBen ? 3 : W.step - 1 });
      const lim = this.xLimits(s, all); const kAmt = toK(send, c.from); const overLim = kAmt > lim.per || kAmt + lim.used > lim.day;
      out.wzLimitErr = overLim ? (kAmt > lim.per ? "Above your per-payment limit of " + kes(lim.per) + "." : "Above your remaining daily limit of " + kes(Math.max(0, lim.day - lim.used)) + ".") : "";
      out.wzLimitRows = [kv("Per payment", kes(lim.per), true), kv("Remaining today", kes(Math.max(0, lim.day - lim.used)), true)]; out.wzLimitTier = lim.tier;
      const canNext = W.step === 2 ? amtN > 0 && !overLim : W.step === 4 ? W.ben != null : W.step === 5 ? (W.pin || "").length >= 4 && !blocked && !W.approving && !overLim : true;
      out.wzPrimShow = W.step > 1;
      out.wzPrimLabel = ({ 2: "Get firm quote", 3: needBen ? "Lock and choose beneficiary" : "Lock and review", 4: "Review", 5: W.approving ? "Approving…" : "Approve payment", 6: (W.fund || "bal") === "bal" ? "Pay " + xfmt(send, c.from) + " from balance" : "I have paid", 7: "View payment" })[W.step] || "Continue";
      out.wzPrimDisabled = !canNext; out.wzPrimStyle = btn1(!canNext) + "; flex: 1 1 200px";
      out.wzSecShow = W.step === 7; out.wzSecLabel = "Done"; out.wzSec = out.wizClose;
      out.wzPrim = () => {
        if (!canNext) return;
        if (W.step === 2) { set({ step: 3, corr }); this.xStartQuote(); return; }
        if (W.step === 3) { set({ step: needBen ? 4 : 5 }); return; }
        if (W.step === 4) { set({ step: 5 }); return; }
        if (W.step === 5) {
          set({ approving: true });
          setTimeout(() => this.setState(s0 => {
            if (!s0.wiz) return null;
            const id = (s0.demoSandbox ? "XT-" : "XB-") + (24120 + (s0.xpNew || []).length);
            const d = new Date(); const time = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
            const p = { id, party: needBen ? W.ben : "own", corr, send: Math.round(send * 100) / 100, status: big ? "Awaiting approval" : "Awaiting funds", date: "Nov 7", time, j, sbx: !!s0.demoSandbox, dir: W.dir };
            return { xpNew: [p].concat(s0.xpNew || []), wiz: Object.assign({}, s0.wiz, { step: 6, approving: false, id }) };
          }), 1300);
          return;
        }
        if (W.step === 6) { if ((W.fund || "bal") === "bal") this.setState(st => ({ xDebit: Object.assign({}, st.xDebit, { [c.from]: ((st.xDebit || {})[c.from] || 0) + send }) })); set({ step: 7 }); this.xTrack(W.id); return; }
        if (W.step === 7) { this.setState({ wiz: null, view: "xdetail", xpSel: W.id }); }
      };
    }
    out.openWizard = () => this.xOpenWiz();

    /* beneficiaries */
    const BST = { Verified: ["var(--ok-bg)", "var(--ok-text)", "✓"], Pending: ["var(--warn-bg)", "var(--warn-text)", "◷"], Blocked: ["var(--bad-bg)", "var(--bad-text)", "✕"] };
    const benList = s.xEmpty ? [] : allBens.map((b, i) => ({ b, i })).filter(({ b }) => (s.scope || "both") === "both" || ((s.scope === "local") === (b.cur === HOME.cur)));
    const bf = s.benFilter || "All"; const bq = (s.benQ || "").trim().toLowerCase();
    const benVis = benList.filter(({ b }) => (bf === "All" || b.status === bf) && (!bq || (b.name + " " + b.countryName + " " + b.cur).toLowerCase().includes(bq)));
    out.isBens = V === "bens";
    out.benTabs = ["All", "Verified", "Pending", "Blocked"].map(t => { const on = bf === t; return { label: t, count: t === "All" ? benList.length : benList.filter(x => x.b.status === t).length, onClick: () => this.setState({ benFilter: t }), style: tabSt(on), countStyle: cntSt(on) }; });
    out.benRows = benVis.map(({ b, i }) => {
      const paid = all.filter(p => p.party === i && p.status === "Settled");
      const tot = paid.reduce((t, p) => t + xcalc(p.corr, p.send, p.j, p.fee).recv, 0);
      const st = BST[b.status];
      return { name: b.name, flag: flagSt(b.cc), country: b.countryName, rail: b.rail, acct: b.acct, cur: b.cur, status: b.status, icon: st[2], pillStyle: pill(st[0], st[1]), match: b.match, matchStyle: "font-size: 12px; font-weight: 600; color: " + (b.match.indexOf("Close") === 0 ? "var(--warn-text)" : b.match === "Running" ? "var(--muted)" : "var(--ok-text)"), last: paid.length ? paid[0].date : "Never", total: paid.length ? xfmt(tot, b.cur) : "None", open: go("bendetail", { benSel: i }), canPay: b.status !== "Blocked", pay: () => this.xOpenWiz({ step: 2, dir: b.cur === HOME.cur ? "local" : "pay", corr: CUR2COR[b.cur], ben: i }) };
    });
    out.benHas = benVis.length > 0; out.benEmpty = !out.benHas;
    out.benEmptyTitle = benList.length ? "No beneficiaries match" : "No beneficiaries yet";
    out.benEmptyNote = benList.length ? "Clear the search or pick another status." : "Add the suppliers you pay abroad. We run a name check against the receiving account before the first payout.";
    out.benFooter = benVis.length + " of " + benList.length + " recipients";
    out.benQ = s.benQ || ""; out.setBenQ = e => this.setState({ benQ: e.target.value });
    out.benImport = () => toast("beneficiaries-template.csv downloaded. Import takes name, country, currency, rail and account.");
    const bd = s.benDraft || { country: "cn", name: "", acct: "" };
    const BC = { cn: ["China", "CNY", "Bank · CNAPS", "Bank card or account number", "6222 0000 0000 0000"], gb: ["United Kingdom", "GBP", "Faster Payments", "Sort code and account number", "20-00-00 12345678"], de: ["Germany", "EUR", "SEPA · IBAN", "IBAN", "DE89 3704 0044 0532 0130 00"], ng: ["Nigeria", "NGN", "NIP bank transfer", "NUBAN account number", "0123456789"], tz: ["Tanzania", "TZS", "M-Pesa Tanzania", "Phone number", "+255 7XX XXX XXX"], usdc: ["Stablecoin wallet", "USDC", "USDC wallet · Stellar", "Wallet address", "G… or 0x…"] };
    const bc = BC[bd.country] || BC.cn;
    out.benAddOpen = !!s.benAdd; out.benDraft = bd;
    out.benAddToggle = () => this.setState({ benAdd: !s.benAdd });
    out.benDraftSet = e => { const k = e.target.dataset.k; const v = e.target.value; this.setState(st => ({ benDraft: Object.assign({}, st.benDraft, { [k]: v }), benCheck: "" })); };
    out.benAcctLabel = bc[3]; out.benAcctPh = bc[4];
    out.benCheckShow = !!s.benCheck;
    out.benCheckText = s.benCheck === "running" ? "Checking the name with the receiving institution…" : "✓ Exact match. The account is registered to " + (bd.name || "this name") + ".";
    out.benCheckStyle = "font-size: 12.5px; font-weight: 600; color: " + (s.benCheck === "running" ? "var(--muted)" : "var(--ok-text)");
    out.benCheckCta = s.benCheck === "done" ? "Check again" : "Run name check";
    out.benRunCheck = () => { if (!bd.name || !bd.acct) { toast("Add the registered name and account first"); return; } this.setState({ benCheck: "running" }); setTimeout(() => this.setState({ benCheck: "done" }), 1200); };
    const canSave = s.benCheck === "done";
    out.benSaveDisabled = !canSave; out.benSaveStyle = btn1(!canSave);
    out.benSave = () => { if (!canSave) return; const nb = { name: bd.name, cc: bd.country, countryName: bc[0], cur: bc[1], rail: bc[2], acct: "••••" + bd.acct.replace(/\s/g, "").slice(-4), status: "Pending", match: "Exact match" }; this.setState(st => ({ benNew: (st.benNew || []).concat([nb]), benAdd: false, benDraft: { country: "cn", name: "", acct: "" }, benCheck: "" })); toast(bd.name + " added. First payout opens after a 24-hour cooling-off period."); };

    /* bulk */
    const BULK = [];
    const bs = s.bulkStage || "start";
    const bfx = s.bulkFixed || {}; const BL = BULK.map((b, i) => bfx[i] ? b.slice(0, 5).concat(["", bfx[i]]) : b); const okRows = BL.filter(b => !b[5] && b[6] !== "removed");
    const debit = okRows.reduce((t, b) => t + toK(b[3], b[2]) * 1.011 + 150, 0);
    out.isBulk = V === "bulk"; out.bulkStart = bs === "start"; out.bulkHasFile = bs !== "start";
    const stIdx = { start: 0, validated: 1, approving: 2, approved: 2, running: 3, done: 4 }[bs];
    out.bulkSteps = ["Upload", "Validate", "Approve", "Send"].map((l, i) => ({ label: (i < stIdx ? "✓ " : (i + 1) + ". ") + l, style: pill(i <= stIdx ? "var(--indigo-tint)" : "var(--surface)", i <= stIdx ? "var(--indigo-text)" : "var(--muted)") }));
    out.bulkUseSample = () => { this.setState({ bulkStage: "validated" }); toast("payouts-nov.csv validated · 8 rows, 2 errors"); };
    out.bulkTemplate = () => toast("payouts-template.csv downloaded");
    out.bulkStats = [["Rows", String(BULK.length)], ["Ready", String(okRows.length)], ["Errors", String(BL.filter(b => b[5]).length)], ["Debit from KES balance", kesM(debit)]].map(([label, value]) => ({ label, value }));
    let okSeen = 0;
    out.bulkRows = BL.map((b, i) => {
      const err = !!b[5] || b[6] === "removed"; let st, tone;
      if (b[6] === "removed") { st = "Removed"; tone = "neutral"; }
      else if (err) { st = bs === "running" || bs === "done" ? "Skipped" : "Error"; tone = "bad"; }
      else { okSeen++; const sent = bs === "done" || (bs === "running" && okSeen <= (s.bulkProg || 0)); st = sent ? "Sent" : "Ready"; tone = sent ? "ok" : "neutral"; }
      return { n: String(i + 1), name: b[0], flag: flagSt(b[1]), amt: xfmt(b[3], b[2]), ref: b[4], msg: b[6] === "removed" ? "Removed from this batch" : b[6] === "fixed" ? "IBAN corrected to DE89 3704 0044 0532 0130 00" : b[5] || (st === "Sent" ? "Quote locked, payout started" : "Beneficiary verified"), st, pillStyle: tone === "bad" ? pill("var(--bad-bg)", "var(--bad-text)") : tone === "ok" ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--surface)", "var(--muted)"), msgStyle: "font-size: 12px; color: " + (b[5] ? "var(--bad-text)" : "var(--muted)"), canFix: !!b[5] && bs === "validated", fixLabel: i === 3 ? "Remove row" : "Fix IBAN", fix: () => { this.setState(st2 => ({ bulkFixed: Object.assign({}, st2.bulkFixed, { [i]: i === 3 ? "removed" : "fixed" }) })); toast(i === 3 ? "Row 4 removed from the batch" : "Row 5 IBAN corrected and revalidated"); } };
    });
    const tots = {}; okRows.forEach(b => { tots[b[2]] = (tots[b[2]] || 0) + b[3]; });
    out.bulkTotals = Object.keys(tots).map(c => ({ label: c, value: xfmt(tots[c], c) }));
    const bcta = { validated: ["Confirm batch", () => { this.setState({ bulkStage: "approved" }); }], approving: ["Waiting for second approver…", null], approved: ["Start payouts", () => { this.setState({ bulkStage: "running", bulkProg: 0 }); clearInterval(this._bulkI); this._bulkI = setInterval(() => this.setState(st => { const n = (st.bulkProg || 0) + 1; if (n >= okRows.length) { clearInterval(this._bulkI); return { bulkProg: n, bulkStage: "done" }; } return { bulkProg: n }; }), 650); }], running: ["Sending…", null], done: ["Upload another file", () => this.setState({ bulkStage: "start", bulkProg: 0 })] }[bs];
    out.bulkCtaShow = !!bcta; out.bulkCta = bcta ? bcta[0] : ""; out.bulkCtaAct = bcta && bcta[1] ? bcta[1] : () => {}; out.bulkCtaStyle = btn1(!(bcta && bcta[1]));
    out.bulkNote = ({ validated: BL.filter(b => b[5]).length ? BL.filter(b => b[5]).length + " rows have errors and will be skipped. Fix them inline or in the file." : "All rows pass validation.", approving: "Batches above KES 1,000,000 need a second approver. Waiting for the second approver.", approved: "Approved by the second approver. Each row locks its own quote when sending starts.", running: "Sending " + Math.min(s.bulkProg || 0, okRows.length) + " of " + okRows.length + " payouts.", done: okRows.length + " payouts sent, " + (BULK.length - okRows.length) + " skipped or removed. Each one has its own proof of payment." })[bs] || "";
    out.bulkProgShow = bs === "running" || bs === "done";
    out.bulkProgStyle = "display: block; height: 100%; border-radius: 999px; background: var(--indigo); transition: width 0.5s; width: " + (bs === "done" ? 100 : Math.round((s.bulkProg || 0) / Math.max(1, okRows.length) * 100)) + "%";
    out.bulkErrReport = () => toast("payouts-nov-errors.csv downloaded · 2 rows");
    out.bulkDone = bs === "done"; out.bulkViewPayments = go("xborder");

    /* customers / remitters */
    const rq = (s.remQ || "").trim().toLowerCase();
    const remAll = s.xEmpty || s.apiConnected || s.sessionBooting ? [] : XREM.map(x => Object.assign({ type: "Remitter" }, x)).concat(s.showGuests ? XGUEST.map(x => Object.assign({ type: "Guest payer" }, x)) : []);
    const remList = remAll.filter(x => !rq || (x.name + " " + x.countryName).toLowerCase().includes(rq));
    out.isRem = V === "remitters";
    out.remRows = remList.map(x => ({ name: x.name, flag: flagSt(x.cc), country: x.countryName, type: x.type, typeStyle: x.type === "Remitter" ? pill("var(--indigo-tint)", "var(--indigo-text)") : pill("var(--surface)", "var(--muted)"), pays: String(x.pays), total: xfmt(x.total, x.cur), last: x.last, created: x.created }));
    out.remHas = remList.length > 0; out.remEmpty = !out.remHas;
    out.remEmptyTitle = remAll.length ? "No customers match" : "No customers yet";
    out.remEmptyNote = remAll.length ? "Clear the search." : "Send your first payment link abroad. Each business that pays you appears here with its payment history.";
    out.remQ = s.remQ || ""; out.setRemQ = e => this.setState({ remQ: e.target.value });
    out.remGuestToggle = () => this.setState({ showGuests: !s.showGuests });
    out.remGuestTrack = "position: relative; width: 34px; height: 20px; flex-shrink: 0; border-radius: 999px; transition: background 0.2s; background: " + (s.showGuests ? "var(--indigo)" : "var(--border-strong)");
    out.remGuestKnob = "position: absolute; top: 2px; left: " + (s.showGuests ? "16px" : "2px") + "; width: 16px; height: 16px; border-radius: 999px; background: #fff; transition: left 0.2s; box-shadow: 0 1px 2px rgba(0,0,0,0.2)";
    out.remFooter = remList.length + " of " + remAll.length + " customers" + (s.showGuests || s.xEmpty || s.apiConnected ? "" : " · " + XGUEST.length + " guest payers hidden");
    out.remExport = () => { if (s.apiConnected) { toast(remList.length ? "Use Export CSV on the table to download these customers." : "No customers to export yet."); return; } toast("customers-nov-2026.csv exported"); };

    /* reports */
    out.isReports = V === "reports";
    const REPS = [["tx", "Transactions", "Every payment with legs, rates, fees and references"], ["set", "Settlements", "Payouts delivered per rail and value date"], ["fee", "Fees", "Transfer fees and FX spread paid, per payment"], ["fx", "FX", "Locked rate against mid-market for each conversion"], ["bal", "Balances", "Opening, movement and closing per currency"], ["stm", "Statements", "Monthly account statement per currency"]];
    /* `GET /users/me/reports/export.csv` is the only export the backend can
       produce — orders, as CSV. Rather than let every card look live and fail
       on click, each one advertises what it can actually do. */
    const REP_READY = { tx: ["CSV"] };
    out.repCards = REPS.map(([id, name, note]) => {
      const ready = REP_READY[id] || [];
      const avail = ready.length > 0;
      const f = (s.repFmt || {})[id] || ready[0] || "CSV";
      const busy = s.repBusy === id;
      return {
        name,
        note: avail ? note : note + " · coming soon",
        fmts: ["CSV", "XLSX", "PDF"].map(x => {
          const on = x === f && avail;
          const can = ready.indexOf(x) >= 0;
          return {
            label: x,
            title: can ? x : (avail ? x + " is not available yet — CSV is" : name + " exports are not available yet"),
            onClick: () => { if (!can) { toast(can === false && avail ? x + " export is not available yet — CSV is." : name + " exports are not available yet."); return; } this.setState(st => ({ repFmt: Object.assign({}, st.repFmt, { [id]: x }) })); },
            style: "padding: 5px 10px; border: 0; border-radius: 6px; font-size: 12px; font-weight: 600; " + (can ? "cursor: pointer; " : "cursor: not-allowed; opacity: 0.4; ") + "background: " + (on ? "var(--panel)" : "transparent") + "; color: " + (on ? "var(--ink)" : "var(--muted)") + (on ? "; box-shadow: 0 1px 2px rgba(20,24,28,0.12)" : "")
          };
        }),
        genLabel: busy ? "Generating…" : "Generate",
        genStyle: "padding: 7px 13px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--panel); color: var(--ink); font-size: 12.5px; font-weight: 600; white-space: nowrap; " + (avail && !busy ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed"),
        generate: () => {
          if (!avail) { toast(name + " exports are not available yet. Transactions exports as CSV today."); return; }
          if (busy) return;
          if (!s.apiConnected) { toast("Sign in to export " + name.toLowerCase() + "."); return; }
          this.setState({ repBusy: id });
          /* The endpoint defaults to the last 30 days, which exports nothing for
             a merchant whose activity is older — ask for the widest window the
             backend allows (366 days) and say which window was used. */
          const until = new Date();
          const since = new Date(until.getTime() - 365 * 24 * 60 * 60 * 1000);
          api.exportOrdersCsv({ from: since.toISOString(), to: until.toISOString() })
            .then(({ blob, text, filename, rows, truncated }) => {
              this.setState({ repBusy: null });
              /* Cross-origin the row-count header is hidden, so count the CSV
                 body rather than report a number we cannot actually read. */
              const counted = rows != null ? rows : Math.max(0, String(text || "").trim().split("\n").length - 1);
              const name2 = filename || ("transactions-" + new Date().toISOString().slice(0, 10) + ".csv");
              try {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = name2;
                document.body.appendChild(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(a.href), 0);
              } catch (e) { toast("Could not save the file: " + (e.message || "")); return; }
              toast(counted
                ? name2 + " · " + counted.toLocaleString("en-US") + " row" + (counted === 1 ? "" : "s") + " from the last 12 months" + (truncated ? " (capped — narrow the range for the rest)" : "")
                : name2 + " · no orders in the last 12 months");
            })
            .catch(e => { this.setState({ repBusy: null }); toast("Could not generate the report: " + (e.message || "network error")); });
        },
        /* No scheduling endpoint exists; the design asserted a weekly email to a
           made-up address. Say it is coming rather than imply it is set up. */
        schedLabel: "Scheduled delivery · coming soon",
        schedStyle: "padding: 0; border: 0; background: transparent; cursor: default; text-align: left; font-size: 12px; font-weight: 600; color: var(--faint)",
        sched: () => toast("Scheduled email delivery is not available yet.")
      };
    });
    const REC = [["XB-24110", "INV-0412 · Arusha Agro Supplies", "TZS 18,500,000 · Nov 5", "Matched"], ["XB-24106", "INV-0409 · Kano Textile House", "NGN 2,650,000 · Nov 4", "Matched"], ["XB-24102", "INV-0405 · Mwanza Fisheries Co-op", "TZS 9,200,000 · Nov 2", "Suggested"], ["XB-24092", "INV-0398 · Zanzibar Spice Traders", "TZS 12,400,000 · Oct 28", "Matched"], ["XB-24088", "No invoice found", "NGN 3,150,000 · Oct 25", "Unmatched"], ["No payment", "INV-0415 · Ikeja Retail Collective", "NGN 980,000 · Nov 6", "Unmatched"]];
    const recSt = REC.map((x, i) => (s.recon || {})[i] || x[3]);
    out.reconStats = ["Matched", "Suggested", "Unmatched"].map(t => ({ label: t, count: String(recSt.filter(x => x === t).length), style: t === "Matched" ? pill("var(--ok-bg)", "var(--ok-text)") : t === "Suggested" ? pill("var(--indigo-tint)", "var(--indigo-text)") : pill("var(--warn-bg)", "var(--warn-text)") }));
    out.reconRows = REC.map((x, i) => { const t = recSt[i]; return { pay: x[0], inv: x[1], bank: x[2], status: t, style: t === "Matched" ? pill("var(--ok-bg)", "var(--ok-text)") : t === "Suggested" ? pill("var(--indigo-tint)", "var(--indigo-text)") : pill("var(--warn-bg)", "var(--warn-text)"), hasAct: t !== "Matched", act: t === "Suggested" ? "Accept match" : "Match manually", onAct: () => { if (t === "Suggested") { this.setState(st => ({ recon: Object.assign({}, st.recon, { [i]: "Matched" }) })); toast(x[0] + " matched to " + x[1].split(" · ")[0]); } else toast("Pick the payment or invoice to match from the side panel"); } }; });
    out.reconExport = () => toast("reconciliation-nov-2026.csv exported");
    out.feeRows = Object.keys(XCOR).filter(id => id.indexOf("CV-") !== 0).map(id => { const c = XCOR[id]; return { name: c.name, fromFlag: flagSt(c.fc), fromTx: flagTx(c.fc), toFlag: flagSt(c.tc), toTx: flagTx(c.tc), rail: c.rail, fee: "0.50% + " + xfmt(c.flat, c.from), spread: ((c.mid - c.rate) / c.mid * 100).toFixed(2) + "%", cutoff: id === "KE-CN" ? "15:00 China time" : id === "KE-GB" ? "16:30 UK time" : id === "KE-EU" ? "14:00 CET" : "None", tag: c.tag, tagStyle: tagSt(c.tag) }; });

    /* developers */
    out.isDev = V === "devtools";
    const dt = s.devTab || "webhooks";
    out.devTabs = [["webhooks", "Webhooks"], ["limits", "IP allowlist and limits"]].map(([id, l]) => ({ label: l, onClick: () => this.setState({ devTab: id }), style: tabSt(dt === id) }));
    ["webhooks", "events", "logs", "sandbox", "limits"].forEach(t => { out["dev_" + t] = dt === t; });
    const rp = s.replayed || {};
    const WH = s.realWebhooks != null ? s.realWebhooks : [
      { url: "https://api.acme.co/hooks/elementpay", events: "payment.*, payout.*", act: "1,204", err: "0.2%", last: "200 · 2 min ago", ok: true },
      { url: "https://erp.acme.co/ep/settlements", events: "settlement.completed", act: "88", err: rp.all ? "0.0%" : "18.2%", last: rp.all ? "200 · just now" : "503 · 6 min ago", ok: !!rp.all }
    ];
    const whi = Math.min(s.whSel == null ? (s.realWebhooks != null ? 0 : 1) : s.whSel, Math.max(0, WH.length - 1));
    out.whRows = WH.map((w, i) => ({ url: w.url, events: w.events, act: w.act, err: w.err, last: w.last, status: w.ok ? "Enabled" : "Failing", pillStyle: w.ok ? pill("var(--ok-bg)", "var(--ok-text)") : pill("var(--bad-bg)", "var(--bad-text)"), errStyle: MONO + "font-size: 12px; font-weight: 600; color: " + (w.ok ? "var(--ink)" : "var(--bad-text)"), rowStyle: "cursor: pointer; background: " + (i === whi ? "var(--surface-soft)" : "transparent"), onClick: () => this.setState({ whSel: i }) }));
    out.whUrl = (WH[whi] || {}).url || "No endpoints yet";
    const DLV = s.realWhDeliveries != null ? (s.realWhDeliveries[whi] || []) : whi === 1 ? [["settlement.completed", "XB-24113", 503, 3, "15:08"], ["settlement.completed", "XB-24111", 503, 5, "10:11"], ["settlement.completed", "XB-24110", 200, 1, "16:44"], ["settlement.completed", "XB-24108", 200, 1, "11:33"]] : [["payout.settled", "XB-24113", 200, 1, "15:04"], ["payment.created", "XB-24117", 200, 1, "09:42"], ["quote.locked", "XB-24117", 200, 1, "09:42"], ["payout.failed", "XB-24112", 200, 1, "11:58"]];
    out.whDeliveries = DLV.map(([ev, obj, code, att, time, epId, dlvId], i) => { const key = whi + "-" + i; const c2 = rp[key] || rp.all ? 200 : code; return { ev, obj, code: String(c2), att: c2 === code ? "Attempt " + att : "Replayed", time, codeStyle: pill(c2 < 300 ? "var(--ok-bg)" : "var(--bad-bg)", c2 < 300 ? "var(--ok-text)" : "var(--bad-text)"), canReplay: c2 >= 300, replay: () => { if (epId != null && dlvId != null) { api.replayDelivery(epId, dlvId).then(() => { this.setState(st => ({ replayed: Object.assign({}, st.replayed, { [key]: true }) })); toast(ev + " for " + obj + " replayed"); }).catch(e => toast("Replay failed: " + (e.message || ""))); return; } this.setState(st => ({ replayed: Object.assign({}, st.replayed, { [key]: true }) })); toast(ev + " for " + obj + " replayed · 200 OK"); } }; });
    out.whReplayAll = () => { const w = WH[whi]; if (w && w._id != null) { api.replayAll(w._id).then(() => { this.setState(st => ({ replayed: Object.assign({}, st.replayed, { all: true }) })); toast("Failed deliveries queued for replay"); }).catch(e => toast("Replay failed: " + (e.message || ""))); return; } this.setState(st => ({ replayed: Object.assign({}, st.replayed, { all: true }) })); toast("Failed deliveries replayed · endpoint healthy"); };
    out.whFailing = s.realWebhooks != null ? !!(WH[whi] && !WH[whi].ok) : whi === 1 && !rp.all;
    out.whAdd = () => { if (!s.apiConnected) { toast("Add endpoint: URL, events and a signing secret. Secret is shown once."); return; } const url = (typeof window !== "undefined" && window.prompt("Webhook endpoint URL (https://…):")) || ""; if (!url) return; api.createWebhookEndpoint(url.trim()).then(d => { const secret = d && (d.secret || (d.endpoint || {}).secret); this.epLoadData(); toast(secret ? "Endpoint added. Signing secret (shown once): " + secret : "Endpoint added."); }).catch(e => toast("Could not add endpoint: " + (e.message || ""))); };
    const EV = s.realEvents != null ? (s.simEvents || []).concat(s.realEvents) : (s.simEvents || []).concat([["payout.settled", "XB-24113", "15:04:12"], ["payment.created", "XB-24117", "09:42:03"], ["quote.locked", "XB-24117", "09:42:10"], ["funding.received", "XB-24115", "08:57:31"], ["payout.failed", "XB-24112", "11:58:40"], ["compliance.hold", "XB-24114", "17:23:02"], ["refund.completed", "XB-24109", "13:30:55"]]);
    const evi = Math.min(s.evSel || 0, EV.length - 1);
    out.evRows = EV.map(([type, obj, time], i) => ({ type, obj, time, style: "display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; width: 100%; padding: 10px 12px; border: 0; border-top: 1px solid var(--line); text-align: left; cursor: pointer; color: var(--ink); background: " + (i === evi ? "var(--indigo-tint)" : "transparent"), onClick: () => this.setState({ evSel: i }) }));
    const ev = EV[evi] || ["no.events", "—", "00:00:00"];
    out.evPayload = JSON.stringify({ id: "evt_" + (9000 + Math.max(0, evi) * 37).toString(16) + "a2", type: ev[0], created: "2026-11-07T" + ev[2] + "+03:00", livemode: !s.demoSandbox, data: { object: "payment", id: ev[1], status: ev[0].split(".")[1] } }, null, 2);
    const LOGS = s.realLogs != null ? s.realLogs : [["POST", "/v1/quotes", 201, 142, "idem_24118a", '{ "corridor": "KES-CNY", "send_amount": 500000 }', '{ "id": "Q-24118-A", "rate": 0.05512, "expires_in": 30 }'], ["POST", "/v1/payouts", 201, 188, "idem_24118b", '{ "quote_id": "Q-24118-A", "beneficiary_id": "ben_01" }', '{ "id": "XB-24118", "status": "awaiting_funds" }'], ["GET", "/v1/payouts/XB-24117", 200, 61, "", "", '{ "id": "XB-24117", "status": "settling" }'], ["POST", "/v1/payouts", 409, 44, "idem_24118b", '{ "quote_id": "Q-24118-B" }', '{ "error": "idempotency_key_reused", "message": "Key was used with a different body." }'], ["POST", "/v1/beneficiaries", 422, 73, "idem_ben_77", '{ "iban": "DE89 3704 0044 0532 0130 01" }', '{ "error": "invalid_iban", "message": "IBAN check digits do not match." }'], ["GET", "/v1/balances", 200, 38, "", "", '{ "KES": 4812300, "USDC": 68496.73 }']];
    const lgi = Math.min(s.logSel || 0, Math.max(0, LOGS.length - 1));
    out.logRows = LOGS.map(([m, path, code, ms, idem], i) => ({ m, path, code: String(code), ms: ms + " ms", idem: idem || "None", codeStyle: MONO + "font-size: 12px; font-weight: 600; color: " + (code < 300 ? "var(--ok-text)" : "var(--bad-text)"), rowStyle: "cursor: pointer; background: " + (i === lgi ? "var(--surface-soft)" : "transparent"), onClick: () => this.setState({ logSel: i }) }));
    const LG0 = LOGS[lgi] || ["GET", "—", 0, 0, "", "", ""];
    out.logReq = (LG0[0] + " " + LG0[1] + "\nIdempotency-Key: " + (LG0[4] || "none") + "\n\n" + (LG0[5] || "(no body)"));
    out.logRes = (LG0[2] + "\n\n" + (LG0[6] || ""));
    const sim = (type, obj, msg) => () => { const d = new Date(); const t = [d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2, "0")).join(":"); this.setState(st => ({ simEvents: [[type, obj, t]].concat(st.simEvents || []), evSel: 0 })); toast(msg); };
    out.sbTools = [["Simulate funds received", "Marks the newest awaiting-funds payment as funded", sim("funding.received", "XB-24116", "funding.received sent for XB-24116")], ["Simulate payout success", "Sends payout.settled for a test payout", sim("payout.settled", "XB-T0091", "payout.settled sent for XB-T0091")], ["Simulate payout failure", "Sends payout.failed with account_closed", sim("payout.failed", "XB-T0092", "payout.failed sent for XB-T0092")], ["Send test webhook", "Delivers a signed ping to every endpoint", sim("webhook.ping", "all endpoints", "Ping delivered to 2 endpoints")]].map(([label, note, onClick]) => ({ label, note, onClick }));
    out.sbBens = [["000123456789", "Bank account that always succeeds"], ["000999999999", "Bank account that fails with account_closed"], ["+254 700 000 001", "M-Pesa number that succeeds in 5 s"], ["+254 700 000 002", "M-Pesa number that times out"]].map(([n, note]) => ({ n, note }));
    out.quick = [["Authenticate", "curl https://api.elementpay.net/v1/balances \\\n  -H \"Authorization: Bearer $EP_SECRET_KEY\""], ["Create a quote", "curl https://api.elementpay.net/v1/quotes \\\n  -H \"Authorization: Bearer $EP_SECRET_KEY\" \\\n  -d corridor=KES-CNY -d send_amount=500000"], ["Create a payout", "curl https://api.elementpay.net/v1/payouts \\\n  -H \"Authorization: Bearer $EP_SECRET_KEY\" \\\n  -H \"Idempotency-Key: po_5521\" \\\n  -d quote_id=Q-24118-A -d beneficiary_id=ben_01"], ["Get status", "curl https://api.elementpay.net/v1/payouts/XB-24118 \\\n  -H \"Authorization: Bearer $EP_SECRET_KEY\""]].map(([title, code]) => ({ title, code, copy: () => { try { navigator.clipboard.writeText(code); } catch (e) {} toast(title + " snippet copied"); } }));
    out.ipChips = (s.ipList || []).map(ip => ({ ip, remove: () => this.setState(st => ({ ipList: st.ipList.filter(x => x !== ip) })) }));
    out.ipDraft = s.ipDraft || ""; out.setIpDraft = e => this.setState({ ipDraft: e.target.value });
    out.ipAdd = () => { const v = (s.ipDraft || "").trim(); if (!/^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/.test(v)) { toast("Enter an IPv4 address or CIDR range"); return; } this.setState(st => ({ ipList: st.ipList.concat([v]), ipDraft: "" })); toast(v + " added. Keys only work from listed addresses."); };
    out.goKeys = go("keys");

    /* partners */
    out.isPartners = V === "partners"; out.isConnectV = V === "connect"; out.isBillingV = V === "billing";
    const PT = [["Kisumu Cold Chain Ltd", "Live", "Aug 2026", "KES 182,400"], ["Eldoret Agro Exports", "Verified", "Sep 2026", "KES 0"], ["Nakuru Print Works", "Signed up", "Oct 2026", "KES 0"]].concat((s.ptInvited || []).map(e => [e, "Invited", "Nov 2026", "KES 0"]));
    const ptPal = { Live: ["var(--ok-bg)", "var(--ok-text)"], Verified: ["var(--indigo-tint)", "var(--indigo-text)"], "Signed up": ["var(--surface)", "var(--muted)"], Invited: ["var(--surface)", "var(--faint)"] };
    out.ptRows = (s.apiConnected ? ((s.realReferral && s.realReferral.referrals) || []).map(x => { const st = ptPal[x.status] ? x.status : "Invited"; return { name: x.email || x.referred_email || x.code || "Referral", st, when: (x.created_at || "").slice(0, 10), fees: x.reward_amount || "", style: pill(ptPal[st][0], ptPal[st][1]) }; }) : PT.map(([name, st, when, fees]) => ({ name, st, when, fees, style: pill(ptPal[st][0], ptPal[st][1]) })));
    out.ptInvite = s.ptInvite || ""; out.setPtInvite = e => this.setState({ ptInvite: e.target.value });
    out.ptSend = () => { const v = (s.ptInvite || "").trim(); if (v.indexOf("@") < 1) { toast("Enter a work email"); return; } if (s.apiConnected) { const rf = s.realReferral; const link = rf && rf.share_link ? window.location.origin + rf.share_link : ""; try { navigator.clipboard.writeText(link); } catch (e) {} this.setState({ ptInvite: "" }); toast("Referral emails are not sent from the console yet — your link is copied, send it to " + v + "."); return; } this.setState(st => ({ ptInvited: (st.ptInvited || []).concat([v]), ptInvite: "" })); toast("Invite sent to " + v); };
    out.ptCopy = () => { const rf = s.realReferral; const link = (s.apiConnected && rf && rf.share_link) ? (window.location.origin + rf.share_link) : "https://elementpay.net/r/acme-7k2"; try { navigator.clipboard.writeText(link); } catch (e) {} toast(s.apiConnected && rf ? "Referral link copied · code " + rf.code : "Referral link copied"); };

    /* overview additions — only metrics we can wire from real orders (or honest zeros).
       Fees / FX spread / avg settlement / success rate / counterparties / Customize
       are deferred until the API exposes them reliably (see docs/DEFERRED_FEATURES.md). */
    const ovTx = s.apiConnected ? (s.realTx || []) : [];
    /* Convert to home-currency equivalent only when XUSD has both legs. Never
       treat an unknown currency amount as home currency (would inflate KES totals). */
    const ovAmtHome = (x) => {
      const cur = String((x && x.cur) || "").toUpperCase();
      const amt = Number((x && x.amt) || 0);
      if (!cur || !Number.isFinite(amt)) return null;
      const fx = XUSD[cur];
      const homeFx = XUSD[HOME.cur];
      if (!fx || !homeFx) return null;
      return amt / fx * homeFx;
    };
    let ovSkippedFx = 0;
    const ovGross = ovTx.reduce((t, x) => {
      const v = ovAmtHome(x);
      if (v == null) { ovSkippedFx += 1; return t; }
      return t + v;
    }, 0);
    const ovNet = ovTx.filter((x) => x.st === "Paid").reduce((t, x) => {
      const v = ovAmtHome(x);
      return v == null ? t : t + v;
    }, 0);
    const ovFxNote = ovSkippedFx
      ? (ovSkippedFx === 1 ? "1 order without FX rate excluded" : ovSkippedFx + " orders without FX rate excluded")
      : null;
    const ovMetricDefs = [
      ["gross", "Gross volume", kesM(ovGross), ovFxNote || ("Loaded orders, " + HOME.cur + " equivalent")],
      ["net", "Net volume", kesM(ovNet), ovFxNote ? "Settled only · " + ovFxNote : "Settled only"],
    ];
    out.ovPeriodLabel = "Loaded orders";
    out.ovMetrics = ovMetricDefs.map(([id, label, value, note]) => ({ label, value, note, tip: note }));
    out.xMetricChips = [];
    out.ovShowCustomize = false;
    out.xCustOpen = false;
    out.xCustToggle = () => {};
    out.xCustLabel = "";
    out.ovActivation = acct !== "live" && acct !== "paused";
    out.ovActTitle = acct === "review" ? "Verification submitted · in review" : acct === "rejected" ? "Verification rejected" : (kybIndiv ? "Finish identity verification to move real money" : "Finish business verification to move real money");
    out.ovActNote = acct === "review" ? ("All " + kybTotal + " sections are in. Live payouts open when the review passes.") : kybDone + " of " + kybTotal + " sections done. Collections and payouts stay in sandbox until we approve " + (kybIndiv ? "you." : "your business.");
    out.ovActBar = "display: block; height: 100%; border-radius: 999px; background: var(--indigo); width: " + (acct === "review" ? 100 : Math.round(kybDone / Math.max(1, kybTotal) * 100)) + "%";
    out.ovActCta = acct === "review" ? "View submission" : "Continue verification";
    /* Explore-in-sandbox is design-mode only — hide until Developers ships. Appeal stays for rejected. */
    out.ovSandboxShow = acct === "rejected";
    out.ovSandbox = acct === "rejected" ? openAppeal : () => {};
    out.ovSandboxLabel = acct === "rejected" ? "Appeal instead" : "";
    const Q = [];
    all.filter(p => p.status === "Awaiting approval").forEach(p => Q.push({ title: "Approve " + p.id + " · " + xfmt(p.send, XCOR[p.corr].from), note: "To " + party(p) + ". Second approval, above " + kes(Infinity) + ".", cta: "Approve", tone: "var(--indigo)", onClick: () => this.xApprove(p.id) }));
    all.filter(p => p.status === "Awaiting funds").slice(0, 2).forEach(p => Q.push({ title: p.id + " awaiting funds", note: xfmt(p.send, XCOR[p.corr].from) + " to " + party(p) + ". Quote expired, we requote when funds land.", cta: "Open", tone: "var(--warn-text)", onClick: go("xdetail", { xpSel: p.id }) }));
    all.filter(p => p.status === "On hold").forEach(p => Q.push({ title: p.id + " on hold", note: "Compliance needs the commercial invoice.", cta: "Upload", tone: "var(--warn-text)", onClick: go("xdetail", { xpSel: p.id }) }));
    if ((acct === "unverified" || acct === "moreinfo") && docs.some(d => d.status === "Rejected")) {
      const rejected = docs.filter(d => d.status === "Rejected");
      const first = rejected[0];
      Q.push({ title: (first && first.name ? first.name : "Document") + " rejected", note: (first && first.reason) || "Upload a clearer scan or a more recent document.", cta: "Fix", tone: "var(--bad-text)", onClick: openKyb(3) });
    }
    /* Demo-only "webhook failing" queue item removed — real webhook health lives under Developers. */
    out.ovQueue = Q.map(x => Object.assign({}, x, { dotStyle: "width: 8px; height: 8px; margin-top: 6px; flex-shrink: 0; border-radius: 999px; background: " + x.tone }));
    out.ovQueueCount = String(Q.length);
    out.ovQueueEmpty = Q.length === 0;
    out.ovQueueHas = Q.length > 0;
    /* Corridor / breakdown / indicative rates were demo aggregates. Hide until wired. */
    out.ovCorr = [];
    out.ovCorrEmpty = true;
    out.ovCorrHas = false;
    out.ovRates = [];
    out.ovBreak = [];

    /* status banners */
    const BAN = {
      unverified: ["var(--warn-bg)", "var(--warn-text)", "!", "Verification required", kybDone + " of " + kybTotal + " sections done. Real payouts open once we approve " + (kybIndiv ? "you." : "your business."), "Continue verification", openKyb()],
      review: ["var(--indigo-tint)", "var(--indigo-text)", "◷", "Verification in review", "Payouts stay off until the review passes. You can keep building in sandbox.", "View submission", openKyb(5)],
      moreinfo: ["var(--warn-bg)", "var(--warn-text)", "!", "More information required", rejectSummary || (kybIndiv ? "We need clearer documents or a corrected detail before we can finish verification." : "We need clearer documents or corrected business details before we can finish verification."), "Fix items", openKyb(3)],
      rejected: ["var(--bad-bg)", "var(--bad-text)", "✕", "Verification rejected", rejectSummary || "Verification did not pass. Fix the items listed in Business verification, then resubmit.", "Fix and resubmit", openKyb(fixStageFromFindings)],
      paused: ["var(--bad-bg)", "var(--bad-text)", "‖", "Payouts paused", "We are reviewing a run of payouts to new beneficiaries. Nothing needed from you right now. Balances stay where they are and collections keep working.", "Contact compliance", () => { try { window.location.href = "mailto:compliance@elementpay.net"; } catch (e) {} }]
    }[acct];
    out.banShow = !!BAN && !(s.view === "overview" && acct === "unverified");
    if (BAN) { out.banStyle = "display: flex; align-items: center; gap: 12px; padding: 12px 24px; border-bottom: 1px solid var(--border); flex-wrap: wrap; background: " + BAN[0] + "; color: " + BAN[1]; out.banIconStyle = "width: 24px; height: 24px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; border: 1.5px solid currentColor"; out.banIcon = BAN[2]; out.banTitle = BAN[3]; out.banNote = BAN[4]; out.banCta = BAN[5]; out.banAct = BAN[6]; }
    out.sbShow = !!s.demoSandbox && !s.apiConnected; out.sbOff = () => this.setState({ demoSandbox: false });

    /* header: search, get started, demo */
    out.palOpenAct = () => this.setState({ palette: true, palQ: "", gsMenu: false, demoMenu: false });
    const E0 = !s.xEmpty; const GS = [["Verify your business", E0 && verified, openKyb()], ["Add a funding source", E0, go("wallets")], ["Create a payment link", E0, go("checkout", { checkoutMode: "link" })], ["Invite a teammate", E0, () => toast("Team invites are coming later.")]];
    const gsN = GS.filter(g => g[1]).length;
    out.gsLabel = "Get started · " + gsN + "/" + GS.length;
    out.gsToggle = () => this.setState({ gsMenu: !s.gsMenu, demoMenu: false });
    out.gsOpen = !!s.gsMenu;
    out.gsPillStyle = "display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px; border-radius: 999px; cursor: pointer; font-size: 12.5px; font-weight: 600; border: 1px solid var(--indigo-soft); background: var(--indigo-tint); color: var(--indigo-text)";
    out.gsBar = "display: block; height: 100%; border-radius: 999px; background: var(--indigo); width: " + Math.round(gsN / GS.length * 100) + "%";
    out.gsItems = GS.map(([label, done, act]) => ({ label, onClick: act, mark: done ? "✓" : "", markStyle: "width: 18px; height: 18px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; " + (done ? "background: var(--indigo); color: var(--on-indigo)" : "border: 1.5px solid var(--border-strong)"), labelStyle: "font-weight: 600; color: " + (done ? "var(--muted)" : "var(--ink)") + (done ? "; text-decoration: line-through" : "") }));
    out.demoToggle = () => this.setState({ demoMenu: !s.demoMenu, gsMenu: false });
    out.demoOpen = !!s.demoMenu;
    const segSt = on => "white-space: nowrap; padding: 6px 9px; border-radius: 7px; cursor: pointer; font-size: 12px; font-weight: 600; border: 1px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)");
    out.demoGroups = [
      ["Account status", [["unverified", "Unverified"], ["review", "In review"], ["moreinfo", "More info"], ["rejected", "Rejected"], ["live", "Live"], ["paused", "Payouts paused"]].map(([v, l]) => ({ label: l, style: segSt(acct === v), onClick: () => this.setState({ acct: v }) }))],
      ["Mode", [[false, "Live"], [true, "Sandbox"]].map(([v, l]) => ({ label: l, style: segSt(!!s.demoSandbox === v), onClick: () => this.setState({ demoSandbox: v }) }))],
      ["Business scope", [["local", "Local only"], ["international", "International only"], ["both", "Both"]].map(([v, l]) => ({ label: l, style: segSt((s.scope || "both") === v), onClick: () => this.setState({ scope: v, view: v === "local" && (s.view === "xborder" || s.view === "xdetail") ? "overview" : s.view }) }))],
      ["Data", [[false, "Populated"], [true, "Empty"]].map(([v, l]) => ({ label: l, style: segSt(!!s.xEmpty === v), onClick: () => this.setState({ xEmpty: v }) }))]
    ].map(([label, opts]) => ({ label, opts }));

    /* palette */
    out.palOpen = !!s.palette; out.palClose = () => this.setState({ palette: false });
    out.palQ = s.palQ || ""; out.setPalQ = e => this.setState({ palQ: e.target.value });
    const pal = [];
    [["Overview", "overview"], ["International payouts", "xborder"], ["Recipients", "bens"], ["Bulk payouts", "bulk"], ["Transactions", "transactions"], ["Wallets", "wallets"], ["Payment links", "checkout"], ["Clients", "remitters"], ["Settings", "settings"]].forEach(([l, v]) => pal.push(["Page", l, "Go to page", go(v)]));
    pal.push(["Page", kybIndiv ? "Identity verification" : "Business verification", "KYB wizard", openKyb()]);
    all.forEach(p => pal.push(["Payment", p.id + " · " + party(p), xfmt(p.send, XCOR[p.corr].from) + " · " + p.status, go("xdetail", { xpSel: p.id })]));
    allBens.forEach(b => pal.push(["Recipient", b.name, b.cur + " · " + b.rail, go("bens", { benQ: b.name, benFilter: "All" })]));
    XREM.forEach(c => pal.push(["Client", c.name, c.countryName, go("remitters", { remQ: c.name })]));
    [["Storefront checkout", "pay.elementpay.net/c/acme"], ["Invoice 1042", "pay.elementpay.net/i/1042"]].forEach(([l, sub]) => pal.push(["Link", l, sub, go("checkout", { checkoutMode: "link" })]));
    /* Developers / Linked accounts / Refer-and-earn / Billing palette entries parked. */
    CAT.forEach(x => pal.push(["Product", x.name, x.sku + " · " + x.st, go("catalog", { catSel: x.id, catTab: "overview" })]));
    const pq = (s.palQ || "").trim().toLowerCase();
    const pf = (pq ? pal.filter(x => (x[0] + " " + x[1] + " " + x[2]).toLowerCase().includes(pq)) : pal.filter(x => x[0] === "Page")).slice(0, 9);
    out.palItems = pf.map(([kind, label, sub, act], i) => ({ kind, label, sub, onClick: act, style: "display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 16px; border: 0; text-align: left; cursor: pointer; color: var(--ink); background: " + (i === 0 && pq ? "var(--indigo-tint)" : "transparent") }));
    out.palNone = pf.length === 0;
    out.palKey = e => { if (e.key === "Enter" && pf[0]) pf[0][3](); };

    /* KYB wizard */
    out.kybOpen = !!s.kybOpen;
    /* Individuals have no Ownership step (stage 2). Clamp render + persist so
       Back / stale nav never strand them on directors-and-UBO copy, and
       sessionStorage does not keep writing stage 2. */
    let ks = s.kybStage || 1;
    if (kybIndiv && ks === 2) {
      ks = 1;
      if (s.kybStage === 2 && !this._kybStageClampQueued) {
        this._kybStageClampQueued = true;
        Promise.resolve().then(() => {
          this._kybStageClampQueued = false;
          if ((this.state.kyb || {}).type === "Individual" && this.state.kybStage === 2) {
            this.setState({ kybStage: 1 });
          }
        });
      }
    }
    const setK = o => { this.setState(st => ({ kyb: Object.assign({}, st.kyb, o) })); this.xKybSave(); };
    out.kybD = kd;
    out.kybSet = e => setK({ [e.target.dataset.k]: e.target.value });
    out.kybClose = () => { this.setState({ kybOpen: false }); toast("Saved. Pick up where you left off from Verification."); };
    out.kybSaved = s.kybSaved
      || (s.apiConnected && !s.kybHydrated ? "Loading saved verification…" : "All changes saved");
    out.kybWizardTitle = kybIndiv ? "Identity verification" : "Business verification";
    const KST_ALL = [
      [1, "Your details", kybIndiv ? "About you and your activity" : "Business and activity"],
      [2, "Ownership", kybSole ? "The owner and any signatory" : "Directors, UBOs, signatories"],
      [3, "Documents", kybIndiv ? "ID and proof of address" : kybSole ? "Registration and tax papers" : "Registry and tax papers"],
      [4, "Identity check", "Liveness for " + (kybIndiv ? "you" : "the representative")],
      [5, "Review and submit", "Confirm and send"]
    ];
    /* An individual has no directors or shareholders, so stage 2 is dropped
       rather than shown as an unsatisfiable step. */
    const KST = KST_ALL.filter(([n]) => !(kybIndiv && n === 2));
    const cdone = { 1: c1, 2: c2, 3: c3, 4: c4, 5: acct !== "unverified" };
    out.kybStages = KST.map(([n, label, sub], si) => ({ label, sub, /* Number by position, not by canonical stage id — otherwise a dropped stage leaves a gap (1, 3, 4, 5). */ mark: cdone[n] && n !== ks ? "✓" : String(si + 1), onClick: () => this.setState({ kybStage: n }), style: "display: flex; align-items: flex-start; gap: 11px; width: 100%; padding: 10px; border: 0; border-radius: 10px; text-align: left; cursor: pointer; color: var(--ink); background: " + (n === ks ? "var(--panel)" : "transparent") + (n === ks ? "; box-shadow: 0 0 0 1px var(--border)" : ""), numStyle: "width: 24px; height: 24px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; " + (n === ks ? "background: var(--indigo); color: var(--on-indigo)" : cdone[n] ? "background: var(--ok-bg); color: var(--ok-text)" : "border: 1.5px solid var(--border-strong); color: var(--muted)") }));
    for (let i = 1; i <= 5; i++) out["kyb" + i] = ks === i;
    const ksIdx = KST.findIndex(([n]) => n === ks);
    out.kybStepOf = "Step " + (ksIdx + 1) + " of " + KST.length;
    out.kybTitle = (KST.find(([n]) => n === ks) || KST[0] || KST_ALL[0])[1];
    out.kybSub = ({
      1: (kybIndiv
        ? "Tell us about you. Everything saves as you type. Nothing goes to review until you confirm on the last step."
        : "Tell us about the business. Everything saves as you type. Nothing goes to review until you confirm on the last step."),
      2: (kybSole
        ? "List yourself as the owner with date of birth and ID. Ownership is fixed at 100% for a sole proprietor."
        : "List every director and anyone owning 25% or more. Include date of birth and ID for each. Ownership must total 100%."),
      3: (kybIndiv
        ? "Upload a clear photo of your ID and proof of address. We review each file and tell you if anything needs replacing."
        : "Upload clear scans or photos of the business papers. Our compliance team reviews each file and tells you if anything needs replacing."),
      4: (kybIndiv
        ? "Complete a short liveness and ID check on a secure link. It is automated and usually takes about two minutes."
        : "The account representative completes a short liveness and ID check on a secure link. It is automated and takes about two minutes, separate from the business documents our team reviews."),
      5: (kybIndiv
        ? "Check each section, finish anything outstanding, then submit. The identity check clears automatically; documents go to our team for review."
        : "Check each section, finish anything outstanding, then submit. The identity check clears automatically; the business documents go to our compliance team for manual review.")
    })[ks];
    out.kybStatusLabel = ({ unverified: "Not submitted", review: "In review", moreinfo: "More information required", rejected: "Rejected", live: "Approved", paused: "Approved" })[acct];
    out.kybStatusStyle = verified ? pill("var(--ok-bg)", "var(--ok-text)") : acct === "review" ? pill("var(--indigo-tint)", "var(--indigo-text)") : acct === "rejected" ? pill("var(--bad-bg)", "var(--bad-text)") : pill("var(--warn-bg)", "var(--warn-text)");
    out.kybIsIndividual = kybIndiv;
    out.kybIdRole = kybIndiv ? "You · identity check" : "Director and account representative";
    out.kybIdSentNote = "Identity check link is open. It stays valid for 24 hours and resumes where you left off. Wait for verification — do not start a new check yet.";
    out.kybIdRunNote = "Verifying identity… Smile can take a few minutes. Do not start another check.";
    out.kybConfirmLabel = kybIndiv
      ? "I confirm the information is accurate and that this account is for me."
      : "I confirm the information is accurate and that I can act for this business.";
    out.kybShowIndivId = kybIndiv;
    out.kybShowTrading = !kybIndiv;
    out.kybShowReg = !kybIndiv;
    out.kybShowWebsite = !kybIndiv;
    out.kybShowPhone = true;
    out.kybShowBand = !kybIndiv;
    /* Registry assist stays on the backend / ops path - not a merchant self-serve control. */
    out.kybShowRegistryLookup = false;
    out.kybLookupRegistry = () => {};
    out.kybLookupLabel = "Look up registry";
    out.kybLookupDisabled = true;

    out.kybShowBizAddr = !kybIndiv;
    const req = (label) => label + " *";
    out.kybLabelLegal = req(kybIndiv ? "Full name" : kybSole ? "Registered business name" : "Legal name");
    out.kybLabelTrading = kybSole ? "Trading name (if different)" : "Trading name";
    out.kybLabelReg = req(kybSole ? "Business name registration number" : "Registration number");
    out.kybLabelInc = req(kybIndiv ? "Date of birth" : kybSole ? "Date registered" : "Date of incorporation");
    out.kybLabelRegAddr = req(kybIndiv ? "Home address" : "Registered address");
    out.kybLabelBizAddr = "Business address (optional)";
    out.kybLabelIndustry = req(kybIndiv ? "What you do" : "Industry");
    /* Replaces the fixed 8-country corridor chips: the catalog covers 35 markets,
       so a free-text answer both fits reality and tells compliance more. */
    out.kybLabelPurpose = req("What is this account for?");
    out.kybPurposePlaceholder = kybIndiv
      ? "e.g. Receiving payments from clients in the UK and sending money home to Kenya."
      : "e.g. Paying suppliers in China and collecting from customers in Nigeria and Tanzania. Include the countries you expect to send to or receive from.";
    out.kybLabelCountry = req(kybIndiv ? "Country of residence" : kybSole ? "Country of registration" : "Country of incorporation");
    out.kybLabelWebsite = req("Website");
    out.kybLabelPhone = req(kybIndiv ? "Phone" : "Business phone");
    out.kybPhonePlaceholder = "+2547XXXXXXXX";
    out.kybLabelBand = req("Monthly volume");
    /* Structure under Business — not a third Individual card. Sole hides UBO
       pressure via ownership copy + single-owner defaults. Once the vault has
       a saved package, show the chosen structure only (resume, not a restart). */
    out.kybTypeHeading = "Business structure";
    const structureSelected = kybSole ? "Sole proprietor" : "Registered business";
    const structureLocked = !!s.kybStructureLocked || stOv;
    out.kybTypes = structureLocked
      ? [{
          label: structureSelected,
          note: kybSole
            ? "One owner - from your saved verification package"
            : "Company or partnership - from your saved verification package",
          style: cardSt(true),
          onClick: () => {},
        }]
      : [
          ["Registered business", "Company or partnership - directors and anyone owning 25%+"],
          ["Sole proprietor", "One owner only - no UBO list"],
        ].map(([label, note]) => ({
          label,
          note,
          style: cardSt(structureSelected === label),
          onClick: () => {
            setK({ type: label });
            this.setState(st => {
              let nextPeople = st.kybPeople || [];
              if (label === "Sole proprietor") {
                const first = nextPeople[0] || {};
                /* Owner is a person - never prefill the company legal name here. */
                nextPeople = [{
                  name: first.name || "",
                  role: "Owner",
                  own: "100",
                  nat: first.nat || "",
                  idType: first.idType || "National ID",
                  idNo: first.idNo || "",
                  dob: first.dob || "",
                  res: first.res || "",
                }];
              }
              return {
                kybPeople: nextPeople,
                /* Build docs from the normalized owner list (sole = one person). */
                kybDocs: kybMergeDocs(kybDocsFor(label, nextPeople), st.kybDocs || []),
              };
            });
          },
        }));
    out.kybBands = ["Under USD 10K", "USD 10K to 100K", "USD 100K to 500K", "Over USD 500K"].map(b => ({ label: b, style: chipSt(kd.band === b), onClick: () => setK({ band: b }) }));
    out.kybShowAddPerson = !kybSole && !stOv;
    out.kybPeopleRows = people.map((p, i) => {
      const ownN = Number(p.own);
      const idCountry = kybCountryIso(p.nat || kd.country);
      const idShapeIssue = !stOv ? kybPersonIdShapeIssue(p, idCountry) : "";
      let flagNote = "";
      if (!stOv) {
        if (!p.name) flagNote = "Full name missing";
        else if (idShapeIssue) flagNote = idShapeIssue;
        else if (!p.dob) flagNote = "Date of birth missing";
        else if (!kybPersonIsAdult(p.dob)) flagNote = "Must be 18 or older";
        else if (
          kybSole
          && kd.legalName
          && String(p.name || "").trim().toLowerCase() === String(kd.legalName || "").trim().toLowerCase()
        ) flagNote = "Use the owner's personal name, not the business name";
        else if (!kybSole && (!Number.isFinite(ownN) || ownN < 0 || ownN > 100)) flagNote = "Ownership must be 0-100%";
      }
      const dobIssue = flagNote === "Date of birth missing" || flagNote === "Must be 18 or older";
      /* Border from shape check alone — do not hide when flagNote prioritizes name. */
      const idIssue = !!idShapeIssue;
      const keNationalId = idCountry === "KE" && kybIdTypeIsNationalId(p.idType);
      const fieldInStyle = (bad) => "padding: 10px 12px; border: 1px solid "
        + (bad ? "var(--bad-text)" : "var(--border-strong)")
        + "; border-radius: 8px; background: var(--panel); font-size: 13.5px; color: var(--ink); min-width: 0; box-sizing: border-box; width: 100%";
      return Object.assign({}, p, {
        i,
        title: p.name || "New person",
        initial: (p.name || "?").slice(0, 1),
        own: kybSole ? "100" : p.own,
        ownLocked: kybSole || stOv,
        canRemove: !kybSole && !stOv && people.length > 1,
        flagNote,
        flagStyle: flagNote
          ? ((dobIssue || idIssue) ? pill("var(--bad-bg)", "var(--bad-text)") : pill("var(--warn-bg)", "var(--warn-text)"))
          : "display: none",
        dobStyle: fieldInStyle(dobIssue),
        idNoStyle: fieldInStyle(idIssue),
        idNoPlaceholder: keNationalId ? "7–9 digits" : "",
        idNoInputMode: keNationalId ? "numeric" : "text",
        remove: () => {
          if (kybSole) return;
          this.setState(st => {
            const SP = st.kybPeople.filter((x, n) => n !== i);
            return { kybPeople: SP, kybDocs: kybMergeDocs(kybDocsFor((st.kyb || {}).type || "Registered business", SP), st.kybDocs) };
          });
          this.xKybSave();
        },
      });
    });
    out.kybPSet = e => {
      const i = +e.target.dataset.i;
      const k = e.target.dataset.k;
      let v = e.target.value;
      if (k === "own") {
        if (kybSole) return;
        /* Keep trailing "." while typing (e.g. "33.") so decimals are editable. */
        const cleaned = String(v).replace(/[^0-9.]/g, "");
        if (cleaned === "" || cleaned === ".") {
          v = cleaned;
        } else if (/\.$/.test(cleaned) && cleaned.indexOf(".") === cleaned.length - 1) {
          const head = Number(cleaned.slice(0, -1));
          v = Number.isFinite(head) ? String(Math.max(0, Math.min(100, head))) + "." : cleaned;
        } else {
          const n = Number(cleaned);
          if (Number.isFinite(n)) v = String(Math.max(0, Math.min(100, n)));
        }
      }
      this.setState(st => {
        let SP = st.kybPeople.map((x, n) => n === i ? Object.assign({}, x, { [k]: v }) : x);
        if (kybSole) {
          SP = SP.slice(0, 1).map((x) => Object.assign({}, x, { role: "Owner", own: "100" }));
        }
        return { kybPeople: SP, kybDocs: kybMergeDocs(kybDocsFor((st.kyb || {}).type || "Registered business", SP), st.kybDocs) };
      }, () => {
        if (k === "dob" && v && !kybPersonIsAdult(v)) {
          toast("Date of birth must be a real date and the person must be 18 or older.");
        }
        if (k === "idNo" || k === "idType" || k === "nat") {
          const person = (this.state.kybPeople || [])[i];
          if (person) {
            const issue = kybPersonIdShapeIssue(person, kybCountryIso(person.nat || kd.country));
            if (issue && String(person.idNo || "").trim()) toast(issue + ".");
          }
        }
        if (k === "own" && !kybSole) {
          const sum = kybOwnershipSum(this.state.kybPeople || []);
          if (sum > 100) toast("Ownership totals " + sum + "%. It must equal 100%.");
        }
        this.xKybSave();
      });
    };
    out.kybAddPerson = () => {
      if (kybSole) { toast("Sole proprietors have a single owner."); return; }
      this.setState(st => {
        const SP = st.kybPeople.concat([{ name: "", role: "Director", own: "0", nat: "", idType: "National ID", idNo: "", dob: "", res: "" }]);
        return { kybPeople: SP, kybDocs: kybMergeDocs(kybDocsFor((st.kyb || {}).type || "Registered business", SP), st.kybDocs) };
      });
      this.xKybSave();
    };
    const ownSum = kybOwnershipSum(people);
    out.kybOwnNote = kybSole
      ? "Sole proprietor: one owner at 100%. Add your personal details only."
      : (
        ownSum > 100
          ? "Ownership listed: " + ownSum + "%. Too high - total must equal 100%."
          : ownSum < 100
            ? "Ownership listed: " + ownSum + "%. List every director and anyone owning 25% or more until the total is 100%."
            : "Ownership listed: 100%."
      );
    out.kybIdUboNote = kybSole
      ? ""
      : "For now the signed-in account representative completes the Smile identity check. Sharing a check link to each UBO by email is coming next.";
    const DP = { Accepted: ["var(--ok-bg)", "var(--ok-text)", "✓"], Rejected: ["var(--bad-bg)", "var(--bad-text)", "✕"], Missing: ["var(--surface)", "var(--muted)", "○"], Uploaded: ["var(--indigo-tint)", "var(--indigo-text)", "↑"], "In review": ["var(--warn-bg)", "var(--warn-text)", "◷"], "Not required": ["var(--surface)", "var(--faint)", "–"] };
    out.kybDocRows = docsForGate.map(d0 => stOv ? Object.assign({}, d0, { status: d0.status === "Not required" ? d0.status : "Accepted", reason: "" }) : d0).map((d, i) => ({ name: d.name, note: d.note, fileName: d.fileName || "", reason: d.reason, hasReason: d.status === "Rejected" && !!d.reason, status: d.status, icon: DP[d.status][2], pillStyle: pill(DP[d.status][0], DP[d.status][1]), canUpload: !stOv && d.status !== "Accepted", cta: (d.status === "Missing" || d.status === "Not required") ? "Upload" : "Replace",
      upload: () => {
        if (!s.apiConnected) {
          const docName = d.name;
          this.setState(st => ({ kybDocs: st.kybDocs.map((x) => x.name === docName ? Object.assign({}, x, { status: "Uploaded", reason: "" }) : x) }));
          this.xKybSave(); toast(docName + " uploaded");
          setTimeout(() => this.setState(st => ({ kybDocs: st.kybDocs.map((x) => x.name === docName && x.status === "Uploaded" ? Object.assign({}, x, { status: "In review" }) : x) })), 1500);
          return;
        }
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*,application/pdf";
        input.onchange = () => {
          const file = input.files && input.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const raw = String(reader.result || "");
            const b64 = raw.includes(",") ? raw.split(",")[1] : raw;
            const docName = d.name;
            const category = d.category || kybDocCategory(d.name);
            let issuedOn;
            if (kybNeedsIssuedOn(category)) {
              issuedOn = kybAskIssuedOn();
              if (!issuedOn) {
                toast("Document date (YYYY-MM-DD) is required for " + docName + ".");
                return;
              }
            }
            api.kybUploadDocument(category, b64, file.name, file.type || "application/octet-stream", issuedOn)
              .then((res) => {
                const docId = res && res.document && res.document.id;
                const email = this.state.realUserEmail || this.state.authEmail;
                if (docId) kybSaveDocBinding(email, docId, docName);
                const catKey = String(category || "").toLowerCase();
                this.setState((st) => {
                  const nextDocs = st.kybDocs.map((x) => x.name === docName
                    ? Object.assign({}, x, { status: "In review", reason: "", fileName: file.name, documentId: docId || x.documentId })
                    : x);
                  const docRow = nextDocs.find((x) => x.name === docName) || { name: docName, category: catKey };
                  const nextFindings = kybFindingsWithoutDoc(st.kybRejectFindings, docRow);
                  const nextFixed = Object.assign({}, st.kybFixedDocCategories || {});
                  /* Sticky fix is for Gate A date findings; other replaces only drop matching findings. */
                  if (catKey && kybNeedsIssuedOn(catKey)) nextFixed[catKey] = true;
                  return {
                    kybDocs: nextDocs,
                    kybRejectFindings: nextFindings,
                    kybRejectSummary: nextFindings.length
                      ? nextFindings.map((f) => f.reason || f.label || f.key).filter(Boolean).join("; ")
                      : "",
                    kybFixedDocCategories: nextFixed,
                  };
                });
                toast(docName + " uploaded · " + file.name);
              })
              .catch((e) => {
                const msg = (e && e.message) || "";
                if (/too many documents/i.test(msg)) {
                  toast("Replace failed — remove an older file for this category on the server, or try again after a refresh.");
                  return;
                }
                toast("Upload failed: " + msg);
              });
          };
          reader.readAsDataURL(file);
        };
        input.click();
      } }));
    const kid = c4 ? "done" : (s.kybId || "todo");
    out.kybIdTodo = kid === "todo";
    out.kybIdRun = kid === "running";
    out.kybIdSent = kid === "sent";
    out.kybIdDone = kid === "done";
    out.kybIdFailed = kid === "failed";
    out.kybIdFailNote = "Smile finished on their side, but ElementPay did not get an approved identity result. Sandbox often rejects with no face match. Retry with a clear selfie that matches the ID photo.";
    out.kybIdUboNoteShow = !!(out.kybIdUboNote);
    /* KYC and KYB are two different processes and should not look like one:
       the identity check is an automated SmileID link (POST /kyc/initiate,
       JWT-authed), while the business documents are reviewed by hand. */
    /* Same-tab navigation keeps user gesture + Smile redirect_url return working.
       New-tab open after await /kyc/initiate is often blocked and leaves users
       orphaned on Smile "Submission Complete" with no console return. */
    const kycReturnUrl = () => {
      try {
        if (typeof window !== "undefined" && window.location && window.location.origin) {
          return window.location.origin + "/?kyb=1&kybStage=4";
        }
      } catch (e) {}
      return "https://console.elementpay.net/?kyb=1&kybStage=4";
    };
    const kycOpen = (url) => {
      try {
        if (typeof window !== "undefined" && window.location) {
          window.location.assign(url);
          return true;
        }
      } catch (e) {}
      try {
        const w = window.open(url, "_blank", "noopener");
        return !!(w);
      } catch (e2) { return false; }
    };
    const kycStart = (mode) => () => {
      if (this._kybIdentityPollRunning || s.kybId === "running") {
        toast("Identity check is still verifying. Wait or use Check status.");
        return;
      }
      if (s.kybId === "sent") {
        toast("A check link is already open. Use Check status — start a new one only if it failed.");
        return;
      }
      if (!s.apiConnected) {
        if (mode === "device") { this.setState({ kybId: "running" }); setTimeout(() => { this.setState({ kybId: "done" }); this.xKybSave(); }, 2200); return; }
        this.setState({ kybId: "sent" }); toast(mode === "sms" ? "Link sent by SMS" : "Link sent by email"); return;
      }
      this.setState({ kybId: "running" });
      /* Persist type + profile before same-tab Smile leave so return hydrate works. */
      kybWriteNav(this.state);
      const flushProfile = () => {
        clearTimeout(this._kyT);
        const profile = kybProfileFromUi(this.state.kyb || KYB_BLANK, this.state.kybPeople || [], this.state);
        if (!Object.keys(profile).length) return Promise.resolve();
        return this.xKybEnsureSession(undefined, { bootstrapOnly: true })
          .then(() => api.kybPatchProfile(profile))
          .catch(() => null);
      };
      flushProfile()
        .then(() => api.post("/kyc/initiate", { redirect_url: kycReturnUrl() }))
        .then(d => {
          if (d && d.already_verified) {
            this.setState({ kybId: "done" });
            toast("Identity check already passed.");
            return;
          }
          const url = d && (d.link || d.url || d.verification_url || (d.data || {}).link || (d.data || {}).url);
          if (mode === "device" && url) {
            this.setState({ kybId: "sent" });
            toast("Opening identity check…");
            if (!kycOpen(url)) toast("Could not open identity check. Allow redirects or open: " + url);
            return;
          }
          this.setState({ kybId: "sent" });
          toast(url ? "Identity-check link ready: " + url : "Identity check started — check your email for the link.");
        })
        .catch(e => { this.setState({ kybId: "" }); toast("Could not start the identity check: " + (e.message || "")); });
    };
    out.kybIdStart = kycStart("device");
    out.kybIdSms = kycStart("sms");
    out.kybIdEmail = kycStart("email");
    out.kybIdRefresh = () => {
      if (!s.apiConnected) return;
      if (this._kybIdentityPollRunning || s.kybId === "running") {
        toast("Already checking identity status…");
        return;
      }
      const sessionGen = this._kybSessionGen || 0;
      api.get("/kyc/status")
        .then(d => {
          if ((this._kybSessionGen || 0) !== sessionGen) return;
          if (d && d.verified) { this.setState({ kybId: "done" }); toast("Identity check passed."); return; }
          if (d && d.pending_link) {
            toast("Still verifying — polling for the Smile result.");
            this.xKybPollIdentity(20);
            return;
          }
          const last = String((d && (d.last_link_status || d.lastLinkStatus)) || "").toLowerCase();
          if (last === "failed") {
            this.setState({ kybId: "failed" });
            toast("Identity check did not pass. Try again.");
            return;
          }
          toast("Identity check is still pending — waiting for verification callback.");
        })
        .catch(e => {
          if ((this._kybSessionGen || 0) !== sessionGen) return;
          toast("Could not read the identity-check status: " + (e.message || ""));
        });
    };
    out.kybReview = [[1, "Your details", c1], [2, "Ownership", c2], [3, "Documents", c3], [4, "Identity check", c4]].filter(([n]) => !(kybIndiv && n === 2)).map(([n, label, ok]) => {
      const idFailed = n === 4 && !ok && s.kybId === "failed";
      const state = ok ? "Complete" : (idFailed ? "Failed" : "Incomplete");
      const style = ok
        ? pill("var(--ok-bg)", "var(--ok-text)")
        : (idFailed ? pill("var(--bad-bg)", "var(--bad-text)") : pill("var(--warn-bg)", "var(--warn-text)"));
      return { label, state, style, onClick: () => this.setState({ kybStage: n }) };
    });
    const todo = [];
    if (!c1) todo.push([!String(kd.phone || "").trim()
      ? ("Your details: add a " + (kybIndiv ? "phone number" : "business phone") + " with country code")
      : ("Your details: fill " + (kybIndiv ? "full name, date of birth, ID, gender, address and what the account is for" : "legal name, registration number and what the account is for")), 1]);
    if (!kybIndiv && !stOv) people.forEach(p => {
      const who = p.name || "the new person";
      const idCountry = kybCountryIso(p.nat || kd.country);
      const idIssue = kybPersonIdShapeIssue(p, idCountry);
      if (!p.name || idIssue === "ID number missing") {
        todo.push(["Ownership: add the ID number for " + who, 2]);
      } else if (idIssue) {
        todo.push(["Ownership: " + idIssue + " for " + who, 2]);
      }
      if (p.name && p.idNo && !p.dob) todo.push(["Ownership: add date of birth for " + p.name, 2]);
      else if (p.name && p.idNo && p.dob && !kybPersonIsAdult(p.dob)) {
        todo.push(["Ownership: date of birth for " + p.name + " must be 18 or older", 2]);
      }
    });
    if (!stOv) docsForGate.forEach(d => { if (d.status === "Missing" || d.status === "Rejected") todo.push(["Documents: " + (d.status === "Missing" ? "upload " : "replace ") + d.name + (d.reason ? " (" + d.reason + ")" : ""), 3]); });
    if (!c4) todo.push(["Identity check: complete liveness for " + (kybIndiv ? "yourself" : (s.realUserEmail || s.authEmail || "the representative")), 4]);
    out.kybFindingsShow = acct === "rejected" && (rejectFindings.length > 0 || !!rejectSummary);
    out.kybFindingsTitle = "What to fix before resubmitting";
    out.kybFindings = (rejectFindings.length
      ? rejectFindings
      : (rejectSummary ? [{ key: "verification", reason: rejectSummary, label: "Verification" }] : [])
    ).map((f) => {
      const stage = kybFindingStage(f);
      return { label: kybFindingDisplayLabel(f), onClick: () => this.setState({ kybStage: stage }) };
    });
    out.kybTodo = todo.map(([label, n]) => ({ label, onClick: () => this.setState({ kybStage: n }) }));
    out.kybTodoShow = todo.length > 0;
    out.kybConfirm = !!s.kybConfirm; out.kybConfirmToggle = () => this.setState({ kybConfirm: !s.kybConfirm });
    const canSubmit = todo.length === 0 && !!s.kybConfirm && (acct === "unverified" || acct === "moreinfo" || acct === "rejected");
    const kybTerminal = acct === "live" || acct === "paused" || acct === "review";
    /* Terminal states get a pressable Close — a dead "Approved" button feels broken. */
    out.kybSubmitDisabled = kybTerminal ? false : !canSubmit;
    out.kybSubmitStyle = btn1(kybTerminal ? false : !canSubmit);
    out.kybSubmitLabel = acct === "review" ? "Close" : verified ? "Close" : (acct === "rejected" ? "Fix and resubmit" : "Submit for review");
    out.kybSubmit = () => {
      if (kybTerminal) {
        this.setState({ kybOpen: false });
        toast(acct === "review" ? "Saved. Verification is in review." : "Saved. Verification is approved.");
        return;
      }
      if (!canSubmit) {
        const badId = (people || []).map((p) => kybPersonIdShapeIssue(p, kybCountryIso(p.nat || kd.country))).find(Boolean);
        if (badId) toast(badId + ". Fix Ownership before submitting.");
        return;
      }
      if (!s.apiConnected) {
        this.setState({ acct: "review", kybOpen: false, kybConfirm: false });
        toast("Submitted. Status: in review.");
        return;
      }
      this.setState({ kybSaved: "Verifying…" });
      const sessionGen = this._kybSessionGen || 0;
      const profile = kybProfileFromUi(kd, people, s);
      api.kybPatchProfile(profile)
        .then(() => api.kybSubmit())
        .then((st) => {
          if (kybStatusIsTerminal(st)) return { st, pollFailed: false };
          return kybPollStatusUntilSettled(15)
            .then((polled) => {
              if (polled && kybStatusIsTerminal(polled)) return { st: polled, pollFailed: false };
              return { st: st || polled, pollFailed: false };
            })
            .catch(() => ({ st, pollFailed: true }));
        })
        .then((result) => {
          if ((this._kybSessionGen || 0) !== sessionGen) return;
          const st = result && result.st;
          const pollFailed = !!(result && result.pollFailed);
          const acctNext = kybAcctFromStatus(st) || "review";
          const approved = !!(st && st.go_live && st.go_live.kyb_approved) || acctNext === "live";
          const phase = String((st && st.verification && st.verification.phase) || "");
          const findingsPack = kybFindingsFromStatus(st);
          this.setState({
            acct: acctNext,
            kybOpen: false,
            kybConfirm: false,
            kybSaved: approved ? "Approved" : (acctNext === "rejected" ? "Rejected" : "Submitted"),
            liveApproved: approved || this.state.liveApproved,
            kybRejectFindings: (acctNext === "rejected" || acctNext === "moreinfo") ? findingsPack.items : [],
            kybRejectSummary: (acctNext === "rejected" || acctNext === "moreinfo") ? findingsPack.summary : "",
            /* Server findings are authoritative after Gate A; drop local Replace fixes. */
            kybFixedDocCategories: {},
          });
          if (pollFailed) toast("Submitted, but status refresh failed — reopen Verification to check progress.");
          else if (approved) toast("Verification passed.");
          else if (acctNext === "rejected") {
            toast(findingsPack.summary
              ? ("Verification did not pass: " + findingsPack.summary)
              : "Verification did not pass. Open Business verification to see what to fix.");
          }
          else if (phase === "verifying" || acctNext === "review") toast("Submitted. Automated checks still running — refresh status shortly.");
          else toast("Submitted.");
        })
        .catch((e) => {
          if ((this._kybSessionGen || 0) !== sessionGen) return;
          this.setState({ kybSaved: "Submit failed" });
          const missing = e && e.body && e.body.data && Array.isArray(e.body.data.missing)
            ? e.body.data.missing
            : [];
          if (missing.indexOf("profile.phone") >= 0) {
            toast("Add a business phone on Your details (with country code), save, then submit again.");
            this.setState({ kybStage: 1 });
            return;
          }
          toast("Could not submit KYB: " + (e.message || "") + (missing.length ? (" · " + missing.join(", ")) : ""));
        });
    };
    /* Walk the visible stage list — never ks-1, or Individual Back lands on Ownership. */
    out.kybBackShow = ksIdx > 0;
    out.kybNextShow = ksIdx >= 0 && ksIdx < KST.length - 1;
    out.kybBack = () => { const prev = KST[ksIdx - 1]; if (prev) this.setState({ kybStage: prev[0] }); };
    const stageOk = ({ 1: c1, 2: c2, 3: c3, 4: c4 })[ks];
    out.kybNextDisabled = stageOk === false;
    out.kybNextStyle = btn1(stageOk === false);
    out.kybNext = () => {
      if (stageOk === false) {
        toast(ks === 1
          ? "Fill every required field (marked *) before continuing."
          : ks === 2
            ? "Fix ownership: full name, adult date of birth, ID number, and ownership totaling 100%."
            : ks === 3
              ? "Upload every required document before continuing."
              : "Complete the identity check before continuing.");
        return;
      }
      const nxt = KST[ksIdx + 1];
      if (nxt) this.setState({ kybStage: nxt[0] });
    };
    out.kybLimits = (verified ? [["Per payment", "KES 10,000,000"], ["Per day", "KES 50,000,000"], ["Per month", "KES 400,000,000"]] : [["Per payment", "Sandbox only"], ["Per day", "Sandbox only"], ["Per month", "Sandbox only"]]).map(([a, b]) => kv(a, b, true));
    out.kybTier = verified ? (kybIndiv ? "Tier 2 · Verified" : "Tier 2 · Verified business") : "Tier 0 · Not verified";
    out.kybNextTier = verified
      ? (kybIndiv ? "Higher tiers raise limits after sustained activity and a clean history." : "Tier 3 raises per-payment limits for businesses with audited accounts and 6 months of history.")
      : "Tier 1 opens on approval: live payouts up to KES 1,000,000 per payment and KES 5,000,000 per day.";

    /* toast + titles + header action */
    out.toastShow = !!s.toast; out.toastText = s.toast || "";
    const T = { xborder: ["International payouts", "Export CSV", out.xpExport], xdetail: ["Payment " + (sel ? sel.id : ""), "", null], bens: ["Recipients", s.benAdd ? "Close form" : "Add recipient", () => this.setState({ benAdd: !s.benAdd })], bulk: ["Bulk payouts", "Download template", () => toast("payouts-template.csv downloaded")], remitters: ["Clients", "Export CSV", () => toast("customers-nov-2026.csv exported")], reports: ["Reports", "Export", () => toast("accounting-export-oct-2026.csv is ready")], devtools: ["Developers", "Add endpoint", () => toast("Add endpoint: URL, events and a signing secret. The secret is shown once.")], partners: ["Partners", "Copy referral link", out.ptCopy], connect: ["Connect", "", null], billing: ["Billing", "", null] }[V];
    if (T) { out.viewTitle = T[0]; out.hasHeaderAction = !!T[2]; out.headerActionLabel = T[1]; out.headerAction = T[2] || (() => {}); }
    else if (V === "overview") { out.hasHeaderAction = false; }
    return out;
  }


  renderVals0() {
    const s = this.state;
    const live = true;
    const envPal = { bg: "var(--indigo-tint)", text: "var(--indigo-text)" };

    const nav = {};
    [["overview", "Overview", ""], ["wallets", "Wallets", ""], ["checkout", "Checkout", "new"], ["transactions", "Transactions", s.fresh ? "" : "1.2k"], ["keys", "Keys", ""], ["team", "Team", ""], ["settings", "Settings", ""], ["reference", "Reference", ""]]
      .forEach(([id, cap, b]) => {
        const on = s.view === id || (id === "checkout" && s.view === "paybill") || (id === "wallets" && s.view === "otc");
        nav["nav" + cap + "Click"] = () => this.setState(id === "checkout" ? { view: id, coSubOpen: true } : { view: id });
        nav["nav" + cap + "Style"] = this.navBtn(on, id === "settings" || id === "team", false);
        nav["nav" + cap + "Current"] = on ? "page" : "false";
        nav["nav" + cap + "Badge"] = b;
        nav["nav" + cap + "BadgeStyle"] = "margin-left: auto; font-size: 12px; font-weight: 600; padding: " +
          (b ? "2px 7px" : "0") + "; border-radius: 999px; background: " +
          (b ? (on ? "rgba(67,57,202,0.12)" : "var(--surface)") : "transparent") +
          "; color: " + (on ? "var(--indigo-text)" : "var(--rail-dim)");
      });

    /* Invoices parked — Links + Embed only under checkout. */
    [["Links", "link"], ["Embed", "embed"]].forEach(([k, id]) => {
      const on = (s.view === "checkout" && (s.checkoutMode || "link") === id) || (id === "link" && s.view === "paybill");
      nav["nav" + k + "Click"] = () => this.setState({ view: "checkout", checkoutMode: id, railMobile: false, pay: "select" });
      nav["nav" + k + "Style"] = this.navBtn(on, false, false);
      nav["nav" + k + "Current"] = on ? "page" : "false";
      nav["nav" + k + "Badge"] = "";
      nav["nav" + k + "BadgeStyle"] = "display: none";
    });
    nav.navInvoicesClick = () => this.setState({ view: "checkout", checkoutMode: "link", railMobile: false, pay: "select" });
    nav.navInvoicesStyle = this.navBtn(false, false, false);
    nav.navInvoicesCurrent = "false";
    nav.showNavInvoices = false;
    nav.showNavCat = false;
    nav.showNavBilling = false;
    nav.showNavDevelopers = false;
    nav.showNavConnect = false;
    nav.showNavPartners = false;
    nav.showNavReports = false;
    nav.railClosed = !s.railOpen;
    nav.coSubOpen = s.coSubOpen !== false;
    nav.toggleCoSub = e => { e.stopPropagation(); this.setState({ coSubOpen: s.coSubOpen === false }); };
    nav.coChevStyle = "display: grid; place-items: center; width: 22px; height: 22px; margin-left: 4px; flex-shrink: 0; border-radius: 6px; transition: transform 0.2s; transform: rotate(" + (s.coSubOpen === false ? "-90deg" : "0deg") + ")";
    [["Link", "link"], ["Embed", "embed"]].forEach(([k, id]) => {
      const on = s.view === "checkout" && s.checkoutMode === id;
      nav["sub" + k + "Click"] = () => this.setState({ view: "checkout", checkoutMode: id, railMobile: false });
      nav["sub" + k + "Style"] = "display: flex; align-items: center; gap: 10px; width: 100%; padding: 7px 12px 7px 38px; border: 0; border-radius: 8px; cursor: pointer; font-family: inherit; font-size: 12.5px; text-align: left; font-weight: " + (on ? "600" : "500") + "; background: " + (on ? "var(--surface)" : "transparent") + "; color: " + (on ? "var(--ink)" : "var(--rail-dim)");
    });
    nav.subInvoiceClick = () => this.setState({ view: "checkout", checkoutMode: "link", railMobile: false });
    nav.subInvoiceStyle = "display: none";
    const heights = [14, 18, 15, 11, 9, 8, 12, 19, 27, 38, 47, 55, 62, 58, 67, 78, 72, 64, 57, 48, 37, 31, 26, 21];
    const bars = heights.map((h, i) => {
      const fail = i % 7 === 3 ? Math.max(4, Math.round(h * 0.12)) : 0;
      return {
        title: String(i).padStart(2, "0") + ":00 — " + Math.round(h * 4.2) + " settled" + (fail ? ", " + Math.round(fail * 4.2) + " failed" : ""),
        failStyle: "height: " + fail + "%; border-radius: 3px 3px 0 0; background: oklch(0.8 0.1 25)",
        okStyle: "height: " + h + "%; border-radius: " + (fail ? "0 0 3px 3px" : "3px 3px 0 0") + "; background: " + (i >= 22 ? INDIGO : "var(--indigo-soft)")
      };
    });

    const amountNum = Number(String(s.amount).replace(/[^0-9.]/g, "")) || 0;
    const rate = (MARKETS[s.currency] || MARKETS.KES).rate;
    const tokenAmount = (amountNum / rate).toFixed(2);
    const fmtFiat = amountNum.toLocaleString() + " " + s.currency;

    const methods = [
      [(MARKETS[s.currency] || MARKETS.KES).wallet, "Push prompt"],
      [(MARKETS[s.currency] || MARKETS.KES).second, "USSD"],
      ["Bank transfer", "1–2 h"]
    ].map(([label, note], i) => ({
      label, note,
      onClick: () => this.setState({ method: i }),
      style: [
        "display: flex; align-items: center; gap: 10px; width: 100%; padding: 11px 12px; cursor: pointer; text-align: left",
        "border-radius: 8px; color: var(--ink); border: 1px solid " + (s.method === i ? INDIGO : "var(--border-strong)"),
        "background: " + (s.method === i ? TINT : "var(--panel)")
      ].join("; "),
      radioStyle: "width: 15px; height: 15px; border-radius: 999px; flex-shrink: 0; border: " +
        (s.method === i ? "4.5px solid " + INDIGO : "1.5px solid var(--border-strong)")
    }));

    const nf = n => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const ACCOUNTS = BASE_ACCOUNTS.map(a => {
      const c = (s.credits || {})[a.chain] || 0;
      if (!c) return a;
      const n = Number(String(a.balance).replace(/,/g, "")) + c;
      return Object.assign({}, a, { balance: nf(n), fiat: "≈ " + (s.homeCountry || "KES") + " " + ((n * (MARKETS[s.homeCountry] || MARKETS.KES).rate * 1.0073) / 1e6).toFixed(2) + "M" });
    });

    const openIdx = ACCOUNTS.map((a, i) => i).filter(i => s.chains.length ? s.chains.indexOf(ACCOUNTS[i].chain) >= 0 : ACCOUNTS[i].chain === "Base");
    const ai = openIdx.indexOf(s.account) >= 0 ? s.account : (openIdx.length ? openIdx[0] : 0);
    const heldUsdc = openIdx.filter(i => ACCOUNTS[i].asset === "USDC").reduce((t, i) => t + Number(ACCOUNTS[i].balance.replace(/,/g, "")), 0);
    const heldUsdt = openIdx.filter(i => ACCOUNTS[i].asset === "USDT").reduce((t, i) => t + Number(ACCOUNTS[i].balance.replace(/,/g, "")), 0);
    const money = n => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const heldKes = (s.homeCountry || "KES") + " " + ((heldUsdc + heldUsdt) * (MARKETS[s.homeCountry] || MARKETS.KES).rate * 1.0073 / 1e6).toFixed(2) + "M";
    const heldNote = [heldUsdc ? money(heldUsdc) + " USDC" : null, heldUsdt ? money(heldUsdt) + " USDT" : null].filter(Boolean).join(" · ") || "No balance yet";

    /* BASE_ACCOUNTS is empty until a real wallet feed exists, so there may be
       no account to select. Every consumer below dereferences ACC directly
       (ACC.chain, ACC.asset, ACC.address ...), hence a neutral placeholder
       rather than a guard at each of the ~40 call sites. */
    const ACC = ACCOUNTS[ai] || { chain: "—", asset: "—", balance: "0", fiat: "—", address: "", fee: "—", eta: "—" };
    const accAt = i => ACCOUNTS[i] || ACC;  /* ACCOUNTS is empty until a real wallet feed exists */
    const CUR = s.homeCountry || "KES", HOME = MARKETS[CUR] || MARKETS.KES;
    const RATE = HOME.rate * 1.0073;
    const AMT = parseFloat(String(s.sendAmount).replace(/[^0-9.]/g, "")) || 0;
    const REF = "TU-" + String(7400 + Math.round(AMT % 900));
    const stageOf = k => (s.flow && s.flow.kind === k) ? s.flow.step : "";
    const fRow = (label, value, strong) => ({
      label, value,
      rowStyle: "display: flex; align-items: baseline; gap: 12px; padding: 11px 14px; border-top: 1px solid var(--line); flex-wrap: wrap",
      valueStyle: "margin-left: auto; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: " + (strong ? "14px" : "12.5px") +
        "; font-weight: " + (strong ? "600" : "500") + "; color: var(--ink); text-align: right; overflow-wrap: anywhere"
    });
    const flowBlock = (kind, cfg) => {
      const st = stageOf(kind);
      const done = st === "done";
      const c = (done ? cfg.done : cfg.pending) || {};
      const o = {};
      o[kind + "Form"] = !st;
      o[kind + "Result"] = !!st;
      o[kind + "Title"] = c.title || "";
      o[kind + "Note"] = c.note || "";
      o[kind + "Rows"] = c.rows || [];
      o[kind + "Icon"] = done ? "✓" : "";
      o[kind + "IconStyle"] = done
        ? "width: 40px; height: 40px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 18px; font-weight: 600; background: " + OK.bg + "; color: " + OK.text + "; animation: ep-pop 0.4s cubic-bezier(0.2,1.5,0.4,1) both"
        : "width: 30px; height: 30px; margin: 5px; flex-shrink: 0; border-radius: 999px; box-sizing: border-box; border: 3px solid var(--surface); border-top-color: var(--indigo); animation: ep-spin 0.8s linear infinite";
      const SL = { topup: ["Amount", "Paying", "Funded"], send: ["Recipient", "Sending", "Delivered"], refund: ["Amount", "Refunding", "Refunded"], invoice: ["Details", "Sending", "Sent"], key: ["Scope", "Creating", "Ready"] }[kind] || ["Details", "Working", "Done"];
      const at = !st ? 0 : (done ? 2 : 1);
      o[kind + "Steps"] = SL.map((label, i) => ({
        label: (i < at || (done && i === 2) ? "✓ " : "") + label,
        barStyle: "display: block; height: 4px; border-radius: 999px; transition: background .3s; background: " + (i <= at ? (done ? OK.text : "var(--indigo)") : "var(--surface)"),
        labelStyle: "font-size: 12px; font-weight: " + (i === at ? "600" : "600") + "; color: " + (i === at ? "var(--ink)" : i < at ? "var(--muted)" : "var(--faint)") + "; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"
      }));
      o[kind + "BtnLabel"] = !st ? cfg.formCta : (done ? (cfg.doneCta || "Done") : (cfg.pendingCta || "Waiting…"));
      o[kind + "BtnAction"] = !st ? cfg.run : (done ? (cfg.doneAction || (() => this.setState({ modal: null, flow: null }))) : (() => {}));
      o[kind + "BtnStyle"] = "flex: 1 1 190px; padding: 13px; border-radius: 12px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13.5px; font-weight: 600; " +
        (st && !done ? "opacity: 0.55; cursor: progress" : "cursor: pointer");
      return o;
    };
    const creditWallet = () => ({
      credits: Object.assign({}, s.credits, { [ACC.chain]: ((s.credits || {})[ACC.chain] || 0) + AMT / RATE }),
      lastTopUp: { chain: ACC.chain, asset: ACC.asset, amount: AMT / RATE, source: s.topUpSource, ref: REF }
    });

    const filters = ["All", "Settled", "Processing", "Pending", "Failed", "Refunded"].map(label => ({
      label,
      onClick: () => this.setState({ filter: label, sel: 0 }),
      style: this.tabBtn(s.filter === label)
    }));

    const q = s.query.trim().toLowerCase();
    const ORD = (s.realOrders != null ? s.realOrders : s.liveApproved ? ORDERS : (s.testOrders || [])).map(o => (s.refunded || {})[o.id]
      ? Object.assign({}, o, { status: "refunded", mpesa: (s.refunded || {})[o.id] })
      : o);
    const refundedCount = Object.keys(s.refunded || {}).length;
    const visible = ORD.filter(o => {
      const f = s.filter === "All" ? true : o.status === s.filter.toLowerCase();
      const m = !q || (o.id + o.recipient + o.ref + o.hash).toLowerCase().includes(q);
      return f && m;
    });

    const locWalletName = ((MARKETS[s.currency] || MARKETS.KES).wallet || "M-Pesa").split(" · ")[0].split(" / ")[0];
    const orders = visible.map((o, i) => ({
      ...o,
      onClick: () => this.setState({ sel: i, txOpen: true, drawerTech: false }),
      rowStyle: "cursor: pointer; background: " + (s.txOpen && s.sel === i ? TINT : "transparent"),
      who: o.recipient,
      kind: o.flow === "Off-ramp" ? "Payout" : "Payment",
      dirIn: o.flow !== "Off-ramp",
      dirOut: o.flow === "Off-ramp",
      dirLabel: o.flow === "Off-ramp" ? "Money out" : "Money in",
      dirStyle: "width: 30px; height: 30px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; " + (o.flow === "Off-ramp" ? "background: var(--bad-bg); color: var(--bad-text)" : "background: var(--ok-bg); color: var(--ok-text)") + (o.status === "failed" ? "; opacity: 0.5" : ""),
      method: /^0x/.test(o.recipient || "") ? "Crypto wallet" : (o.mpesa && o.mpesa !== "—") ? (o.wallet || locWalletName) : "Card",
      got: o.crypto && o.crypto !== "—" ? o.crypto : o.fiat,
      statusLabel: ({ settled: "Completed", processing: "In progress", pending: "Waiting", failed: "Failed", refunded: "Refunded" })[o.status] || o.status,
      download: e => { e && e.stopPropagation && e.stopPropagation(); this.printReceipt(o); },
      badgeStyle: badge(STATUS_PALETTE[o.status] || NEUTRAL)
    }));

    /* txSelId wins when the Transactions table opened the drawer. Resolved
       against ORD, not `visible` — the two screens filter differently, so a
       row the tx table shows may be filtered out of `visible`. */
    const order = (s.txSelId ? ORD.filter(o => o.id === s.txSelId)[0] : null) || visible[s.sel] || visible[0] || ORD[0] || ORDERS[0] || { id: "—", flow: "Off-ramp", fiat: "—", crypto: "—", status: "pending", recipient: "—", mpesa: "—", hash: "—", ref: "—", rate: "—", created: "—" };
    const justRefunded = !!(s.refunded || {})[order.id];
    const isOut = order.flow === "Off-ramp";
    const GREY = "#c9c7d8", RED = "oklch(0.6 0.16 25)", GRN = "oklch(0.6 0.14 152)";
    const done = order.status === "settled";
    const has = v => v && v !== "—";
    const got = has(order.crypto) ? order.crypto : order.fiat;
    const tl = (isOut ? [
      ["Payout started", INDIGO],
      [order.status === "failed" ? "Payout failed. Your balance was not charged." : done || order.status === "refunded" ? "Sent to " + order.recipient : "Sending to " + order.recipient, order.status === "failed" ? RED : done ? GRN : GREY]
    ] : [
      ...(order.wa ? [["Link sent on WhatsApp", INDIGO], ["Customer opened it", INDIGO]] : [["Customer opened the checkout", INDIGO]]),
      [order.status === "pending" ? "Waiting for the customer to pay" : order.status === "failed" ? "Payment didn't go through" : "Customer paid " + order.fiat, order.status === "pending" ? GREY : order.status === "failed" ? RED : INDIGO],
      ...(order.status === "failed" || order.status === "pending" ? [] : [[done || order.status === "refunded" ? got + " added to your wallet" : "Adding " + got + " to your wallet", done || order.status === "refunded" ? GRN : GREY]])
    ]).concat(order.status === "refunded" || justRefunded ? [["Refunded to the customer", RED]] : [])
     .map(([label, c]) => ({
      label,
      dotStyle: "width: 9px; height: 9px; border-radius: 999px; margin-top: 4px; flex-shrink: 0; background: " + c
    }));

    const endpoints = ENDPOINTS.map((e, i) => ({
      method: e.method, path: e.path,
      onClick: () => this.setState({ ep: i }),
      methodStyle: this.methodColor(e.method),
      style: [
        "display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 10px; cursor: pointer; text-align: left",
        "border: 0; border-radius: 8px; background: " + (s.ep === i ? TINT : "transparent"),
        "color: var(--ink); font-weight: 600"
      ].join("; ")
    }));
    const ep = ENDPOINTS[s.ep];

    return {
      modalInvoice: s.modal === "invoice",
      invoiceNumber: "INV-1043",
      invoiceClient: s.invoiceClient,
      setInvoiceClient: e => this.setState({ invoiceClient: e.target.value }),
      invoiceEmail: s.invoiceEmail,
      setInvoiceEmail: e => this.setState({ invoiceEmail: e.target.value }),
      invoiceItem: s.invoiceItem,
      setInvoiceItem: e => this.setState({ invoiceItem: e.target.value }),
      invoiceTerms: s.invoiceTerms,
      setInvoiceTerms: e => this.setState({ invoiceTerms: e.target.value }),
      invoiceSummary: s.invoiceTerms === "On receipt"
        ? "Due as soon as they open it."
        : "Due " + s.invoiceTerms + " after sending — a reminder goes out two days before.",
      modalRefund: s.modal === "refund",
      refundOrder: s.refundOrder,
      refundAmount: s.refundAmount,
      setRefundAmount: e => this.setState({ refundAmount: e.target.value }),
      refundReason: s.refundReason,
      setRefundReason: e => this.setState({ refundReason: e.target.value }),
      refundKinds: [["full", "Full refund", "Return everything"], ["partial", "Partial", "Return some of it"]].map(([id, label, note]) => ({
        label, note,
        onClick: () => this.setState({ refundKind: id }),
        style: "flex: 1 1 150px; display: flex; flex-direction: column; gap: 2px; align-items: flex-start; text-align: left; padding: 12px 14px; border-radius: 12px; cursor: pointer; font-family: inherit; background: " +
          (s.refundKind === id ? TINT : "var(--panel-solid)") + "; border: 1px solid " + (s.refundKind === id ? INDIGO : "var(--border-strong)"),
        labelStyle: "font-size: 13px; font-weight: 600; color: " + (s.refundKind === id ? "var(--indigo-text)" : "var(--ink)")
      })),
      refundSummary: [
        ["Returned via", "M-Pesa · original number"],
        ["Fee refunded", "No · KES 55 retained"],
        ["Customer sees it in", "Up to 2 hours"]
      ].map(([label, value]) => ({
        label, value,
        rowStyle: "display: flex; align-items: baseline; gap: 12px; padding: 11px 14px; border-top: 1px solid var(--line); flex-wrap: wrap",
        valueStyle: "margin-left: auto; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12.5px; font-weight: 500; text-align: right; overflow-wrap: anywhere"
      })),
      ...flowBlock("topup", {
        formCta: s.topUpSource === "mpesa" ? ((MARKETS[s.topUpCountry] ? s.topUpCountry : CUR) === "KES" ? "Send STK push" : "Send payment prompt") : s.topUpSource === "chain" ? "Show deposit address" : "Get transfer details",
        run: () => {
          if (s.topUpSource === "chain") { this.setState({ flow: { kind: "topup", step: "done" } }); return; }
          this.runFlow("topup", s.topUpSource === "bank" ? 4200 : 2000, creditWallet);
        },
        pendingCta: s.topUpSource === "mpesa" ? "Waiting for approval…" : "Waiting for the transfer…",
        pending: s.topUpSource === "mpesa" ? {
          title: "Check your handset",
          note: "Check your phone and approve with your " + (MARKETS[s.topUpCountry] || MARKETS[CUR] || MARKETS.KES).wallet + " PIN.",
          rows: [fRow("Paying in", (MARKETS[s.topUpCountry] ? s.topUpCountry : CUR) + " " + AMT.toLocaleString()), fRow("Into", ACC.chain + " · " + ACC.asset), fRow("Reference", REF)]
        } : {
          title: "Waiting for your transfer",
          note: "Send from your bank with this reference. Usually lands within the hour.",
          rows: [fRow("Bank", ({ KES: "Equity Bank Kenya", TZS: "CRDB Bank", UGX: "Stanbic Uganda", RWF: "Bank of Kigali", GHS: "GCB Bank", NGN: "Wema Bank" })[(MARKETS[s.topUpCountry] ? s.topUpCountry : CUR)] || "Equity Bank Kenya"), fRow("Account", (MARKETS[s.topUpCountry] ? s.topUpCountry : CUR) === "NGN" ? "0123 4567 89" : "0100 8841 2290"), fRow("Reference", REF, true)]
        },
        done: s.topUpSource === "chain" ? {
          title: "Send " + ACC.asset + " to this address",
          note: "Only " + ACC.asset + " on " + ACC.chain + ". Anything else is unrecoverable. We credit the wallet " + ACC.eta + " after the deposit confirms.",
          rows: [fRow("Address", ACC.address), fRow("Network", ACC.chain), fRow("Network fee", ACC.fee)]
        } : {
          title: "Wallet funded",
          note: "Your balance is updated.",
          rows: [
            fRow("Credited", "+" + (AMT / RATE).toFixed(2) + " " + ACC.asset, true),
            fRow("Into", ACC.chain + " · " + ACC.asset),
            fRow("New balance", ACC.balance + " " + ACC.asset),
            fRow("Reference", REF)
          ]
        }
      }),
      ...flowBlock("invoice", {
        formCta: "Send invoice",
        run: () => this.runFlow("invoice", 1400),
        pendingCta: "Sending…",
        pending: { title: "Sending the invoice", note: "Rendering the PDF and emailing it with a pay button." },
        done: {
          title: "Invoice sent",
          note: "Pending until they pay.",
          rows: [
            fRow("To", s.invoiceEmail || "accounts@kesho.co.ke"),
            fRow("Amount", s.currency + " " + (parseFloat(String(s.amount).replace(/[^0-9.]/g, "")) || 0).toLocaleString(), true),
            fRow("Due", s.invoiceTerms === "On receipt" ? "On receipt" : s.invoiceTerms + " from today"),
            fRow("Pay link", "pay.elementpay.net/i/1043")
          ]
        }
      }),
      ...flowBlock("refund", {
        formCta: "Issue refund",
        run: () => this.runFlow("refund", 1700, st => ({
          refunded: Object.assign({}, st.refunded, { [st.refundOrder]: "SJ42XR1MM8" })
        })),
        pendingCta: "Returning…",
        pending: { title: "Returning the money", note: "Reversing the settlement on-chain, then pushing the fiat back out." },
        done: {
          title: "Refund sent",
          note: "The order now reads refunded. The customer gets an SMS with the reason you typed.",
          rows: [
            fRow("Returned", CUR + " " + (parseFloat(String(s.refundAmount).replace(/[^0-9.]/g, "")) || 0).toLocaleString(), true),
            fRow("To", "+2547••••4192"),
            fRow("M-Pesa ref", "SJ42XR1MM8"),
            fRow("Order", s.refundOrder || "—")
          ]
        }
      }),
      ...flowBlock("send", {
        formCta: "Send payout",
        run: () => this.runFlow("send", 1800, () => ({
          credits: Object.assign({}, s.credits, { [ACC.chain]: ((s.credits || {})[ACC.chain] || 0) - AMT / RATE })
        })),
        pendingCta: "Sending…",
        pending: { title: "Sending the payout", note: "Debiting the wallet, then pushing to the rail." },
        done: {
          title: "Payout sent",
          note: "It shows in Recent movements, and the wallet balance above has already gone down.",
          rows: [
            fRow("Recipient gets", (MARKETS[s.sendCountry] ? s.sendCountry : CUR) + " " + Math.max(0, AMT - Math.round((MARKETS[s.sendCountry] && s.sendCountry !== CUR ? 25 : 15) * (MARKETS[s.sendCountry] || HOME).rate / 129.2)).toLocaleString(), true),
            fRow("To", (s.sendTo || ((MARKETS[s.sendCountry] || HOME).dial + " •••• " + (MARKETS[s.sendCountry] || HOME).sample.slice(-3))) + " · " + (MARKETS[s.sendCountry] || HOME).country),
            fRow("Reference", "SJ42XT6NN3"),
            fRow("Debited", "−" + (AMT / RATE).toFixed(2) + " " + ACC.asset + " · " + ACC.chain)
          ]
        }
      }),
      ...flowBlock("key", {
        formCta: "Generate key",
        run: () => {
          if (s.apiConnected) {
            const keyName = "Console key " + new Date().toISOString().slice(0, 16).replace("T", " ");
            this.setState({ flow: { kind: "key", step: "pending" }, newKeyName: keyName });
            api.createApiKey(keyName)
              .then(d => { const secret = d && (d.api_key || d.key || d.secret || (d.data || {}).api_key); this.setState({ flow: { kind: "key", step: "done" }, newKeySecret: secret || null, newKeyName: (d && d.name) || keyName }); this.epLoadData(); })
              .catch(e => { this.setState({ flow: null }); this.xToast("Could not create key: " + (e.message || "")); });
            return;
          }
          this.runFlow("key", 1200);
        },
        pendingCta: "Generating…",
        pending: { title: "Generating the key", note: "Minting the secret and hashing it for storage." },
        done: {
          title: "Key created",
          note: "Copy the secret now. We keep only a hash, so this is the only time it is shown.",
          rows: [
            fRow("Label", s.newKeyName || "Payout bot"),
                        fRow("Created", "just now · by " + (s.realUserEmail || s.authEmail || "you"))
          ]
        },
        doneCta: "Done"
      }),
      keyRevealed: stageOf("key") === "done",
      keySecret: s.newKeySecret || ("sk_" + (live ? "live" : "test") + "_7c41a9d0f2b84e19aa03"),
      keyCopyLabel: s.copiedKey === "secret" ? "Copied" : "Copy",
      copyKeySecret: () => { try { navigator.clipboard.writeText(s.newKeySecret || ("sk_" + (live ? "live" : "test") + "_7c41a9d0f2b84e19aa03")); } catch (e) {} this.copyKey("secret"); },
      modalTopUp: s.modal === "topup",
      ...(() => {
        const acc = ACC;  /* same placeholder fallback as ACC — ACCOUNTS can be empty */
        const amt = parseFloat(String(s.sendAmount).replace(/[^0-9.]/g, "")) || 0;
        const HOMEC = MARKETS[s.homeCountry] ? s.homeCountry : "KES";
        const cKey = s.modal === "topup" ? "topUpCountry" : "sendCountry";
        const CUR = MARKETS[s[cKey]] ? s[cKey] : HOMEC, HOME = MARKETS[CUR], KE = CUR === "KES", NG = CUR === "NGN";
        const CROSS = CUR !== HOMEC;
        const rate = HOME.rate * 1.0073, FEE = Math.round((CROSS ? 25 : 15) * HOME.rate / 129.2);
        const rateTxt = rate.toFixed(2) + " " + CUR + " / ";
        const tgtList = KE ? [
            { id: "phone", label: "Send money", note: "To a phone", mark: "M-PESA", bg: "#00a651" },
            { id: "paybill", label: "Paybill", note: "Business number", mark: "PAYBILL", bg: "#4a5560" },
            { id: "till", label: "Till", note: "Buy goods", mark: "TILL", bg: "#4a5560" },
            { id: "bank", label: "Bank", note: "1–2 hours", mark: "BANK", bg: "#4b5563" }
          ] : NG ? [
            { id: "bank", label: "Bank account", note: "Any Nigerian bank · instant", mark: "NIP", bg: "#4b5563" },
            { id: "phone", label: "Wallet", note: "OPay or PalmPay", mark: "OPAY", bg: "#1dcf9f" }
          ] : [
            { id: "phone", label: "Mobile money", note: HOME.wallets, mark: HOME.mark, bg: ({ "M-PESA": "#00a651", MTN: "#ffcb05", OPAY: "#1dcf9f", AIRTEL: "#e40000", MOMO: "#ffcb05" })[HOME.mark] || "#00a651" },
            { id: "bank", label: "Bank", note: HOME.bank, mark: "BANK", bg: "#4b5563" }
          ];
        const tgt = tgtList.some(t => t.id === s.payoutTarget) ? s.payoutTarget : tgtList[0].id;
        const pick = (id, cur, list) => list.map(o => {
          const on = cur === o.id;
          return {
            label: o.label, note: o.note, mark: o.mark,
            onClick: () => this.setState({ [id]: o.id }),
            style: "flex: 1 1 145px; display: flex; align-items: center; gap: 9px; padding: 11px 12px; border-radius: 12px; cursor: pointer; font-family: inherit; min-width: 0; text-align: left; background: " +
              (on ? TINT : "var(--panel-solid)") + "; border: 1px solid " + (on ? INDIGO : "var(--border-strong)"),
            markStyle: "flex-shrink: 0; padding: 4px 6px; border-radius: 5px; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 600; letter-spacing: 0.03em; background: " + o.bg + "; color: " + (["#ffcb05", "#ff7900", "#1dc8f2", "#1dcf9f"].includes(o.bg) ? "#1a1a1a" : "#fff"),
            labelStyle: "font-size: 12.5px; font-weight: 600; white-space: nowrap; color: " + (on ? "var(--indigo-text)" : "var(--ink)")
          };
        });
        const row = (label, value, strong) => ({
          label, value,
          rowStyle: "display: flex; align-items: baseline; gap: 12px; padding: 11px 14px; border-top: 1px solid var(--line); flex-wrap: wrap",
          valueStyle: "margin-left: auto; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: " + (strong ? "14px" : "12.5px") +
            "; font-weight: " + (strong ? "600" : "500") + "; color: var(--ink); text-align: right; overflow-wrap: anywhere"
        });
        const fmt = n => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
        const isChain = s.topUpSource === "chain";

        return {
          topUpTarget: acc.chain + " · " + acc.asset,
          topUpUnit: isChain ? acc.asset : CUR,
          sendUnit: CUR,
          topUpCta: s.topUpSource === "mpesa" ? (KE ? "Send STK push" : NG ? "Send payment prompt" : "Send payment prompt") : isChain ? "Show deposit address" : "Get transfer details",
          topUpSources: pick("topUpSource", s.topUpSource, [
            { id: "mpesa", label: NG ? "OPay" : HOME.wallet, note: HOME.dial + " •••• " + HOME.sample.slice(-3), mark: HOME.mark, bg: ({ "M-PESA": "#00a651", MTN: "#ffcb05", OPAY: "#1dcf9f", AIRTEL: "#e40000", MOMO: "#ffcb05" })[HOME.mark] || "#00a651" },
            { id: "bank", label: NG ? "Bank transfer" : "Bank", note: NG ? "Any bank or USSD" : "Bank transfer", mark: "BANK", bg: "#4b5563" },
            { id: "chain", label: "On-chain", note: acc.chain, mark: acc.asset, bg: "#4a5560" }
          ]),
          topUpSummary: isChain
            ? [row("Network", acc.chain), row("Network fee", acc.fee), row("Credited in", acc.eta)]
            : [row("Rate", rateTxt + acc.asset), row("Fee", CUR + " 0"),
               ...(CROSS ? [row("From", HOME.country)] : []),
               row("You receive", fmt(amt / rate) + " " + acc.asset, true)],

          payoutAvailable: acc.balance + " " + acc.asset,
          flowCountries: Object.keys(MARKETS).map(c => ({
            label: MARKETS[c].country,
            flagStyle: "width: 18px; height: 12px; flex-shrink: 0; border-radius: 2px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat url(" + EP_FLAG_URL(MARKETS[c].iso) + ")",
            code: c,
            onClick: () => this.setState({ [cKey]: c, flowCountryOpen: false }),
            style: "display: flex; align-items: center; gap: 10px; min-width: 0; padding: 11px 12px; border-radius: 10px; cursor: pointer; font-family: inherit; text-align: left; color: var(--ink); border: " + (c === CUR ? "1.5px solid var(--indigo)" : "1px solid var(--border-strong)") + "; background: " + (c === CUR ? "var(--indigo-tint)" : "var(--panel-solid)")
          })).map(o => Object.assign(o, { flagStyle: o.flagStyle.replace("width: 18px; height: 12px", "width: 26px; height: 18px").replace("border-radius: 2px", "border-radius: 3px") })),
          flowCountryOpen: !!s.flowCountryOpen,
          toggleFlowCountry: () => this.setState({ flowCountryOpen: !s.flowCountryOpen }),
          flowCountryToggleLabel: s.flowCountryOpen ? "Close" : "Change",
          flowCurCountry: HOME.country + (CROSS ? "" : " · home"),
          flowCurCode: CUR,
          flowCurRails: HOME.wallets + " · " + HOME.bank,
          flowCurFlag: "width: 32px; height: 22px; flex-shrink: 0; border-radius: 4px; box-shadow: 0 0 0 1px rgba(20,24,28,0.12); background: center/cover no-repeat url(" + EP_FLAG_URL(HOME.iso) + ")",
          flowCross: CROSS,
          flowCrossNote: CROSS
            ? (s.modal === "topup" ? "Paying in from " + HOME.country + ". We convert " + CUR + " to " + acc.asset + " at the rate below." : "Sending to " + HOME.country + ". We convert from your " + acc.asset + " wallet and pay out in " + CUR + ".")
            : "",
          payoutTargets: pick("payoutTarget", tgt, tgtList),
          payoutFields: ({
            phone: [{ key: "sendTo", label: NG ? "Wallet phone number" : "Phone number", ph: HOME.dial + " " + HOME.sample, mono: true }],
            paybill: [
              { key: "sendTo", label: "Business number", ph: "247247", mono: true },
              { key: "sendAccount", label: "Account number", ph: "ACME-1042", mono: true }
            ],
            till: [{ key: "sendTo", label: "Till number", ph: "832 909", mono: true }],
            bank: [
              { key: "sendBank", label: "Bank", ph: ({ KES: "Equity Bank", TZS: "CRDB Bank", UGX: "Stanbic Uganda", RWF: "Bank of Kigali", GHS: "GCB Bank", NGN: "GTBank" })[CUR], mono: false },
              { key: "sendTo", label: NG ? "NUBAN account number" : "Account number", ph: NG ? "0123456789" : "0100 1234 5678", mono: true },
              { key: "sendAccount", label: "Account name", ph: "As registered", mono: false }
            ]
          })[tgt].map(fd => ({
            label: fd.label, ph: fd.ph, value: s[fd.key] || "",
            onChange: e => this.setState({ [fd.key]: e.target.value }),
            inputStyle: "padding: 12px 13px; border: 1px solid var(--border-strong); border-radius: 8px; background: var(--panel-solid); color: var(--ink); width: 100%; box-sizing: border-box; font-size: 13.5px" +
              (fd.mono ? "; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 13px" : "")
          })),
          payoutSummaryRows: [
            ...(CROSS ? [row("Destination", HOME.country + " · " + CUR), row("Arrives", "Usually within 30 minutes")] : []),
            row("Debited from", acc.chain + " · " + fmt(amt / rate) + " " + acc.asset),
            row("Rate", rateTxt + acc.asset),
            row(CROSS ? "Cross-border fee" : "Transfer fee", CUR + " " + FEE),
            row("Recipient gets", CUR + " " + fmt(Math.max(0, amt - FEE)), true)
          ],
          sendMax: () => this.setState({ sendAmount: String(Math.round(parseFloat(String(acc.balance).replace(/[^0-9.]/g, "")) * rate)) }),

          transferSubtitle: s.transferMode === "deposit"
            ? "Top up from an external wallet"
            : "Withdraw to an external wallet or move between your own",
          transferModes: [["withdraw", "Withdraw"], ["deposit", "Deposit"]].map(([id, label]) => ({
            label,
            onClick: () => this.setState({ transferMode: id }),
            style: "flex: 1; padding: 9px 14px; border-radius: 8px; border: 0; cursor: pointer; font-size: 12.5px; font-weight: 600; background: " +
              (s.transferMode === id ? "var(--indigo)" : "transparent") + "; color: " +
              (s.transferMode === id ? "var(--on-indigo)" : "var(--muted)")
          })),
          transferIsDeposit: s.transferMode === "deposit",
          transferIsWithdraw: s.transferMode !== "deposit",
          transferDepositAddress: acc.address,
          depositQrCells: (() => {
            const N = 21, out = [], seed = acc.chain.length + acc.asset.length;
            for (let y = 0; y < N; y++) for (let xx = 0; xx < N; xx++) {
              const fx = xx > N - 8 ? xx - (N - 7) : xx, fy = y > N - 8 ? y - (N - 7) : y;
              const finder = (xx < 7 && y < 7) || (xx > N - 8 && y < 7) || (xx < 7 && y > N - 8);
              let on;
              if (finder) { const r = Math.max(Math.abs(fx - 3), Math.abs(fy - 3)); on = r === 3 || r <= 1; }
              else on = ((xx * 11 + y * 5 + seed + ((xx * y) % 7)) % 3 === 0);
              out.push({ style: "border-radius: 1px; background: " + (on ? "#12102a" : "transparent") });
            }
            return out;
          })(),
          transferDepositWarning: "Only send " + acc.asset + " on " + acc.chain + ". Anything else is unrecoverable. Credited after " + acc.eta + ".",
          depositCopyLabel: s.copiedKey === "deposit" ? "Copied" : "Copy",
          copyDepositAddress: () => this.copyKey("deposit"),
          transferCta: s.transferMode === "deposit" ? "Done" : "Confirm withdrawal",
          transferFrom: acc.chain + " · " + acc.asset,
          transferFromLogo: LOGO(acc.chain, 26),
          transferFromBalance: acc.balance + " " + acc.asset,
          transferAsset: acc.asset,
          transferTo: s.transferTo,
          setTransferTo: e => this.setState({ transferTo: e.target.value }),
          transferOptions: [{ value: "external", label: "External wallet address" }]
            .concat(ACCOUNTS.filter(a => a.chain !== acc.chain).map(a => ({ value: a.chain, label: "My " + a.chain + " wallet · " + a.asset }))),
          transferIsExternal: s.transferMode !== "deposit" && s.transferTo === "external",
          transferSummary: s.transferMode === "deposit"
            ? [row("Network", acc.chain), row("Accepted asset", acc.asset), row("Credited after", acc.eta)]
            : [
                row("Route", s.transferTo === "external" ? "On-chain · " + acc.chain : acc.chain + " → " + s.transferTo),
                row("Network fee", s.transferTo === "external" ? acc.fee : "Free · internal"),
                row("Arrives in", s.transferTo === "external" ? acc.eta : "Instant")
              ]
        };
      })(),
      modalSend: s.modal === "send",
      modalTransfer: s.modal === "transfer",
      modalNewAccount: s.modal === "newaccount",
      modalNewLink: s.modal === "newlink",
      modalNewKey: s.modal === "newkey",
      modalInvite: s.modal === "invite",
      closeModal: () => this.setState({ modal: null, flow: null }),
      openTopUp: () => this.setState({ modal: "topup" }),
      openSend: () => this.setState({ modal: "send" }),
      openTransfer: () => this.setState({ modal: "transfer" }),
      openNewAccount: () => this.setState({ modal: "newaccount", chainsSnapshot: s.chains }),
      cancelNewAccount: () => this.setState({ modal: null, chains: s.chainsSnapshot || s.chains }),
      newAccountCta: (() => {
        const before = s.chainsSnapshot || s.chains;
        const added = s.chains.filter(c => before.indexOf(c) < 0);
        return added.length ? "Open " + added.join(", ") : "Done";
      })(),
      linkStepDetails: true,
      openNewLink: () => this.setState({ modal: "newlink", linkStep: 1 }),
      openNewKey: () => this.setState({ modal: "newkey" }),
      openInvite: () => {
        const email = String(s.invite || "").trim();
        if (s.apiConnected && email.indexOf("@") > 0) { this.epSendInvite(email, s.inviteRole || "Admin"); return; }
        this.setState({ modal: "invite" });
      },
      sendInvite: () => this.epSendInvite(s.invite, s.inviteRole || "Admin"),
      scopePicks: ["orders:read", "orders:write", "payouts:write", "webhooks:manage"].map(label => {
        const on = s.scopes.indexOf(label) >= 0;
        return {
          label,
          onClick: () => this.setState({ scopes: on ? s.scopes.filter(x => x !== label) : s.scopes.concat([label]) }),
          style: [
            "padding: 9px 12px; border-radius: 8px; cursor: pointer; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 500",
            "color: var(--ink)",
            "border: 1px solid " + (on ? INDIGO : "var(--border-strong)"),
            "background: " + (on ? TINT : "var(--panel)")
          ].join("; ")
        };
      }),
      totalHeld: heldKes,
      totalHeldFiat: heldNote,
      accountCount: openIdx.length,
      ...(() => {
        const t = (s.simStep || 0) % 7;
        const sel = t >= 1 ? 0 : -1;
        const M3 = [["M-Pesa", "Approve the prompt on your phone", "MP"], ["Card", "Visa or Mastercard", "CARD"], ["Stablecoin", "USDC or USDT · Base, Polygon", "USD"]];
        const LOGOS = [
          [{ style: "height: 20px; padding: 0 6px; border-radius: 5px; background: #fff; box-shadow: 0 0 0 1px #e3e5e8; display: inline-grid; place-items: center; white-space: nowrap; flex-shrink: 0; font-family: Arial, Helvetica, sans-serif; font-weight: 600; font-size: 12px; letter-spacing: 0.02em; color: #00A651", tx: "M-PESA" }],
          [{ style: "height: 20px; padding: 0 6px; border-radius: 5px; background: #fff; box-shadow: 0 0 0 1px #e3e5e8; display: inline-grid; place-items: center; white-space: nowrap; flex-shrink: 0; font-family: Arial, Helvetica, sans-serif; font-weight: 600; font-size: 12px; font-style: italic; letter-spacing: 0.02em; color: #1A1F71", tx: "VISA" }, { style: "height: 20px; padding: 0 6px; border-radius: 5px; background: #fff; box-shadow: 0 0 0 1px #e3e5e8; display: inline-grid; place-items: center; white-space: nowrap; flex-shrink: 0; font-family: Arial, Helvetica, sans-serif; font-weight: 600; width: 30px; padding: 0; margin-left: 4px; background: #fff radial-gradient(circle at 63% 50%, #F79E1B 0 5.5px, transparent 6px) , #fff; background-image: radial-gradient(circle at 37% 50%, rgba(235,0,27,0.92) 0 5.5px, transparent 6px), radial-gradient(circle at 63% 50%, #F79E1B 0 5.5px, transparent 6px)", tx: "" }],
          [{ style: "width: 22px; height: 22px; border-radius: 999px; background: #fff center/contain no-repeat url(/tokens/token-usdc.svg); box-shadow: 0 0 0 2px #fff", tx: "" }, { style: "width: 22px; height: 22px; border-radius: 999px; background: #fff center/contain no-repeat url(/tokens/token-usdt.svg); box-shadow: 0 0 0 2px #fff; margin-left: -6px", tx: "" }, { style: "width: 16px; height: 16px; border-radius: 4px; margin-left: 4px; background: center/contain no-repeat url(/chains/chain-base.svg)", tx: "" }]];
        const PAYL = ["Pay with M-Pesa", "Pay by card", "Pay with USDC"];
        
        const h = React.createElement;
        return {
          simPayLabel: PAYL[sel] || "Pay", simPick: t <= 2, simPrompt: t === 3 || t === 4, simDone: t >= 5,
          simPromptTitle: t === 3 ? "Check your phone" : "Confirming payment…",
          simPin: [0, 1, 2, 3].map(i => "width: 11px; height: 11px; border-radius: 999px; transition: background 0.3s; background: " + (t === 4 || i < 2 ? "#4339ca" : "#dcdfe3")),
          simMethods: M3.map((m, i) => ({
            name: m[0], note: m[1], mark: m[2], logos: LOGOS[i],
            style: "display: flex; align-items: center; gap: 10px; padding: 10px 11px; border-radius: 10px; transition: background 0.3s, border-color 0.3s; border: " + (i === sel ? "1.5px solid #4339ca" : "1px solid #e3e5e8") + "; background: " + (i === sel ? "#f0effc" : "#fff"),
            markStyle: "width: 28px; height: 28px; flex-shrink: 0; border-radius: 8px; display: grid; place-items: center; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: " + (m[2].length > 2 ? "8.5px" : "10px") + "; font-weight: 600; background: " + (i === sel ? "#4339ca" : "#eceef0") + "; color: " + (i === sel ? "#fff" : "#4f5761"),
            dotStyle: "width: 14px; height: 14px; flex-shrink: 0; margin-left: auto; border-radius: 999px; box-sizing: border-box; transition: border 0.3s; border: " + (i === sel ? "4.5px solid #4339ca" : "1.5px solid #c8ccd1")
          })),
          simPayStyle: "margin-top: 4px; padding: 12px; border-radius: 10px; text-align: center; font-size: 13px; font-weight: 600; color: #fff; transition: transform 0.15s, background 0.3s; background: " + (t === 2 ? "#3a30b8" : "#4339ca") + "; transform: scale(" + (t === 2 ? "0.97" : "1") + ")",
          simCheck: h("span", { key: "c" + t, style: { width: 56, height: 56, borderRadius: 999, background: "#4339ca", display: "grid", placeItems: "center", animation: "epFeedIn 0.45s cubic-bezier(.2,.8,.2,1)" } },
            h("svg", { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", stroke: "#fff", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" }, h("path", { d: "M5 12.5l4.5 4.5L19 7.5" }))),
          simLedDot: "width: 8px; height: 8px; flex-shrink: 0; border-radius: 999px; transition: background 0.3s; background: " + (t >= 5 ? "var(--indigo)" : "var(--border-strong)"),
          simLedText: t >= 5 ? "Settled to your KES wallet" : t >= 3 ? "Waiting for customer…" : "Your dashboard",
          simLedAmt: t >= 5 ? "+ KES 5,000" : "KES 0"
        };
      })(),
      isHome: s.screen === "home",
      isAuth: s.screen === "auth",
      isConsole: s.screen === "console",
      goHome: () => { try { window.open("https://elementpay.net", "_blank"); } catch (e) {} },
      goSignup: () => this.setState({ screen: "auth", authMode: "signup", authStep: 1 }),
      goLogin: () => this.setState({ screen: "auth", authMode: "login", authStep: 1 }),
      toggleAuthMode: () => this.setState({ authMode: s.authMode === "signup" ? "login" : "signup", authStep: 1 }),
      authSwitchPrompt: s.authMode === "signup" ? "Already have an account?" : "New here?",
      authSwitchCta: s.authMode === "signup" ? "Log in" : "Create an account",
      homeFacts: [
        { value: "5 chains", label: "Base · Stellar · Solana · Polygon · BSC" },
        { value: "99.98%", label: "Rolling 90-day API uptime" },
        { value: "42 s", label: "Median fiat-to-chain settlement" }
      ],
      homeSnippet: 'curl https://api.elementpay.net/api/v1/orders \\\n  -H "x-api-key: $ELEMENTPAY_API_KEY" \\\n  -d \'{\n    "order_type": 1,\n    "token": "USDC",\n    "chain": "base",\n    "hosted_checkout": true,\n    "fiat_payload": { "amount": 5000, "currency": "KES" }\n  }\'',
      agentEntry: [],
      railFlow: [
        { n: "1", step: "collect", label: "Mobile money push", note: "Customer approves on their handset. You get the order id straight away." },
        { n: "2", step: "convert", label: "Quote locks", note: "Shillings priced into USDC at accept time, held for 90 seconds." },
        { n: "3", step: "settle", label: "On-chain to your wallet", note: "Webhook fires the moment it lands, with the transaction hash." },
      ],
      homeCountries: [
        { code: "Kenya", cur: "KES", flagStyle: FLAG("ke") },
        { code: "Tanzania", cur: "TZS", flagStyle: FLAG("tz") },
        { code: "Uganda", cur: "UGX", flagStyle: FLAG("ug") },
        { code: "Rwanda", cur: "RWF", flagStyle: FLAG("rw") },
        { code: "Ghana", cur: "GHS", flagStyle: FLAG("gh") },
        { code: "Nigeria", cur: "NGN", flagStyle: FLAG("ng") }
      ],
      homeChains: [
        { name: "Stellar", assets: "USDC", logoStyle: LOGO("Stellar", 20) },
        { name: "Ethereum", assets: "USDC", logoStyle: LOGO("Ethereum", 20) },
        { name: "Optimism", assets: "USDC", logoStyle: LOGO("Optimism", 20) },
        { name: "Base", assets: "USDC · USDT", logoStyle: LOGO("Base", 20) },
        { name: "Solana", assets: "USDC · USDT", logoStyle: LOGO("Solana", 20) },
        { name: "Polygon", assets: "USDC · USDT", logoStyle: LOGO("Polygon", 20) },
        { name: "BSC", assets: "USDT", logoStyle: LOGO("BSC", 20) }
      ],
      authSteps: [1, 2].map(n => {
        const labels = { 1: "Account", 2: "Your business" };
        const on = s.authStep === n, done = s.authStep > n;
        return {
          label: labels[n],
          mark: done ? "✓" : String(n),
          style: [
            "display: inline-flex; align-items: center; gap: 8px; padding: 7px 12px; border-radius: 999px; font-size: 12.5px",
            "font-weight: " + (on ? "600" : "600"),
            "color: " + (on || done ? "var(--ink)" : "var(--muted)"),
            "border: 1px solid " + (on ? INDIGO : "var(--border)"),
            "background: " + (on ? TINT : "transparent")
          ].join("; "),
          markStyle: "width: 19px; height: 19px; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: " +
            (on || done ? INDIGO : "var(--surface)") + "; color: " + (on || done ? "var(--on-indigo)" : "var(--muted)")
        };
      }),
      /* Two different blocks needed this: the signup form (signup mode only) and
         the mode-switch footer (both modes). They were both called authStep1, so
         the later definition won and the signup form also rendered under the
         login form. Split into two bindings.

         Both must also drop out once we are asking for a code. Neither checked
         authPhase, so "Check your email" rendered with the whole signup form
         still under it — OAuth buttons, "or sign up with email", and editable
         email/password fields. Editing the email there was actively misleading:
         the code already sent belongs to the old address. */
      authSignupForm: s.authMode === "signup" && s.authStep === 1 && s.authPhase === "form",
      isLoginMode: s.authMode === "login" && s.authPhase === "form",
      noop: e => e.preventDefault(),
      forgotPassword: (e) => this.epForgotPassword(e),
      rememberMe: s.remember,
      toggleRemember: () => this.setState({ remember: !s.remember }),
      authVia: s.authVia,
      authViaNote: s.authVia === "github" ? ("Signed in with GitHub" + (s.authEmail ? " as " + s.authEmail : "")) : ("Signed in with Google" + (s.authEmail ? " as " + s.authEmail : "")),
      signupWithGithub: () => this.setState({ authVia: "github", authStep: 2 }),
      signupWithGoogle: () => this.setState({ authVia: "google", authStep: 2 }),
      /* The design wired the GitHub/Google buttons to the same handler as the
         real CTA, which against a live backend posted the typed email+password.
         There is no OAuth provider on the aggregator, so say so instead. */
      epOauthUnavailable: () => this.xToast("Social sign-in is not available yet — use your email and password."),
      chainProvisionNote: s.chains.length
        ? "We open " + s.chains.length + " wallet" + (s.chains.length === 1 ? "" : "s") + " now — " + s.chains.join(", ") + "."
        : "Pick at least one.",
      authStep2: s.authStep === 2 && s.authPhase === "form",
      /* Same guard: during mfa this gates the login email/password form, which
         must not sit under "Two-step verification" either. */
      authStep1: (s.authMode === "login" || s.authStep === 1) && s.authPhase === "form",
      askLive: s.askLive,
      toggleAskLive: () => this.setState({ askLive: !s.askLive }),
      canGoBack: s.authStep > 1,
      prevAuthStep: () => this.setState({ authStep: Math.max(1, s.authStep - 1) }),

      /* ---- real-backend auth bindings ---- */
      authEmail: s.authEmail,
      authPassword: s.authPassword,
      authPasswordHint: "12+ characters, with upper, lower, and a number.",
      authCode: s.authCode,
      authError: s.authError,
      authBusy: s.authBusy,
      authNeedsCode: s.authPhase === "verify" || s.authPhase === "mfa" || s.authPhase === "reset",
      authResetForm: s.authPhase === "reset",
      authCodeLabel: s.authPhase === "mfa" ? "Authenticator code"
        : s.authPhase === "reset" ? "Reset code"
        : "Email verification code",
      /* The subtitle already says a code was sent and to which address, so the
         hint only needs to cover the non-obvious cases. The dev line stays
         gated on a local API base — it must never reach a real customer — but
         it no longer leads, and it drops the email it used to repeat. */
      authCodeHint: s.authPhase === "mfa"
        ? "You can also use a recovery code."
        : s.authPhase === "reset"
          ? "Enter the code, then choose a new password below."
          : "It can take a minute to arrive. Check spam if you don't see it."
            + (api.base.indexOf("localhost") >= 0 || api.base.indexOf("127.0.0.1") >= 0
              ? " · Dev: scripts/get-verification-code.sh" : ""),
      setAuthEmail: e => this.setState({ authEmail: e.target.value, authError: "" }),
      setAuthPassword: e => this.setState({ authPassword: e.target.value, authError: "" }),
      /* Codes are always 6 digits. Strip anything else so a pasted "123 456"
         or a copied "Code: 123456" still works, and cap the length rather than
         letting the field accept a 7th character the backend will reject. */
      setAuthCodeValue: code => {
        this.setState({ authCode: String(code || "").replace(/\D/g, "").slice(0, 6), authError: "" });
      },
      /* Submitting on the 6th digit saves the extra click — people expect it
         from every OTP field they have ever used. Guarded so a resubmit of the
         same rejected code cannot loop. */
      submitAuthCode: code => {
        if (s.authBusy) return;
        if (code && code === s.authLastTried) return;
        this.setState({ authCode: code, authLastTried: code, authError: "" });
        setTimeout(() => {
          if (this.state.authBusy) return;
          if (this.state.authPhase === "verify") this.epVerifyEmail();
          else if (this.state.authPhase === "mfa") this.epMfaVerify();
          /* Reset waits for new password — do not auto-submit on 6th digit. */
        }, 0);
      },
      /* Kept for the event-shaped callers the design markup still uses. */
      setAuthCode: e => {
        const raw = e && e.target ? e.target.value : e;
        this.setState({ authCode: String(raw || "").replace(/\D/g, "").slice(0, 6), authError: "" });
      },
      resendAuthCode: () => {
        if (s.authResendIn > 0 || s.authBusy) return;
        /* Cooldown so a frustrated user cannot fire off a dozen emails, each
           of which invalidates the one before it. */
        this.epStartResendCooldown(30);
        /* The previous code is dead now, so clear the guard and the boxes. */
        this.setState({ authCode: "", authLastTried: "", authError: "" });
        const email = (s.authEmail || "").trim();
        const req = s.authPhase === "reset"
          ? api.requestPasswordReset(email)
          : api.resendVerification(email);
        req
          .then(() => this.xToast("New code sent to " + (s.authEmail || "your email") + "."))
          .catch(e => { this.epStartResendCooldown(0); this.xToast(e.message || "Could not resend"); });
      },
      authResendIn: s.authResendIn || 0,
      authResendLabel: s.authResendIn > 0 ? "Resend in " + s.authResendIn + "s" : "Resend code",
      /* "Wrong email?" — the address is no longer editable in place, so give an
         explicit way back to the form instead of stranding the user. */
      authWrongEmail: () => {
        this.epStartResendCooldown(0);
        this.setState({ authPhase: "form", authCode: "", authLastTried: "", authError: "", authStep: 1, authPassword: "" });
      },

      nextAuthStep: () => {
        if (s.authBusy) return;
        if (s.authPhase === "verify") { this.epVerifyEmail(); return; }
        if (s.authPhase === "mfa") { this.epMfaVerify(); return; }
        if (s.authPhase === "reset") { this.epResetPassword(); return; }
        if (s.authMode === "login") { this.epLogin(); return; }
        if (s.authStep === 1) { this.epSignup(); return; }
        /* signup step 2 — business questions done; create profile and enter */
        const c = s.homeCountry || "KES";
        this.applyMarket(c);
        this.setState({
          chains: s.builder === 2 ? s.chains : (s.chains.length ? s.chains : ["Base"]), showLiveRequest: false,
          payoutCurrency: c + " — " + MARKETS[c].curLong, payoutMethod: this.payoutMethodsFor(c)[0],
        });
        this.epFinishSignup();
      },
      authTitle: s.authPhase === "verify" ? "Check your email"
        : s.authPhase === "mfa" ? "Two-step verification"
        : s.authPhase === "reset" ? "Reset your password"
        : s.authMode === "login" ? "Welcome back"
        : s.authStep === 1 ? "Create your account"
        : "About your business",
      authSub: s.authPhase === "verify" ? "Enter the 6-digit code we sent to " + (s.authEmail || "your email") + "."
        : s.authPhase === "mfa" ? "Enter the code from your authenticator app."
        : s.authPhase === "reset" ? "Enter the code we sent to " + (s.authEmail || "your email") + ", then choose a new password."
        : s.authMode === "login" ? "Log in to your dashboard."
        : s.authStep === 1 ? "Free to start. No card needed."
        : "Three quick questions, then you're in.",
      showAuthSteps: false,
      authCta: s.authBusy ? "Please wait…"
        : s.authPhase === "verify" ? "Verify email"
        : s.authPhase === "mfa" ? "Verify code"
        : s.authPhase === "reset" ? "Update password"
        : s.authMode === "login" ? "Log in" : "Create account",
      authCtaOld: s.authMode === "login" ? "Log in"
        : s.authStep === 2 ? "Open my dashboard" : "Continue",
      authCtaDisabled: !!(
        (s.authPhase === "form" && (s.authMode === "login" || s.authStep === 1)
          && isTurnstileConfigured() && !canSubmitWithTurnstile(true, s.authTurnstileToken))
        || (s.authMode === "signup" && s.authStep === 2 && s.builder === 2 && !s.chains.length)
      ),
      authCtaStyle: "flex: 1 1 200px; padding: 13px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 14px; font-weight: 600; " +
        ((s.authPhase === "form" && (s.authMode === "login" || s.authStep === 1)
          && isTurnstileConfigured() && !canSubmitWithTurnstile(true, s.authTurnstileToken))
          || (s.authMode === "signup" && s.authStep === 2 && s.builder === 2 && !s.chains.length)
          ? "opacity: 0.45; cursor: not-allowed" : "cursor: pointer"),
      authTurnstileSlot: null,
      chainPicks: ["Base", "Stellar", "Ethereum", "Optimism", "Solana", "Polygon", "BSC"].map(label => {
        const on = s.chains.indexOf(label) >= 0;
        return {
          label,
          logoStyleSm: LOGO(label, 16),
          onClick: () => this.setState({
            chains: on ? s.chains.filter(c => c !== label) : s.chains.concat([label])
          }),
          style: [
            "display: inline-flex; align-items: center; gap: 8px",
            "padding: 8px 13px 8px 9px; border-radius: 8px; cursor: pointer; font-size: 12.5px; font-weight: 600",
            "color: var(--ink)",
            "border: 1px solid " + (on ? INDIGO : "var(--border-strong)"),
            "background: " + (on ? TINT : "var(--panel)")
          ].join("; ")
        };
      }),
      builderTypes: [
        ["↓", "Get paid", "Links, chat and walk-in QR"],
        ["↑", "Pay people", "Suppliers, staff and riders"],
        ["{ }", "Build with the API", "For developers"]
      ].map(([icon, label, note], i) => ({
        icon, label, note,
        onClick: () => this.setState({ builder: i }),
        iconStyle: "width: 28px; height: 28px; margin-bottom: 6px; border-radius: 8px; display: grid; place-items: center; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 600; background: " + (s.builder === i ? INDIGO : "var(--surface)") + "; color: " + (s.builder === i ? "var(--on-indigo)" : "var(--muted)"),
        style: [
          "display: flex; flex-direction: column; gap: 2px; padding: 12px 13px; cursor: pointer; text-align: left; font-family: inherit",
          "border-radius: 12px; color: var(--ink)",
          "border: 1.5px solid " + (s.builder === i ? INDIGO : "var(--border-strong)"),
          "background: " + (s.builder === i ? TINT : "var(--panel)")
        ].join("; ")
      })),
      signupIsApi: s.builder === 2,
      signupGeoNote: s.geoFound && s.geoFound !== "none" ? "Detected from your location" : "",
      signupCountries: Object.keys(MARKETS).map(c => {
        const on = (s.homeCountry || "KES") === c;
        return {
          country: MARKETS[c].country,
          flagStyle: "width: 18px; height: 12px; flex-shrink: 0; border-radius: 2px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat url(" + EP_FLAG_URL(MARKETS[c].iso) + ")",
          onClick: () => this.setState({ homeCountry: c, otcFiat: c, homeSet: true, payoutCurrency: c + " — " + MARKETS[c].curLong, payoutMethod: this.payoutMethodsFor(c)[0] }),
          style: "display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px 7px 9px; border-radius: 999px; cursor: pointer; font-family: inherit; font-size: 12.5px; font-weight: 600; color: var(--ink); border: 1.5px solid " + (on ? INDIGO : "var(--border-strong)") + "; background: " + (on ? TINT : "var(--panel)")
        };
      }),

      askLiveAccess: () => this.setState({ showLiveRequest: true }),
      kybAction: s.liveApproved ? () => this.setState({ modalGoLive: true, goLiveAck: false }) : () => this.setState({ showLiveRequest: true }),
      signOut: () => this.epSignOut(),
      showLiveRequest: s.showLiveRequest,
      closeLiveRequest: () => this.setState({ showLiveRequest: false }),
      liveRequestCta: s.liveRequested ? "Simulate approval (demo)" : "Send request",
      submitLiveRequest: () => {
        if (s.liveRequested) {
          this.setState({ liveApproved: true, fresh: false, showLiveRequest: false, modalGoLive: true, goLiveAck: false, view: "overview" });
        } else {
          this.setState({ liveRequested: true, liveApproved: false, showLiveRequest: false });
        }
      },
      liveRequestNote: s.liveRequested
        ? "Submitted. Reviews usually take under a day."
        : "",
      liveRequestedYet: s.liveRequested,
      reqCompany: s.reqCompany,
      setReqCompany: e => this.setState({ reqCompany: e.target.value }),
      reqVolume: s.reqVolume,
      setReqVolume: e => this.setState({ reqVolume: e.target.value }),
      reqUse: s.reqUse,
      setReqUse: e => this.setState({ reqUse: e.target.value }),
      liveSteps: [
        ["1", "Tell us what you are building", "One paragraph."],
        ["2", "KYB documents", "Company docs and ID. Under 24 hours."],
        ["3", "Live keys issued", "Swap the key. Nothing else changes."]
      ].map(([mark, title, body]) => ({
        mark, title, body,
        markStyle: "width: 21px; height: 21px; border-radius: 999px; flex-shrink: 0; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: " + TINT + "; color: var(--indigo-text)"
      })),

      jarvisOpen: s.jarvisOpen,
      jarvisClosed: !s.jarvisOpen,
      openJarvis: () => this.setState({ jarvisOpen: true }),
      closeJarvis: () => this.setState({ jarvisOpen: false }),
      jarvisAnswer: JARVIS_TOPICS[s.jarvisTopic].answer,
      jarvisCode: JARVIS_TOPICS[s.jarvisTopic].code,
      jarvisHasCode: !!JARVIS_TOPICS[s.jarvisTopic].code,
      jarvisPrompts: JARVIS_TOPICS.map((t, i) => ({
        label: t.prompt,
        onClick: () => this.setState({ jarvisTopic: i }),
        style: [
          "width: 100%; text-align: left; padding: 10px 12px; cursor: pointer; font-size: 12.5px; font-weight: 600",
          "border-radius: 8px; color: var(--ink)",
          "border: 1px solid " + (s.jarvisTopic === i ? INDIGO : "var(--border-strong)"),
          "background: " + (s.jarvisTopic === i ? TINT : "var(--panel)")
        ].join("; ")
      })),
      jarvisInput: s.jarvisInput,
      setJarvisInput: e => this.setState({ jarvisInput: e.target.value }),
      sendJarvis: () => this.setState({ jarvisTopic: 1, jarvisInput: "" }),

      ...nav,
      themeLabel: s.theme === "dark" ? "Light mode" : "Dark mode",
      toggleTheme: () => this.setTheme(s.theme === "dark" ? "light" : "dark"),
      useSandbox: () => this.setEnv("sandbox"),
      useLive: () => this.setEnv("live"),
      sandboxTabStyle: this.railTab(!live),
      liveTabStyle: this.railTab(live),
      envNote: s.plain
        ? (live
            ? "Live. Real money."
            : s.liveApproved
              ? "Test mode. Nothing here is real."
              : "Test mode. Nothing here is real.")
        : (live
            ? "Live. Real money."
            : s.liveApproved
              ? "Sandbox mints test fiat and testnet tokens. Safe to loop from a bot."
              : "Sandbox mints test fiat and testnet tokens. Live needs KYB."),
      envLabel: live ? "Live" : "Sandbox",
      liveTabLabel: s.liveApproved ? "Live" : "Live · locked",
      envStatusLabel: live ? "Live" : s.liveApproved ? "Verified · test mode" : s.liveRequested ? "Verification in review" : "Test mode",
      envDotStyle: "width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; background: " + (live ? "var(--ok-text)" : s.liveApproved ? "var(--indigo)" : "#f5a524"),
      envHasAction: !live,
      envShowCard: false,
      envActionLabel: s.liveApproved ? "Go live" : s.liveRequested ? "View request" : "Verify business",
      envAction: s.liveApproved ? () => this.setState({ modalGoLive: true, goLiveAck: false }) : () => this.setState({ showLiveRequest: true }),
      envRailNote: live ? "Real money. Every order settles for real."
        : s.liveApproved ? "You're verified. Go live whenever you're ready."
        : s.liveRequested ? "We're reviewing your business. Test mode stays open."
        : "Pretend money only. Verify your business to unlock wallets and checkout.",
      isSignupMode: s.authMode === "signup",
      stopBubble: e => e.stopPropagation(),
      liveLocked: !s.liveApproved,
      envPillStyle: "display: inline-flex; align-items: center; gap: 7px; padding: 6px 11px; border-radius: 999px; font-size: 12px; font-weight: 600; background: " + envPal.bg + "; color: " + envPal.text,
      envDotStyle: "width: 7px; height: 7px; border-radius: 999px; background: " + envPal.text,

      isOverview: s.view === "overview",
      isOverviewFresh: s.view === "overview" && !!s.fresh,
      isWalletsGated: false,
      isCheckoutGated: false,
      isSettingsGated: false,
      gateTitle: ({ wallets: "Verify your business to set up wallets", otc: "Verify your business to use the OTC desk", checkout: "Verify your business to set up checkout", paybill: "Verify your business to set up checkout", settings: s.settingsTab === "money" ? "Verify your business to set payouts" : "Verify your business to turn on payment methods" })[s.view] || "",
      gateNote: s.liveRequested ? "Thanks, we're reviewing your details. This unlocks as soon as you're approved." : "We need to know who we're moving money for. It takes a few minutes, and test mode stays open while we review.",
      gateCta: s.liveRequested ? "View my request" : "Start verification",
      gateAction: () => this.setState({ showLiveRequest: true }),
      isOverviewFull: s.view === "overview" && !s.fresh,
      showSampleData: () => this.setState({ fresh: false }),
      tryTestLink: () => this.setState({ modal: "testpay", tpStage: "form" }),
      ...(() => {
        const hc = MARKETS[s.homeCountry] ? s.homeCountry : "KES";
        const M = MARKETS[hc];
        const methods = [M.wallets.split(/[,·]/)[0].trim() || "Mobile money", "Card", "USDC"];
        const pick = s.tpMethod || methods[0];
        const amt = s.tpAmount == null ? "100" : s.tpAmount;
        return {
          modalTestPay: s.modal === "testpay",
          tpForm: (s.tpStage || "form") === "form",
          tpDone: s.tpStage === "done",
          tpCurrency: hc, tpAmount: amt, tpLastId: s.tpLastId || "",
          setTpAmount: e => this.setState({ tpAmount: e.target.value.replace(/[^0-9.,]/g, "") }),
          tpMethods: methods.map(m => ({ label: m, onClick: () => this.setState({ tpMethod: m }),
            style: "padding: 10px 6px; border-radius: 8px; font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 1px solid " + (m === pick ? "var(--indigo)" : "var(--border-strong)") + "; background: " + (m === pick ? "var(--indigo-tint)" : "var(--panel)") + "; color: " + (m === pick ? "var(--indigo-text)" : "var(--ink)") })),
          tpPay: () => {
            const id = "test_" + Math.random().toString(36).slice(2, 10);
            const now = new Date();
            const o = { id, flow: "Test · " + pick, fiat: (amt || "0") + " " + hc, crypto: "—", status: "settled", recipient: "Test customer", mpesa: "TEST" + id.slice(5, 9).toUpperCase(), hash: "—", ref: "test", rate: "—", created: now.toLocaleString("en-US", { month: "short", day: "numeric" }) + ", " + now.toTimeString().slice(0, 5) };
            this.setState({ testOrders: [o].concat(s.testOrders || []), tpStage: "done", tpLastId: id });
          },
          tpAgain: () => this.setState({ tpStage: "form" }),
          tpView: () => this.setState({ modal: null, tpStage: "form", view: "transactions", filter: "All", sel: 0, txOpen: true })
        };
      })(),
      showDevTools: true,
      showDevToggle: false,
      revealDevTools: () => this.setState({ devTools: true }),
      bizFirstName: (s.bizName || "there").replace(/\s+(Ltd|Limited|LLC|Inc|PLC)\.?$/i, ""),
      ...(() => {
        const done = Object.assign({}, s.freshDone || {});
        const mark = (id, fn) => () => { this.setState({ freshDone: Object.assign({}, done, { [id]: true }) }); fn(); };
        const G = [
          ["verify", "Verify your business", s.liveRequested ? "Submitted. We'll let you know when it's approved." : "Unlocks wallets, checkout and payouts.", s.liveRequested ? "View request" : "Start", () => this.setState({ showLiveRequest: true })],
          ["profile", "Add your business details", "Name, logo and support email your customers will see.", "Add details", () => this.setState({ view: "settings", settingsTab: "identity" })],
          ["team", "Invite your team", "Add the people who'll run payments with you.", "Invite", () => this.setState({ view: "team" })]
        ];
        if (s.liveRequested) done.verify = true;
        const n = G.filter(g => done[g[0]]).length;
        return {
          freshIntro: "Three quick steps to your first payment.",
          freshProgress: n + " of 3 done",
          freshBarStyle: "display: block; height: 100%; border-radius: 999px; transition: width .4s; background: var(--indigo); width: " + (n / 3 * 100) + "%",
          freshSteps: G.map(([id, title, note, cta, fn], i) => {
            const d = !!done[id];
            return {
              title, note, cta: d ? "Open again" : cta, onClick: mark(id, fn), mark: d ? "✓" : String(i + 1),
              markStyle: "width: 28px; height: 28px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; " + (d ? "background: var(--ok-bg); color: var(--ok-text)" : "background: var(--indigo-tint); color: var(--indigo-text)"),
              titleStyle: "font-size: 13.5px; font-weight: 600; " + (d ? "color: var(--muted); text-decoration: line-through" : "color: var(--ink)"),
              ctaStyle: d ? "padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border-strong); background: transparent; color: var(--muted); font-size: 12.5px; font-weight: 600; cursor: pointer"
                : "padding: 9px 14px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 12.5px; font-weight: 600; cursor: pointer"
            };
          }),
          goLiveSteps: [{ n: "1", text: "Business details" }, { n: "2", text: "Company documents and a director's ID" }, { n: "3", text: "We review, then Live unlocks" }]
        };
      })(),
      isCheckout: s.view === "checkout" && (!!s.liveApproved || this.xSandboxEnv()),
      isWallets: s.view === "wallets" && (!!s.liveApproved || this.xSandboxEnv()),
      isCustomers: false,
      customerStats: [
        { label: "Clients", value: "938", note: "+64 this month" },
        { label: "Repeat rate", value: "41%", note: "paid more than once" },
        { label: "Average order", value: "KES 6,540", note: "last 30 days" }
      ],
      customers: [
        ["Amina Njeri", "+2547••••4192", "23", "KES 184,200", "2 hrs ago", "Embed"],
        ["Brian Otieno", "+2547••••7730", "14", "KES 96,400", "Yesterday", "Payment link"],
        ["Kesho Foods Ltd", "acct ACME-1042", "11", "KES 88,100", "Yesterday", "Invoice"],
        ["0x1c9a…44f0", "Base wallet", "9", "612 USDC", "2 days ago", "API"],
        ["Grace Wambui", "+2547••••2218", "7", "KES 41,800", "3 days ago", "QR code"],
        ["Tesa Hardware", "till 832909", "5", "KES 33,600", "5 days ago", "Payment link"]
      ].map(([name, handle, orders, lifetime, last, source]) => ({
        name, handle, orders, lifetime, last, source,
        sourceStyle: "padding: 3px 9px; border-radius: 6px; font-size: 12px; font-weight: 600; white-space: nowrap; background: var(--surface); color: var(--muted)",
        initials: /^0x/i.test(name) ? "0x"
          : (name.replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase() || "—"),
        avatarStyle: "width: 30px; height: 30px; flex-shrink: 0; border-radius: 999px; background: var(--indigo-tint); color: var(--indigo-text); display: grid; place-items: center; font-size: 12px; font-weight: 600"
      })),
      feeBreakdown: [],
      statements: [],
      disputeCount: "3 open",
      disputes: [
        ["Refund", "ord_7c1d02ff31", "Customer asked for a reversal", "KES 63,000", "Refund", "warn"],
        ["Payout", "ord_0f31aa7c29", "Payout failed — number not registered", "KES 4,200", "Retry", "bad"],
        ["Dispute", "ord_5a91cc0e77", "Card chargeback, evidence due Oct 2", "KES 12,400", "Respond", "bad"]
      ].map(([kind, id, reason, amount, action, tone]) => ({
        kind, id, reason, amount, action,
        onClick: kind === "Refund"
          ? () => this.setState({ modal: "refund", refundOrder: id, refundAmount: amount.replace(/[^0-9]/g, "") })
          : () => this.setState({ view: "transactions", query: id, sel: 0 }),
        badgeStyle: "flex-shrink: 0; padding: 4px 9px; border-radius: 6px; font-size: 12px; font-weight: 600; background: " +
          (tone === "bad" ? "var(--bad-bg)" : "var(--warn-bg)") + "; color: " + (tone === "bad" ? "var(--bad-text)" : "var(--warn-text)")
      })),
      isReports: false,
      isSettings: s.view === "settings",
      isTeam: s.view === "team",

      /* On the auth screen this input is the signup business name, which starts
         empty so the placeholder shows and we never create a profile named after
         the design's sample company. In the console it edits the real one. */
      /* Rail / workspace identity. The design hardcoded these as literals; they
         are bindings now so the real signed-in merchant shows instead. */
      /* "Feedback" / "Demo state" are prototype-only controls (the demo-state menu
         switches between fabricated account states). They must not appear once we
         are talking to a real backend. */
      /* Hide demo chrome while booting a real session (apiConnected flips after load). */
      epShowDemoChrome: s.screen === "console" && !s.apiConnected && !s.sessionBooting,

      epWorkspaceName: s.realBizName || s.bizName || (s.sessionBooting ? "…" : "Your business"),
      epWorkspaceInitials: ((s.realBizName || s.bizName || (s.sessionBooting ? "" : "A")).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("") || "·").toUpperCase(),
      epUserEmail: s.realUserEmail || s.authEmail || (s.sessionBooting ? "" : ""),
      epUserLine: (s.realUserEmail || s.authEmail || (s.sessionBooting ? "Loading…" : "")) + (s.realUserRole ? " · " + s.realUserRole : ""),
      epUserRole: s.realUserRole || "",
      epUserInitial: ((s.realUserEmail || s.authEmail || "·")[0] || "·").toUpperCase(),

      bizName: s.screen === "auth" ? s.signupBizName : s.bizName,
      setBizName: e => this.setState(s.screen === "auth" ? { signupBizName: e.target.value } : { bizName: e.target.value, settingsDirty: true, identityDirty: true }),
      bizSupport: (s.storefrontLoaded || s.bizSupportEdited || s.liveApproved) ? (s.bizSupport || "") : (s.authEmail || ""),
      setBizSupport: e => this.setState({ bizSupport: e.target.value, bizSupportEdited: true, settingsDirty: true, identityDirty: true }),
      bizInitials: s.bizName.split(" ").filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase(),

      bizWebsite: s.bizWebsite,
      setBizWebsite: e => this.setState({ bizWebsite: e.target.value, settingsDirty: true, identityDirty: true }),
      tagline: s.tagline,
      setTagline: e => this.setState({ tagline: e.target.value.slice(0, 140), settingsDirty: true, identityDirty: true }),
      uploadLogo: () => this.xToast("Logo upload isn't available yet."),
      taglineCount: (s.tagline || "").length + "/140",
      routeDestination: this.epReceiveLine(s).dest,
      routeConversion: s.payoutChannel === "mpesa"
        ? "Converted at the locked rate, then paid out"
        : "No conversion — settles straight to your wallet",
      routeReference: this.epReceiveLine(s).ref,
      settingsTab: s.settingsTab,
      tabIdentity: s.settingsTab === "identity",
      tabMoney: s.settingsTab === "money" && !!s.liveApproved,
      tabMethods: s.settingsTab === "methods" && !!s.liveApproved,
      tabBranding: s.settingsTab === "branding",
      tabTeam: false,
      tabAlerts: s.settingsTab === "alerts",
      tabCompliance: false,
      tabActivity: false,
      settingsTabs: [["identity", "Identity"], ["money", "Money"], ["methods", "Payment methods"], ["alerts", "Notifications"], ["branding", "Branding"]].map(([id, label]) => ({
        label,
        onClick: () => this.setState({ settingsTab: id }),
        style: "padding: 10px 14px; margin-bottom: -1px; border: 0; border-bottom: 2px solid " +
          (s.settingsTab === id ? "var(--indigo)" : "transparent") + "; background: transparent; cursor: pointer; font-size: 13px; font-weight: " +
          (s.settingsTab === id ? "600" : "500") + "; color: " + (s.settingsTab === id ? "var(--ink)" : "var(--muted)")
      })),
      showPayoutAccount: s.payoutMethod === "Paybill",
      slackHook: s.slackHook,
      setSlackHook: e => this.setState({ slackHook: e.target.value }),
      alertToggles: [
        { id: "payout", label: "Payout failed", note: "A settlement could not reach your destination" },
        { id: "webhook", label: "Webhook stopped delivering", note: "Three consecutive non-2xx responses" },
        { id: "dispute", label: "New dispute or chargeback", note: "Evidence deadline included" },
        { id: "digest", label: "Daily settlement digest", note: "One email at 18:00 EAT" }
      ].map(a => {
        const on = s.alerts.includes(a.id);
        return {
          label: a.label, note: a.note,
          rowStyle: "display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 12px; border: 1px solid " +
            (on ? "var(--border-strong)" : "var(--line)") + "; background: " + (on ? "var(--panel)" : "transparent") + "; opacity: " + (on ? "1" : "0.65"),
          onClick: () => this.setState({ alerts: on ? s.alerts.filter(x => x !== a.id) : s.alerts.concat(a.id) }),
          switchStyle: "margin-left: auto; flex-shrink: 0; width: 42px; height: 24px; padding: 2px; border-radius: 999px; border: 0; cursor: pointer; display: flex; justify-content: " +
            (on ? "flex-end" : "flex-start") + "; background: " + (on ? "var(--indigo)" : "var(--border-strong)"),
          knobStyle: "width: 20px; height: 20px; border-radius: 999px; background: #fff; display: block"
        };
      }),
      kybStatus: live ? "Verified · live" : s.liveApproved ? "Approved" : s.liveRequested ? "In review" : "Not started",
      kybNote: live ? "Live payments are on." : s.liveApproved ? "You can go live whenever you're ready." : s.liveRequested ? "We're checking your documents. Usually under a day." : "Send your business details to unlock live payments.",
      kybCta: s.liveApproved ? "Go live" : s.liveRequested ? "View request" : "Start verification",
      kybHasCta: !live,
      kybProgress: [["Account created", true], ["Details sent", !!s.liveRequested], ["Reviewed", !!s.liveApproved], ["Live", live]].map(([label, done], i, arr) => {
        const cur = !done && (i === 0 || arr[i - 1][1]);
        return { label, n: done ? "✓" : String(i + 1),
          dotStyle: "width: 24px; height: 24px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; " + (done ? "background: var(--indigo); color: var(--on-indigo)" : cur ? "border: 2px solid var(--indigo); color: var(--indigo-text); background: var(--panel-solid)" : "border: 1.5px solid var(--border-strong); color: var(--faint)"),
          labelStyle: "font-size: 12px; font-weight: " + (cur ? 700 : 600) + "; color: " + (done || cur ? "var(--ink)" : "var(--faint)"),
          barStyle: "flex: 1; height: 2px; min-width: 12px; background: " + (done ? "var(--indigo)" : "var(--line)") + (i === arr.length - 1 ? "; visibility: hidden" : "") };
      }),
      kybItems: (s.liveApproved ? [
        ["Business registration", "Certificate of incorporation", "Approved", "ok"],
        ["Director ID", "National ID or passport", "Approved", "ok"],
        ["Proof of address", "Utility bill under 3 months", "Approved", "ok"],
        ["Settlement account", "Name must match the business", "Approved", "ok"]
      ] : ["Business registration|Certificate of incorporation", "Director ID|National ID or passport", "Proof of address|Utility bill under 3 months", "Settlement account|Name must match the business"]
        .map(x => x.split("|").concat(s.liveRequested ? ["In review", "warn"] : ["Not sent", "todo"]))
      ).map(([label, note, state, tone]) => ({
        label, note, state,
        mark: tone === "ok" ? "✓" : tone === "todo" ? "" : "…",
        markStyle: "width: 21px; height: 21px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: " +
          (tone === "ok" ? "oklch(0.62 0.15 152)" : tone === "todo" ? "transparent; border: 1.5px dashed var(--border-strong)" : "var(--warn-bg)") + "; color: " + (tone === "ok" ? "#fff" : "var(--warn-text)"),
        badgeStyle: "flex-shrink: 0; padding: 4px 9px; border-radius: 6px; font-size: 12px; font-weight: 600; background: " +
          (tone === "ok" ? "var(--ok-bg)" : tone === "todo" ? "var(--surface-soft)" : "var(--warn-bg)") + "; color: " + (tone === "ok" ? "var(--ok-text)" : tone === "todo" ? "var(--muted)" : "var(--warn-text)")
      })),
      limits: !s.liveApproved ? [] : [
        { label: "Per transaction", value: "KES 150,000", note: "raises to 1M once verified" },
        { label: "Daily settlement", value: "KES 2.5M", note: "rolling 24 hours" }
      ],
      auditLog: (!s.liveApproved ? [["Account created", "You", "Just now"]].concat(s.liveRequested ? [["Verification request sent", "You", "Just now"]] : []) : [
        ["Payout destination changed to M-Pesa 247247", "Amina Njeri", "Today, 09:14"],
        ["Live key sk_live_9c…4e12 created", "Amina Njeri", "Yesterday, 17:02"],
        ["Webhook endpoint updated", "Brian Otieno", "Yesterday, 11:48"],
        ["Cards enabled at checkout", "Amina Njeri", "18 Sep, 15:30"],
        ["Brian Otieno invited as Developer", "Amina Njeri", "16 Sep, 10:05"],
        ["API key rotated", "System", "12 Sep, 04:00"]
      ]).map(([what, who, when]) => ({ what, who, when })),
      acceptToggles: [
        { id: "momo", label: "Mobile money", note: "M-Pesa, Airtel Money, MTN", mark: "M-PESA", bg: "#00a651" },
        { id: "card", label: "Cards", note: "Visa and Mastercard", mark: "VISA", bg: "#1a1f71" },
        { id: "stable", label: "Stablecoin", note: "USDC or USDT, any chain", mark: "USDC", bg: "#2775ca" }
      ].map(m => {
        const on = s.linkMethods.includes(m.id);
        return {
          label: m.label, note: m.note, mark: m.mark,
          rowStyle: "display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 12px; border: 1px solid " +
            (on ? "var(--border-strong)" : "var(--line)") + "; background: " + (on ? "var(--panel)" : "transparent") + "; opacity: " + (on ? "1" : "0.65"),
          markStyle: "flex-shrink: 0; padding: 4px 7px; border-radius: 5px; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; background: " + m.bg + "; color: " + (["#ffcb05", "#ff7900", "#1dc8f2", "#1dcf9f"].includes(m.bg) ? "#1a1a1a" : "#fff"),
          onClick: () => this.setState({ linkMethods: on ? s.linkMethods.filter(x => x !== m.id) : s.linkMethods.concat(m.id) }),
          switchStyle: "margin-left: auto; flex-shrink: 0; width: 42px; height: 24px; padding: 2px; border-radius: 999px; border: 0; cursor: pointer; display: flex; justify-content: " +
            (on ? "flex-end" : "flex-start") + "; background: " + (on ? "var(--indigo)" : "var(--border-strong)"),
          knobStyle: "width: 20px; height: 20px; border-radius: 999px; background: #fff; display: block"
        };
      }),
      payoutSideNote: s.payoutChannel === "mpesa"
        ? "Where converted local currency lands. Payouts batch through the day."
        : "The wallet tokens are sent to as each order settles.",
      taglinePreview: s.tagline || "Add a tagline in Settings → Identity",
      taglineLocal: s.tagline || "Add a tagline below",
      settingsIndex: (() => {
        const done = {
          business: !!(s.bizName && s.bizSupport),
          branding: !!s.tagline,
          settlement: true,
          payout: s.payoutChannel === "mpesa" ? !!(s.accountName && s.payoutPhone) : !!s.settleAddress
        };
        return [
          ["01", "business", "Business", "Name, email, website"],
          ["02", "branding", "Branding", "Logo and tagline"],
          ["03", "settlement", "Settlement", "What you receive"],
          ["04", "payout", "Payout", "Where it lands"]
        ].map(([n, id, label, note]) => ({
          n, label, note,
          onClick: () => this.setState({ settingsFocus: id }),
          style: "display: flex; align-items: flex-start; gap: 10px; width: 100%; text-align: left; cursor: pointer; font-family: inherit; padding: 10px 11px; border-radius: 8px; border: 1px solid " +
            (s.settingsFocus === id ? "var(--indigo)" : "transparent") + "; background: " +
            (s.settingsFocus === id ? "var(--indigo-tint)" : "transparent"),
          markStyle: "width: 19px; height: 19px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 600; margin-top: 1px; " +
            (done[id] ? "background: oklch(0.62 0.15 152); color: #fff; border: 0" : "background: transparent; color: var(--faint); border: 1px solid var(--border-strong)"),
          mark: done[id] ? "✓" : n,
          labelStyle: "font-size: 13px; font-weight: 600; color: " + (s.settingsFocus === id ? "var(--indigo-text)" : "var(--ink)")
        }));
      })(),
      settingsProgress: (() => {
        const done = [!!(s.bizName && s.bizSupport), !!s.tagline, true,
          s.payoutChannel === "mpesa" ? !!(s.accountName && s.payoutPhone) : !!s.settleAddress].filter(Boolean).length;
        return { text: done + " of 4 complete", fillStyle: "display: block; height: 100%; width: " + (done / 4 * 100) + "%; border-radius: 999px; background: var(--indigo)" };
      })(),

      settlementCards: [
        { id: "mpesa", name: "Local currency", note: "Converted and sent to your payout account." },
        { id: "stable", name: "Stablecoin in your wallet", note: "Stays as USDC or USDT in your ElementPay wallet." }
      ].map(c => ({
        name: c.name, note: c.note,
        onClick: () => this.setState({ payoutChannel: c.id }),
        style: "flex: 1 1 230px; display: flex; flex-direction: column; gap: 5px; align-items: flex-start; text-align: left; cursor: pointer; padding: 15px 16px; border-radius: 12px; font-family: inherit; background: " +
          (s.payoutChannel === c.id ? "var(--indigo-tint)" : "var(--panel)") + "; border: 1px solid " +
          (s.payoutChannel === c.id ? "var(--indigo)" : "var(--border-strong)"),
        nameStyle: "font-size: 13.5px; font-weight: 600; color: " + (s.payoutChannel === c.id ? "var(--indigo-text)" : "var(--ink)"),
        noteStyle: "font-size: 12px; color: var(--muted); line-height: 1.45",
        markStyle: "width: 15px; height: 15px; flex-shrink: 0; border-radius: 999px; border: 1px solid " +
          (s.payoutChannel === c.id ? "var(--indigo)" : "var(--border-strong)") + "; background: " +
          (s.payoutChannel === c.id ? "var(--indigo)" : "transparent") + "; box-shadow: " +
          (s.payoutChannel === c.id ? "inset 0 0 0 3px var(--panel)" : "none")
      })),
      isMpesaChannel: s.payoutChannel === "mpesa",
      isStableChannel: s.payoutChannel === "stable",

      payoutCurrency: s.payoutCurrency,
      setPayoutCurrency: e => { const v = e.target.value; this.setState({ payoutCurrency: v, payoutMethod: this.payoutMethodsFor(v.split(" ")[0])[0] }); },
      payoutCurrencyOpts: Object.keys(MARKETS).map(c => ({ value: c + " — " + MARKETS[c].curLong, label: c + " — " + MARKETS[c].curLong })),
      payoutMethodOpts: this.payoutMethodsFor(s.payoutCurrency.split(" ")[0]),
      showPayoutBank: s.payoutMethod === "Bank transfer",
      payoutBank: s.payoutBank || "",
      setPayoutBank: e => this.setState({ payoutBank: e.target.value }),
      payoutBankPlaceholder: ({ KES: "Equity Bank", TZS: "CRDB Bank", UGX: "Stanbic Uganda", RWF: "Bank of Kigali", GHS: "GCB Bank", NGN: "GTBank" })[s.payoutCurrency.split(" ")[0]] || "Bank name",
      payoutMethod: s.payoutMethod,
      payoutNumberLabel: s.payoutMethod === "Paybill" ? "Paybill number"
        : s.payoutMethod === "Till number" ? "Till number"
        : s.payoutMethod === "Bank transfer" ? "Account number" : "Phone number",
      payoutNumberPlaceholder: s.payoutMethod === "Paybill" ? "247247"
        : s.payoutMethod === "Till number" ? "5 or 6 digit till"
        : s.payoutMethod === "Bank transfer" ? (s.payoutCurrency.indexOf("NGN") === 0 ? "10-digit NUBAN" : "Bank account number") : ((MARKETS[s.payoutCurrency.split(" ")[0]] || MARKETS.KES).dial + " " + (MARKETS[s.payoutCurrency.split(" ")[0]] || MARKETS.KES).sample),
      setPayoutMethod: e => this.setState({ payoutMethod: e.target.value }),
      accountName: s.accountName,
      setAccountName: e => this.setState({ accountName: e.target.value }),
      payoutPhone: s.payoutPhone,
      setPayoutPhone: e => this.setState({ payoutPhone: e.target.value }),

      settleAddress: s.settleAddress,
      setSettleAddress: e => this.setState({ settleAddress: e.target.value }),
      assetPicks: ["USDC", "USDT"].map(a => ({
        label: a,
        onClick: () => this.setState({ settleAsset: a }),
        style: "padding: 8px 14px; border-radius: 8px; border: 0; cursor: pointer; font-size: 12.5px; font-weight: 600; background: " +
          (s.settleAsset === a ? "var(--indigo)" : "transparent") + "; color: " +
          (s.settleAsset === a ? "var(--on-indigo)" : "var(--muted)")
      })),
      chainPicksSettings: ["Base", "Stellar", "Ethereum", "Optimism", "Solana", "Polygon", "BSC"].map(c => ({
        label: c,
        logoStyleSm: LOGO(c, 16),
        onClick: () => this.setState({ settleChain: c }),
        style: "display: inline-flex; align-items: center; gap: 7px; padding: 8px 12px; border-radius: 8px; cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--ink); background: " +
          (s.settleChain === c ? "var(--indigo-tint)" : "var(--panel)") + "; border: 1px solid " +
          (s.settleChain === c ? "var(--indigo)" : "var(--border-strong)")
      })),
      payoutSummary: s.payoutChannel === "mpesa"
        ? s.payoutMethod + " · " + (s.payoutPhone || s.mpesaNumber)
        : "your " + s.settleAsset + " wallet on " + s.settleChain,
      payoutSummaryDetail: s.payoutChannel === "mpesa"
        ? s.payoutCurrency.split(" ")[0] + " · " + (s.accountName || s.bizName)
        : s.settleAddress.slice(0, 10) + "…" + s.settleAddress.slice(-4),
      settlementSentence: s.payoutChannel === "mpesa"
        ? "Customers pay USDC or USDT — you receive " + s.payoutCurrency.split(" ")[0] + " via " + s.payoutMethod + "."
        : "Customers pay USDC or USDT — it stays as " + s.settleAsset + " in your " + s.settleChain + " wallet.",

      checkoutModes: [["link", "Payment links", "Share a link or QR. No website needed."], ["embed", "Embed on site", "Pop-up or inline on your website."]].map(([id, label, note]) => ({
        label, note, on: s.checkoutMode === id,
        onClick: () => this.setState({ checkoutMode: id, pay: "select" }),
        style: "display: flex; flex-direction: column; gap: 4px; padding: 13px 15px; border-radius: 12px; cursor: pointer; text-align: left; font-family: inherit; background: " +
          (s.checkoutMode === id ? "var(--indigo-tint)" : "var(--panel)") + "; border: " + (s.checkoutMode === id ? "1.5px solid var(--indigo)" : "1px solid var(--border)")
      })),
      ...(() => {
        const mode = s.checkoutMode;
        const et = s.embedType || "popup";
        const host = (s.embedDomains || [])[0] || "yoursite.com";
        return {
          previewUrl: mode === "invoice" ? "pay.elementpay.net/i/" + (s.coPreviewInvNo || "INV-1042") : mode === "embed" ? (et === "redirect" ? "pay.elementpay.net/c/…" : host + "/checkout") : "pay.elementpay.net/c/acme-cart",
          previewKicker: s.coPreviewTitle && s.modal === "coPreview" ? s.coPreviewTitle : mode === "invoice" ? "Invoice INV-1042" : mode === "embed" ? "Checkout" : "Standard cart",
          previewInvoice: mode === "invoice",
          previewDue: s.coPreviewDue || "Due 12 Oct 2026",
          previewEmbedPage: mode === "embed" && et !== "redirect",
          previewSiteHost: host,
          previewEmbedLabel: et === "popup" ? "Pop-up over your page" : "Inside your page",
          previewStageStyle: "position: relative; border-radius: 12px; padding: " + (mode === "embed" && et !== "redirect" ? "58px 20px 26px" : "26px 20px") + "; border: 1px solid var(--border); display: flex; justify-content: center; overflow: hidden; background: " +
            (mode === "embed" && et === "popup" ? "color-mix(in oklab, var(--ink) 38%, var(--surface-soft))" : "var(--surface-soft)"),
          embedTypes: [["popup", "Pop-up", "A button opens checkout over your page."], ["inline", "Inline", "The form sits inside your page."], ["redirect", "Redirect", "Send buyers to our hosted page."]].map(([id, label, note]) => ({
            label, note,
            onClick: () => this.setState({ embedType: id }),
            style: "display: flex; flex-direction: column; gap: 3px; padding: 11px 12px; border-radius: 10px; cursor: pointer; text-align: left; font-family: inherit; background: " +
              (et === id ? "var(--indigo-tint)" : "var(--panel-solid)") + "; border: " + (et === id ? "1.5px solid var(--indigo)" : "1px solid var(--border-strong)")
          })),
          embedDomains: (s.embedDomains || []).map((h, i, arr) => ({ host: h, remove: () => this.setState({ embedDomains: arr.filter((_, j) => j !== i) }) })),
          embedDomainDraft: s.embedDomainDraft || "",
          setEmbedDomainDraft: e => this.setState({ embedDomainDraft: e.target.value }),
          embedDomainKey: e => {
            if (e.key !== "Enter") return;
            const v = (s.embedDomainDraft || "").trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
            if (v) this.setState({ embedDomains: (s.embedDomains || []).concat(v), embedDomainDraft: "" });
          }
        };
      })(),
      isEmbedMode: s.checkoutMode === "embed",
      modalCoPreview: s.modal === "coPreview",
      modalInvDoc: s.modal === "invDoc",
      printInvDoc: () => window.print(),
      openEmbedPreview: () => this.setState({ modal: "coPreview", pay: "select", payerMenuOpen: false, coPreviewTitle: "" }),
      isLinkMode: s.checkoutMode === "link",
      isInvoiceMode: s.checkoutMode === "invoice",
      isApiMode: s.checkoutMode === "__none",
      checkoutPreviewAsset: "≈ 38.42 " + s.settleAsset,
      openNewInvoice: () => this.setState({ modal: "invoice" }),
      invoiceStats: [],
      ...(() => {
        const ALL = [
          ["INV-1043", "Mara Safaris", "KES 18,200", "Not sent", "Draft"],
          ["INV-1042", "Kesho Foods Ltd", "KES 63,000", "Due in 6 days", "Open"],
          ["INV-1041", "Tesa Hardware", "KES 26,000", "3 days late", "Past due"],
          ["INV-1039", "Brian Otieno", "KES 95,500", "Due in 12 days", "Open"],
          ["INV-1036", "Amina Njeri", "KES 41,800", "Paid 18 Sep", "Paid"]
        ];
        const tone = { Draft: NEUTRAL, Open: WARN, "Past due": BAD, Paid: OK };
        const ft = s.invFilter || "All";
        const rows = ALL.filter(r => ft === "All" || r[4] === ft);
        const flash = s.invFlash || {};
        return {
          invoiceTabs: ["All", "Draft", "Open", "Past due", "Paid"].map(t => ({
            label: t, count: String(t === "All" ? ALL.length : ALL.filter(r => r[4] === t).length),
            onClick: () => this.setState({ invFilter: t }),
            style: "flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 8px; border: 0; cursor: pointer; font-family: inherit; font-size: 12px; font-weight: 600; background: " +
              (ft === t ? "var(--surface)" : "transparent") + "; color: " + (ft === t ? "var(--ink)" : "var(--muted)")
          })),
          invoicesEmpty: rows.length === 0,
          invoices: rows.map(([number, client, amount, due, state]) => ({
            number, client, amount, due, state,
            view: () => this.setState({ modal: "invDoc", invDocNo: number }),
            badgeStyle: "padding: 2px 8px; border-radius: 6px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + tone[state].bg + "; color: " + tone[state].text,
            actionLabel: flash[number] || (state === "Draft" ? "Send" : state === "Paid" ? "Receipt" : "Remind"),
            action: () => {
              if (state === "Paid") { this.printReceipt({ id: number, flow: "Payment", fiat: amount, status: "settled", recipient: client, ref: number, created: due.replace("Paid ", ""), crypto: "—", rate: "—", mpesa: "—" }); return; }
              this.setState({ invFlash: Object.assign({}, flash, { [number]: state === "Draft" ? "Sent ✓" : "Reminded ✓" }) });
            }
          })),
          toggleInvAuto: () => this.setState({ invAuto: s.invAuto === false }),
          invAutoTrack: "width: 36px; height: 21px; flex-shrink: 0; border-radius: 999px; padding: 2px; box-sizing: border-box; display: flex; transition: background 0.2s; background: " + (s.invAuto === false ? "var(--border-strong)" : "var(--indigo)") + "; justify-content: " + (s.invAuto === false ? "flex-start" : "flex-end"),
          invAutoKnob: "width: 17px; height: 17px; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.2)",
          ...(() => {
            const r = ALL.find(x => x[0] === (s.invDocNo || "INV-1042")) || ALL[1];
            const [number, client, amount, due, state] = r;
            const cur = amount.split(" ")[0], total = Number(amount.replace(/[^0-9]/g, "")) || 0;
            const fmt = n => cur + " " + Math.round(n).toLocaleString();
            const main = Math.round(total * 0.86 / 100) * 100, rest = total - main;
            const lines = [
              { item: "Catering service", unit: "40 plates at " + fmt(main / 40), qty: "40", total: fmt(main) },
              { item: "Delivery and setup", unit: "Flat rate", qty: "1", total: fmt(rest) }
            ];
            const paid = state === "Paid";
            const acts = s.invFlash || {};
            return {
              previewLines: lines.map(l => ({ label: l.item, value: l.total.replace(cur + " ", "") })),
              invDoc: {
                number, client, amount, state, lines,
                clientEmail: "accounts@" + client.toLowerCase().replace(/ ltd| hardware| foods| safaris/g, "").replace(/[^a-z]/g, "") + ".co.ke",
                issued: "28 Sep 2026",
                dueDate: paid ? "Paid 18 Sep 2026" : state === "Draft" ? "On receipt" : due,
                subtotal: fmt(total / 1.16), vat: fmt(total - total / 1.16),
                badgeStyle: "padding: 2px 8px; border-radius: 6px; font-size: 12px; font-weight: 600; background: " + tone[state].bg + "; color: " + tone[state].text,
                actionLabel: acts[number] || (state === "Draft" ? "Send" : paid ? "Receipt" : "Send reminder"),
                action: () => paid
                  ? this.printReceipt({ id: number, flow: "Payment", fiat: amount, status: "settled", recipient: client, ref: number, created: "18 Sep 2026", crypto: "—", rate: "—", mpesa: "—" })
                  : this.setState({ invFlash: Object.assign({}, acts, { [number]: state === "Draft" ? "Sent ✓" : "Reminded ✓" }) }),
                payHead: paid ? "This invoice is paid" : "Pay " + amount + " online",
                payCta: paid ? "View receipt" : "Pay invoice",
                pay: paid
                  ? () => this.printReceipt({ id: number, flow: "Payment", fiat: amount, status: "settled", recipient: client, ref: number, created: "18 Sep 2026", crypto: "—", rate: "—", mpesa: "—" })
                  : () => this.setState({ modal: "coPreview", checkoutMode: "invoice", pay: "select", amount: String(total), currency: cur, coPreviewTitle: "Invoice " + number, coPreviewInvNo: number, coPreviewDue: state === "Draft" ? "Due on receipt" : /^Due/.test(due) ? due : "Due · " + due })
              }
            };
          })()
        };
      })(),
      checkoutSteps: [
        { n: "1", title: "Pick how you collect", body: "Embed the widget, share a link, or call the API yourself." },
        { n: "2", title: "Money lands where you set it", body: "Every payment settles to your payout destination in Settings." },
        { n: "3", title: "You get the webhook", body: "order.settled fires with the receipt and transaction hash." }
      ],
      embedSnippet: (s.embedType || "popup") === "popup"
        ? '<script src="https://js.elementpay.net/v1.js"></' + 'script>\n<button id="pay">Pay now</button>\n<script>\n  document.getElementById("pay").onclick = () =>\n    ElementPay.open({\n      key: "pk_live_7c41a9d0",\n      amount: 5000,\n      currency: "' + s.currency + '",\n      reference: "order_1042"\n    });\n</' + 'script>'
        : (s.embedType === "redirect")
        ? '// On your server\nconst session = await elementpay.checkout.create({\n  amount: 5000,\n  currency: "' + s.currency + '",\n  success_url: "https://' + ((s.embedDomains || [])[0] || "yoursite.com") + '/thanks"\n});\n\n// Then send the buyer to\nres.redirect(session.url);'
        : '<script src="https://js.elementpay.net/v1.js"></' + 'script>\n<div id="ep-checkout"></div>\n<script>\n  ElementPay.mount("#ep-checkout", {\n    key: "pk_sandbox_7c41a9d0",\n    amount: 5000,\n    currency: "KES",\n    settle: { token: "' + s.settleAsset + '", chain: "' + s.settleChain + '" }\n  });\n</' + 'script>',
      embedCopyLabel: s.copiedKey === "embed" ? "Snippet copied" : "Copy snippet",
      copyEmbed: () => this.copyKey("embed"),
      checkoutSettings: [
        { label: "Settles to", value: "Base · USDC" },
        { label: "Success URL", value: "acme.co/thanks" },
        { label: "Mode", value: "sandbox" }
      ],
      isTransactions: s.view === "transactions",
      isKeys: s.view === "keys",
      isReference: s.view === "reference",
      copyContextLabel: s.copiedKey === "ctx" ? "Context copied" : "Copy context",
      copyContext: () => this.copyKey("ctx"),
      ...this.guideVals(s, live),
      ...this.otcVals(s),
      ...this.paybillVals(s),
      isOtc: s.view === "otc" && (!!s.liveApproved || this.xSandboxEnv()),
      goOtc: () => this.setState({ view: "otc" }),
      goWallets: () => this.setState({ view: "wallets" }),
      goPaybill: () => this.setState({ view: "paybill" }),
      goCheckout: () => this.setState({ view: "checkout" }),
      modalPoster: s.modal === "poster",
      ...(() => {
        const activePb = (s.pbAccounts || []).find(a => a.type === "reusable" && a.active) || null;
        const posterRecv = String(s.posterAcc || (activePb && activePb.acc) || "").trim();
        const posterReady = !!posterRecv && posterRecv !== "—";
        const slug = ((s.bizName || s.realBizName || "pay").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "pay");
        const path = posterReady ? ("pay.elementpay.net/" + slug + "/" + posterRecv.toLowerCase()) : "";
        return {
          posterReady,
          openPoster: () => {
            if (!posterReady) {
              this.xToast("Add a receiving account before printing a poster.");
              return;
            }
            this.setState({ modal: "poster", posterAcc: posterRecv });
          },
          printPoster: () => {
            if (!posterReady) {
              this.xToast("Add a receiving account before printing a poster.");
              return;
            }
            window.print();
          },
          posterLink: path,
          posterQr: posterReady ? qrDataUrl("https://" + path, { size: 240 }) : "",
          pbMainAcc: posterReady ? posterRecv : "—",
          posterAcc: posterReady ? posterRecv : "",
          posterPicks: (s.pbAccounts || []).filter(a => a.type === "reusable" && a.active).map(a => {
            const on = posterRecv === a.acc;
            return {
              label: a.acc + " · " + a.label,
              onClick: () => this.setState({ posterAcc: a.acc }),
              style: "padding: 7px 11px; border-radius: 999px; cursor: pointer; font-family: inherit; font-size: 12px; font-weight: 600; border: 1px solid " + (on ? "var(--indigo)" : "var(--border-strong)") + "; background: " + (on ? "var(--indigo-tint)" : "transparent") + "; color: " + (on ? "var(--indigo-text)" : "var(--ink)"),
            };
          }),
        };
      })(),
      isPaybill: s.view === "paybill" && (!!s.liveApproved || this.xSandboxEnv()),
      viewTitle: ({
        overview: "Overview", wallets: "Wallets", checkout: "Checkout", settings: "Settings",
        transactions: "Transactions", customers: "Customers", reports: "Reports", keys: "Keys & webhooks", reference: "API reference", otc: "OTC desk", paybill: "Paybill account numbers"
      })[s.view],
      labelCheckout: s.plain ? "Accept payments" : "Checkout",
      labelCustomers: s.plain ? "People who paid you" : "Customers",
      ...(() => {
        const a = ({
          overview: s.liveApproved ? ["New payment link", () => this.setState({ modal: "newlink", linkStep: 1 })] : null,
          wallets: ["Top up", () => this.setState({ modal: "topup" })],
          checkout: ["New payment link", () => this.setState({ modal: "newlink", linkStep: 1 })],
          transactions: ["Export CSV", () => {}],
          customers: ["Export list", () => {}],
          reports: ["Download statement", () => {}],
          keys: ["Create API key", () => this.setState({ modal: "newkey" })]
        })[s.view];
        const gated = !s.liveApproved && ["wallets", "checkout", "otc", "paybill"].indexOf(s.view) >= 0;
        return { hasHeaderAction: !!a && !gated, headerActionLabel: a ? a[0] : "", headerAction: a ? a[1] : () => {} };
      })(),
      labelPayWith: s.plain ? "How they pay" : "Pay with",
      labelPayoutCurrency: s.plain ? "Money they receive" : "Payout currency",
      labelNetwork: s.plain ? "Which chain to send on" : "Network",
      labelDestWallet: s.plain ? "Wallet address to send to" : "Destination wallet",
      labelLinkType: s.plain ? "How often it can be paid" : "Link type",
      labelClientRefShort: s.plain ? "Your name for this payment" : "client_ref",
      labelEnvironment: s.plain ? "Test money or real money" : "Environment",
      labelNetworkFee: s.plain ? "Cost to send" : "Network fee",
      labelErrors: s.plain ? "What can go wrong, and what to do" : "Errors you should handle",
      labelRequest: s.plain ? "What you send" : "Request",
      labelResponse: s.plain ? "What comes back" : "Response",
      labelKeys: s.plain ? "Keys & callbacks" : "API keys & webhooks",
      labelReference: s.plain ? "Copy-paste examples" : "API reference",
      labelTransactions: s.plain ? "Payments" : "Transactions",
      labelClientRef: s.plain ? "Your own name for this payment (stops double charges)" : "client_ref (idempotency)",
      labelScope: s.plain ? "What it may do" : "Scope",
      labelCap: s.plain ? "Spend limit" : "Cap",
      labelLastCall: s.plain ? "Last used" : "Last call",
      plainToggleLabel: s.plain ? "Plain English · on" : "Plain English · off",
      plainToggleStyle: "padding: 9px 12px; border-radius: 8px; cursor: pointer; font-size: 12.5px; font-weight: 600; border: 1px solid " +
        (s.plain ? "var(--indigo)" : "var(--border-strong)") + "; background: " + (s.plain ? "var(--indigo-tint)" : "var(--panel)") +
        "; color: " + (s.plain ? "var(--indigo-text)" : "var(--ink)"),
      togglePlain: () => this.setState({ plain: !s.plain }),
      viewSub: ({
        overview: live ? "Order flow and webhook health" : "Sandbox — test traffic, test money",
        wallets: "Balances, top-ups and payouts",
        checkout: "How you collect money",
        customers: "Everyone who has paid you, and how they arrived",
        settings: "Identity, money, methods, team and compliance",
        transactions: "On-ramp and off-ramp orders",
        reports: "Statements, fees and exports",
        keys: "Credentials and webhook endpoints",
        team: "Roles and access",
        reference: "Five core endpoints"
      })[s.view],

      stats: [],
      events: [
        { type: "order.settled", detail: "ord_a1b2c3d4e5 · 5,000 KES", time: "11:42:07", dotStyle: "width: 8px; height: 8px; border-radius: 999px; margin-top: 5px; background: oklch(0.7 0.17 152)" },
        { type: "webhook.delivered", detail: "200 from api.acme.co · 184 ms", time: "11:42:08", dotStyle: "width: 8px; height: 8px; border-radius: 999px; margin-top: 5px; background: var(--indigo-soft)" },
        { type: "order.processing", detail: "ord_9f8e7d6c5b · on-ramp", time: "11:38:55", dotStyle: "width: 8px; height: 8px; border-radius: 999px; margin-top: 5px; background: oklch(0.8 0.13 80)" },
        { type: "order.failed", detail: "ord_7c1d02ff31 · payout rejected", time: "11:20:31", dotStyle: "width: 8px; height: 8px; border-radius: 999px; margin-top: 5px; background: oklch(0.7 0.16 25)" },
        { type: "quote.requested", detail: "offramp · 900 KES → USDC", time: "11:19:02", dotStyle: "width: 8px; height: 8px; border-radius: 999px; margin-top: 5px; background: var(--faint)" }
      ],
      quickActions: [
        ["New payment link", () => this.setState({ view: "checkout", modal: "newlink", linkStep: 1 })],
        ["Top up", () => this.setState({ view: "wallets", modal: "topup" })],
        ["Create API key", () => this.setState({ modal: "newkey" })],
        ["Send test event", () => this.setState({ view: "keys" })]
      ].map(([label, onClick], i) => ({
        label, onClick,
        style: "padding: 8px 12px; border-radius: 8px; cursor: pointer; font-size: 12.5px; font-weight: 600; border: 1px solid " +
          (i === 0 ? INDIGO : "var(--border-strong)") + "; background: " + (i === 0 ? TINT : "var(--panel)") +
          "; color: " + (i === 0 ? "var(--indigo-text)" : "var(--ink)")
      })),
      rates: (() => {
        const hc = s.homeCountry || "KES", hm = MARKETS[hc] || MARKETS.KES;
        const f2 = v => v.toLocaleString("en-US", { maximumFractionDigits: v > 100 ? 2 : 4 });
        const others = Object.keys(MARKETS).filter(c => c !== hc).slice(0, 2);
        return [["USDC / " + hc, f2(hm.rate * 1.0073), "+0.4%", hm.iso], ["USDT / " + hc, f2(hm.rate * 1.0064), "+0.3%", hm.iso]]
          .concat(others.map((c, i) => ["USDC / " + c, f2(MARKETS[c].rate * 1.0073), i ? "+1.2%" : "-0.1%", MARKETS[c].iso]));
      })().map(([pair, value, move, iso]) => ({
        pair, value, move,
        flagStyle: FLAG(iso),
        moveColor: move.startsWith("-") ? "oklch(0.55 0.16 25)" : "oklch(0.5 0.14 152)"
      })),
      goTransactions: () => this.setState({ view: "transactions" }),
      activity: (s.realOrders != null ? s.realOrders : ORDERS).slice(0, 5).map(o => {
        const pal = STATUS_PALETTE[o.status] || NEUTRAL;
        return {
          id: o.id, ref: o.ref, flow: o.flow, fiat: o.fiat, status: o.status,
          onClick: () => this.setState({ view: "transactions" }),
          badgeStyle: "display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: " + pal.bg + "; color: " + pal.text,
          dotStyle: "width: 6px; height: 6px; border-radius: 999px; background: " + pal.text
        };
      }),
      health: [
        ["Orders API", "operational", "142 ms p95"],
        ["Mobile money rails", "operational", "38 s median"],
        ["Base settlement", "operational", "2 blocks"],
        ["Webhook queue", "degraded", "1 endpoint retrying"]
      ].map(([label, state, value]) => ({
        label, value,
        dotStyle: "width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; background: " +
          (state === "operational" ? "oklch(0.6 0.14 152)" : "oklch(0.75 0.14 80)")
      })),
      moneyToday: "—",
      moneyTodayNote: "Not measured yet",
      heroLabel: live ? "Settled to you today" : "API calls today · sandbox",
      chartCaption: live ? "Daily settled volume · 14 days" : "Sandbox API calls per day · 14 days",
      recentOrdersTitle: live ? "Recent orders" : "Recent test orders",
      ...(() => {
        const SL = [
          ["Traders", "Hold dollars. Pay suppliers anywhere.", "Keep USDC for imports and shillings for home, in one place."],
          ["Freelancers", "Send a link. Get paid your way.", "Clients abroad pay by card or USDC. You cash out to M-Pesa."],
          ["Online sellers", "Sell in the chat. Get paid in the chat.", "WhatsApp and Instagram customers pay without leaving the conversation."],
          ["Platforms", "Pay riders, sellers and staff.", "Send payouts straight to their phones, in their currency."],
          ["Finance teams", "Every shilling, accounted for.", "Payments, refunds and fees in one list your accountant will like."]
        ];
        const n = s.slide || 0, go = i => this.setState({ slide: (i + SL.length) % SL.length });
        const out = {
          slideTitle: SL[n][1], slideLine: SL[n][2], slideTab: SL[n][0], slideSticker: ["✓ Supplier paid", "✓ Client paid", "✓ Paid in chat", "✓ Payouts sent", "✓ Reconciled"][n], slideCount: "0" + (n + 1) + " / 0" + SL.length,
          prevSlide: () => go(n - 1), nextSlide: () => go(n + 1),
          pauseSlides: () => { this._slidePause = true; }, resumeSlides: () => { this._slidePause = false; },
          slideTabs: SL.map((x, i) => ({ label: x[0], onClick: () => go(i),
            style: "padding: 8px 14px; border-radius: 999px; cursor: pointer; font-family: inherit; font-size: 13px; font-weight: 600; border: 1px solid " +
              (i === n ? "var(--indigo)" : "var(--hero-line)") + "; background: " + (i === n ? "var(--indigo)" : "transparent") + "; color: " + (i === n ? "var(--on-indigo)" : "var(--hero-muted)") })),
          slideDots: SL.map((x, i) => ({ onClick: () => go(i),
            style: "height: 6px; border: 0; padding: 0; cursor: pointer; border-radius: 999px; transition: width .3s; width: " + (i === n ? "22px" : "6px") + "; background: " + (i === n ? "var(--indigo)" : "var(--hero-line)") }))
        };
        SL.forEach((x, i) => { out["slide" + i] = i === n; });
        return out;
      })(),
      nextPayoutTitle: live ? "Your next payout" : "Simulated payout",
      /* The design drew this sparkline from a hardcoded series. There is no
         real per-day volume feed yet, so it renders as no bars rather than a
         fabricated trend. Guarded against an empty series: Math.max(...[]) is
         -Infinity and vals.length - 1 is -1, both of which poison the geometry. */
      ...(() => {
        const vals = [];
        const top = vals.length ? Math.max(...vals) : 0;
        return {
          chartBars: vals.map((v, i) => ({
            title: (live ? "KES " + (v * 1000).toLocaleString() : v * 4 + " calls"),
            style: "flex: 1 1 0; min-width: 0; border-radius: 4px 4px 0 0; height: " +
              (top ? ((v / top) * 100).toFixed(1) : "0") + "%; background: " +
              (i === vals.length - 1 ? "var(--indigo)" : "var(--indigo-soft)")
          })),
          chartTicks: []
        };
      })(),
      /* Counted from the real order feed. There is no aggregates endpoint, so
         anything not derivable from it (volume, medians, week-on-week deltas)
         shows "—" instead of the design's invented figures. */
      kpis: ((() => {
        const ro = s.realOrders;
        if (ro == null) {
          return [
            { label: live ? "Volume" : "Test orders", value: "—", delta: "No data yet", up: null },
            { label: "Settled rate", value: "—", delta: "No orders yet", up: null },
            { label: "Orders", value: "—", delta: "No orders yet", up: null },
            { label: "Median settlement", value: "—", delta: "Not measured yet", up: null }
          ];
        }
        const n = ro.length;
        const done = ro.filter(o => ["settled", "complete", "completed", "settled_unverified"].indexOf(String(o.status)) >= 0).length;
        const failed = ro.filter(o => ["failed", "cancelled", "canceled", "expired"].indexOf(String(o.status)) >= 0).length;
        return [
          { label: live ? "Orders" : "Test orders", value: String(n), delta: n ? "All time" : "No orders yet", up: null },
          { label: "Settled", value: String(done), delta: n ? Math.round((done / n) * 100) + "% of " + n : "No orders yet", up: null },
          { label: "Failed", value: String(failed), delta: failed ? "Check Transactions" : "None", up: failed ? false : null },
          { label: "Median settlement", value: "—", delta: "Not measured yet", up: null }
        ];
      })()).map(k => ({
        label: k.label, value: k.value, delta: k.delta,
        deltaStyle: "font-size: 12px; font-weight: 600; color: " +
          (k.up === null ? "var(--muted)" : k.up ? "oklch(0.55 0.14 152)" : "oklch(0.55 0.18 25)")
      })),
      /* No time-bucketed aggregates and no per-key quota exist server-side, so
         these comparisons have nothing real behind them yet. */
      moneyCompare: [
        { label: live ? "Yesterday" : "Error rate", value: "—", delta: "Not measured yet", up: null },
        { label: live ? "7-day average" : "Webhook success", value: "—", delta: "Not measured yet", up: null },
        { label: live ? "Month to date" : "Rate limit", value: "—", delta: "Not measured yet", up: null }
      ].map(m => ({
        label: m.label, value: m.value, delta: m.delta,
        deltaStyle: "font-size: 12px; font-weight: 600; color: " +
          (m.up === null ? "var(--muted)" : m.up ? "oklch(0.55 0.14 152)" : "oklch(0.55 0.18 25)")
      })),
      nextPayoutAmount: "—",
      nextPayoutWhen: s.payoutChannel === "mpesa" ? "Batches at 18:00 EAT, about 4 hours" : "Settles per order, usually under a minute",
      tokenRows: [
        ["USDC", "—", 0, "Base · Stellar · Solana · Polygon"],
        ["USDT", "15,898", 33, "Base · Solana · Polygon · BSC"]
      ].map(([token, value, pct, chains]) => ({
        token, value, chains,
        fillStyle: "display: block; height: 100%; width: " + pct + "%; border-radius: 999px; background: " + (pct === 100 ? INDIGO : "var(--indigo-soft)")
      })),
      showQuickstart: this.props.showQuickstart !== false,
      quickstartSub: [
        "Storefront path — four steps to your first settlement",
        "Platform path — four steps to your first settlement",
        "Explorer path — four steps to your first settlement"
      ][s.builder] || "Four steps to your first settlement",
      checklistProgress: "3 of 4 done",
      checklist: [
        ["API key issued", "Created 4 days ago.", true],
        ([
          ["First checkout link paid", "A hosted link returned a paid webhook.", true],
          ["First payout sent", "POST /orders returned 201 and the payout settled.", true],
          ["First order created", "POST /orders returned 201 with order_id.", true]
        ][s.builder] || ["First order created", "POST /orders returned 201 with order_id.", true]),
        ["Webhook verified", "Signature check passed on 3 deliveries.", true],
        ["First payment settled", "Money reached your wallet.", false]
      ].map(([title, body, done]) => ({
        title, body,
        mark: done ? "✓" : "4",
        cardStyle: "display: flex; flex-direction: column; gap: 6px; padding: 14px; border-radius: 12px; border: 1px solid " +
          (done ? "var(--line)" : INDIGO) + "; background: " + (done ? "var(--surface-soft)" : TINT),
        badgeStyle: "width: 19px; height: 19px; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: " +
          (done ? "oklch(0.7 0.14 152)" : INDIGO) + "; color: " + (done ? "#fff" : "var(--on-indigo)")
      })),

      amount: s.amount,
      setAmount: e => this.setState({ amount: e.target.value, copied: false }),
      currency: s.currency,
      setCurrency: e => this.applyMarket(e.target.value),
      mktFlag: "" + EP_FLAG_URL((MARKETS[s.currency] || MARKETS.KES).iso) + "",
      marketMenuOpen: s.marketMenuOpen,
      toggleMarketMenu: () => this.setState({ marketMenuOpen: !s.marketMenuOpen }),
      marketOptions: Object.keys(MARKETS).map(code => {
        const m = MARKETS[code], on = s.currency === code;
        return {
          code, country: m.country, wallet: m.wallet,
          flag: "" + EP_FLAG_URL(m.iso) + "",
          tag: on ? "✓" : (s.geoFound === code ? "You" : ""),
          onClick: () => { this.applyMarket(code); if (s.geoFound !== code) this.setState({ geoAuto: false }); },
          style: "display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 9px; border: 0; border-radius: 8px; cursor: pointer; text-align: left; font-family: inherit; background: " + (on ? "var(--indigo-tint)" : "transparent")
        };
      }),
      geoNote: !s.geoAuto ? "Auto-detect off · picked by hand"
        : s.geoFound === null ? "Detecting your location…"
        : s.geoFound === "none" ? "Location not in a supported market · pick a country"
        : "Auto-detected " + MARKETS[s.geoFound].country + " from your location",
      toggleGeoAuto: () => { const on = !s.geoAuto; this.setState({ geoAuto: on }); if (on) this.detectMarket(); },
      geoSwitchStyle: "margin-left: auto; flex-shrink: 0; width: 34px; height: 20px; padding: 2px; border-radius: 999px; border: 0; cursor: pointer; display: flex; align-items: center; justify-content: " +
        (s.geoAuto ? "flex-end" : "flex-start") + "; background: " + (s.geoAuto ? "var(--indigo)" : "var(--border-strong)"),
      geoKnobStyle: "width: 16px; height: 16px; border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgba(10,9,23,0.3)",
      accounts: openIdx.map(i => ACCOUNTS[i]).map((a, n) => {
        const i = openIdx[n];
        return {
        chain: a.chain, asset: a.asset, balance: a.balance, fiat: a.fiat, logoStyle: LOGO(a.chain, 22),
        shortAddress: a.address.slice(0, 10) + "…" + a.address.slice(-4),
        fee: a.fee, eta: a.eta, address: a.address,
        expanded: s.account === i,
        onClick: () => this.setState({ account: s.account === i ? -1 : i }),
        rowStyle: [
          "display: flex; align-items: center; gap: 12px; width: 100%; padding: 13px 2px; cursor: pointer; text-align: left; font-family: inherit",
          "border: 0; border-bottom: 1px solid var(--line); color: var(--ink); min-width: 0",
          "background: " + (s.account === i ? TINT : "transparent")
        ].join("; "),
        dotStyle: "width: 8px; height: 8px; border-radius: 2px; flex-shrink: 0; background: " + (s.account === i ? INDIGO : "var(--indigo-soft)"),
        tagStyle: "margin-left: auto; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--surface); color: var(--muted)"
        };
      }),
      account: {
        title: ACC.chain + " · " + ACC.asset,
        chain: ACC.chain,
        asset: ACC.asset,
        address: ACC.address,
        fee: ACC.fee,
        eta: ACC.eta
      },
      sendAmount: s.sendAmount,
      setSendAmount: e => this.setState({ sendAmount: e.target.value }),
      sendTo: s.sendTo,
      setSendTo: e => this.setState({ sendTo: e.target.value }),
      topUpReceive: ((Number(String(s.sendAmount).replace(/[^0-9.]/g, "")) || 0) / ((MARKETS[s.homeCountry] || MARKETS.KES).rate * 1.0073)).toFixed(2) + " " + ACC.asset,
      topUpRate: ((MARKETS[s.homeCountry] || MARKETS.KES).rate * 1.0073).toFixed(2) + " " + (s.homeCountry || "KES") + " / " + ACC.asset,
      token: s.token,
      linkType: s.linkType,
      setLinkType: e => this.setState({ linkType: e.target.value }),
      useFiatSettle: () => this.setState({ settleMode: "fiat" }),
      useStableSettle: () => this.setState({ settleMode: "stable" }),
      fiatTabStyle: this.tabBtn(s.settleMode === "fiat"),
      stableTabStyle: this.tabBtn(s.settleMode === "stable"),
      settleNote: s.settleMode === "fiat"
        ? "Paid out to your mobile money or bank account"
        : "We provision the wallet — no custody work on your side",
      settleOptions: (s.settleMode === "fiat"
        ? [["KES", "Mobile money · bank"], ["TZS", "Mobile money"], ["UGX", "Mobile money"], ["NGN", "Bank transfer"]]
        : [["USDC", "Base · Stellar · Solana"], ["USDT", "Polygon · BSC"]]
      ).map(([code, detail]) => {
        const on = s.settleMode === "fiat" ? s.settleFiat === code : s.token === code;
        return {
          code, detail,
          onClick: () => this.setState(s.settleMode === "fiat" ? { settleFiat: code } : { token: code }),
          style: [
            "display: flex; flex-direction: column; gap: 1px; padding: 9px 12px; cursor: pointer; text-align: left",
            "border-radius: 8px; font-size: 12.5px; color: var(--ink)",
            "border: 1px solid " + (on ? INDIGO : "var(--border-strong)"),
            "background: " + (on ? TINT : "var(--panel)")
          ].join("; ")
        };
      }),
      walletShare: (() => {
        const tone = { Base: "#4a5560", Stellar: "#4b5563", Solana: "#7c5cd6", Polygon: "#8247e5", BSC: "#c9a227" };
        const vals = openIdx.map(i => parseFloat(String(ACCOUNTS[i].balance).replace(/[^0-9.]/g, "")) || 0);
        const total = vals.reduce((x, y) => x + y, 0) || 1;
        return openIdx.map(i => ACCOUNTS[i]).map((a, n) => {
          const pct = (vals[n] / total) * 100;
          const c = tone[a.chain] || "var(--indigo)";
          return {
            chain: a.chain, pct: Math.round(pct) + "%", title: a.chain + " " + Math.round(pct) + "%",
            style: "display: block; width: " + pct + "%; background: " + c,
            dotStyle: "width: 8px; height: 8px; border-radius: 2px; background: " + c
          };
        });
      })(),
      chainTabs: (() => {
        const all = { name: "All wallets", balance: heldKes, i: -1 };
        return [all].concat(openIdx.map(i => ({ name: ACCOUNTS[i].chain, balance: ACCOUNTS[i].balance + " " + ACCOUNTS[i].asset, i })))
          .map(t => {
            const on = s.account === t.i;
            return {
              name: t.name, balance: t.balance,
              logoStyle: t.i < 0
                ? "width: 18px; height: 18px; flex-shrink: 0; border-radius: 999px; background: var(--indigo)"
                : LOGO(accAt(t.i).chain, 18),
              onClick: () => this.setState({ account: t.i }),
              style: "display: inline-flex; align-items: center; gap: 9px; padding: 9px 13px; border-radius: 12px; cursor: pointer; font-family: inherit; min-width: 0; background: " +
                (on ? TINT : "var(--panel)") + "; border: 1px solid " + (on ? INDIGO : "var(--border-strong)"),
              nameStyle: "font-size: 12.5px; font-weight: 600; white-space: nowrap; color: " + (on ? "var(--indigo-text)" : "var(--ink)")
            };
          });
      })(),
      walletHeroLabel: s.account < 0 ? "Total held" : accAt(s.account).chain + " · " + accAt(s.account).asset,
      walletHeroValue: s.account < 0 ? heldKes : accAt(s.account).balance + " " + accAt(s.account).asset,
      walletHeroNote: s.account < 0
        ? heldNote + " across " + openIdx.length + " open wallet" + (openIdx.length === 1 ? "" : "s")
        : "≈ " + accAt(s.account).fiat + " at today's rate",
      closedChainsNote: ACCOUNTS.length - openIdx.length > 0
        ? (ACCOUNTS.length - openIdx.length) + " more chain" + (ACCOUNTS.length - openIdx.length === 1 ? "" : "s") + " available: " + ACCOUNTS.filter(a => openIdx.indexOf(ACCOUNTS.indexOf(a)) < 0).map(a => a.chain).join(", ") + "."
        : "All five settlement chains are open on this account.",
      walletSideTitle: s.account < 0 ? "Where money goes" : "Wallet details",
      walletFacts: (() => {
        const mono = "font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12.5px; overflow-wrap: anywhere";
        const plain = "font-size: 13px; overflow-wrap: anywhere";
        if (s.account < 0) return [
          { label: "Payout destination", value: this.payoutLine(s), valueStyle: plain },
          { label: "Reference", value: this.payoutDetailLine(s), valueStyle: mono },
          { label: "Next payout", value: "—", valueStyle: plain },
          { label: "Settled this month", value: "—", valueStyle: plain }
        ];
        const a = accAt(s.account);
        return [
          { label: "Deposit address", value: a.address, valueStyle: mono },
          { label: "Network fee", value: a.fee, valueStyle: mono },
          { label: "Arrives in", value: a.eta, valueStyle: mono },
          { label: "Payout destination", value: this.payoutLine(s), valueStyle: plain }
        ];
      })(),
      movementsTitle: s.account < 0 ? "Recent movements" : "Recent movements · " + accAt(s.account).chain,
      movements: (s.lastTopUp ? [["in", "Top-up · " + (s.lastTopUp.source === "mpesa" ? "M-Pesa" : s.lastTopUp.source === "bank" ? "Bank transfer" : "On-chain"), s.lastTopUp.ref + " · " + s.lastTopUp.chain, "+" + s.lastTopUp.amount.toFixed(2) + " " + s.lastTopUp.asset]] : []).concat([
        ["in", "Settlement received", "ord_a1b2c3d4e5 · Base", "+38.42 USDC"],
        ["out", "Payout to M-Pesa", "SJ42XQ8LP1 · +2547••••4192", "−KES 4,985"],
        ["in", "Settlement received", "ord_b20c4a7e18 · Solana", "+18.44 USDC"],
        ["in", "Top up", "Bank transfer · Stellar", "+2,000.00 USDC"],
        ["out", "Transfer to Polygon", "Internal · 0x1c9a…44f0", "−1,200.00 USDT"]
      ]).map(([dir, label, note, amount]) => ({
        label, note, amount,
        icon: dir === "in" ? "↓" : "↑",
        iconStyle: "width: 26px; height: 26px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: " +
          (dir === "in" ? "oklch(0.93 0.05 152)" : "var(--surface)") + "; color: " +
          (dir === "in" ? "oklch(0.42 0.12 152)" : "var(--muted)"),
        amountStyle: "margin-left: auto; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 13px; font-weight: 500; white-space: nowrap; color: " +
          (dir === "in" ? "oklch(0.45 0.13 152)" : "var(--ink)")
      })),
      accountFacts: [
        { label: "Balance", value: ACC.balance + " · " + ACC.fiat },
        { label: "Network fee", value: ACC.fee },
        { label: "Arrives in", value: ACC.eta },
        { label: "Payouts go to", value: s.payoutChannel === "mpesa"
            ? s.payoutMethod + " " + (s.payoutPhone || s.mpesaNumber)
            : s.settleAsset + " on " + s.settleChain }
      ],
      destinationLabel: s.settleMode === "fiat" ? "Payout account" : "Settlement wallet",
      destinationValue: s.settleMode === "fiat"
        ? (s.settleFiat === "KES" ? "M-Pesa · +2547••••4192 · Your business"
          : s.settleFiat === "NGN" ? "Not set"
          : "Mobile money · +255••••7730 · Your business")
        : "0x8f21c4b0" + (s.token === "USDC" ? "a7" : "e3") + "…0913 · auto-provisioned, yours to withdraw",
      destinationAction: s.settleMode === "fiat" ? "Change account" : "View wallet",
      useReusable: () => this.setState({ linkType: "Reusable" }),
      useOneOff: () => this.setState({ linkType: "One-off" }),
      reusableStyle: "padding: 7px 13px; border-radius: 8px; border: 0; cursor: pointer; font-size: 12px; font-weight: 600; background: " +
        (s.linkType === "Reusable" ? "var(--indigo)" : "transparent") + "; color: " + (s.linkType === "Reusable" ? "var(--on-indigo)" : "var(--muted)"),
      oneOffStyle: "padding: 7px 13px; border-radius: 8px; border: 0; cursor: pointer; font-size: 12px; font-weight: 600; background: " +
        (s.linkType === "One-off" ? "var(--indigo)" : "transparent") + "; color: " + (s.linkType === "One-off" ? "var(--on-indigo)" : "var(--muted)"),
      linkMethodToggles: [
        { id: "momo", label: "Mobile money", note: (MARKETS[s.currency] || MARKETS.KES).wallets, mark: (MARKETS[s.currency] || MARKETS.KES).mark, bg: ({ "M-PESA": "#00a651", MTN: "#ffcb05", OPAY: "#1dcf9f", AIRTEL: "#e40000", MOMO: "#ffcb05" })[(MARKETS[s.currency] || MARKETS.KES).mark] || "#00a651" },
        { id: "card", label: "Cards", note: "Visa and Mastercard", mark: "VISA", bg: "#1a1f71" },
        { id: "stable", label: "Stablecoin", note: "USDC or USDT", mark: "USDC", bg: "#2775ca" }
      ].map(m => {
        const on = s.linkMethods.includes(m.id);
        return {
          label: m.label, note: m.note, mark: m.mark,
          markStyle: "flex-shrink: 0; padding: 4px 7px; border-radius: 5px; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; background: " + m.bg + "; color: " + (["#ffcb05", "#ff7900", "#1dc8f2", "#1dcf9f"].includes(m.bg) ? "#1a1a1a" : "#fff"),
          onClick: () => this.setState({
            linkMethods: on ? s.linkMethods.filter(x => x !== m.id) : s.linkMethods.concat(m.id)
          }),
          style: "flex: 1 1 190px; display: flex; align-items: center; gap: 9px; text-align: left; cursor: pointer; font-family: inherit; min-width: 0; padding: 12px 13px; border-radius: 12px; background: " +
            (on ? "var(--indigo-tint)" : "var(--panel)") + "; border: 1px solid " + (on ? "var(--indigo)" : "var(--border-strong)"),
          boxStyle: "width: 17px; height: 17px; flex-shrink: 0; border-radius: 5px; display: grid; place-items: center; font-size: 12px; font-weight: 600; " +
            (on ? "background: var(--indigo); color: var(--on-indigo); border: 0" : "background: transparent; color: transparent; border: 1px solid var(--border-strong)"),
          labelStyle: "font-size: 13px; font-weight: 600; color: " + (on ? "var(--indigo-text)" : "var(--ink)")
        };
      }),
      linkMethodRows: [
        { id: "momo", label: "Mobile money", mark: (MARKETS[s.currency] || MARKETS.KES).mark, bg: ({ "M-PESA": "#00a651", MTN: "#ffcb05", OPAY: "#1dcf9f", AIRTEL: "#e40000", MOMO: "#ffcb05" })[(MARKETS[s.currency] || MARKETS.KES).mark] || "#00a651" },
        { id: "card", label: "Card", mark: "VISA", bg: "#1a1f71" },
        { id: "stable", label: "Stablecoin", mark: "USDC", bg: "#2775ca" }
      ].filter(m => s.linkMethods.includes(m.id)).map((m, i) => ({
        label: m.label, mark: m.mark,
        markStyle: "flex-shrink: 0; padding: 3px 6px; border-radius: 4px; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; background: " + m.bg + "; color: " + (["#ffcb05", "#ff7900", "#1dc8f2", "#1dcf9f"].includes(m.bg) ? "#1a1a1a" : "#fff"),
        style: "display: flex; align-items: center; gap: 10px; padding: 11px 12px; border-radius: 8px; border: 1px solid " +
          (i === 0 ? "var(--indigo)" : "var(--border-strong)") + "; background: " + (i === 0 ? "var(--indigo-tint)" : "transparent"),
        radioStyle: "width: 15px; height: 15px; flex-shrink: 0; border-radius: 999px; " +
          (i === 0 ? "background: var(--indigo); box-shadow: inset 0 0 0 3px var(--panel)" : "border: 1px solid var(--border-strong)"),
        labelStyle: "font-size: 12.5px; font-weight: " + (i === 0 ? "600" : "500") + "; color: " + (i === 0 ? "var(--ink)" : "var(--muted)")
      })),
      ...this.pmVals(s),
      ...this.waVals(s, fmtFiat),
      ...(() => {
        const st = s.linkStep || 1;
        const fixed = s.linkPriceType !== "open";
        const amt = Number(String(s.amount || "").replace(/[^0-9.]/g, "")) || 0;
        const ok1 = !!(s.clientRef || "").trim() && (!fixed || amt > 0);
        const ok2 = this.pmVals(s).pmOnTotal > 0;
        const can = st === 1 ? ok1 : st === 2 ? ok2 : true;
        const waLabel = s.waSent ? "Send again" : "Send on WhatsApp";
        return {
          linkStepDetails: st <= 3,
          linkStepShare: st === 4,
          linkS1: st === 1, linkS2: st === 2, linkS3: st === 3,
          linkShowSummary: st < 3 || !s.waOn || (s.pvTab || "checkout") === "checkout",
          linkShowWa: st === 3 && !!s.waOn && (s.pvTab || "checkout") === "chat",
          linkPvTabsOn: st === 3 && !!s.waOn,
          linkPvTabs: [["checkout", "Checkout page"], ["chat", "WhatsApp chat"]].map(([id, label]) => ({
            label, onClick: () => this.setState({ pvTab: id }),
            style: "padding: 6px 11px; border-radius: 7px; border: 0; cursor: pointer; font-family: inherit; font-size: 12px; font-weight: 600; white-space: nowrap; " + ((s.pvTab || "checkout") === id ? "background: var(--panel-solid); color: var(--ink); box-shadow: 0 1px 3px rgba(20,24,28,0.12)" : "background: transparent; color: var(--muted)")
          })),
          goLinkShare: () => this.setState({ linkStep: 4 }),
          goLinkDetails: () => this.setState({ linkStep: 3 }),
          linkSteps: ["Details", "Payment", "Send"].map((label, i) => {
            const n = i + 1, done = st > n || st === 4, on = st === n;
            return {
              label, mark: done ? "✓" : String(n), notLast: n < 3,
              dotStyle: "width: 20px; height: 20px; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; " + (done || on ? "background: var(--indigo); color: var(--on-indigo)" : "background: var(--surface); color: var(--muted)"),
              labelStyle: "font-size: 12px; font-weight: " + (on ? "600" : "600") + "; color: " + (on ? "var(--ink)" : "var(--muted)")
            };
          }),
          linkFixed: fixed,
          linkPriceTypes: [["fixed", "Fixed amount"], ["open", "Customer enters it"]].map(([id, label]) => ({
            label,
            onClick: () => this.setState({ linkPriceType: id }),
            style: "padding: 9px 10px; border-radius: 8px; border: 0; cursor: pointer; font-family: inherit; font-size: 12.5px; font-weight: 600; " + ((id === "open") === !fixed ? "background: var(--panel-solid); color: var(--ink); box-shadow: 0 1px 3px rgba(20,24,28,0.12)" : "background: transparent; color: var(--muted)")
          })),
          linkSendWays: [[false, "Copy link", "Paste it in email, SMS, Instagram or your site."], [true, "WhatsApp", "We message the customer. They pay in the chat."]].map(([wa, label, note]) => ({
            label, note,
            onClick: () => this.setState({ waOn: wa }),
            style: "display: flex; flex-direction: column; gap: 3px; padding: 12px 13px; border-radius: 10px; cursor: pointer; text-align: left; font-family: inherit; background: " + (!!s.waOn === wa ? "var(--indigo-tint)" : "var(--panel-solid)") + "; border: " + (!!s.waOn === wa ? "1.5px solid var(--indigo)" : "1px solid var(--border-strong)")
          })),
          linkSumName: (s.clientRef || "").trim() || "Untitled link",
          linkPvSlug: ((s.clientRef || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "new-link").slice(0, 28),
          linkPvPay: fixed ? "Pay " + s.currency + " " + (amt ? amt.toLocaleString() : "0") : "Continue",
          linkPvType: s.linkType === "One-off" ? "Closes after one payment" : "Can be paid many times",
          linkPvWallet: s.currency,
          linkSumPrice: fixed ? (s.currency + " " + (amt ? amt.toLocaleString() : "0")) : "Customer enters amount",
          linkSumRows: [
            { label: "Pays with", value: s.linkMethods.length ? s.linkMethods.length + " method" + (s.linkMethods.length > 1 ? "s" : "") : "None yet" },
            { label: "Can be paid", value: s.linkType === "One-off" ? "Once" : "Many times" },
            { label: "Money goes to", value: "Your " + s.currency + " wallet" }
          ],
          linkBackLabel: st === 1 ? "Cancel" : "Back",
          linkBack: st === 1 ? () => this.setState({ modal: null }) : () => this.setState({ linkStep: st - 1 }),
          linkNextLabel: st < 3 ? "Continue" : (s.waOn ? waLabel : "Create link"),
          linkNext: !can ? () => {} : st < 3 ? () => this.setState({ linkStep: st + 1 }) : (s.waOn
            ? () => this.setState({ waSent: true, waStage: "chat", waDelivery: /^\+?\d{9,15}$/.test(String(s.waPhone || "").replace(/\s/g, "")) ? s.waDelivery : "undelivered" })
            : () => this.setState({ linkStep: 4 })),
          linkNextStyle: "flex: 1 1 190px; padding: 13px; border-radius: 12px; border: 0; background: var(--indigo); color: var(--on-indigo); font-family: inherit; font-size: 13.5px; font-weight: 600; cursor: " + (can ? "pointer" : "not-allowed") + "; opacity: " + (can ? "1" : "0.45")
        };
      })(),
      linkStepDots: [1, 2].map(n => ({
        style: "width: 22px; height: 4px; border-radius: 999px; background: " + (s.linkStep >= n ? "var(--indigo)" : "var(--line)")
      })),
      linkQrCells: (() => {
        const N = 21, out = [];
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const fx = x > N - 8 ? x - (N - 7) : x, fy = y > N - 8 ? y - (N - 7) : y;
          const finder = (x < 7 && y < 7) || (x > N - 8 && y < 7) || (x < 7 && y > N - 8);
          let on;
          if (finder) { const r = Math.max(Math.abs(fx - 3), Math.abs(fy - 3)); on = r === 3 || r <= 1; }
          else on = ((x * 11 + y * 5 + ((x * y) % 7)) % 3 === 0);
          out.push({ style: "border-radius: 1px; background: " + (on ? "#12102a" : "transparent") });
        }
        return out;
      })(),
      clientRef: s.clientRef,
      setClientRef: e => this.setState({ clientRef: e.target.value, copied: false }),
      checkoutUrl: "https://pay.elementpay.net/c/" + (live ? "live" : "test") + "_" +
        (s.clientRef || "ref").replace(/[^a-z0-9]/gi, "").slice(0, 10).toLowerCase() + "?amount=" + amountNum + "&currency=" + s.currency,
      copyLabel: s.copied ? "Copied" : "Copy link",
      copyUrl: () => {
        this.setState({ copied: true });
        setTimeout(() => this.setState({ copied: false }), 1800);
      },
      checkoutSnippet: 'curl https://' + (live ? "api" : "sandbox") + '.elementpay.net/api/v1/orders \\\n  -H "x-api-key: $ELEMENTPAY_API_KEY" \\\n  -d \'{\n    "order_type": 1,\n    "token": "' + s.token + '",\n    "client_ref": "' + s.clientRef + '",\n    "hosted_checkout": true,\n    "callback_url": "https://api.acme.co/hooks/elementpay",\n    "fiat_payload": { "amount": ' + amountNum + ', "currency": "' + s.currency + '" }\n  }\'',
      payAmountNumber: amountNum.toLocaleString(),
      previewAmount: fmtFiat,
      paySelect: s.pay === "select",
      payWait: s.pay === "wait",
      payPaid: s.pay === "paid",
      payInvoiceLabel: "Invoice " + (s.clientRef || "").replace(/[^0-9]/g, "").slice(-4),
      ...(() => {
        const inv = MARKETS[s.currency] || MARKETS.KES;
        const pc = s.payerCountry && MARKETS[s.payerCountry] ? s.payerCountry : s.currency;
        const pm = MARKETS[pc] || inv;
        const cross = pc !== s.currency;
        const fx = pm.rate / inv.rate * (cross ? 1.01 : 1);
        const pAmt = amountNum * fx;
        const pd = pAmt >= 1000 ? 0 : 2;
        const pStr = pAmt.toLocaleString("en-US", { minimumFractionDigits: pd, maximumFractionDigits: pd });
        this._payer = { pc, pm, cross, label: pc + " " + pStr };
        return {
          payerChips: Object.keys(MARKETS).map(c => ({
            code: c, country: MARKETS[c].country,
            flagStyle: "width: 20px; height: 14px; flex-shrink: 0; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat url(" + EP_FLAG_URL(MARKETS[c].iso) + ")",
            onClick: () => this.setState({ payerCountry: c, pay: "select", payerMenuOpen: false }),
            style: "display: flex; align-items: center; gap: 9px; width: 100%; padding: 8px 9px; border: 0; border-radius: 8px; cursor: pointer; font-family: inherit; text-align: left; color: var(--ink); background: " + (c === pc ? "var(--indigo-tint)" : "transparent")
          })),
          payerMenuOpen: !!s.payerMenuOpen,
          togglePayerMenu: () => this.setState({ payerMenuOpen: !s.payerMenuOpen }),
          payerCountryName: pm.country,
          payerFlagStyle: "width: 18px; height: 12px; flex-shrink: 0; border-radius: 2px; box-shadow: 0 0 0 1px rgba(20,24,28,0.1); background: center/cover no-repeat url(" + EP_FLAG_URL(pm.iso) + ")",
          payShowCur: pc, payShowAmount: pStr,
          payCross: cross,
          payCrossNote: "≈ " + s.currency + " " + amountNum.toLocaleString() + " to " + (s.bizName || "the business").split(" ")[0]
        };
      })(),
      payOptions: [
        { id: "mpesa", label: (this._payer ? this._payer.pm : (MARKETS[s.currency] || MARKETS.KES)).wallet, note: "Approve on your handset", tag: "Instant", mark: (this._payer ? this._payer.pm : (MARKETS[s.currency] || MARKETS.KES)).mark, bg: ({ "M-PESA": "#00a651", MTN: "#ffcb05", OPAY: "#1dcf9f", AIRTEL: "#e40000", MOMO: "#ffcb05" })[(this._payer ? this._payer.pm : MARKETS.KES).mark] || "#00a651" },
        { id: "card", label: "Card", note: "Visa · Mastercard", tag: "3-D Secure", mark: "VISA", bg: "#1a1f71" },
        { id: "crypto", label: "Stablecoin", note: "USDC or USDT, any chain", tag: "On-chain", mark: "USDC", bg: "#2775ca" }
      ].map(o => {
        const on = s.payMethod === o.id;
        const mc = ({ "M-PESA": "#00A651", MTN: "#a87900", OPAY: "#0d9b78", AIRTEL: "#e40000", MOMO: "#a87900", VISA: "#1A1F71", USDC: "#2775ca" })[o.mark] || "#4339ca";
        return {
          label: o.label, note: o.note, tag: o.tag, mark: o.mark,
          onClick: () => this.setState({ payMethod: o.id }),
          rowStyle: "width: 100%; text-align: left; font-family: inherit; color: #1f2226; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 10px 11px; border-radius: 10px; border: " + (on ? "1.5px solid #4339ca" : "1px solid #e3e5e8") + "; background: " + (on ? "#f0effc" : "#fff"),
          markStyle: "height: 20px; padding: 0 6px; border-radius: 5px; background: #fff; box-shadow: 0 0 0 1px #e3e5e8; display: inline-grid; place-items: center; white-space: nowrap; font-family: Arial, Helvetica, sans-serif; font-weight: 600; font-size: 12px; letter-spacing: 0.02em; color: " + mc + (o.mark === "VISA" ? "; font-style: italic; font-size: 12px" : ""),
          checkStyle: "width: 14px; height: 14px; flex-shrink: 0; margin-left: auto; border-radius: 999px; box-sizing: border-box; border: " + (on ? "4.5px solid #4339ca" : "1.5px solid #c8ccd1"),
          check: ""
        };
      }),
      payCta: (s.payMethod === "card" ? "Pay by card" : s.payMethod === "crypto" ? "Pay with USDC" : "Pay with " + (this._payer ? this._payer.pm : (MARKETS[s.currency] || MARKETS.KES)).wallet) + " · " + (this._payer ? this._payer.label : fmtFiat),
      payNow: () => {
        this.setState({ pay: "wait" });
        clearTimeout(this._payT);
        this._payT = setTimeout(() => this.setState(st => st.pay === "wait" ? { pay: "paid" } : {}), 2400);
      },
      payReset: () => this.setState({ pay: "select" }),
      payWaitTitle: s.payMethod === "mpesa" ? "Check your phone"
        : s.payMethod === "card" ? "Confirming with your bank"
        : "Waiting for your transfer",
      payWaitNote: s.payMethod === "mpesa" ? "Enter your " + this._payer.pm.wallet + " PIN on the prompt we just sent to " + this._payer.pm.dial + " ••• ••" + this._payer.pm.sample.slice(-2) + "."
        : s.payMethod === "card" ? "Your bank is running 3-D Secure. Do not close this page."
        : "Send " + tokenAmount + " " + s.settleAsset + " on " + s.settleChain + ". We confirm in about ten seconds.",
      payPaidNote: s.payMethod === "crypto"
        ? "Confirmed on " + s.settleChain + ". A receipt is on its way to your email."
        : "A receipt has been sent to you by SMS.",
      payPaidRows: [
        ["Paid", this._payer.cross ? this._payer.label : fmtFiat],
        ...(this._payer.cross ? [["Business receives", fmtFiat]] : []),
        ["Method", s.payMethod === "mpesa" ? this._payer.pm.wallet + " · " + this._payer.pm.dial + " •••• " + this._payer.pm.sample.slice(-3) : s.payMethod === "card" ? "Visa ••••4821" : s.settleAsset + " on " + s.settleChain],
        ["Reference", s.payMethod === "crypto" ? "0x4a1f…9c3e" : "SJ42XQ8LP1"]
      ].map(([label, value]) => ({
        label, value,
        rowStyle: "display: flex; align-items: baseline; gap: 12px; padding: 8px 0; border-top: 1px dashed var(--line); flex-wrap: wrap",
        valueStyle: "margin-left: auto; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; text-align: right; overflow-wrap: anywhere"
      })),
      previewConversion: s.payoutChannel === "mpesa"
        ? "Settles as " + amountNum.toLocaleString() + " " + s.currency + " to M-Pesa " + s.mpesaNumber
        : "≈ " + tokenAmount + " " + s.settleAsset + " on " + s.settleChain + " at " + rate + " " + s.currency + "/" + s.settleAsset,
      methods,

      query: s.query,
      setQuery: e => this.setState({ query: e.target.value, sel: 0 }),
      statusFilters: filters,
      filterSummary: (s.filter === "All" ? "Showing all orders" : "Filtered to " + s.filter.toLowerCase()) + " · " + orders.length + " shown",
      orders,
      order,
      timeline: tl,
      drawerStatus: ({ settled: "Completed", processing: "In progress", pending: "Waiting for payment", failed: "Failed", refunded: "Refunded" })[justRefunded ? "refunded" : order.status] || order.status,
      drawerStatusStyle: "align-self: flex-start; padding: 3px 8px; border-radius: 6px; font-size: 12px; font-weight: 600; " + (({ settled: "background: oklch(0.94 0.05 152); color: oklch(0.4 0.14 152)", failed: "background: oklch(0.96 0.04 25); color: oklch(0.52 0.17 25)", refunded: "background: oklch(0.96 0.04 25); color: oklch(0.52 0.17 25)" })[justRefunded ? "refunded" : order.status] || "background: oklch(0.96 0.06 80); color: oklch(0.48 0.13 80)"),
      drawerKind: order.flow === "Off-ramp" ? "Payout" : "Payment" + (order.wa ? " via WhatsApp" : ""),
      drawerRows: (order.flow === "Off-ramp" ? [
        ["Recipient", order.recipient], ["They got", order.fiat], ["From your wallet", got], ["Rate", order.rate]
      ] : [
        ["Customer", order.recipient], ["They paid", order.fiat], ["You got", got], ["Rate", order.rate]
      ]).filter(r => has(r[1])).concat(order.mpesa && order.mpesa !== "—" ? [["Receipt no.", order.mpesa]] : []).map(([label, value]) => ({ label, value })),
      drawerCanRefund: order.flow !== "Off-ramp" && order.status === "settled" && !justRefunded,
      drawerTech: !!s.drawerTech,
      drawerHasHash: !!order.hash && order.hash !== "—",
      toggleDrawerTech: () => this.setState({ drawerTech: !s.drawerTech }),
      drawerTechLabel: s.drawerTech ? "Hide developer details ▴" : "Developer details ▾",
      drawerHook: order.status === "pending" ? "Not sent yet" : "Delivered · 200",
      hasSelection: visible.length > 0,
      /* A tx-table selection keeps the drawer open even when this screen's
         own filters leave `visible` empty. */
      txOpen: !!s.txOpen && (visible.length > 0 || !!s.txSelId),
      /* Primary action is the customer copy. The crypto variant is offered
         separately, and only when there is a settlement asset to show. */
      downloadReceipt: () => this.printReceipt(order, { crypto: false }),
      downloadReceiptCrypto: () => this.printReceipt(order, { crypto: true }),
      hasCryptoDetail: !!(order.crypto && order.crypto !== "—"),
      ...(() => {
        const rk = s.exportRange || "30d";
        const pad = n => String(n).padStart(2, "0");
        const iso = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
        const today = new Date(2026, 9, 4);
        const back = n => { const d = new Date(today); d.setDate(d.getDate() - n); return d; };
        const ranges = { today: ["Today", 0], "7d": ["7 days", 6], "30d": ["30 days", 29], month: ["This month", today.getDate() - 1], "90d": ["90 days", 89], custom: ["Custom", null] };
        const from = rk === "custom" ? (s.exportFrom || iso(back(29))) : iso(back(ranges[rk][1]));
        const to = rk === "custom" ? (s.exportTo || iso(today)) : iso(today);
        const fmt = v => new Date(v + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
        const base = s.exportUseFilters === false ? ORD : visible;
        const days = Math.max(1, Math.round((new Date(to) - new Date(from)) / 864e5) + 1);
        const est = Math.min(base.length, Math.max(1, Math.round(base.length * Math.min(1, days / 30)))) * (days > 30 ? Math.ceil(days / 30) : 1);
        this._exportRows = base;
        this._exportName = "elementpay-transactions_" + from + "_to_" + to + ".csv";
        return {
          exportOpen: !!s.exportOpen,
          toggleExport: () => this.setState({ exportOpen: !s.exportOpen }),
          exportRanges: Object.keys(ranges).map(k => ({
            label: ranges[k][0],
            onClick: () => this.setState({ exportRange: k }),
            style: "padding: 8px 6px; border-radius: 8px; cursor: pointer; font-family: inherit; font-size: 12px; font-weight: 600; white-space: nowrap; border: " + (rk === k ? "1.5px solid var(--indigo)" : "1px solid var(--border-strong)") + "; background: " + (rk === k ? "var(--indigo-tint)" : "var(--panel-solid)") + "; color: " + (rk === k ? "var(--indigo-text)" : "var(--ink)")
          })),
          exportCustom: rk === "custom",
          exportFrom: from, exportTo: to,
          setExportFrom: e => this.setState({ exportFrom: e.target.value }),
          setExportTo: e => this.setState({ exportTo: e.target.value }),
          exportUseFilters: s.exportUseFilters !== false,
          toggleExportFilters: () => this.setState({ exportUseFilters: s.exportUseFilters === false }),
          exportRangeLabel: fmt(from) + " → " + fmt(to),
          exportCountLabel: (s.fresh ? 0 : est).toLocaleString() + " transactions"
        };
      })(),
      exportCsv: () => {
        const visible = this._exportRows || [];
        this.setState({ exportOpen: false });
        const rows = [["Date", "Customer", "Type", "Amount", "You got", "Status", "Order ID", "Reference", "Receipt no."]].concat(visible.map(o => [o.created, o.recipient, o.flow === "Off-ramp" ? "Payout" : "Payment", o.fiat, o.crypto, o.status, o.id, o.ref, o.mpesa]));
        const csv = rows.map(r => r.map(v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"').join(",")).join("\n");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
        a.download = this._exportName || "elementpay-transactions.csv";
        document.body.appendChild(a); a.click(); a.remove();
      },
      closeDrawer: () => this.setState({ txOpen: false, txSelId: null }),
      openRefund: () => this.setState({ modal: "refund", flow: null, refundOrder: order.id, refundAmount: String(order.fiat).replace(/[^0-9]/g, "") }),
      modalReceipt: s.modal === "receipt",
      openReceipt: () => this.setState({ modal: "receipt", emailedReceipt: false }),
      receiptNumber: "Receipt " + (order.ref || "—").toUpperCase(),
      receiptPaidLabel: order.status === "settled" ? "Paid in full" : order.status === "refunded" ? "Refunded" : "Not paid yet",
      receiptPaidStyle: "align-self: flex-start; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: " +
        (order.status === "settled" ? OK.bg : order.status === "refunded" ? BAD.bg : WARN.bg) + "; color: " +
        (order.status === "settled" ? OK.text : order.status === "refunded" ? BAD.text : WARN.text),
      receiptAmount: order.fiat,
      receiptRows: [
        ["Paid to", s.bizName || "Your business"],
        ["Paid by", order.recipient],
        ["Method", order.flow === "On-ramp" ? "M-Pesa → " + order.crypto : "Wallet → M-Pesa"],
        ["M-Pesa ref", order.mpesa],
        ["Settlement tx", order.hash],
        ["Order", order.id],
        ["Date", order.created + " EAT"]
      ].map(([label, value]) => ({
        label, value,
        rowStyle: "display: flex; align-items: baseline; gap: 14px; padding: 10px 0; border-top: 1px dashed var(--line); flex-wrap: wrap",
        valueStyle: "margin-left: auto; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; text-align: right; overflow-wrap: anywhere"
      })),
      receiptTotalRows: [
        ["Order total", order.fiat, false],
        ["ElementPay fee", "KES 0 · paid by merchant", false],
        ["Charged", order.fiat, true]
      ].map(([label, value, strong]) => ({
        label, value,
        rowStyle: "display: flex; align-items: baseline; gap: 14px; padding: " + (strong ? "12px 0 0" : "6px 0") + "; " + (strong ? "border-top: 1px solid var(--border-strong)" : "") + "; flex-wrap: wrap",
        valueStyle: "margin-left: auto; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: " + (strong ? "15px" : "12px") + "; font-weight: " + (strong ? "600" : "500") + "; text-align: right"
      })),
      receiptFooter: "Questions about this payment: " + (s.bizSupport || "help@acme.co"),
      receiptEmailLabel: s.emailedReceipt ? "Emailed ✓" : "Email to customer",
      emailReceipt: () => this.setState({ emailedReceipt: true }),
      goSettings: () => this.setState({ view: "settings" }),
      railOpen: s.railOpen,
      railCollapsed: !s.railOpen,
      toggleRail: () => this.setState({ railOpen: !s.railOpen }),
      railOpenStr: s.railOpen ? "true" : "false",
      closeRail: () => this.setState({ railOpen: false }),
      railNavTap: e => {
        if (window.innerWidth > 860) return;
        const b = e.target.closest && e.target.closest("button");
        if (b) setTimeout(() => this.setState({ railOpen: false }), 0);
      },
      railHeadStyle: "display: flex; align-items: center; gap: 8px; min-width: 0; " + (s.railOpen ? "padding: 14px 12px 12px; flex-wrap: nowrap" : "padding: 14px 0 10px; flex-direction: column; gap: 10px"),
      railToggleMargin: s.railOpen ? "margin-left: auto;" : "margin: 0;",
      railStyle: "flex: " + (s.railOpen ? "0 0 248px" : "0 0 68px") + "; max-width: 100%; align-self: flex-start; background: var(--rail); color: var(--rail-text); border-right: 1px solid var(--rail-line); backdrop-filter: var(--glass-blur); display: flex; flex-direction: column; position: sticky; top: 0; height: 100dvh; box-sizing: border-box; overflow-y: auto; overflow-x: hidden; width: " + (s.railOpen ? "auto" : "68px"),
      railToggleLabel: s.railOpen ? "«" : "»",
      goReference: () => this.setState({ view: "reference" }),

      txGated: false,
      noDeliveries: !s.liveApproved && !(s.testOrders || []).length,
      apiKeys: s.realApiKeys != null ? s.realApiKeys.filter(k => !k.revoked).map(k => ({
        name: k.name,
        masked: k.masked,
        lastUsed: k.lastUsed,
        /* Sub-line carries whatever is true of this key: webhook state, expiry
           countdown, and suspension — suspension first, it is the loudest. */
        webhook: [k.suspended ? "Suspended" : "", k.webhook, k.expiresLabel].filter(Boolean).join(" · "),
        badgeStyle: badge(k.suspended ? { bg: "var(--warn-bg)", text: "var(--warn-text)" } : k.env === "Live" ? OK : { bg: "var(--sand-bg)", text: "var(--sand-text)" }),
        env: k.suspended ? "Suspended" : k.env,
        hasActions: true,
        suspended: !!k.suspended,
        editLabel: "Edit name and webhook",
        onEdit: () => this.setState({ keyEdit: { id: k._id, name: k.name, url: k.webhookUrl || "", secret: "" }, keyConfirm: null }),
        suspendLabel: k.suspended ? "Resume key" : "Suspend key",
        /* Every state change explains itself before it happens; revoking also
           demands the key name typed out, because it cannot be undone. */
        onSuspend: () => this.setState({ keyConfirm: { id: k._id, name: k.name, kind: k.suspended ? "resume" : "suspend", typed: "" }, keyEdit: null }),
        revokeLabel: "Revoke key",
        onRevoke: () => this.setState({ keyConfirm: { id: k._id, name: k.name, kind: "revoke", typed: "" }, keyEdit: null })
      })) : !s.liveApproved ? [
        { name: "Default test key", masked: "ep_sk_test_" + ((s.bizName || "acme").toLowerCase().replace(/[^a-z]/g, "").slice(0, 4) || "test") + "••••••0001", env: "Live", lastUsed: "Never", webhook: "Not set", badgeStyle: badge({ bg: "var(--sand-bg)", text: "var(--sand-text)" }) }
      ] : [
      ].filter(k => s.liveApproved || k.env !== "Live"),
      /* Confirmation step for every key state change. Revoking is irreversible,
         so it is the one that makes you type the key's name — a misclick on a
         production key should not be one button away from permanent. */
      ...(() => {
        const KC = s.keyConfirm;
        if (!KC) return { keyConfirmOpen: false };
        const revoke = KC.kind === "revoke";
        const suspend = KC.kind === "suspend";
        const phrase = "delete " + KC.name;
        const ready = !revoke || KC.typed.trim() === phrase;
        return {
          keyConfirmOpen: true,
          keyConfirmDanger: revoke,
          keyConfirmTitle: revoke ? "Revoke “" + KC.name + "” permanently?"
            : suspend ? "Suspend “" + KC.name + "”?"
            : "Resume “" + KC.name + "”?",
          keyConfirmBody: revoke
            ? "Every request using this key starts failing with 401 immediately. Revoking cannot be undone — the key can never be resumed or renamed back into service. Anything still using it will break until you issue a new key."
            : suspend
              ? "Every request using this key starts failing with 401 immediately. Nothing is deleted, and you can resume the key from this table whenever you want."
              : "Requests using this key start succeeding again right away. Its name, webhook and expiry are unchanged.",
          keyConfirmPhraseShow: revoke,
          keyConfirmPhrase: phrase,
          keyConfirmPrompt: "Type " + phrase + " to confirm",
          keyConfirmTyped: KC.typed,
          setKeyConfirmTyped: e => this.setState({ keyConfirm: Object.assign({}, KC, { typed: e.target.value }) }),
          keyConfirmCta: revoke ? "Revoke permanently" : suspend ? "Suspend key" : "Resume key",
          keyConfirmCtaStyle: "padding: 11px 16px; border-radius: 9px; border: 0; font-size: 13.5px; font-weight: 600; white-space: nowrap; "
            + (ready ? "cursor: pointer; " : "opacity: 0.45; cursor: not-allowed; ")
            + (revoke ? "background: var(--bad-text); color: #fff" : "background: var(--indigo); color: var(--on-indigo)"),
          keyConfirmClose: () => this.setState({ keyConfirm: null }),
          keyConfirmGo: () => {
            if (!ready) return;
            this.setState({ keyConfirm: null });
            if (revoke) { this.epKeyAction(KC.id, api.revokeApiKey(KC.id), "“" + KC.name + "” revoked"); return; }
            this.epKeyAction(KC.id, api.suspendApiKey(KC.id, suspend), "“" + KC.name + "” " + (suspend ? "suspended" : "resumed"));
          }
        };
      })(),

      /* Inline editor for the selected key: rename and webhook config. Name and
         webhook are two separate backend calls, so only the changed ones fire. */
      ...(() => {
        const KE = s.keyEdit;
        if (!KE) return { keyEditOpen: false };
        const orig = (s.realApiKeys || []).find(k => k._id === KE.id) || {};
        const nameChanged = KE.name.trim() && KE.name.trim() !== orig.name;
        const urlChanged = (KE.url || "") !== (orig.webhookUrl || "");
        const secretChanged = !!KE.secret;
        const dirty = nameChanged || urlChanged || secretChanged;
        const set = o => this.setState({ keyEdit: Object.assign({}, KE, o) });
        return {
          keyEditOpen: true,
          keyEditTitle: "Edit " + (orig.name || "key"),
          keyEditName: KE.name,
          setKeyEditName: e => set({ name: e.target.value }),
          keyEditUrl: KE.url,
          setKeyEditUrl: e => set({ url: e.target.value }),
          keyEditSecret: KE.secret,
          setKeyEditSecret: e => set({ secret: e.target.value }),
          keyEditNote: secretChanged
            ? "The secret is stored hashed — it cannot be read back afterwards."
            : "Leave the secret blank to keep the current one. Clearing the URL removes the webhook.",
          keyEditSaveLabel: s.keyBusy === KE.id ? "Saving…" : "Save changes",
          keyEditSaveStyle: "padding: 9px 14px; border-radius: 8px; border: 0; background: var(--indigo); color: var(--on-indigo); font-size: 13px; font-weight: 600; " + (dirty && s.keyBusy !== KE.id ? "cursor: pointer" : "opacity: 0.45; cursor: not-allowed"),
          keyEditClose: () => this.setState({ keyEdit: null }),
          keyEditSave: () => {
            if (!dirty || s.keyBusy === KE.id) return;
            const calls = [];
            if (nameChanged) calls.push(api.renameApiKey(KE.id, KE.name.trim()));
            if (urlChanged || secretChanged) calls.push(api.updateApiKeyWebhook(KE.id, KE.url, secretChanged ? KE.secret : undefined));
            this.setState({ keyEdit: null });
            this.epKeyAction(KE.id, Promise.all(calls), nameChanged && calls.length > 1 ? "Key renamed and webhook updated" : nameChanged ? "Key renamed" : "Webhook updated");
          }
        };
      })(),
      newKeySecret: s.newKeySecret,
      dismissNewKey: () => this.setState({ newKeySecret: null }),
      deliveries: !s.liveApproved ? (s.testOrders || []).map(o => ({ code: "200", type: "order.settled → your endpoint", meta: "test event · " + o.created, badgeStyle: badge(OK) })) : [
        { code: "200", type: "order.settled → api.acme.co", meta: "your handler answered in 184 ms. Nothing to do.", badgeStyle: badge(OK) },
        { code: "200", type: "order.failed → api.acme.co", meta: "attempt 1 · 121 ms", badgeStyle: badge(OK) },
        { code: "504", type: "order.settled → staging.acme.co", meta: "your handler timed out — POST /webhooks/elementpay never answered. Retry 3 of 5.", badgeStyle: badge(BAD) },
        { code: "429", type: "order.processing → api.acme.co", meta: "your server asked us to slow down — we will retry in 4 s. Retry 2 of 5.", badgeStyle: badge(WARN) },
        { code: "200", type: "order.refunded → api.acme.co", meta: "attempt 1 · 203 ms", badgeStyle: badge(OK) }
      ],
      verifySnippet: 'const sig = req.headers["x-elementpay-signature"];\nconst expected = crypto\n  .createHmac("sha256", process.env.EP_WEBHOOK_SECRET)\n  .update(req.rawBody)\n  .digest("hex");\n\nif (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {\n  return res.status(400).end();\n}',

      txEmpty: visible.length === 0,
      txEmptyTitle: !s.liveApproved && !(s.testOrders || []).length ? "No test payments yet" : "Nothing matches",
      txEmptyNote: !s.liveApproved && !(s.testOrders || []).length ? "Test payments you make on the testnet will show up here." : "Try a different filter or search.",
      txEmptyCta: !s.liveApproved && !(s.testOrders || []).length,
      txSummary: (!s.liveApproved ? [
        ["All", String(ORD.length), "test payments", "var(--indigo)"],
        ["Settled", String(ORD.filter(o => o.status === "settled").length), "on the testnet", OK.text],
        ["Processing", String(ORD.filter(o => o.status === "processing").length), "awaiting rail confirm", WARN.text],
        ["Pending", String(ORD.filter(o => o.status === "pending").length), "customer not paid yet", WARN.text],
        ["Failed", String(ORD.filter(o => o.status === "failed").length), "rail rejected or timed out", BAD.text],
        ["Refunded", String(ORD.filter(o => o.status === "refunded").length), "returned to the payer", NEUTRAL.text]
      ] : [
      ]).map(([label, count, note, c]) => ({
        label, count, note,
        on: s.filter === label,
        onClick: () => this.setState({ filter: label, sel: 0 }),
        cardStyle: "text-align: left; cursor: pointer; backdrop-filter: var(--glass-blur); box-shadow: var(--glass-shadow); border-radius: 12px; padding: 13px 14px; display: flex; flex-direction: column; gap: 4px; border: 1px solid " +
          (s.filter === label ? "var(--indigo)" : "var(--glass-line)") + "; background: " +
          (s.filter === label ? "var(--indigo-tint)" : "var(--panel)"),
        dotStyle: "width: 8px; height: 8px; border-radius: 999px; flex-shrink: 0; background: " + c,
        labelStyle: "display: flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 600; color: " + (s.filter === label ? "var(--indigo-text)" : "var(--muted)"),
        countStyle: "font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 22px; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: " + (label === "All" ? "var(--ink)" : c)
      })),
      /* Active links is countable from the real feed; per-link payment totals and
         collected volume have no endpoint yet, so they stay "—". */
      linkStats: [{ label: "Active links", value: s.realLinks != null ? String(s.realLinks.length) : "—" }, { label: "Payments (30 days)", value: "—" }, { label: "Collected (30 days)", value: "—" }],
      /* Fabricated sample links removed — this list is empty until the real
         payment-link feed provides rows. */
      activeLinks: [
      ].map(([name, slug, amount, settles, type, paid, state, pal]) => ({
        name, slug, amount, settles, type, paid, state,
        stateLabel: state === "live" ? "Active" : "Completed",
        priceLabel: amount === "variable" ? "Customer enters amount" : amount,
        copyLabel: s.copiedKey === "link:" + slug ? "Copied" : "Copy link",
        copy: () => { try { navigator.clipboard && navigator.clipboard.writeText("https://" + slug); } catch (e) {} this.copyKey("link:" + slug); },
        qr: () => this.setState({ modal: "poster" }),
        preview: () => {
          const m = /^([\d,]+)\s*([A-Z]{3})$/.exec(amount);
          this.setState(Object.assign({ modal: "coPreview", checkoutMode: "link", pay: "select", payerMenuOpen: false, coPreviewTitle: name.split(" — ")[0] }, m ? { amount: m[1].replace(/,/g, ""), currency: m[2] } : {}));
        },
        badgeStyle: badge(pal).replace(/padding:[^;]+;/, "padding: 2px 8px;"),
        settleDot: "width: 7px; height: 7px; border-radius: 2px; flex-shrink: 0; background: " +
          (settles === "USDC" || settles === "USDT" ? INDIGO : "var(--indigo-soft)")
      })),
      invite: s.invite,
      setInvite: e => this.setState({ invite: e.target.value }),
      inviteRole: s.inviteRole,
      setInviteRole: e => this.setState({ inviteRole: e.target.value }),
      members: (s.apiConnected && s.realTeam && Array.isArray(s.realTeam.members) && s.realTeam.members.length
        ? s.realTeam.members.map(m => [m.name || String(m.email || "").split("@")[0] || "Teammate", m.email || "", m.role || "Member", "—", typeof m.mfa_enabled === "boolean" ? (m.mfa_enabled ? "On" : "Off") : (s.realMfa && String(m.email || "").toLowerCase() === String(s.realUserEmail || s.authEmail || "").toLowerCase() ? (s.realMfa.enabled ? "On" : "Off") : "—"), String(m.email || "").toLowerCase() === String(s.realUserEmail || s.authEmail || "").toLowerCase() ? "This session" : "—"])
        : (!s.apiConnected && s.liveApproved ? [
        ["Amina Njeri", "amina@acme.co", "Owner", "All keys", "Enabled", "2 mins ago"],
        ["Brian Otieno", "brian@acme.co", "Developer", "Read only", "Enabled", "18 mins ago"],
        ["Chloe Wanjiru", "chloe@acme.co", "Finance", "No key access", "Enabled", "3 hours ago"],
        ["Dan Kimani", "dan@acme.co", "Developer", "Read only", "Missing", "Yesterday"],
        ["Esther Mumo", "esther@acme.co", "Viewer", "No key access", "Enabled", "4 days ago"]
      ] : [
        ["You", s.realUserEmail || s.authEmail || "you", "Owner", "—", "—", "Now"]
      ])).map(([name, email, role, keys, mfa, active]) => ({
        name, email, role, keys, mfa, active,
        initials: name.split(" ").map(p => p[0]).join(""),
        avatarStyle: "width: 30px; height: 30px; border-radius: 999px; flex-shrink: 0; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: var(--indigo-tint); color: var(--indigo-text)",
        roleStyle: badge(role === "Owner" ? { bg: TINT, text: "var(--indigo-text)" } : NEUTRAL)
      })),
      hasInvites: s.apiConnected ? !!((s.realTeam && s.realTeam.invites || []).length) : !!s.liveApproved,
      invites: (s.apiConnected
        ? ((s.realTeam && s.realTeam.invites) || []).map(i => [i.email, i.expires_at ? ("Expires " + String(i.expires_at).slice(0, 10)) : "Pending", i.role])
        : (!s.liveApproved ? [] : [
        ["fatuma@acme.co", "Sent 2 days ago by Amina", "Developer"],
        ["ops@acme.co", "Sent 5 days ago by Amina", "Finance"]
      ])).map(([email, meta, role]) => ({ email, meta, role, roleStyle: badge(NEUTRAL), onResend: () => this.epSendInvite(email, "Admin") })),
      roleMatrix: [
        ["Owner", "Everything, including invites, billing, live keys and closing the account."],
        ["Admin", "Workspace settings, payment links, API keys and webhooks."]
      ].map(([role, can]) => ({ role, can, roleStyle: badge(role === "Owner" ? { bg: TINT, text: "var(--indigo-text)" } : NEUTRAL) })),
      /* ---- Build with AI: a short-lived sandbox key you can hand to a coding
         agent, plus the context it needs. The 48h ceiling is enforced by the
         backend (APIKeyRepo.MAX_KEY_TTL_HOURS); the UI only picks 24 or 48 and
         never claims an expiry the response did not actually come back with. */
      ...(() => {
        const ttl = s.agentTtl === 48 ? 48 : 24;
        const base = (typeof window !== "undefined" && window.location && window.location.origin) || "";
        const agentPrompt = [
          "You are integrating ElementPay into this codebase.",
          "",
          "API base: " + (API_BASE_LABEL || "https://sandbox.elementpay.net/api/v1"),
          "Auth: send the sandbox key in an `x-api-key` header.",
          "The key is time-boxed and will stop working on its own — do not commit it.",
          "",
          "Start here:",
          "1. GET /meta/tokens        — supported tokens and chains",
          "2. GET /quote              — price an order before creating it",
          "3. POST /orders            — create an order (idempotent via client_ref)",
          "4. GET /orders/{order_id}  — poll until status is settled or failed",
          "",
          "Always send a unique client_ref so retries do not double-charge."
        ].join("\n");
        const mcpConfig = JSON.stringify({
          mcpServers: {
            elementpay: {
              url: (API_BASE_LABEL || "https://sandbox.elementpay.net/api/v1").replace(/\/api\/v1\/?$/, "") + "/mcp",
              headers: { "x-api-key": "${ELEMENTPAY_API_KEY}" }
            }
          }
        }, null, 2);
        return {
          agentTtl: ttl,
          agentTtlCta: "Create agent key · " + ttl + " h",
          agentTtlToggleLabel: ttl === 24 ? "Use 48 h" : "Use 24 h",
          toggleAgentTtl: () => this.setState({ agentTtl: ttl === 24 ? 48 : 24 }),
          agentBusy: !!s.agentKeyBusy,
          agentNote: s.agentKeySecret
            ? (s.agentKeyExpiresAt
                ? "Key created · " + expiryLabel(s.agentKeyExpiresAt) + ". Copy it now — it is not shown again."
                : "Key created, but the backend returned no expiry, so it will NOT expire on its own. Revoke it manually when the agent is done.")
            : "Give your coding agent the context it needs. Create a sandbox key that expires on its own, hand it to your agent with the prompt, and let it integrate while you test.",
          agentNoteStyle: (s.agentKeySecret && !s.agentKeyExpiresAt)
            ? "font-size: 12.5px; color: var(--bad-text)"
            : "font-size: 12.5px; color: var(--muted)",
          agentKeySecret: s.agentKeySecret || "",
          agentReadyStyle: badge(s.agentKeySecret && !s.agentKeyExpiresAt ? BAD : { bg: TINT, text: "var(--indigo-text)" }),
          agentReadyLabel: (s.agentKeySecret && !s.agentKeyExpiresAt) ? "No expiry" : "Agent ready",
          createAgentKey: () => {
            if (!s.apiConnected) { this.xToast("Sign in to create an agent key."); return; }
            if (s.agentKeyBusy) return;
            const name = "Agent key · " + ttl + "h · " + new Date().toISOString().slice(0, 16).replace("T", " ");
            this.setState({ agentKeyBusy: true });
            api.createApiKey(name, ttl)
              .then(d => {
                const data = (d && d.data) || d || {};
                const secret = data.api_key || data.key || data.secret || null;
                /* No expires_at means the backend ignored the TTL (older build).
                   Say so rather than letting the "· 24 h" button imply otherwise. */
                const expiresAt = data.expires_at || null;
                this.setState({ agentKeyBusy: false, agentKeySecret: secret, agentKeyExpiresAt: expiresAt });
                this.xToast(expiresAt
                  ? "Agent key created · " + expiryLabel(expiresAt)
                  : "Key created, but it does NOT expire — revoke it manually.");
                this.epLoadData();
              })
              .catch(e => {
                this.setState({ agentKeyBusy: false });
                this.xToast("Could not create agent key: " + (e.message || "network error"));
              });
          },
          copyAgentKey: () => { try { navigator.clipboard.writeText(s.agentKeySecret || ""); } catch (e) {} this.copyKey("agentkey"); },
          copyAgentKeyLabel: s.copiedKey === "agentkey" ? "Copied" : "Copy key",
          copyAgentPrompt: () => { try { navigator.clipboard.writeText(agentPrompt); } catch (e) {} this.copyKey("agentprompt"); },
          copyAgentPromptLabel: s.copiedKey === "agentprompt" ? "Copied" : "Copy integration prompt",
          copyLlmsLink: () => { try { navigator.clipboard.writeText(base + "/llms.txt"); } catch (e) {} this.copyKey("llms"); },
          copyLlmsLabel: s.copiedKey === "llms" ? "Copied" : "Copy llms.txt link",
          copyMcpConfig: () => { try { navigator.clipboard.writeText(mcpConfig); } catch (e) {} this.copyKey("mcp"); },
          copyMcpLabel: s.copiedKey === "mcp" ? "Copied" : "Copy MCP config"
        };
      })(),

      /* Signed in, this is real request-log data. There is no per-key rpm quota
         in the backend, so the design's "612 / 1,000 rpm" meters would be
         invented — counts and status mix are what we can actually prove.
         fillStyle is left empty in real mode so the bar is not rendered at all
         rather than drawn against a ceiling that does not exist. */
      ...(() => {
        if (s.realLogs == null) {
          return {
            keyUsageTitle: "Usage & limits",
            keyUsageSubtitle: "Requests per minute",
            keyUsage: []
          };
        }
        const logs = s.realLogs || [];
        const total = logs.length;
        /* Request-log tuple: [method, path, code, ms, idemKey, reqBody, resBody] */
        const ok = logs.filter(l => Number(l[2]) >= 200 && Number(l[2]) < 300).length;
        const failed = logs.filter(l => Number(l[2]) >= 400).length;
        const lat = logs.map(l => Number(l[3]) || 0).filter(n => n > 0).sort((a, b) => a - b);
        const p95 = lat.length ? lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.95))] : 0;
        return {
          keyUsageTitle: "Recent API activity",
          keyUsageSubtitle: total
            ? "Last " + total + " request" + (total === 1 ? "" : "s") + " across all keys"
            : "No API requests recorded yet",
          keyUsage: !total ? [] : [
            { name: "Requests", value: String(total), note: "From your request log", fillStyle: "" },
            { name: "Succeeded", value: ok + " · " + Math.round((ok / total) * 100) + "%", note: "2xx responses", fillStyle: "" },
            { name: "Failed", value: failed + " · " + Math.round((failed / total) * 100) + "%", note: failed ? "4xx and 5xx — check Logs" : "No errors in this window", fillStyle: "" },
            ...(p95 ? [{ name: "Latency p95", value: p95 + " ms", note: "Slowest 5% of these requests", fillStyle: "" }] : [])
          ]
        };
      })(),
      commonErrors: [
        ["400", "invalid_fiat_payload", "destination_type must match the rail — PHONE for M-Pesa, PAYBILL needs account_number.", BAD],
        ["402", "insufficient_liquidity", "Retry with a smaller amount or poll GET /quote until the rail reopens.", WARN],
        ["409", "duplicate_client_ref", "You already created this order. Read it back instead of retrying.", WARN],
        ["429", "rate_limited", "Back off using the Retry-After header. Bots should queue, not spin.", WARN]
      ].map(([code, type, fix, pal]) => ({ code, type, fix, badgeStyle: badge(pal) })),

      endpoints,
      endpoint: {
        method: ep.method, path: ep.path, desc: ep.desc, auth: ep.auth,
        request: ep.request, response: ep.response,
        methodStyle: this.methodColor(ep.method),
        authStyle: "margin-left: auto; padding: 3px 9px; border-radius: 999px; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; background: var(--surface); color: var(--muted)"
      }
    };
  }
  pmVals(s) {
        const C = [
          ["KE", "Kenya", [["mpesa", "M-Pesa", "MP", "#00a651"], ["airtel-ke", "Airtel Money", "AM", "#e40000"]], "PesaLink"],
          ["TZ", "Tanzania", [["mpesa-tz", "M-Pesa", "MP", "#00a651"], ["mixx", "Mixx by Yas", "MX", "#00205b"], ["airtel-tz", "Airtel Money", "AM", "#e40000"], ["halo", "HaloPesa", "HP", "#f37021"]], "TIPS transfer"],
          ["UG", "Uganda", [["mtn-ug", "MTN MoMo", "MTN", "#ffcb05"], ["airtel-ug", "Airtel Money", "AM", "#e40000"]], "Bank transfer"],
          ["RW", "Rwanda", [["mtn-rw", "MTN MoMo", "MTN", "#ffcb05"], ["airtel-rw", "Airtel Money", "AM", "#e40000"]], "Bank transfer"],
          ["GH", "Ghana", [["mtn-gh", "MTN MoMo", "MTN", "#ffcb05"], ["telecel", "Telecel Cash", "TC", "#e60000"], ["at-gh", "AT Money", "AT", "#0057b8"]], "GhIPSS instant"],
          ["NG", "Nigeria", [["opay", "OPay", "OP", "#1dcf9f"], ["palmpay", "PalmPay", "PP", "#6a2bd9"], ["moniepoint", "Moniepoint", "MO", "#0357ee"]], "NIP transfer"],
          ["ZM", "Zambia", [["mtn-zm", "MTN MoMo", "MTN", "#ffcb05"], ["airtel-zm", "Airtel Money", "AM", "#e40000"]], "Bank transfer"],
          ["CI", "Côte d'Ivoire", [["orange-ci", "Orange Money", "OM", "#ff7900"], ["wave-ci", "Wave", "WV", "#1dc8f2"], ["mtn-ci", "MTN MoMo", "MTN", "#ffcb05"], ["moov-ci", "Moov Money", "MV", "#0066b3"]], "Bank transfer"],
          ["SN", "Senegal", [["orange-sn", "Orange Money", "OM", "#ff7900"], ["wave-sn", "Wave", "WV", "#1dc8f2"], ["free-sn", "Free Money", "FM", "#cd1e25"]], "Bank transfer"],
          ["CM", "Cameroon", [["mtn-cm", "MTN MoMo", "MTN", "#ffcb05"], ["orange-cm", "Orange Money", "OM", "#ff7900"]], "Bank transfer"]
        ];
        const homeIso = ({ KES: "KE", TZS: "TZ", UGX: "UG", RWF: "RW", GHS: "GH", NGN: "NG" })[s.homeCountry] || "KE";
        const scope = s.pmScope || "pick";
        const picked = s.pmCountries || [homeIso];
        const active = scope === "all" ? C : C.filter(c => picked.includes(c[0]));
        const off = s.pmOff || [];
        const flag = (iso, w, h) => "width: " + w + "px; height: " + h + "px; flex-shrink: 0; border-radius: 3px; box-shadow: 0 0 0 1px rgba(20,24,28,0.12); background: center/cover no-repeat url(" + EP_FLAG_URL(iso.toLowerCase()) + ")";
        const tile = (id, name, note, mark, bg) => {
          const on = !off.includes(id);
          return {
            name, note, mark, on,
            onClick: () => this.setState({ pmOff: on ? off.concat(id) : off.filter(x => x !== id) }),
            style: "display: flex; align-items: center; gap: 10px; min-width: 0; padding: 10px 11px; border-radius: 11px; cursor: pointer; font-family: inherit; text-align: left; transition: background 0.15s, border-color 0.15s; background: " + (on ? "var(--panel-solid)" : "transparent") + "; border: " + (on ? "1.5px solid var(--indigo)" : "1px solid var(--border)") + "; opacity: " + (on ? "1" : "0.6"),
            markStyle: "width: 32px; height: 32px; flex-shrink: 0; border-radius: 9px; display: grid; place-items: center; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: " + (mark.length > 2 ? "9.5px" : "11px") + "; font-weight: 600; letter-spacing: 0.02em; background: " + bg + "; color: " + (["#ffcb05", "#ff7900", "#1dc8f2", "#1dcf9f"].includes(bg) ? "#1a1a1a" : "#fff"),
            checkStyle: "width: 18px; height: 18px; flex-shrink: 0; border-radius: 999px; display: grid; place-items: center; font-size: 12px; font-weight: 600; " + (on ? "background: var(--indigo); color: var(--on-indigo)" : "background: transparent; color: transparent; box-shadow: inset 0 0 0 1.5px var(--border-strong)")
          };
        };
        const multi = active.length > 1;
        const mk = (title, rows) => {
          const ids = rows.flatMap(r => r.ids);
          const onN = ids.filter(i => !off.includes(i)).length;
          return {
            title, count: onN + " of " + ids.length + " on", rows,
            toggleLabel: onN === ids.length ? "Turn all off" : "Turn all on",
            toggleAll: () => this.setState({ pmOff: onN === ids.length ? Array.from(new Set(off.concat(ids))) : off.filter(x => !ids.includes(x)) })
          };
        };
        const row = (c, list) => ({ head: c[1], showHead: multi, flagStyle: flag(c[0], 18, 12), ids: list.map(x => x[0]), tiles: list.map(x => tile(x[0], x[1], x[4] || c[1], x[2], x[3])) });
        const sections = [
          mk("Mobile money", active.map(c => row(c, c[2]))),
          mk("Bank transfer", [{ head: "", showHead: false, ids: active.map(c => "bank-" + c[0]), tiles: active.map(c => tile("bank-" + c[0], c[3], c[1], c[0], "#6b7580")) }]),
          mk("Cards", [{ head: "", showHead: false, ids: ["visa", "mc", "amex"], tiles: [tile("visa", "Visa", "Credit and debit", "VISA", "#1a1f71"), tile("mc", "Mastercard", "Credit and debit", "MC", "#eb001b"), tile("amex", "Amex", "International", "AX", "#2e77bc")] }]),
          mk("Stablecoins", [{ head: "", showHead: false, ids: ["usdc-base", "usdt-tron", "usdc-sol"], tiles: [tile("usdc-base", "USDC", "Base", "USDC", "#2775ca"), tile("usdt-tron", "USDT", "Tron", "USDT", "#26a17b"), tile("usdc-sol", "USDC", "Solana", "USDC", "#2775ca")] }])
        ];
        const allIds = sections.flatMap(sc => sc.rows.flatMap(r => r.ids));
        const onTotal = allIds.filter(i => !off.includes(i)).length;
    return {
          pmScopes: [["pick", "Pick countries"], ["all", "All of Africa"]].map(([id, label]) => ({
            label, onClick: () => this.setState({ pmScope: id }),
            style: "padding: 7px 11px; border-radius: 7px; border: 0; cursor: pointer; font-family: inherit; font-size: 12px; font-weight: 600; white-space: nowrap; " + (scope === id ? "background: var(--panel-solid); color: var(--ink); box-shadow: 0 1px 3px rgba(20,24,28,0.12)" : "background: transparent; color: var(--muted)")
          })),
          pmPicking: scope === "pick",
          pmCountryCards: C.map(c => {
            const on = picked.includes(c[0]);
            return {
              name: c[1], on, count: c[2].length + " wallets", flagStyle: flag(c[0], 26, 18),
              onClick: () => this.setState({ pmCountries: on ? (picked.length > 1 ? picked.filter(x => x !== c[0]) : picked) : picked.concat(c[0]) }),
              style: "display: flex; align-items: center; gap: 9px; min-width: 0; padding: 9px 10px; border-radius: 10px; cursor: pointer; font-family: inherit; text-align: left; color: var(--ink); background: " + (on ? "var(--indigo-tint)" : "var(--panel-solid)") + "; border: " + (on ? "1.5px solid var(--indigo)" : "1px solid var(--border)")
            };
          }),
          pmScopeNote: scope === "all" ? "Customers in " + C.length + " countries see their local options." : "Showing options for " + active.map(c => c[1]).join(", ") + ".",
          pmSections: sections,
          linkMethodCount: onTotal === 0 ? "Pick at least one" : onTotal + " methods on",
          pmOnTotal: onTotal,
          ...(() => {
            const onIds = new Set(allIds.filter(i => !off.includes(i)));
            const first = active[0] || C[0];
            const wal = first[2].filter(x => onIds.has(x[0]));
            const rows = [];
            wal.slice(0, 3).forEach(x => rows.push({ name: x[1], note: "Prompt on your phone", mark: x[2], markStyle: "width: 28px; height: 28px; flex-shrink: 0; border-radius: 8px; display: grid; place-items: center; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: " + (x[2].length > 2 ? "8.5px" : "10px") + "; font-weight: 600; background: " + x[3] + "; color: " + (["#ffcb05", "#ff7900", "#1dc8f2", "#1dcf9f"].includes(x[3]) ? "#1a1a1a" : "#fff") }));
            const grey = m => "width: 28px; height: 28px; flex-shrink: 0; border-radius: 8px; display: grid; place-items: center; font-family: var(--font-inter), Inter, system-ui, sans-serif; font-size: 12px; font-weight: 600; background: " + m + "; color: #fff";
            if (["visa", "mc", "amex"].some(i => onIds.has(i))) rows.push({ name: "Card", note: ["visa", "mc", "amex"].filter(i => onIds.has(i)).map(i => ({ visa: "Visa", mc: "Mastercard", amex: "Amex" })[i]).join(" · "), mark: "CARD", markStyle: grey("#5b6670") });
            if (onIds.has("bank-" + first[0])) rows.push({ name: "Bank transfer", note: first[3], mark: "BANK", markStyle: grey("#6b7580") });
            const coins = ["usdc-base", "usdt-tron", "usdc-sol"].filter(i => onIds.has(i));
            if (coins.length) rows.push({ name: "Stablecoin", note: Array.from(new Set(coins.map(i => i.startsWith("usdt") ? "USDT" : "USDC"))).join(" · ") + " · rate locked 15 min", mark: "USD", markStyle: grey("#4a5560") });
            return {
              pvMethods: rows.map((r, i) => Object.assign(r, { rowStyle: "display: flex; align-items: center; gap: 10px; padding: 10px 11px; border-radius: 10px; border: " + (i === 0 ? "1.5px solid var(--indigo)" : "1px solid var(--border)") + "; background: " + (i === 0 ? "var(--indigo-tint)" : "var(--panel-solid)"), dotStyle: "width: 14px; height: 14px; flex-shrink: 0; border-radius: 999px; margin-left: auto; box-sizing: border-box; border: " + (i === 0 ? "4.5px solid var(--indigo)" : "1.5px solid var(--border-strong)") })),
              pvEmpty: rows.length === 0,
              pvCountry: first[1] + (active.length > 1 ? " +" + (active.length - 1) : ""),
              pvFlagStyle: flag(first[0], 16, 11)
            };
          })()
    };
  }
}

export default Component;
