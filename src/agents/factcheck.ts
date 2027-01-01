import { arr, askJSON, int, obj, str } from "../lib/claude.js";
import { newsroom } from "../lib/config.js";
import type { ArticleText } from "../lib/types.js";
import { ARTICLE_TEXT_SCHEMA, HOUSE_STYLE } from "./style.js";

export interface Verdict { score: number; issues: string[]; blocking_issues: string[]; corrected: ArticleText }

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
      issues: arr(str(), "Problems already corrected in the returned article; empty if none."),
      blocking_issues: arr(str(), "Unresolved source conflicts, missing primary evidence, attribution/quote verification, material factual or legal concerns requiring another check before publication. Empty only if none remain."),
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
Return the corrected article (identical if nothing needed fixing), issues already fixed, all unresolved blocking_issues (including recommendations to verify before publication), and the score for the CORRECTED version. A directly read and clearly attributed official announcement can establish what the issuing authority announced; independent corroboration is necessary for disputed facts or claims beyond that announcement, not merely for its existence. If a material claim still relies on an unread page, ambiguous figure or conflicting source, remove it or put it in blocking_issues; do not score the corrected version as ready if any such issue remains.`,
  });
}

/** Verify the actual translated draft, not just the English source article. */
export async function verifyArabic(en: ArticleText, ar: ArticleText, factSheet: string): Promise<{ score: number; issues: string[] }> {
  return askJSON({
    system: HOUSE_STYLE + "\nYou are the independent bilingual Standards Editor.",
    agent: "factcheck", effort: newsroom.effort.factcheck, maxTokens: 4000,
    schema: obj({ score: int("1 to 10; below 8 if material errors remain"), issues: arr(str(), "Only actionable factual, translation, terminology or attribution errors; empty if none") }),
    prompt: `Compare the actual Arabic draft to the English corrected article AND the source facts. Check figures, dates, proper names, official Arabic festival and institution names, certainty, legal sensitivity and attribution. Never invent a translation of an acronym; flag an official name that needs verification. Do not pad short material or claim you independently consulted pages. Report every material issue; if any remain, hold below 8.\nFACTS:\n${factSheet}\nENGLISH:\n${JSON.stringify(en)}\nARABIC:\n${JSON.stringify(ar)}`,
  });
}
