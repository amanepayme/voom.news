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
const numericFacts = (t: ArticleText) => new Set([t.headline, t.dek, ...t.key_points, ...t.what_happened, ...t.why_it_matters, ...t.whats_next].join(" ").match(/\d+(?:[.,]\d+)*/g) ?? []);
export function translationNumberIssues(en: ArticleText, ar: ArticleText): string[] {
  const a = numericFacts(en), b = numericFacts(ar);
  return [...a].some(n => !b.has(n)) || [...b].some(n => !a.has(n)) ? ["Arabic numeric facts differ"] : [];
}
const validScore = (score: number) => Number.isInteger(score) && score >= 1 && score <= 10;
export async function reviewStory(items: WireItem[], angle: string, category: string, previous?: ArticleText) {
  const facts = await buildFactSheet(items, angle, previous ? JSON.stringify(previous) : undefined);
  const draft = await writeArticle(facts, angle, category, previous);
  const check = await factCheck(draft.article, facts);
  const issues = [...formatIssues(check.corrected, "en")];
  if (!validScore(check.score) || check.score < newsroom.minFactcheckScore) issues.push("English standards score below threshold");
  // Never accept invented source links or a draft without sources.
  if (!draft.sources.length || draft.sources.some(s => !/^https:\/\//.test(s.url) || !facts.includes(s.url))) issues.push("Unverified source link");
  let ar: ArticleText | undefined;
  let arabicScore: number | undefined;
  if (!issues.length) {
    ar = await translateToArabic(check.corrected);
    issues.push(...formatIssues(ar, "ar"), ...translationNumberIssues(check.corrected, ar));
    // Check Arabic after translation, independently of the English review.
    if (!issues.length) {
      const verdict = await verifyArabic(check.corrected, ar, facts);
      arabicScore = verdict.score;
      if (!validScore(verdict.score) || verdict.score < newsroom.minFactcheckScore || verdict.issues.length) issues.push("Arabic standards review requires correction");
    }
  }
  return { draft, check, ar, arabicScore, issues, passes: issues.length === 0 && !!ar, facts };
}
