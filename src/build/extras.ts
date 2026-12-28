/** Editor-controlled parts of the site: news flash, the year recap, magazines, enquiry form, admin index. */
import { site } from "../lib/config.js";
import { loadAds, loadFlash, loadMagazines, recapIsLive, type Recap, type RecapItem } from "../lib/admin.js";
import type { Article, Lang } from "../lib/types.js";
import { esc } from "../lib/util.js";
import { articleUrl, card, layout, prefix, text } from "./templates.js";

const safeUrl = (u?: string) => (u && (/^https:\/\//.test(u) || /^\/[^/]/.test(u) || u === "/") ? u : "");

/** /flash.json: read by every page a minute at a time, so a flash appears without waiting for page caches. */
export function flashJson(): string {
  const f = loadFlash();
  const live = f.active && f.headline && (!f.expires_at || Date.now() < Date.parse(f.expires_at));
  return JSON.stringify(live ? { ...f, link: safeUrl(f.link) } : { active: false });
}

/** Runs on every page. Builds the flash with textContent only, so editor text can never inject markup. */
export const FLASH_SCRIPT = `(function(){if(!window.fetch)return;var ar=document.documentElement.lang==="ar";fetch("/flash.json?t="+Math.floor(Date.now()/60000)).then(function(r){return r.ok?r.json():null}).then(function(f){if(!f||!f.active||!f.headline)return;if(f.expires_at&&Date.now()>Date.parse(f.expires_at))return;var key="voom-flash-"+(f.updated_at||f.headline),seen;try{seen=sessionStorage.getItem(key)}catch(e){}var h=(ar&&f.headline_ar)||f.headline,t=(ar&&f.text_ar)||f.text||"",label=ar?"عاجل":"BREAKING",more=ar?"اقرأ المزيد":"Read more",home=/^\\/(ar\\/)?$/.test(location.pathname);
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e}
function link(cls,txt){var a=el(f.link?"a":"span",cls,txt);if(f.link)a.href=f.link;return a}
function mark(v){try{sessionStorage.setItem(key,v)}catch(e){}}
function bar(){if(seen==="closed")return;var b=el("div","flash-bar"),w=el("div","wrap");w.appendChild(el("b","",label));var a=link("ft",h);w.appendChild(a);var x=el("button","","×");x.setAttribute("aria-label","Close");x.onclick=function(){b.remove();mark("closed")};w.appendChild(x);b.appendChild(w);var n=document.querySelector("nav.cats");n.parentNode.insertBefore(b,n.nextSibling)}
function takeover(){var s=el("section","flash-big"),a=link("",""),k=el("span","tag",label);a.appendChild(k);a.appendChild(el("h2","",h));if(t)a.appendChild(el("p","",t));if(f.link)a.appendChild(el("span","go",more+" ›"));s.appendChild(a);var m=document.querySelector("main");m.insertBefore(s,m.firstChild)}
function popup(){var o=el("div","flash-pop"),c=el("div","box");c.setAttribute("role","dialog");c.setAttribute("aria-modal","true");c.appendChild(el("span","tag",label));c.appendChild(el("h2","",h));if(t)c.appendChild(el("p","",t));var row=el("div","row");if(f.link){var a=link("go",more);row.appendChild(a)}var x=el("button","",ar?"إغلاق":"Close");function close(){o.remove();mark("popped");seen="popped";bar()}x.onclick=close;o.onclick=function(ev){if(ev.target===o)close()};document.addEventListener("keydown",function(ev){if(ev.key==="Escape"&&o.parentNode)close()});row.appendChild(x);c.appendChild(row);o.appendChild(c);document.body.appendChild(o);x.focus()}
if(f.mode==="popup"&&!seen)popup();else if(f.mode==="takeover"&&home)takeover();else bar()}).catch(function(){})})();`;

const itemText = (i: RecapItem, lang: Lang) => ({ title: (lang === "ar" && i.title_ar) || i.title, body: (lang === "ar" && i.text_ar) || i.text });
function recapCard(i: RecapItem, lang: Lang): string {
  const x = itemText(i, lang), href = safeUrl(i.link) || safeUrl(i.source_url);
  const inner = `${i.image && safeUrl(i.image) ? `<img src="${esc(i.image)}" alt="" width="600" height="338" loading="lazy">` : ""}<div><span class="mo">${esc(i.month)}</span><h3>${esc(x.title)}</h3><p>${esc(x.body)}</p>${i.source_name ? `<small>${lang === "ar" ? "المصدر" : "Source"}: ${esc(i.source_name)}</small>` : ""}${i.image && i.image_credit ? `<small class="cr">${lang === "ar" ? "الصورة" : "Photo"}: ${esc(i.image_credit)}</small>` : ""}</div>`;
  return href ? `<a class="rc" href="${esc(href)}"${href.startsWith("/") ? "" : ' rel="noopener" target="_blank"'}>${inner}</a>` : `<div class="rc">${inner}</div>`;
}

/** Entertainment stories we published in the recap year, newest first. */
const ownStories = (r: Recap, list: Article[], lang: Lang) => list.filter((a) => a.category === "entertainment" && a.published_at.startsWith(String(r.year)) && (lang === "en" || a.ar));

/** The block at the top of the home page. Comes down by itself at recap.until, in the build and in the browser. */
export function recapBlock(r: Recap, list: Article[], lang: Lang): string {
  if (!recapIsLive(r)) return "";
  const own = ownStories(r, list, lang).slice(0, r.items.length ? 4 : 8);
  if (!r.items.length && !own.length) return "";
  const ar = lang === "ar";
  const ownCards = own.map((a) => { const x = text(a, lang); return `<a class="rc" href="${articleUrl(a, lang)}">${a.image ? `<img src="${a.image.thumb}" alt="" width="600" height="338" loading="lazy">` : ""}<div><span class="mo">${ar ? "من فووم" : "From Voom"}</span><h3>${esc(x.headline)}</h3><p>${esc(x.dek)}</p></div></a>`; }).join("");
  return `<section class="recap" id="recap" data-until="${esc(r.until)}"><header><span class="yr">${r.year}</span><div><h2><a href="${prefix(lang)}/${r.year}/">${esc(ar ? r.title_ar : r.title)}</a></h2><p>${esc(ar ? r.intro_ar : r.intro)}</p></div><a class="all" href="${prefix(lang)}/${r.year}/">${ar ? "العام كاملاً" : "The full year"} ›</a></header>
<div class="rail">${r.items.slice(0, 12).map((i) => recapCard(i, lang)).join("")}${ownCards}</div></section>
<script>(function(){var s=document.getElementById("recap");if(s&&Date.now()>Date.parse(s.dataset.until))s.remove()})();</script>`;
}

/** /2026/: the full recap. Stays up as an archive after the home page block comes down. */
export function recapPage(r: Recap, list: Article[], lang: Lang): string {
  const ar = lang === "ar", own = ownStories(r, list, lang);
  const title = ar ? r.title_ar : r.title, intro = ar ? r.intro_ar : r.intro;
  const body = `<div class="recap-page"><span class="kicker">${ar ? "حصاد العام" : "Year in review"}</span><h1>${esc(title)}</h1><p class="dek">${esc(intro)}</p>
${r.items.length ? `<div class="rlist">${r.items.map((i) => recapCard(i, lang)).join("")}</div>` : ""}
${own.length ? `<section class="section"><h2>${ar ? "تغطيتنا للترفيه والسياحة" : "Our entertainment and tourism coverage"}</h2><div class="grid">${own.slice(0, 60).map((a) => card(a, lang)).join("")}</div></section>` : ""}
${r.items.some((i) => i.by === "ai") ? `<p class="disclosure">${ar ? "أُعدّت هذه القائمة بمساعدة الذكاء الاصطناعي ورُوجعت مقابل المصادر المذكورة." : "This list was compiled with AI assistance and checked against the sources named on each item."}</p>` : ""}</div>`;
  return layout({ lang, title: `${title} | ${ar ? site.nameAr : site.name}`, description: intro, path: `${prefix(lang)}/${r.year}/`, body, active: "entertainment" });
}

export function magazinesBlock(lang: Lang): string {
  const pubs = loadMagazines().publications.filter((p) => p.title);
  if (!pubs.length) return "";
  return `<section class="section mags"><h2>${lang === "ar" ? "مجلات ودوريات" : "Magazines and journals"} <a href="/magazines/">${lang === "ar" ? "الكل" : "All"} ›</a></h2><div class="maggrid">${pubs.slice(0, 6).map((p) => `<a class="mag" href="/magazines/#${esc(p.slug)}">${p.cover && safeUrl(p.cover) ? `<img src="${esc(p.cover)}" alt="" loading="lazy">` : `<span class="nocover">${esc(p.title)}</span>`}<b>${esc(p.title)}</b><small>${esc(p.publisher)}</small></a>`).join("")}</div></section>`;
}

export function magazinesPage(): string | undefined {
  const pubs = loadMagazines().publications.filter((p) => p.title);
  if (!pubs.length) return undefined;
  const body = `<div class="page magpage"><span class="kicker">Business</span><h1>Magazines and journals</h1><p class="dek">Business magazines and online journals published with Voom News.</p>
${pubs.map((p) => `<article class="pub" id="${esc(p.slug)}">${p.cover && safeUrl(p.cover) ? `<img src="${esc(p.cover)}" alt="Cover of ${esc(p.title)}" loading="lazy">` : ""}<div><h2>${esc(p.title)}</h2><p class="by">${esc(p.publisher)}</p><p>${esc(p.description)}</p>
${safeUrl(p.url) ? `<p><a class="btn" href="${esc(p.url!)}" rel="noopener" target="_blank">Read the latest issue</a></p>` : ""}
${p.issues.length ? `<ul>${p.issues.filter((i) => safeUrl(i.url)).map((i) => `<li><a href="${esc(i.url)}" rel="noopener" target="_blank">${esc(i.title)}</a> <time>${esc(i.date)}</time></li>`).join("")}</ul>` : ""}</div></article>`).join("")}
<p class="disclosure">Publications on this page are produced by their own publishers. To list a magazine or journal, see <a href="/advertise/">Advertise</a>.</p></div>`;
  return layout({ lang: "en", title: `Magazines and journals | ${site.name}`, description: "Business magazines and online journals published with Voom News.", path: "/magazines/", altPath: "", body, active: "business" });
}

/** Enquiry form for advertisers and publishers. Posts to the form service set in the admin panel. */
export function enquiryForm(): string {
  const action = loadAds().enquiryFormAction;
  if (!/^https:\/\//.test(action)) return "";
  return `<h2>Send an enquiry</h2><form class="enq" action="${esc(action)}" method="post">
<label>Your name<input name="name" required autocomplete="name"></label><label>Company or publication<input name="company" autocomplete="organization"></label>
<label>Email<input type="email" name="email" required autocomplete="email"></label>
<label>I am interested in<select name="interest"><option>Advertising</option><option>Sponsored feature</option><option>Listing a magazine or journal</option><option>Partnership</option><option>Other</option></select></label>
<label class="wide">Message<textarea name="message" rows="5" required></textarea></label><button>Send enquiry</button></form>`;
}

/** /admin/data.json: what the admin panel lists. Held stories are included so an editor can review them. */
export function adminData(all: Article[], heldDrafts: string[]): string {
  return JSON.stringify({
    generated_at: new Date().toISOString(), repository: site.repository ?? "", branch: "main", site: site.url, categories: site.categories,
    articles: all.map((a) => ({ slug: a.slug, path: `content/articles/${a.published_at.slice(0, 4)}/${a.published_at.slice(5, 7)}/${a.slug}.json`, headline: a.en.headline, category: a.category, status: a.status, breaking: a.breaking, locked: !!a.locked, image: !!a.image, published_at: a.published_at, updated_at: a.updated_at, score: a.factcheck?.score })),
    held_drafts: heldDrafts,
  });
}
