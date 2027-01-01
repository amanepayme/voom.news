/** Static site generator: content/ -> dist/. Fast pages, full news SEO, English + Arabic. */
import fs from "node:fs";
import path from "node:path";
import { CONTENT_DIR, OUT_DIR, PUBLIC_DIR, site } from "../lib/config.js";
import { loadHome, loadRecap, loadMagazines } from "../lib/admin.js";
import { loadArticles, loadBriefs } from "../lib/store.js";
import type { Article, Brief, Lang } from "../lib/types.js";
import { esc, formatTime, log } from "../lib/util.js";
import { ogImage } from "./og.js";
import { adminData, enquiryForm, flashJson, magazinesBlock, magazinesPage, recapBlock, recapPage } from "./extras.js";
import { staticPages } from "./pages.js";
import { abs, adSlot, articleUrl, card, catName, credit, layout, newsletterBox, prefix, T, text } from "./templates.js";

const langs: Lang[] = ["en", "ar"];
const write = (rel: string, data: string | Buffer) => {
  const p = path.join(OUT_DIR, rel.endsWith("/") ? rel + "index.html" : rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, data);
};

const org = {
  "@type": "NewsMediaOrganization", "@id": site.url + "/#org", name: site.name, url: site.url + "/",
  logo: { "@type": "ImageObject", url: abs("/og/logo.png"), width: 600, height: 315 },
  sameAs: Object.values(site.social).filter(Boolean), email: site.publisher.email,
  publishingPrinciples: abs("/editorial-standards/"), correctionsPolicy: abs("/corrections/"), foundingDate: site.publisher.foundingDate,
};

