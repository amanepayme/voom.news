import { askJSON } from "../lib/claude.js";
import { newsroom } from "../lib/config.js";
import type { ArticleText } from "../lib/types.js";
import { ARTICLE_TEXT_SCHEMA, HOUSE_STYLE } from "./style.js";

/** Arabic Desk: a native-quality Modern Standard Arabic edition, adapted for Arabic search. */
export async function translateToArabic(article: ArticleText, repair?: {previous: ArticleText; issues: string[]}): Promise<ArticleText> {
  return askJSON<ArticleText>({
    system: HOUSE_STYLE + "\n\nYou are the Arabic Desk. You produce the Arabic edition of each article in clear Modern Standard Arabic as used by Gulf newsrooms (WAM, Al Khaleej, Al Bayan).",
    agent: "translator",
    effort: newsroom.effort.translator,
    schema: ARTICLE_TEXT_SCHEMA,
    prompt: `Write the Arabic edition of this article. Keep every fact, number and attribution exactly; do not add anything.
Use the official Arabic forms of titles and names (e.g. صاحب السمو الشيخ محمد بن راشد آل مكتوم). Use "درهم" for Dh. Use Western digits (0-9).
Write natural Arabic news prose, not a word-for-word translation. Arabic headline target 40–60 characters (strictly under 70). Preserve geographic and eligibility limits in the headline; omit a secondary claim instead of widening its scope. Keep thousands grouping and decimal values equivalent. Keep every Western-digit numeric fact in the English text, including dates and counts; do not replace numerals with words or round them.
Exactly 3 key_points, each no more than 20 whitespace-separated words (strict check <25). Make each one a short factual sentence; put any extra detail and attribution in the body rather than overloading a key point. Count each before returning. Use the correct title وزير الخزانة or وزير المالية for UK Chancellor of the Exchequer, not مستشار. Preserve uncertainty, timing and geographical qualifiers. meta_description and keywords must be what Arabic speakers in the Gulf would search.

${JSON.stringify(article)}
${repair ? "CORRECT THE PREVIOUS TRANSLATION BELOW. Address every listed issue, preserve all English facts, and do not invent details.\n"+JSON.stringify(repair) : ""}`,
  });
}
