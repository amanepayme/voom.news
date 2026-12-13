/**
 * Photo Desk. Finds a legally usable photo for each story and has a Photo Editor (Claude, with vision)
 * choose it. Sources, in order:
 *   1. Wikimedia Commons: real places, buildings, officials, events. Only CC0 / public domain / CC BY / CC BY-SA.
 *   2. Pexels (if PEXELS_API_KEY is set): free stock for general topics.
 * Never takes photos from other news sites. No suitable photo -> the story runs with the branded graphic card.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type Anthropic from "@anthropic-ai/sdk";
import { askJSON, bool, int, obj, str } from "../lib/claude.js";
import { CONTENT_DIR, newsroom } from "../lib/config.js";
import type { ArticleImage, ArticleText } from "../lib/types.js";
import { log } from "../lib/util.js";
import { HOUSE_STYLE } from "./style.js";

const UA = "VoomNewsBot/1.0 (https://voom.news/about/; newsroom@voom.news)";
const COMMONS = process.env.COMMONS_API ?? "https://commons.wikimedia.org/w/api.php";
const PEXELS = process.env.PEXELS_API ?? "https://api.pexels.com/v1/search";
const OK_LICENSE = /^(cc0|public domain|pd\b|cc[ -]by(-sa)?[ -]\d)/i;

interface Candidate { provider: "wikimedia" | "pexels"; thumbUrl: string; fullUrl: string; title: string; description: string; credit: string; license: string; license_url: string; source_url: string }

const strip = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

async function searchCommons(query: string): Promise<Candidate[]> {
  const u = new URL(COMMONS);
  u.search = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrsearch: `${query} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "8",
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1280", origin: "*",
  }).toString();
  const res = await fetch(u, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Commons HTTP ${res.status}`);
  const pages = Object.values(((await res.json()) as { query?: { pages?: Record<string, any> } }).query?.pages ?? {});
  const out: Candidate[] = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0], m = ii?.extmetadata ?? {};
    const license = strip(m.LicenseShortName?.value ?? "");
    if (!ii || ii.mime !== "image/jpeg" || ii.width < 1000 || ii.width / ii.height < 1.2 || !OK_LICENSE.test(license)) continue;
    const artist = strip(m.Artist?.value ?? "").slice(0, 60) || "Unknown author";
    out.push({
      provider: "wikimedia", thumbUrl: (ii.thumburl as string).replace(/\/1280px-/, "/640px-"), fullUrl: ii.thumburl ?? ii.url,
      title: String(p.title).replace(/^File:/, ""), description: strip(m.ImageDescription?.value ?? "").slice(0, 300),
      credit: `${artist} / Wikimedia Commons`, license, license_url: m.LicenseUrl?.value ?? "", source_url: ii.descriptionurl,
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

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Image HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

interface Pick { choice: number; is_generic_stock: boolean; alt: string; alt_ar: string; caption: string; caption_ar: string; reason: string }

export async function findPhoto(slug: string, publishedAt: string, article: ArticleText, queries: string[]): Promise<ArticleImage | undefined> {
  // Gather candidates from every query, both libraries, in parallel.
  const found = (await Promise.all(queries.slice(0, 3).flatMap((q) => [searchCommons(q), searchPexels(q)].map((p) => p.catch((e) => { log(`Photo search failed (${q}): ${e.message}`); return [] as Candidate[]; }))))).flat();
  const candidates = found.filter((c, i) => found.findIndex((x) => x.fullUrl === c.fullUrl) === i).slice(0, 10);
  if (!candidates.length) return undefined;

  // Small previews for the Photo Editor to look at.
  const previews = await Promise.all(candidates.map(async (c) => {
    try { return (await sharp(await download(c.thumbUrl)).resize(512, 512, { fit: "inside" }).jpeg({ quality: 70 }).toBuffer()).toString("base64"); } catch { return null; }
  }));
  const usable = candidates.map((c, i) => ({ c, b64: previews[i] })).filter((x): x is { c: Candidate; b64: string } => !!x.b64);
  if (!usable.length) return undefined;

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  usable.forEach((u, i) => {
    content.push({ type: "text", text: `PHOTO ${i} | ${u.c.provider} | title: ${u.c.title} | description: ${u.c.description || "(none)"} | licence: ${u.c.license}` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: u.b64 } });
  });
  content.push({ type: "text", text: `STORY\nHeadline: ${article.headline}\n${article.dek}\nKey points: ${article.key_points.join(" ")}\n
Choose the one photo that best illustrates this story, or -1 if none is suitable.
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
    system: HOUSE_STYLE + "\n\nYou are the Photo Editor. You choose pictures that are accurate, respectful and never misleading. When in doubt, you choose no photo.",
    effort: newsroom.effort.translator,
    schema: obj({ choice: int("index of the chosen photo, or -1 for none"), is_generic_stock: bool(), alt: str(), alt_ar: str(), caption: str(), caption_ar: str(), reason: str("one sentence") }),
    prompt: content,
  });
  const chosen = usable[pick.choice]?.c;
  if (!chosen) { log(`Photo Editor: no suitable photo for ${slug} (${pick.reason})`); return undefined; }

  // Crop to 16:9 around the most interesting area, and save article + card sizes.
  const [y, m] = publishedAt.slice(0, 7).split("-");
  const dir = path.join(CONTENT_DIR, "images", y, m);
  fs.mkdirSync(dir, { recursive: true });
  const full = await download(chosen.fullUrl);
  await sharp(full).resize(1200, 675, { fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 76, mozjpeg: true }).toFile(path.join(dir, `${slug}.jpg`));
  await sharp(full).resize(600, 338, { fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 72, mozjpeg: true }).toFile(path.join(dir, `${slug}-thumb.jpg`));
  log(`Photo for ${slug}: ${chosen.provider} "${chosen.title}" (${chosen.license})`);
  return {
    file: `/images/${y}/${m}/${slug}.jpg`, thumb: `/images/${y}/${m}/${slug}-thumb.jpg`,
    kind: pick.is_generic_stock || chosen.provider === "pexels" ? "illustrative" : "file_photo",
    alt: pick.alt, alt_ar: pick.alt_ar, caption: pick.caption, caption_ar: pick.caption_ar,
    credit: chosen.credit, license: chosen.license, license_url: chosen.license_url, source_url: chosen.source_url, provider: chosen.provider,
  };
}