function articlePage(a: Article, lang: Lang, related: Article[]): string {
  const x = text(a, lang), t = T[lang];
  const url = articleUrl(a, lang);
  const ogPath = `/og/${a.slug}.png`;
  const paras = (ps: string[]) => ps.map((p) => `<p>${esc(p)}</p>`).join("");
  const shareUrl = encodeURIComponent(abs(url)), shareText = encodeURIComponent(x.headline);
  const jsonld = [
    {
      "@context": "https://schema.org", "@type": "NewsArticle", headline: x.headline, description: x.meta_description,
      image: a.image ? [abs(a.image.file), abs(ogPath)] : [abs(ogPath)], datePublished: a.published_at, dateModified: a.updated_at, inLanguage: lang,
      mainEntityOfPage: abs(url), articleSection: catName(a.category, "en"), keywords: x.keywords.join(", "),
      author: site.editorInChief.name ? { "@type": "Person", name: site.editorInChief.name, url: abs("/about/") } : { "@type": "Organization", name: `${site.name} Newsroom`, url: abs("/about/") },
      publisher: org, isAccessibleForFree: true,
      citation: a.sources.map((s) => ({ "@type": "CreativeWork", name: s.name, url: s.url })),
    },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: t.home, item: abs(prefix(lang) + "/") },
      { "@type": "ListItem", position: 2, name: catName(a.category, lang), item: abs(`${prefix(lang)}/${a.category}/`) },
      { "@type": "ListItem", position: 3, name: x.headline, item: abs(url) },
    ] },
  ];
  const lastUpdate = a.updates.at(-1);
  const body = `<div class="crumbs"><a href="${prefix(lang)}/">${t.home}</a> › <a href="${prefix(lang)}/${a.category}/">${esc(catName(a.category, lang))}</a></div>
<article class="story">
<span class="kicker">${a.breaking ? t.breaking + " · " : ""}${esc(catName(a.category, lang))}</span>
<h1>${esc(x.headline)}</h1>
<p class="dek">${esc(x.dek)}</p>
<div class="meta"><span>${t.published}: <time datetime="${a.published_at}">${formatTime(a.published_at, lang)}</time></span>${a.updated_at !== a.published_at ? `<span>${t.updated}: <time datetime="${a.updated_at}">${formatTime(a.updated_at, lang)}</time></span>` : ""}<span>${esc(site.editorInChief.name || (lang === "ar" ? "فريق تحرير فووم" : "Voom Newsroom"))}</span></div>
${a.image ? `<figure class="hero"><img src="${a.image.file}" alt="${esc(lang === "ar" ? a.image.alt_ar : a.image.alt)}" width="1200" height="675" fetchpriority="high"><figcaption>${esc(lang === "ar" ? a.image.caption_ar : a.image.caption)} <span>${credit(a, lang)}</span></figcaption></figure>` : ""}
<section class="v30"><h2>${t.v30}</h2><ul class="points">${x.key_points.map((k) => `<li>${esc(k)}</li>`).join("")}</ul></section>
${lastUpdate && lang === "en" ? `<div class="updates"><b>${t.updated}:</b> ${esc(lastUpdate.note)}</div>` : ""}
<h2>${t.what}</h2>${paras(x.what_happened)}
${adSlot("inArticle", lang)}
<h2>${t.why}</h2>${paras(x.why_it_matters)}
<h2>${t.next}</h2>${paras(x.whats_next)}
<div class="share"><a href="https://wa.me/?text=${shareText}%20${shareUrl}" rel="noopener">WhatsApp</a><a href="https://x.com/intent/post?text=${shareText}&url=${shareUrl}" rel="noopener">X</a><a href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" rel="noopener">Facebook</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}" rel="noopener">LinkedIn</a><a href="https://t.me/share/url?url=${shareUrl}&text=${shareText}" rel="noopener">Telegram</a></div>
<div class="sources"><strong>${t.sources}:</strong> ${a.sources.map((s) => `<a href="${esc(s.url)}" rel="nofollow noopener" target="_blank">${esc(s.name)}</a>`).join(" · ")}</div>
${a.updates.length && lang === "en" ? `<div class="sources">${a.updates.map((u) => `<div>${formatTime(u.at, lang)}: ${esc(u.note)}</div>`).join("")}</div>` : ""}
<p class="disclosure">${t.disclosure} <a href="/corrections/">${t.corrections}</a>.</p>
${newsletterBox(lang)}
</article>
${related.length ? `<section class="section"><h2>${t.more}: ${esc(catName(a.category, lang))}</h2><div class="grid">${related.map((r) => card(r, lang)).join("")}</div></section>` : ""}`;
  const hasAr = !!a.ar;
  return layout({ lang, title: `${x.headline} | ${lang === "ar" ? site.nameAr : site.name}`, description: x.meta_description, path: url,
    altPath: hasAr ? articleUrl(a, lang === "en" ? "ar" : "en") : "", image: ogPath, type: "article", jsonld, body, active: a.category });
}

