import { ask, webFetch, webSearch } from "../lib/claude.js";
import { newsroom } from "../lib/config.js";
import type { WireItem } from "../lib/types.js";
import { HOUSE_STYLE } from "./style.js";

/**
 * Researcher: reads the source articles (web fetch) and checks for newer reports (web search),
 * then writes a fact sheet. The Reporter writes only from this sheet; the Standards Editor checks against it.
 */
export async function buildFactSheet(items: WireItem[], angle: string, previous?: string): Promise<string> {
  return ask({
    system: HOUSE_STYLE + "\n\nYou are the Researcher. You gather verified facts. You do not write the article.",
    agent: "research",
    effort: newsroom.effort.research,
    tools: [webFetch(newsroom.maxWebFetches), webSearch(newsroom.researchWebSearches)],
    prompt: `Story angle: ${angle}
${previous ? `\nWe already published this story. Our current version:\n${previous}\nFind what is NEW since then.\n` : ""}
Source reports:
${items.map((i) => `- ${i.source} | ${i.published} | ${i.title}\n  ${i.link}\n  ${i.summary}`).join("\n")}

1. Fetch up to 3 of the most authoritative available URLs and read the actual article bodies. When just one primary announcement is available, use only its verified, clearly attributed claims; do not treat snippets or site shells as a full read.
2. If useful, run one search for the latest official statement or newer coverage; reserve a fetch for the best result when a provided URL fails.
3. Write a FACT SHEET in plain text:
   SOURCES: numbered list "n. Publication | URL" of every page you actually read.
   FACTS: bullet list. Each bullet is one fact, with [n] for its source. Include exact numbers, names, titles, dates, places and short quotes (with who said them).
   CONFLICTS: anything sources disagree on.
   UNKNOWN: important questions the sources do not answer.
Only facts from pages you read or the summaries above. If a page could not be fetched, rely on its summary and say so.`,
  });
}
