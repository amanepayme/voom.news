/**
 * Photo Desk. Finds a legally usable photo for each story and has a Photo Editor (Claude, with vision)
 * choose it. Sources, in order:
 *   1. Wikimedia Commons: real places, buildings, officials, events. Only CC0 / public domain / CC BY / CC BY-SA.
 *   2. Openverse: openly licensed photos from Flickr and other libraries (same licence rules).
 *   3. Pexels (if PEXELS_API_KEY is set): free stock for general topics.
 * Every attempt is recorded in content/state/photo-log.json so a missing photo can be explained.
 * Never takes photos from other news sites. No suitable photo -> the story runs with the branded graphic card.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type Anthropic from "@anthropic-ai/sdk";
import { arr, askJSON, bool, int, obj, str } from "../lib/claude.js";
import { CONTENT_DIR, newsroom } from "../lib/config.js";
import { loadArticles, readState, saveArticle, writeState } from "../lib/store.js";
import type { ArticleImage, ArticleText } from "../lib/types.js";
import { log } from "../lib/util.js";
import { HOUSE_STYLE } from "./style.js";

const UA = "VoomNewsBot/1.0 (https://voom.news/about/; newsroom@voom.news)";
const COMMONS = process.env.COMMONS_API ?? "https://commons.wikimedia.org/w/api.php";
const OPENVERSE = process.env.OPENVERSE_API ?? "https://api.openverse.org/v1/images/";
const PEXELS = process.env.PEXELS_API ?? "https://api.pexels.com/v1/search";
const OK_LICENSE = /^(cc0|public domain|pd\b|cc[ -]by(-sa)?[ -]\d)/i;

interface Candidate { provider: "wikimedia" | "openverse" | "pexels"; thumbUrl: string; fullUrl: string; title: string; description: string; credit: string; license: string; license_url: string; source_url: string }

// Photo libraries throttle bursts, so requests to each host go one at a time, with retries.
const lanes = new Map<string, Promise<unknown>>();
async function politeFetch(url: string | URL, headers: Record<string, string>, timeoutMs: number): Promise<Response> {
  const host = new URL(url).host;
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok || attempt >= 3 || (res.status !== 429 && res.status < 500)) return res;
      const wait = Math.min(Number(res.headers.get("retry-after")) * 1000 || 1500 * 2 ** attempt, 10000);
      await new Promise((r) => setTimeout(r, wait));
    }
  };
  const next = (lanes.get(host) ?? Promise.resolve()).catch(() => undefined).then(() => new Promise((r) => setTimeout(r, 120))).then(run);
  lanes.set(host, next);
  return next;
}

const strip = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

async function searchCommons(query: string): Promise<Candidate[]> {
  const u = new URL(COMMONS);
  u.search = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrsearch: `${query} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "8",
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1280", origin: "*",
  }).toString();
  const res = await politeFetch(u, { "user-agent": UA }, 15000);
  if (!res.ok) throw new Error(`Commons HTTP ${res.status}`);
  const pages = Object.values(((await res.json()) as { query?: { pages?: Record<string, any> } }).query?.pages ?? {});
  const out: Candidate[] = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0], m = ii?.extmetadata ?? {};
    const license = strip(m.LicenseShortName?.value ?? "");
    if (!ii || !/^image\/(jpeg|png)$/.test(ii.mime) || ii.width < 800 || ii.width / ii.height < 1 || ii.width / ii.height > 3 || !OK_LICENSE.test(license)) continue;
    const artist = strip(m.Artist?.value ?? "").slice(0, 60) || "Unknown author";
    out.push({
      provider: "wikimedia", thumbUrl: ii.thumburl ?? ii.url, fullUrl: ii.thumburl ?? ii.url,
      title: String(p.title).replace(/^File:/, ""), description: strip(m.ImageDescription?.value ?? "").slice(0, 300),
      credit: `${artist} / Wikimedia Commons`, license, license_url: m.LicenseUrl?.value ?? "", source_url: ii.descriptionurl,
    });
  }
  return out;
}

async function searchOpenverse(query: string): Promise<Candidate[]> {
  const u = new URL(OPENVERSE);
  u.search = new URLSearchParams({ q: query, license: "by,by-sa,cc0,pdm", aspect_ratio: "wide", size: "large", page_size: "6", mature: "false" }).toString();
  const res = await politeFetch(u, { "user-agent": UA }, 15000);
  if (!res.ok) throw new Error(`Openverse HTTP ${res.status}`);
  const results = ((await res.json()) as { results?: any[] }).results ?? [];
  const out: Candidate[] = [];
  for (const r of results) {
    if (!r.url || r.source === "wikimedia" || (r.width && r.width < 800)) continue;
    const license = r.license === "cc0" ? "CC0" : r.license === "pdm" ? "Public domain" : `CC ${String(r.license).toUpperCase()} ${r.license_version ?? ""}`.trim();
    if (!OK_LICENSE.test(license)) continue;
    out.push({
      provider: "openverse", thumbUrl: r.url, fullUrl: r.url, title: String(r.title ?? query), description: (r.tags ?? []).slice(0, 8).map((t: any) => t.name).join(", "),
      credit: `${String(r.creator ?? "Unknown author").slice(0, 60)} / ${r.source === "flickr" ? "Flickr" : r.source ?? "Openverse"}`, license, license_url: r.license_url ?? "", source_url: r.foreign_landing_url ?? r.url,
    });
  }
  return out;
}

async function searchPexels(query: string): Promise<Candidate[]> {
  if (!process.env.PEXELS_API_KEY) return [];
  const res = await fetch(`${PEXELS}?query=${encodeURIComponent(query)}&orientation=landscape&per_page=5`, { headers: { authorization: process.env.PEXELS_API_KEY }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Pexels HTTP ${res.status}`);
  const photos = ((await res.json()) as { photos?: any[] }).photos ?? [];
  return photos.map((p) => ({
    provider: "pexels" as const, thumbUrl: p.src.large, fullUrl: p.src.large2x, title: p.alt || query, description: p.alt ?? "",
    credit: `${p.photographer} / Pexels`, license: "Pexels License", license_url: "https://www.pexels.com/license/", source_url: p.url,
  }));
}

const downloads = new Map<string, Promise<Buffer>>();
function download(url: string): Promise<Buffer> {
  let d = downloads.get(url);
  if (!d) {
    d = politeFetch(url, { "user-agent": UA }, 25000).then(async (res) => {
      if (!res.ok) throw new Error(`Image HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    });
    downloads.set(url, d);
    if (downloads.size > 60) downloads.delete(downloads.keys().next().value as string);
  }
  return d;
}

/** One line per attempt, newest first, saved by flushPhotoLog(). */
interface PhotoLogEntry { at: string; slug: string; queries: string[]; found: Record<string, number>; errors: string[]; previews_ok: number; result: string }
const photoLog: PhotoLogEntry[] = [];
export function flushPhotoLog() {
  if (!photoLog.length) return;
  writeState("photo-log", [...photoLog.splice(0).reverse(), ...readState<PhotoLogEntry[]>("photo-log", [])].slice(0, 150));
}

