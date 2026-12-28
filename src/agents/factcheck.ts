import { arr, askJSON, int, obj, str } from "../lib/claude.js";
import { newsroom } from "../lib/config.js";
import type { ArticleText } from "../lib/types.js";
import { ARTICLE_TEXT_SCHEMA, HOUSE_STYLE } from "./style.js";

export interface Verdict { score: number; issues: string[]; corrected: ArticleText }

/**
 * Standards Editor: an independent check of every claim against the fact sheet, plus legal and
 * style review. Returns a corrected article and a 1-10 score; low scores are held, not published.
 */
export async function factCheck(article: ArticleText, factSheet: string): Promise<Verdict> {
  return askJSON<Verdict>({
    system: HOUSE_STYLE + "\n\nYou are the Standards Editor. You are sceptical. Your job is to stop errors, invented facts, copied text and legal risk from being published.",
    agent: "factcheck",
    effort: newsroom.effort.factcheck,
    schema: obj({
      score: int("1 to 10. 10: every claim supported and attributed, legally safe, follows the Voom format. Below 8: should not be published as is."),
      issues: arr(str(), "Each problem found, e.g. 'Number Dh2 billion not in fact sheet'. Empty if none."),
      corrected: ARTICLE_TEXT_SCHEMA,
    }),
    prompt: `FACT SHEET (the only allowed source of facts):
${factSheet}

ARTICLE TO CHECK:
${JSON.stringify(article, null, 1)}

Check every sentence:
1. Is each fact (number, name, title, date, place, quote) in the fact sheet? Remove or fix anything that is not.
2. Is every claim attributed? Are official titles right?
3. Any defamation, unverified accusations, identification of minors or victims, or content that breaks UAE media law? Remove it.
4. Does it follow the Voom format (3 key points, section lengths, headline under 75 characters, meta description 140 to 155 characters)?
Return the corrected article (identical if nothing needed fixing), the issues you found, and the score for the CORRECTED version.`,
  });
}
