import type { ArticleText, WireItem } from "./types.js";
import { buildFactSheet } from "../agents/research.js";
import { writeArticle } from "../agents/writer.js";
import { factCheck, verifyArabic } from "../agents/factcheck.js";
import { translateToArabic } from "../agents/translator.js";
import { newsroom } from "./config.js";

const chars = (s: string) => Array.from(s.trim()).length;
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
export function formatIssues(text: ArticleText, lang: "en" | "ar"): string[] {
  const errors: string[] = [];
  if (!text.headline.trim() || chars(text.headline) >= (lang === "en" ? 75 : 70)) errors.push(lang + " headline length");
  if (text.key_points.length !== 3 || text.key_points.some(k => !k.trim() || words(k) >= 25)) errors.push(lang + " key points");
  if (!text.dek.trim() || !text.what_happened.length || !text.why_it_matters.length || !text.whats_next.length) errors.push(lang + " empty section");
  if (lang === "en" && (chars(text.meta_description) < 140 || chars(text.meta_description) > 155)) errors.push("en meta description length");
  return errors;
}
// Both editions use Western digits. Normalize only conventional thousands grouping,
// not decimals, signs, values or arbitrary punctuation.
const normalizeNumber = (n: string) => /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n) ? n.replace(/,/g, "") : n;
const numericFacts = (t: ArticleText) => new Set(([t.headline, t.dek, ...t.key_points, ...t.what_happened, ...t.why_it_matters, ...t.whats_next].join(" ").match(/\d+(?:[.,]\d+)*/g) ?? []).map(normalizeNumber));
export function translationNumberIssues(en: ArticleText, ar: ArticleText): string[] {
  const a = numericFacts(en), b = numericFacts(ar);
  return [...a].some(n => !b.has(n)) || [...b].some(n => !a.has(n)) ? ["Arabic numeric facts differ"] : [];
}
export function blockingReviewIssues(verdict: { blocking_issues?: unknown; issues: string[] }): string[] {
  if (!Array.isArray(verdict.blocking_issues) || verdict.blocking_issues.length || verdict.issues.some(x => /before publication|must (?:verify|confirm|check)|requires? (?:verification|confirmation)/i.test(x))) return ["English source review unresolved"];
  return [];
}
const validScore = (score: number) => Number.isInteger(score) && score >= 1 && score <= 10;
export async function reviewStory(items: WireItem[], angle: string, category: string, previous?: ArticleText) {
  const facts = await buildFactSheet(items, angle, previous ? JSON.stringify(previous) : undefined);
  const draft = await writeArticle(facts, angle, category, previous);
  const check = await factCheck(draft.article, facts);
  const issues = [...formatIssues(check.corrected, "en"), ...blockingReviewIssues(check)];
  if (!validScore(check.score) || check.score < newsroom.minFactcheckScore) issues.push("English standards score below threshold");
  // Never accept invented source links or a draft without sources.
  if (!draft.sources.length || draft.sources.some(s => !/^https:\/\//.test(s.url) || !facts.includes(s.url))) issues.push("Unverified source link");
  let ar: ArticleText | undefined;
  let arabicScore: number | undefined;
  if (!issues.length) {
    ar = await translateToArabic(check.corrected);
    let arIssues = [...formatIssues(ar, "ar"), ...translationNumberIssues(check.corrected, ar)];
    if (arIssues.length) {
      const enFacts = numericFacts(check.corrected), arFacts = numericFacts(ar);
      const repair = [...arIssues, "Key point word counts: " + ar.key_points.map(words).join(", ") + "; each must be 20 words or fewer.", "Headline character count: " + chars(ar.headline) + "; target 40–60 while preserving geographic scope.", "Missing numeric facts: " + [...enFacts].filter(n => !arFacts.has(n)).join(", "), "Unexpected numeric facts: " + [...arFacts].filter(n => !enFacts.has(n)).join(", ")];
      ar = await translateToArabic(check.corrected, { previous: ar, issues: repair });
      arIssues = [...formatIssues(ar, "ar"), ...translationNumberIssues(check.corrected, ar)];
    }
    issues.push(...arIssues);
    // Check Arabic after translation, independently of the English review.
    if (!issues.length) {
      let verdict = await verifyArabic(check.corrected, ar, facts);
      if (validScore(verdict.score) && verdict.issues.length) {
        // One bounded editorial correction, then a fresh independent review.
        ar = await translateToArabic(check.corrected, { previous: ar, issues: verdict.issues });
        const repairedIssues = [...formatIssues(ar, "ar"), ...translationNumberIssues(check.corrected, ar)];
        if (repairedIssues.length) issues.push(...repairedIssues);
        else verdict = await verifyArabic(check.corrected, ar, facts);
      }
      arabicScore = verdict.score;
      if (!validScore(verdict.score) || verdict.score < newsroom.minFactcheckScore || verdict.issues.length) issues.push("Arabic standards review requires correction");
    }
  }
  return { draft, check, ar, arabicScore, issues, passes: issues.length === 0 && !!ar, facts };
}