interface Pick { choice: number; is_generic_stock: boolean; alt: string; alt_ar: string; caption: string; caption_ar: string; reason: string }

export async function findPhoto(slug: string, publishedAt: string, article: ArticleText, queries: string[]): Promise<ArticleImage | undefined> {
  const entry: PhotoLogEntry = { at: new Date().toISOString(), slug, queries: [], found: {}, errors: [], previews_ok: 0, result: "" };
  photoLog.push(entry);
  const done = (result: string) => { entry.result = result; log(`Photo Desk ${slug}: ${result}`); return undefined; };

  // Library search is literal, so long queries find nothing: also try each query cut to its first two words.
  const clean = queries.map((q) => q.trim()).filter(Boolean).slice(0, 3);
  const short = clean.map((q) => q.split(/\s+/).slice(0, 2).join(" ")).filter((q) => !clean.includes(q));
  const found: Candidate[] = [];
  for (const batch of [clean, short]) {
    const qs = batch.filter((q, i) => batch.indexOf(q) === i);
    if (!qs.length) continue;
    entry.queries.push(...qs);
    const results = await Promise.all(qs.flatMap((q) => [searchCommons(q), searchOpenverse(q), searchPexels(q)].map((p) => p.catch((e) => { entry.errors.push(`${q}: ${e.message}`); return [] as Candidate[]; }))));
    found.push(...results.flat());
    if (found.length >= 4) break;
  }
  const unique = found.filter((c, i) => found.findIndex((x) => x.fullUrl === c.fullUrl) === i);
  for (const c of unique) entry.found[c.provider] = (entry.found[c.provider] ?? 0) + 1;
  // Keep a mix of libraries in front of the Photo Editor.
  const byProvider = ["wikimedia", "openverse", "pexels"].map((p) => unique.filter((c) => c.provider === p));
  const candidates: Candidate[] = [];
  for (let i = 0; candidates.length < 8 && byProvider.some((l) => l[i]); i++) for (const l of byProvider) if (l[i] && candidates.length < 8) candidates.push(l[i]);
  if (!candidates.length) return done("no candidates found in any library");

  // Small previews for the Photo Editor to look at.
  const previews = await Promise.all(candidates.map(async (c) => {
    try { return (await sharp(await download(c.thumbUrl)).resize(512, 512, { fit: "inside" }).jpeg({ quality: 70 }).toBuffer()).toString("base64"); }
    catch (e) { entry.errors.push(`preview ${c.provider}: ${(e as Error).message}`); return null; }
  }));
  const usable = candidates.map((c, i) => ({ c, b64: previews[i] })).filter((x): x is { c: Candidate; b64: string } => !!x.b64);
  entry.previews_ok = usable.length;
  if (!usable.length) return done("candidates found but none could be downloaded");

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  usable.forEach((u, i) => {
    content.push({ type: "text", text: `PHOTO ${i} | ${u.c.provider} | title: ${u.c.title} | description: ${u.c.description || "(none)"} | licence: ${u.c.license}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: u.b64 } });
  });
  content.push({ type: "text", text: `STORY\nHeadline: ${article.headline}\n${article.dek}\nKey points: ${article.key_points.join(" ")}\n
Choose the one photo that best illustrates this story, or -1 if none is suitable.
Readers expect a picture with every story, so pick one whenever an honest choice exists. A general view of the city, country, landmark, institution or kind of object in the story is a good choice (for example a Dubai skyline for a Dubai budget story, a cargo ship at sea for a shipping story), because the caption will say plainly that it is a file photo or an illustrative image. Choose -1 only when every photo breaks a rule below or has nothing to do with the story.
A photo is suitable only if ALL of these hold:
- It truthfully shows the place, building, organisation, object or public figure the story is about, or is a clearly generic image of the topic. It must not make readers think it shows the news event itself.
- No private individuals as the subject, no children, no accident or crime scenes, no flags or religious sites used carelessly, nothing embarrassing or disrespectful to people, rulers, religions or national symbols.
- A public figure only if the description confirms who it is and the story is about them.
- Sharp, well lit, landscape, no watermarks, text overlays, maps, logos-only images, diagrams or scans.
Then write:
- caption: one honest line. Start with "File photo:" for a real place/person/object (e.g. "File photo: A Dubai Metro train at Burj Khalifa station.") or "Illustrative image:" for generic stock. Use only what the description confirms.
- alt: plain description of what is visible, under 120 characters.
- caption_ar and alt_ar: the same in Arabic ("صورة أرشيفية:" / "صورة تعبيرية:").` });

  const pick = await askJSON<Pick>({
    system: HOUSE_STYLE + "\n\nYou are the Photo Editor. You choose pictures that are accurate, respectful and never misleading. You find an honest picture for most stories, and reject a photo only for a real reason.",
    agent: "photo",
    effort: newsroom.effort.translator,
    schema: obj({ choice: int("index of the chosen photo, or -1 for none"), is_generic_stock: bool(), alt: str(), alt_ar: str(), caption: str(), caption_ar: str(), reason: str("one sentence") }),
    prompt: content,
  });
  const chosen = usable[pick.choice]?.c;
  if (!chosen) return done(`Photo Editor chose none of ${usable.length}: ${pick.reason}`);

  // Crop to 16:9 around the most interesting area, and save article + card sizes.
  const [y, m] = publishedAt.slice(0, 7).split("-");
  const dir = path.join(CONTENT_DIR, "images", y, m);
  fs.mkdirSync(dir, { recursive: true });
  const full = await download(chosen.fullUrl);
  await sharp(full).resize(1200, 675, { fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 76, mozjpeg: true }).toFile(path.join(dir, `${slug}.jpg`));
  await sharp(full).resize(600, 338, { fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 72, mozjpeg: true }).toFile(path.join(dir, `${slug}-thumb.jpg`));
  entry.result = `chose ${chosen.provider} "${chosen.title}" (${chosen.license})`;
  log(`Photo Desk ${slug}: ${entry.result}`);
  return {
    file: `/images/${y}/${m}/${slug}.jpg`, thumb: `/images/${y}/${m}/${slug}-thumb.jpg`,
    kind: pick.is_generic_stock || chosen.provider !== "wikimedia" ? "illustrative" : "file_photo",
    alt: pick.alt, alt_ar: pick.alt_ar, caption: pick.caption, caption_ar: pick.caption_ar,
    credit: chosen.credit, license: chosen.license, license_url: chosen.license_url, source_url: chosen.source_url, provider: chosen.provider,
  };
}


/** Search queries for a story that has none stored (older stories, or a retry with fresh ideas). */
export async function photoQueries(article: ArticleText, avoid: string[] = []): Promise<string[]> {
  const r = await askJSON<{ queries: string[] }>({
    system: HOUSE_STYLE + "\n\nYou are the Photo Desk researcher. You suggest search terms for free photo libraries.",
    agent: "photo",
    effort: newsroom.effort.translator,
    schema: obj({ queries: arr(str(), "3 search queries") }),
    prompt: `Headline: ${article.headline}\n${article.dek}\n
Give 3 photo-library search queries in English for a picture to run with this story.
- 1 to 3 words each. Libraries match words literally, so name one concrete thing: a landmark, city, building, organisation, vehicle or object.
- First the most specific real thing in the story (e.g. "Burj Khalifa", "Strait of Hormuz", "Emirates A380"), then a broader place ("Dubai skyline", "Riyadh"), then a generic object ("oil tanker", "cricket stadium").
- Never the event itself, and no private individuals.${avoid.length ? `\n- These found nothing usable, so do not repeat them: ${avoid.join(", ")}` : ""}`,
  });
  return r.queries.slice(0, 3);
}

/** Give recent published stories that have no picture another try (at most twice per story). */
export async function backfillPhotos(limit: number, maxAgeHours = 72): Promise<number> {
  const cutoff = Date.now() - maxAgeHours * 3600_000;
  const todo = loadArticles().filter((a) => a.status === "published" && !a.image && (a.photo_tries ?? 0) < 2 && Date.parse(a.published_at) > cutoff).slice(0, limit);
  let added = 0;
  for (const a of todo) {
    try {
      const queries = a.image_queries?.length && !a.photo_tries ? a.image_queries : await photoQueries(a.en, a.image_queries);
      const image = await findPhoto(a.slug, a.published_at, a.en, queries);
      saveArticle({ ...a, image, image_queries: queries, photo_tries: (a.photo_tries ?? 0) + 1 });
      if (image) added++;
    } catch (e) { log(`Photo backfill failed for ${a.slug}:`, (e as Error).message); }
  }
  flushPhotoLog();
  log(`Photo backfill: ${added} of ${todo.length} stories got a photo`);
  return added;
}
