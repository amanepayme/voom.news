import { activeSponsor, loadAds, loadMagazines } from "../lib/admin.js";
import { site } from "../lib/config.js";
import type { Article, Lang } from "../lib/types.js";
import { dubaiParts, esc, formatTime } from "../lib/util.js";
import { FLASH_SCRIPT } from "./extras.js";

export const T = {
  en: { world: "World", uae: "UAE", glance: "at a glance", edition: "Edition", top: "Top story", soon: "New stories land here every six hours.", latest: "Latest", home: "Home", more: "More", v30: "Voom in 30 seconds", what: "What happened", why: "Why it matters", next: "What's next",
    sources: "Sources", updated: "Updated", published: "Published", breaking: "Breaking", share: "Share", brief: "Morning Brief",
    newsTitle: "Get the Voom Morning Brief", newsText: "The 10 stories that matter in the UAE and Gulf, in your inbox at 5 AM.", subscribe: "Subscribe",
    disclosure: "Produced by the Voom newsroom with AI-assisted research and writing, checked against the sources listed. Spotted an error?",
    corrections: "Tell us", empty: "The first edition publishes at 5 AM Gulf time.", advertise: "Advertise with Voom", advertiseText: "Reach readers across the UAE and GCC.", other: "العربية" },
  ar: { world: "العالم", uae: "الإمارات", glance: "في لمحة", edition: "النسخة", top: "الخبر الرئيسي", soon: "أخبار جديدة كل ست ساعات.", latest: "آخر الأخبار", home: "الرئيسية", more: "المزيد", v30: "فووم في 30 ثانية", what: "ماذا حدث", why: "لماذا يهم", next: "ما التالي",
    sources: "المصادر", updated: "تحديث", published: "نُشر", breaking: "عاجل", share: "شارك", brief: "موجز الصباح",
    newsTitle: "اشترك في موجز فووم الصباحي", newsText: "أهم 10 أخبار في الإمارات والخليج، في بريدك الساعة 5 صباحاً.", subscribe: "اشترك",
    disclosure: "أعدّه فريق تحرير فووم بمساعدة الذكاء الاصطناعي في البحث والكتابة، وتمت مراجعته مقابل المصادر المذكورة. هل لاحظت خطأ؟",
    corrections: "أخبرنا", empty: "يصدر العدد الأول الساعة 5 صباحاً بتوقيت الإمارات.", advertise: "أعلن مع فووم", advertiseText: "تواصل مع القراء في الإمارات والخليج.", other: "English" },
};

export const prefix = (lang: Lang) => (lang === "ar" ? "/ar" : "");
export const articleUrl = (a: Article, lang: Lang) => `${prefix(lang)}/news/${a.published_at.slice(0, 4)}/${a.published_at.slice(5, 7)}/${a.slug}/`;
export const catName = (slug: string, lang: Lang) => site.categories.find((c) => c.slug === slug)?.[lang] ?? slug;
export const text = (a: Article, lang: Lang) => (lang === "ar" && a.ar ? a.ar : a.en);
export const abs = (p: string) => site.url + p;

/**
 * Which front page a visitor gets. Order of trust:
 *  1. their own choice (the UAE | World switch), remembered on their device;
 *  2. their IP country, when the site sits behind Cloudflare (/cdn-cgi/trace returns loc=AE), remembered for the session;
 *  3. their device time zone (Asia/Dubai), which is instant and needs no lookup.
 * Default (and what search engines see) is the World edition.
 */
const GEO_HEAD = `(function(){var d=document.documentElement,e;try{e=localStorage.getItem("voom-edition")||sessionStorage.getItem("voom-geo")}catch(x){}if(!e){try{e=Intl.DateTimeFormat().resolvedOptions().timeZone==="Asia/Dubai"?"uae":"world"}catch(x){e="world"}}d.dataset.edition=e==="uae"?"uae":"world"})();`;
const GEO_BODY = `(function(){var d=document.documentElement,s=document.querySelector(".switch");function mark(){if(!s)return;s.hidden=false;s.querySelectorAll("button").forEach(function(b){b.setAttribute("aria-pressed",b.dataset.ed===d.dataset.edition)})}if(s)s.addEventListener("click",function(ev){var b=ev.target.closest("button");if(!b)return;d.dataset.edition=b.dataset.ed;try{localStorage.setItem("voom-edition",b.dataset.ed)}catch(x){}mark()});mark();var chosen;try{chosen=localStorage.getItem("voom-edition")||sessionStorage.getItem("voom-geo")}catch(x){}if(!chosen&&window.fetch)fetch("/cdn-cgi/trace",{cache:"no-store"}).then(function(r){return r.ok?r.text():""}).then(function(t){var m=/^loc=([A-Z]{2})$/m.exec(t);if(!m)return;var e=m[1]==="AE"?"uae":"world";try{sessionStorage.setItem("voom-geo",e)}catch(x){}d.dataset.edition=e;mark()}).catch(function(){})})();`;

