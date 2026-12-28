import { arr, askJSON, bool, enm, obj, str } from "../lib/claude.js";
import { newsroom, site } from "../lib/config.js";
import type { ArticleText, SocialPosts } from "../lib/types.js";
import { ARTICLE_TEXT_SCHEMA, HOUSE_STYLE } from "./style.js";

export interface Draft {
  article: ArticleText;
  category: string;
  countries: string[];
  breaking: boolean;
  sources: { name: string; url: string }[];
  social: SocialPosts;
  update_note: string;
  image_queries: string[];
}

/** Reporter + SEO + Social Desk in one pass: the article in the Voom format, its SEO fields and social copy. */
export async function writeArticle(factSheet: string, angle: string, category: string, existing?: ArticleText): Promise<Draft> {
  return askJSON<Draft>({
    system: HOUSE_STYLE + "\n\nYou are the Reporter. You also write the SEO fields and the social posts for your story.",
    agent: "writer",
    effort: newsroom.effort.writer,
    schema: obj({
      article: ARTICLE_TEXT_SCHEMA,
      category: enm(site.categories.map((c) => c.slug)),
      countries: arr(str(), "ISO country codes the story is about, e.g. AE, SA"),
      breaking: bool(),
      sources: arr(obj({ name: str(), url: str() }), "The sources from the fact sheet that the article relies on"),
      social: obj({
        x: str("Max 240 characters including 1 to 2 hashtags. No link, it is added automatically."),
        telegram: str("2 to 3 short lines with 1 emoji at the start. No link."),
        facebook: str("2 to 3 sentences. No link."),
        instagram: str("Caption: hook line, 3 short lines of facts, then 'Full story: link in bio' and 5 relevant hashtags"),
        linkedin: str("Professional 3 to 4 sentence post focused on the business or policy angle. No link."),
        whatsapp: str("One-line headline plus one line of why it matters. No link."),
      }),
      update_note: str("If this is an update: one sentence on what changed. Otherwise empty."),
      image_queries: arr(str(), "3 English photo-library search queries for a picture to run with the story. 1 to 3 words each, because libraries match words literally. First the most specific real PLACE, BUILDING, ORGANISATION or OBJECT in the story ('Burj Khalifa', 'Strait of Hormuz', 'Emirates A380'), then a broader place ('Dubai skyline', 'Riyadh'), then a generic object ('oil tanker', 'cricket stadium'). Never the event itself, and no private individuals."),
    }),
    prompt: `Suggested category: ${category}
Angle: ${angle}
${site.categories.find((c) => c.slug === category)?.editorial ? `Section brief for ${category}: ${site.categories.find((c) => c.slug === category)!.editorial}\n` : ""}
FACT SHEET:
${factSheet}
${existing ? `\nTHIS IS AN UPDATE. Our published version is below. Rewrite the whole article so the newest facts lead, keep what is still true, and remove what is outdated.\n${JSON.stringify(existing)}` : ""}

Write the article in the Voom format using only the fact sheet. Sources must be real URLs from the SOURCES list.`,
  });
}
