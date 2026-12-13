import { XMLParser } from "fast-xml-parser";
import type { Feed } from "./config.js";
import type { WireItem } from "./types.js";
import { hash, log, mapLimit } from "./util.js";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", textNodeName: "#text" });

const text = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    return text(o["#text"] ?? o["@href"] ?? "");
  }
  return "";
};

const clean = (s: string) =>
  s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();

export interface FeedHealth { name: string; ok: boolean; items: number; error?: string; checked_at: string }

async function fetchFeed(feed: Feed, since: number): Promise<{ items: WireItem[]; health: FeedHealth }> {
  const checked_at = new Date().toISOString();
  try {
    const res = await fetch(feed.url, {
      headers: { "user-agent": "VoomNewsBot/1.0 (+https://voom.news/about/)", accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = parser.parse(await res.text());
    const raw: unknown[] = [xml?.rss?.channel?.item, xml?.feed?.entry, xml?.["rdf:RDF"]?.item].flat().filter(Boolean);
    const items: WireItem[] = [];
    for (const r of raw as Record<string, unknown>[]) {
      const link = text(r.link) || text(r.guid) || text(r.id);
      const title = clean(text(r.title));
      if (!link || !title) continue;
      const dateStr = text(r.pubDate) || text(r.published) || text(r.updated) || text(r["dc:date"]);
      const t = dateStr ? Date.parse(dateStr) : Date.now();
      if (Number.isNaN(t) || t < since) continue;
      items.push({
        id: hash(link),
        title,
        summary: clean(text(r.description) || text(r.summary) || text(r["content:encoded"])).slice(0, 600),
        link,
        source: feed.name,
        region: feed.region,
        weight: feed.weight,
        published: new Date(t).toISOString(),
      });
    }
    return { items, health: { name: feed.name, ok: true, items: items.length, checked_at } };
  } catch (e) {
    return { items: [], health: { name: feed.name, ok: false, items: 0, error: (e as Error).message, checked_at } };
  }
}

/** Pull every feed in parallel; failures never stop the run. */
export async function pullWire(feeds: Feed[], lookbackHours: number) {
  const since = Date.now() - lookbackHours * 3600_000;
  const results = await mapLimit(feeds, 8, (f) => fetchFeed(f, since));
  const seen = new Set<string>();
  const items: WireItem[] = [];
  for (const r of results) for (const it of r.items) if (!seen.has(it.id)) { seen.add(it.id); items.push(it); }
  const health = results.map((r) => r.health);
  log(`Wire: ${items.length} items from ${health.filter((h) => h.ok).length}/${feeds.length} feeds`);
  return { items, health };
}
