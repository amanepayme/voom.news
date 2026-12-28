import { arr, askJSON, obj, str } from "../lib/claude.js";
import { newsroom } from "../lib/config.js";
import type { Article, Brief } from "../lib/types.js";
import { HOUSE_STYLE } from "./style.js";

const BRIEF_SCHEMA = obj({
  title: str("e.g. 'Voom Morning Brief: Saturday 12 December'"),
  intro: str("2 sentences that set up the day in the UAE and Gulf"),
  items: arr(obj({ slug: str("must be one of the given slugs"), line: str("one sentence, under 25 words") }), "6 to 10 items, most important first"),
});

/** Brief Editor: the 5 AM "Voom Morning Brief", for the site, the newsletter and WhatsApp. */
export async function writeBrief(date: string, articles: Article[]): Promise<Brief> {
  const list = articles.slice(0, 25).map((a) => `{${a.slug}} [${a.category}] ${a.en.headline}: ${a.en.dek}`).join("\n");
  const res = await askJSON<{ en: Brief["en"]; ar: Brief["ar"] }>({
    system: HOUSE_STYLE + "\n\nYou are the Brief Editor. You write the Voom Morning Brief readers get at 5 AM.",
    agent: "brief",
    effort: newsroom.effort.brief,
    schema: obj({ en: BRIEF_SCHEMA, ar: BRIEF_SCHEMA }),
    prompt: `Date (Dubai): ${date}. Stories from the last 24 hours:\n${list}\n\nWrite the Morning Brief in English (en) and Modern Standard Arabic (ar). Use only these stories and the given slugs.`,
  });
  const valid = new Set(articles.map((a) => a.slug));
  const clean = (b: Brief["en"]) => ({ ...b, items: b.items.filter((i) => valid.has(i.slug)) });
  return { date, created_at: new Date().toISOString(), en: clean(res.en), ar: res.ar ? clean(res.ar) : undefined };
}
