/**
 * Year in Review desk: compiles the year's entertainment and tourism highlights for Dubai from the web,
 * has the Standards Editor check each one against its source, then adds Arabic and photos.
 * Items an editor wrote in the admin panel are never touched.
 */
import { loadRecap, recapIsLive, writeAdmin, type RecapItem } from "../lib/admin.js";
import { ask, askJSON, arr, extractJSON, obj, str, webFetch, webSearch } from "../lib/claude.js";
import { newsroom } from "../lib/config.js";
import { hash, log } from "../lib/util.js";
import { findPhoto } from "./photo.js";
import { HOUSE_STYLE } from "./style.js";

interface Found { month: string; title: string; text: string; source_name: string; source_url: string; photo_query: string }

export async function buildRecap(force = false): Promise<number> {
  const recap = loadRecap() as ReturnType<typeof loadRecap> & { ai_tries?: number };
  if (!recapIsLive(recap)) { log("Recap: not live, nothing to do"); return 0; }
  if (!force && (recap.generated_at || (recap.ai_tries ?? 0) >= 2)) return 0;
  recap.ai_tries = (recap.ai_tries ?? 0) + 1;
  writeAdmin("recap", recap);
  const year = recap.year;

  // 1. Find the year's highlights, each with the page that reports it.
  const raw = await ask({
    system: HOUSE_STYLE + "\n\nYou are the Year in Review desk. You compile accurate, sourced round-ups.",
    agent: "research", effort: newsroom.effort.research,
    tools: [webSearch(6), webFetch(newsroom.maxWebFetches)],
    prompt: `Today is ${new Date().toISOString().slice(0, 10)}. Compile the highlights of ${year} in Dubai entertainment and tourism for a year-in-review section that shows visitors what the city offered this year.

Search for what actually happened in Dubai in ${year}: major concerts and shows, festivals and seasonal events (Dubai Shopping Festival, Dubai Summer Surprises, Global Village, New Year's Eve), new attractions, museums, theme parks and hotels that opened, sporting events that drew visitors, film and cultural events, and official visitor numbers or tourism records. A few items may be from elsewhere in the UAE if they drew international visitors.

Rules:
- Only include something you found on a page from your searches, and give that page's URL. Prefer official sources (Dubai Media Office, Dubai Department of Economy and Tourism, WAM, the venue or organiser) and established news organisations.
- Every item must have happened in ${year}. Do not include announcements of things planned for later years.
- State facts plainly: what, where, when, and a figure only if the source gives it. Do not invent or round numbers. No superlatives the source does not use.
- Choose the items a visitor would find most appealing, spread across the year.

Return 10 to 12 items as a JSON array in a \`\`\`json block:
[{"month": "January", "title": "under 70 characters", "text": "1 to 2 factual sentences", "source_name": "publication or organisation", "source_url": "https://...", "photo_query": "1 to 3 words naming the place or thing, for a photo library"}]`,
  });
  const found = (extractJSON<Found[]>(raw) ?? []).filter((f) => f?.title && f.text && /^https:\/\//.test(f.source_url ?? "")).slice(0, 12);
  log(`Recap: ${found.length} candidate highlights`);
  if (found.length < 3) return 0;

  // 2. Standards Editor: open each source and keep only what it supports.
  const verdict = await ask({
    system: HOUSE_STYLE + "\n\nYou are the Standards Editor. You verify every claim against its source before publication.",
    agent: "factcheck", effort: newsroom.effort.factcheck,
    tools: [webFetch(found.length)],
    prompt: `Check each item below against its source_url by fetching the page. For each item:
- supported = true only if the page confirms it, and it took place in ${year}.
- If a detail (date, figure, name) differs from the source, correct the title or text to match the source exactly.
- If the page cannot be read or does not support the item, set supported = false. Do not fix it from memory.
Return every item, with the same fields plus "supported", as a JSON array in a \`\`\`json block.

${JSON.stringify(found, null, 1)}`,
  });
  const checked = { items: extractJSON<(Found & { supported: boolean })[]>(verdict) ?? [] };
  const ok = checked.items.filter((i) => i?.supported === true && i.title && i.text && /^https:\/\//.test(i.source_url ?? ""));
  log(`Recap: ${ok.length} of ${found.length} confirmed by the Standards Editor`);
  if (!ok.length) return 0;

  // 3. Arabic.
  const ar = await askJSON<{ items: { title_ar: string; text_ar: string }[] }>({
    system: HOUSE_STYLE + "\n\nYou are the Arabic Desk.", agent: "translator", effort: newsroom.effort.translator,
    schema: obj({ items: arr(obj({ title_ar: str(), text_ar: str() })) }),
    prompt: `Translate each item's title and text into clear Modern Standard Arabic as used by Gulf newsrooms. Keep every fact and number exactly, use Western digits, and return the items in the same order.\n\n${JSON.stringify(ok.map((i) => ({ title: i.title, text: i.text })))}`,
  }).catch(() => ({ items: [] as { title_ar: string; text_ar: string }[] }));

  // 4. Photos from the licensed libraries, with credit.
  const items: RecapItem[] = [];
  for (const [n, i] of ok.entries()) {
    const id = hash(i.source_url + i.title, 8);
    const photo = await findPhoto(`recap-${year}-${id}`, new Date().toISOString(), { headline: i.title, dek: i.text, key_points: [], what_happened: [i.text], why_it_matters: [], whats_next: [], meta_description: i.text, keywords: [] }, [i.photo_query, "Dubai skyline"].filter(Boolean)).catch(() => undefined);
    items.push({
      id, month: i.month, title: i.title, text: i.text, title_ar: ar.items[n]?.title_ar, text_ar: ar.items[n]?.text_ar,
      image: photo?.thumb, image_credit: photo ? `${photo.credit}${photo.license ? ` (${photo.license})` : ""}` : undefined,
      source_name: i.source_name, source_url: i.source_url, by: "ai",
    });
  }

  // Read the file again: an editor may have saved while this ran. Their items stay, ours are replaced.
  const latest = loadRecap();
  writeAdmin("recap", { ...latest, items: [...latest.items.filter((i) => i.by !== "ai"), ...items], generated_at: new Date().toISOString(), ai_tries: recap.ai_tries });
  log(`Recap: saved ${items.length} highlights`);
  return items.length;
}