// Colours an editor chose for sections in the admin panel.
const SECTION_COLOURS = (() => { const css = site.categories.filter((c) => /^[a-z0-9-]+$/.test(c.slug) && /^#[0-9a-fA-F]{6}$/.test(c.color ?? "")).map((c) => `.c-${c.slug}{--c:${c.color}}`).join(""); return css ? `<style>${css}</style>` : ""; })();

interface Head { lang: Lang; title: string; description: string; path: string; altPath?: string; image?: string; type?: string; jsonld?: object[]; noindex?: boolean; body: string; active?: string; breaking?: Article[]; geo?: boolean }

export function layout(h: Head): string {
  const t = T[h.lang];
  const m = site.monetization;
  const img = abs(h.image ?? "/og/default.png");
  const alt = h.altPath ?? (h.lang === "ar" ? h.path.replace(/^\/ar/, "") || "/" : "/ar" + h.path);
  const enPath = h.lang === "en" ? h.path : alt, arPath = h.lang === "ar" ? h.path : alt;
  const today = new Intl.DateTimeFormat(h.lang === "ar" ? "ar-AE" : "en-GB", { timeZone: "Asia/Dubai", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  return `<!doctype html>
<html lang="${h.lang}" dir="${h.lang === "ar" ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(h.title)}</title>
<meta name="description" content="${esc(h.description)}">
<link rel="canonical" href="${abs(h.path)}">
${h.altPath !== "" ? `<link rel="alternate" hreflang="en" href="${abs(enPath)}"><link rel="alternate" hreflang="ar" href="${abs(arPath)}"><link rel="alternate" hreflang="x-default" href="${abs(enPath)}">` : ""}
${h.noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">'}
<meta property="og:site_name" content="${esc(site.name)}"><meta property="og:type" content="${h.type ?? "website"}"><meta property="og:title" content="${esc(h.title)}">
<meta property="og:description" content="${esc(h.description)}"><meta property="og:url" content="${abs(h.path)}"><meta property="og:image" content="${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:locale" content="${h.lang === "ar" ? "ar_AE" : "en_AE"}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@voomnews"><meta name="twitter:image" content="${img}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#0e0f12">
<link rel="alternate" type="application/rss+xml" title="${esc(site.name)}" href="${abs(prefix(h.lang) + "/rss.xml")}">
<link rel="stylesheet" href="/styles.css">${SECTION_COLOURS}
${h.geo ? `<script>${GEO_HEAD}</script>` : ""}
${(h.jsonld ?? []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("\n")}
${m.adsenseClientId ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${m.adsenseClientId}" crossorigin="anonymous"></script>` : ""}
${site.analytics.ga4Id ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${site.analytics.ga4Id}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${site.analytics.ga4Id}');</script>` : ""}
${site.analytics.plausibleDomain ? `<script defer data-domain="${site.analytics.plausibleDomain}" src="https://plausible.io/js/script.js"></script>` : ""}
</head>
<body>
<header class="top"><div class="wrap">
<a class="logo" href="${prefix(h.lang)}/">V<b>OO</b>M<small>${h.lang === "ar" ? "نيوز" : "News"}</small></a>
<span class="date">${today}</span>
<a class="lang" href="${alt}" hreflang="${h.lang === "ar" ? "en" : "ar"}">${t.other}</a>
</div></header>
<nav class="cats"><div class="wrap">
<a href="${prefix(h.lang)}/"${h.active === "home" ? ' class="on"' : ""}>${t.home}</a>
${site.categories.map((c) => `<a href="${prefix(h.lang)}/${c.slug}/" class="${h.active === c.slug ? "on" : ""}${c.featured ? ` flag c-${c.slug}` : ""}">${c[h.lang]}</a>`).join("")}
<a href="${prefix(h.lang)}/brief/"${h.active === "brief" ? ' class="on"' : ""}>${t.brief}</a>
</div></nav>
${h.breaking?.length ? `<div class="ticker"><div class="wrap"><b>${t.breaking.toUpperCase()}</b><a href="${articleUrl(h.breaking[0], h.lang)}">${esc(text(h.breaking[0], h.lang).headline)}</a></div></div>` : ""}
<main class="wrap">
${h.body}
</main>
${footer(h.lang)}
${h.geo ? `<script>${GEO_BODY}</script>` : ""}
<script>${FLASH_SCRIPT}</script>
</body></html>`;
}

function footer(lang: Lang) {
  const s = site.social;
  const socials = Object.entries(s).filter(([, v]) => v).map(([k, v]) => `<a href="${v}" rel="me noopener">${k[0].toUpperCase() + k.slice(1)}</a>`).join("");
  return `<footer><div class="wrap cols">
<div><div class="logo" style="color:#fff">V<b>OO</b>M</div><p>${esc(lang === "ar" ? site.taglineAr : site.tagline)}</p><p>© ${new Date().getFullYear()} ${esc(site.publisher.legalName)}. ${esc(site.publisher.address)}${site.publisher.mediaLicence ? ` · ${esc(site.publisher.mediaLicence)}` : ""}</p></div>
<div><h4>${lang === "ar" ? "الأقسام" : "Sections"}</h4>${site.categories.map((c) => `<a href="${prefix(lang)}/${c.slug}/">${c[lang]}</a>`).join("")}</div>
<div><h4>Voom</h4><a href="/about/">About</a><a href="/editorial-standards/">Editorial standards</a><a href="/corrections/">Corrections</a><a href="/advertise/">Advertise</a>${loadMagazines().publications.some((p) => p.title) ? '<a href="/magazines/">Magazines</a>' : ""}<a href="/submit/">Submit your news</a><a href="/contact/">Contact</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a></div>
<div><h4>${lang === "ar" ? "تابعنا" : "Follow"}</h4>${socials}<a href="${prefix(lang)}/rss.xml">RSS</a></div>
</div></footer>`;
}

export function adSlot(slot: "top" | "inArticle" | "sidebar", lang: Lang): string {
  const m = site.monetization;
  // A sponsor booked in the admin panel for today takes the top slot, ahead of AdSense.
  const fromAdmin = slot === "top" ? activeSponsor(loadAds(), dubaiParts().date) : undefined;
  const booked = fromAdmin ?? (slot === "top" && !(m.adsenseClientId && m.adSlots[slot]) ? m.sponsorOfTheDay : null);
  if (booked && /^https:\/\//.test(booked.url)) {
    const sp = booked;
    return `<div class="ad"><a class="house" href="${esc(sp.url)}" rel="sponsored noopener"><strong>${lang === "ar" ? "برعاية" : "Sponsored by"} ${esc(sp.name)}</strong> · ${esc(sp.text)}</a></div>`;
  }
  if (m.adsenseClientId && m.adSlots[slot]) {
    return `<div class="ad"><ins class="adsbygoogle" style="display:block;width:100%" data-ad-client="${m.adsenseClientId}" data-ad-slot="${m.adSlots[slot]}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>`;
  }
  const t = T[lang];
  return `<div class="ad"><a class="house" href="/advertise/"><strong>${t.advertise}</strong> · ${t.advertiseText}</a></div>`;
}

export function newsletterBox(lang: Lang): string {
  const n = site.newsletter, t = T[lang];
  if (!n.formAction) return "";
  return `<div class="news"><h3>${t.newsTitle}</h3><p>${t.newsText}</p><form action="${esc(n.formAction)}" method="post" target="_blank"><input type="email" name="${esc(n.emailFieldName)}" required placeholder="you@example.com" aria-label="Email"><button>${t.subscribe}</button></form></div>`;
}

/** Photo credit line: required by the photo licences, and shown on every image. */
export function credit(a: Article, lang: Lang): string {
  const i = a.image!;
  const lic = i.license_url ? `<a href="${esc(i.license_url)}" rel="nofollow noopener license">${esc(i.license)}</a>` : esc(i.license);
  return `${lang === "ar" ? "الصورة" : "Photo"}: ${i.source_url ? `<a href="${esc(i.source_url)}" rel="nofollow noopener">${esc(i.credit)}</a>` : esc(i.credit)}${(i.provider === "wikimedia" || i.provider === "openverse") && i.license ? ` (${lic})` : ""}`;
}

export function card(a: Article, lang: Lang): string {
  const x = text(a, lang);
  const img = a.image ? `<a href="${articleUrl(a, lang)}" tabindex="-1"><img src="${a.image.thumb}" alt="${esc(lang === "ar" ? a.image.alt_ar : a.image.alt)}" width="600" height="338" loading="lazy" decoding="async"></a>` : "";
  return `<div class="card c-${a.category}${a.image ? " has-img" : ""}">${img}<span class="kicker">${esc(catName(a.category, lang))}</span><h3><a href="${articleUrl(a, lang)}">${esc(x.headline)}</a></h3><p>${esc(x.dek)}</p><time datetime="${a.updated_at}">${formatTime(a.updated_at, lang)}</time></div>`;
}
