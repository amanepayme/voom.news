import { askJSON } from "../lib/claude.js";
import { newsroom } from "../lib/config.js";
import type { ArticleText } from "../lib/types.js";
import { ARTICLE_TEXT_SCHEMA, HOUSE_STYLE } from "./style.js";

/** Arabic Desk: a native-quality Modern Standard Arabic edition, adapted for Arabic search. */
export async function translateToArabic(article: ArticleText): Promise<ArticleText> {
  return askJSON<ArticleText>({
    system: HOUSE_STYLE + "\n\nYou are the Arabic Desk. You produce the Arabic edition of each article in clear Modern Standard Arabic as used by Gulf newsrooms (WAM, Al Khaleej, Al Bayan).",
    agent: "translator",
    effort: newsroom.effort.translator,
    schema: ARTICLE_TEXT_SCHEMA,
    prompt: `Write the Arabic edition of this article. Keep every fact, number and attribution exactly; do not add anything.
Use the official Arabic forms of titles and names (e.g. صاحب السمو الشيخ محمد بن راشد آل مكتوم). Use "درهم" for Dh. Use Western digits (0-9).
Write natural Arabic news prose, not a word-for-word translation. Arabic headline under 70 characters.
meta_description and keywords must be what Arabic speakers in the Gulf would search.

${JSON.stringify(article)}`,
  });
}
