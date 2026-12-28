import { ask, extractJSON, webSearch } from "../lib/claude.js";
import { newsroom, site } from "../lib/config.js";
import type { WireItem } from "../lib/types.js";
import { hash, log } from "../lib/util.js";
import { HOUSE_STYLE } from "./style.js";

/**
 * Wire Desk (discovery): searches the web for UAE/GCC news from the last few hours that the RSS feeds
 * may have missed, so the newsroom is not limited to feeds that happen to work today.
 */
export async function discoverWithSearch(lookbackHours: number, alreadyHave: string[]): Promise<WireItem[]> {
  const now = new Date().toISOString();
  const text = await ask({
    system: HOUSE_STYLE + "\n\nYou are the Wire Desk. You find breaking and important news fast.",
    agent: "wire",
    effort: newsroom.effort.wire,
    tools: [webSearch(newsroom.maxWebSearches)],
    prompt: `The time is ${now}. Search for the most important news from the last ${lookbackHours} hours. We publish two front pages, UAE and World, so cover both: the day's biggest WORLD news (at least two searches), and news for readers in the UAE and GCC:
UAE government and federal announcements, Dubai and Abu Dhabi, Saudi Arabia, Qatar, Kuwait, Bahrain, Oman, Gulf business and markets, major world news with a Gulf angle, big sport and tech stories in the region, and always our flagship beats: ${site.categories.filter((c) => c.featured).map((c) => c.en.toUpperCase()).join(", ")} (startups and fintechs launching or raising in the Gulf; concerts, festivals, attractions and tourism; property launches, prices and rules). Spend at least one search on each flagship beat.

We already have these headlines, so skip them:
${alreadyHave.slice(0, 80).map((h) => `- ${h}`).join("\n") || "- (none)"}

Return up to 15 stories you found, newest and most important first, as a JSON array in a \`\`\`json block:
[{"title": "...", "summary": "2 to 3 factual sentences", "link": "the article URL you found", "source": "publication name", "published": "ISO date or empty"}]
Only include stories with a real URL from your search results.`,
  });
  const found = extractJSON<{ title: string; summary: string; link: string; source: string; published: string }[]>(text) ?? [];
  const items = found
    .filter((f) => f?.link?.startsWith("http") && f.title)
    .map((f) => ({
      id: hash(f.link), title: f.title, summary: f.summary ?? "", link: f.link, source: f.source || new URL(f.link).hostname,
      region: "search", weight: 7, published: f.published && !Number.isNaN(Date.parse(f.published)) ? new Date(f.published).toISOString() : now,
    }));
  log(`Wire Desk web search: ${items.length} items`);
  return items;
}