function homePage(list: Article[], lang: Lang, brief?: Brief): string {
  const t = T[lang];
  const pool = lang === "ar" ? list.filter((a) => a.ar) : list;
  const breaking = pool.filter((a) => a.breaking && Date.now() - Date.parse(a.updated_at) < 6 * 3600_000);
  if (!pool.length) return layout({ lang, title: `${site.name}: ${site.tagline}`, description: site.tagline, path: prefix(lang) + "/", body: `<div class="empty"><h1>${esc(site.name)}</h1><p>${t.empty}</p></div>`, active: "home" });
  const img = (a: Article, cls = "") => a.image ? `<img${cls ? ` class="${cls}"` : ""} src="${a.image.file}" alt="${esc(lang === "ar" ? a.image.alt_ar : a.image.alt)}" width="1200" height="675" loading="lazy">` : "";

  // 1. Two front pages in one: a World block and a UAE block. Each has its top story as a hero plus an
  //    "at a glance" row. The visitor's location decides which comes first (see the script in layout()).
  const featuredCats = new Set(site.categories.filter((c) => c.featured).map((c) => c.slug));
  const GCC = ["AE", "SA", "QA", "KW", "BH", "OM"];
  const isUae = (a: Article) => a.category === "uae" || (a.countries.includes("AE") && !featuredCats.has(a.category) && a.category !== "world" && a.category !== "gcc");
  const isWorld = (a: Article) => a.category === "world" || (!featuredCats.has(a.category) && a.category !== "gcc" && !a.countries.some((c) => GCC.includes(c)));
  const used = new Set<Article>();
  const pinned = loadHome().pinned_slug;
  const edition = (kind: "uae" | "world", label: string, match: (a: Article) => boolean) => {
    const items = pool.filter((a) => match(a) && !used.has(a));
    // An editor's pinned story leads its edition; otherwise fresh breaking news, otherwise the newest story.
    const lead = items.find((a) => a.slug === pinned) ?? items.find((a) => a.breaking && breaking.includes(a)) ?? items[0];
    if (!lead) return "";
    const glance = items.filter((a) => a !== lead).slice(0, 4);
    [lead, ...glance].forEach((a) => used.add(a));
    const lx = text(lead, lang);
    return `<section class="ed ed-${kind}"><h2 class="edh"><span>${label}</span></h2>
<div class="hero-lead${lead.image ? "" : " noimg"}"><a href="${articleUrl(lead, lang)}">
${lead.image ? `<img src="${lead.image.file}" alt="${esc(lang === "ar" ? lead.image.alt_ar : lead.image.alt)}" width="1200" height="675">` : ""}
<div class="hl"><span class="tag">${lead.breaking ? t.breaking : t.top}</span><span class="kicker">${label}</span>
<h2>${esc(lx.headline)}</h2><p>${esc(lx.dek)}</p></div></a>
<ul class="points row">${lx.key_points.map((k) => `<li>${esc(k)}</li>`).join("")}</ul></div>
${glance.length ? `<div class="glance"><h3>${label}: ${t.glance}</h3><div class="grid">${glance.map((a) => card(a, lang)).join("")}</div></div>` : ""}
</section>`;
  };
  const worldBlock = edition("world", t.world, isWorld);
  const uaeBlock = edition("uae", t.uae, isUae);
  const lead = pool[0];
  const hero = `<div class="switch" hidden><span>${t.edition}</span><button data-ed="uae">${t.uae}</button><button data-ed="world">${t.world}</button></div>
<div class="editions">${worldBlock}${uaeBlock}</div>`;

  // 2. Flagship sections (Fintech, Entertainment): side by side, straight after the main story.
  const spotlight = site.categories.filter((c) => c.featured).map((c) => {
    const items = pool.filter((a) => a.category === c.slug && a !== lead).slice(0, 4);
    items.forEach((a) => used.add(a));
    const [first, ...rest] = items;
    return `<section class="spot c-${c.slug}"><header><h2><a href="${prefix(lang)}/${c.slug}/">${c[lang]}</a></h2><p>${esc((lang === "ar" ? c.blurbAr : c.blurb) ?? "")}</p><a class="all" href="${prefix(lang)}/${c.slug}/">${t.more} ›</a></header>
${first ? `<a class="first" href="${articleUrl(first, lang)}">${img(first)}<h3>${esc(text(first, lang).headline)}</h3><p>${esc(text(first, lang).dek)}</p></a>
<div class="rest">${rest.map((a) => `<a href="${articleUrl(a, lang)}"${a.image ? ' class="wi"' : ""}>${a.image ? `<img src="${a.image.thumb}" alt="" width="600" height="338" loading="lazy">` : ""}<span>${esc(text(a, lang).headline)}</span><time datetime="${a.updated_at}">${formatTime(a.updated_at, lang)}</time></a>`).join("")}</div>` : `<p class="soon">${t.soon}</p>`}
</section>`;
  }).join("");

  // 3. Latest, then every other section.
  const latest = pool.filter((a) => !used.has(a)).slice(0, 8);
  const sections = site.categories.filter((c) => !c.featured).map((c) => {
    const items = pool.filter((a) => a.category === c.slug && a !== lead).slice(0, 4);
    return items.length ? `<section class="section"><h2>${c[lang]} <a href="${prefix(lang)}/${c.slug}/">${t.more} ›</a></h2><div class="grid">${items.map((a) => card(a, lang)).join("")}</div></section>` : "";
  }).join("");
  const briefBlock = brief ? `<section class="section brief"><h2>${esc(brief[lang]?.title ?? brief.en.title)} <a href="${prefix(lang)}/brief/${brief.date}/">${t.more} ›</a></h2><p>${esc(brief[lang]?.intro ?? brief.en.intro)}</p></section>` : "";
  const body = `${recapBlock(loadRecap(), list, lang)}${hero}
<div class="spots">${spotlight}</div>
${adSlot("top", lang)}
${latest.length ? `<section class="section"><h2>${t.latest}</h2><div class="grid">${latest.map((a) => card(a, lang)).join("")}</div></section>` : ""}
${briefBlock}${newsletterBox(lang)}${sections}`;
  const jsonld = [{ "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: site.url + "/", inLanguage: lang, publisher: org }, { "@context": "https://schema.org", ...org }];
  return layout({ lang, title: lang === "ar" ? `${site.nameAr}: ${site.taglineAr}` : `${site.name}: UAE and world news, fast and clear`, description: lang === "ar" ? site.taglineAr : `${site.tagline} World news and breaking news from Dubai, Abu Dhabi, the UAE and the Gulf, plus fintech, entertainment and property, updated every six hours.`, path: prefix(lang) + "/", jsonld, body, active: "home", breaking, geo: true });
}

function categoryPage(slug: string, list: Article[], lang: Lang): string {
  const name = catName(slug, lang);
  const items = list.filter((a) => a.category === slug && (lang === "en" || a.ar)).slice(0, 60);
  const body = `<section class="section"><h1>${esc(name)}</h1>${adSlot("top", lang)}${slug === "business" ? magazinesBlock(lang) : ""}${items.length ? `<div class="grid">${items.map((a) => card(a, lang)).join("")}</div>` : `<p class="empty">${T[lang].empty}</p>`}</section>`;
  const desc = lang === "ar" ? `آخر أخبار ${name} من فووم نيوز.` : `The latest ${name} news for the UAE and Gulf from Voom News, updated every six hours.`;
  return layout({ lang, title: `${name} | ${lang === "ar" ? site.nameAr : site.name}`, description: desc, path: `${prefix(lang)}/${slug}/`, body, active: slug });
}

function briefPage(b: Brief, bySlug: Map<string, Article>, lang: Lang): string {
  const x = b[lang] ?? b.en;
  const body = `<div class="page brief"><span class="kicker">${T[lang].brief}</span><h1>${esc(x.title)}</h1><p class="dek">${esc(x.intro)}</p>${adSlot("top", lang)}<ol>${x.items.map((i) => { const a = bySlug.get(i.slug); return a ? `<li><a href="${articleUrl(a, lang)}">${esc(text(a, lang).headline)}</a><br>${esc(i.line)}</li>` : ""; }).join("")}</ol>${newsletterBox(lang)}</div>`;
  return layout({ lang, title: `${x.title} | ${lang === "ar" ? site.nameAr : site.name}`, description: x.intro, path: `${prefix(lang)}/brief/${b.date}/`, body, active: "brief" });
}

function rss(list: Article[], lang: Lang): string {
  const items = list.filter((a) => lang === "en" || a.ar).slice(0, 50);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${esc(lang === "ar" ? site.nameAr : site.name)}</title><link>${abs(prefix(lang) + "/")}</link><description>${esc(lang === "ar" ? site.taglineAr : site.tagline)}</description><language>${lang}</language>
<atom:link href="${abs(prefix(lang) + "/rss.xml")}" rel="self" type="application/rss+xml"/>
${items.map((a) => { const x = text(a, lang); return `<item><title>${esc(x.headline)}</title><link>${abs(articleUrl(a, lang))}</link><guid isPermaLink="true">${abs(articleUrl(a, lang))}</guid><pubDate>${new Date(a.published_at).toUTCString()}</pubDate><category>${esc(catName(a.category, lang))}</category><description>${esc(x.dek)}</description></item>`; }).join("\n")}
</channel></rss>`;
}

function sitemaps(list: Article[], briefs: Brief[]) {
  const urls: { loc: string; lastmod: string; alt?: string }[] = [];
  for (const l of langs) {
    urls.push({ loc: abs(prefix(l) + "/"), lastmod: list[0]?.updated_at ?? new Date().toISOString() });
    for (const c of site.categories) urls.push({ loc: abs(`${prefix(l)}/${c.slug}/`), lastmod: list.find((a) => a.category === c.slug)?.updated_at ?? new Date().toISOString() });
  }
  for (const p of staticPages) urls.push({ loc: abs(`/${p.slug}/`), lastmod: site.publisher.foundingDate });
  for (const b of briefs) for (const l of langs) urls.push({ loc: abs(`${prefix(l)}/brief/${b.date}/`), lastmod: b.created_at });
  const pages = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join("\n")}\n</urlset>`;
  const arts = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${list.flatMap((a) => (a.ar ? langs : (["en"] as Lang[])).map((l) => `<url><loc>${abs(articleUrl(a, l))}</loc><lastmod>${a.updated_at}</lastmod>${a.ar ? langs.map((x) => `<xhtml:link rel="alternate" hreflang="${x}" href="${abs(articleUrl(a, x))}"/>`).join("") : ""}</url>`)).join("\n")}\n</urlset>`;
  // Google News sitemap: only articles from the last 48 hours.
  const fresh = list.filter((a) => Date.now() - Date.parse(a.published_at) < 48 * 3600_000);
  const news = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${fresh.flatMap((a) => (a.ar ? langs : (["en"] as Lang[])).map((l) => `<url><loc>${abs(articleUrl(a, l))}</loc><news:news><news:publication><news:name>${esc(l === "ar" ? site.nameAr : site.name)}</news:name><news:language>${l}</news:language></news:publication><news:publication_date>${a.published_at}</news:publication_date><news:title>${esc(text(a, l).headline)}</news:title></news:news></url>`)).join("\n")}\n</urlset>`;
  const index = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["sitemap-pages.xml", "sitemap-articles.xml"].map((s) => `<sitemap><loc>${abs("/" + s)}</loc></sitemap>`).join("")}</sitemapindex>`;
  write("sitemap.xml", index); write("sitemap-pages.xml", pages); write("sitemap-articles.xml", arts); write("sitemap-news.xml", news);
}

function main() {
  const t0 = Date.now();
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.cpSync(PUBLIC_DIR, OUT_DIR, { recursive: true });
  const everything = loadArticles();
  const list = everything.filter((a) => a.status === "published");
  const briefs = loadBriefs();
  const bySlug = new Map(list.map((a) => [a.slug, a]));
  const recap = loadRecap();
  // Copy only images referenced from published articles or public editor content.
  // Never copy the entire content/images directory (it may contain draft artwork).
  const referenced = [...list.flatMap(a => a.image ? [a.image.file, a.image.thumb] : []),
    ...recap.items.map(i => i.image), ...loadMagazines().publications.map(p => p.cover)];
  for (const ref of new Set(referenced)) {
    if (!ref || !/^\/images\/[a-zA-Z0-9._/-]+$/.test(ref) || ref.split("/").some(p => p === ".." || p === ".")) continue;
    const from = path.join(CONTENT_DIR, ref), to = path.join(OUT_DIR, ref);
    if (!fs.existsSync(from) || !fs.lstatSync(from).isFile() || !fs.realpathSync(from).startsWith(fs.realpathSync(CONTENT_DIR) + path.sep)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to);
  }

  // Social cards.
  write("og/default.png", ogImage(site.tagline, "uae", site.name));
  write("og/logo.png", ogImage("UAE & GCC news", "uae", "Voom News"));
  for (const a of list.filter((x) => Date.now() - Date.parse(x.updated_at) < 45 * 86400_000)) {
    try { const photo = a.image ? path.join(CONTENT_DIR, a.image.file) : undefined;
      write(`og/${a.slug}.png`, ogImage(a.en.headline, a.category, catName(a.category, "en"), photo && fs.existsSync(photo) ? fs.readFileSync(photo) : undefined)); } catch (e) { log(`OG failed ${a.slug}: ${(e as Error).message}`); }
  }

  for (const lang of langs) {
    write(prefix(lang) + "/", homePage(list, lang, briefs[0]));
    // Every section in the menu, plus any section an editor removed that still has stories (so old links keep working).
    for (const slug of new Set([...site.categories.map((c) => c.slug), ...list.map((a) => a.category)])) write(`${prefix(lang)}/${slug}/`, categoryPage(slug, list, lang));
    write(`${prefix(lang)}/${recap.year}/`, recapPage(recap, list, lang));
    for (const a of list) {
      if (lang === "ar" && !a.ar) continue;
      const related = list.filter((r) => r.category === a.category && r !== a && (lang === "en" || r.ar)).slice(0, 4);
      write(articleUrl(a, lang), articlePage(a, lang, related));
    }
    for (const b of briefs) write(`${prefix(lang)}/brief/${b.date}/`, briefPage(b, bySlug, lang));
    const briefIndex = briefs.length ? briefPage(briefs[0], bySlug, lang) : layout({ lang, title: T[lang].brief, description: T[lang].empty, path: `${prefix(lang)}/brief/`, body: `<div class="empty">${T[lang].empty}</div>`, active: "brief" });
    write(`${prefix(lang)}/brief/`, briefIndex.replace(/<link rel="canonical" href="[^"]+">/, `<link rel="canonical" href="${abs(`${prefix(lang)}/brief/${briefs[0]?.date ?? ""}${briefs[0] ? "/" : ""}`)}">`));
    write(`${prefix(lang)}/rss.xml`, rss(list, lang));
  }
  for (const p of staticPages) {
    write(`/${p.slug}/`, layout({ lang: "en", title: `${p.title} | ${site.name}`, description: p.description, path: `/${p.slug}/`, altPath: "", body: `<div class="page"><h1>${esc(p.title)}</h1>${p.html}${p.slug === "advertise" || p.slug === "submit" ? enquiryForm() : ""}</div>` }));
  }
  const mags = magazinesPage();
  if (mags) write("/magazines/", mags);
  write("flash.json", flashJson());
  write("admin/data.json", adminData(list));
  write("404.html", layout({ lang: "en", title: `Page not found | ${site.name}`, description: "Page not found", path: "/404.html", altPath: "", noindex: true, body: `<div class="empty"><h1>Page not found</h1><p><a href="/">Go to the homepage</a></p></div>` }));
  sitemaps(list, briefs);
  write("manifest.webmanifest", JSON.stringify({ name: site.name, short_name: site.shortName, start_url: "/", display: "standalone", background_color: "#0e0f12", theme_color: "#0e0f12", icons: [{ src: "/favicon.svg", sizes: "any", type: "image/svg+xml" }] }));
  if (site.monetization.adsenseClientId) write("ads.txt", `google.com, ${site.monetization.adsenseClientId.replace("ca-", "")}, DIRECT, f08c47fec0942fa0\n`);
  log(`Built ${list.length} articles, ${briefs.length} briefs into ${OUT_DIR} in ${Date.now() - t0}ms`);
}

main();
