/**
 * Voom newsroom: one edition.
 *   npm run newsroom:morning   # the 5 AM Dubai edition (24h lookback + Morning Brief)
 *   npm run newsroom           # the 6-hourly update edition
 * Picks the edition from Dubai time when no --edition flag is given.
 */
import { discoverWithSearch } from "./agents/wire.js";
import { planEdition, type Assignment } from "./agents/scout.js";
import { buildFactSheet } from "./agents/research.js";
import { writeArticle } from "./agents/writer.js";
import { factCheck } from "./agents/factcheck.js";
import { translateToArabic } from "./agents/translator.js";
import { backfillPhotos, findPhoto, flushPhotoLog } from "./agents/photo.js";
import { writeBrief } from "./agents/brief.js";
import { feeds, newsroom } from "./lib/config.js";
import { pullWire } from "./lib/feeds.js";
import { loadArticles, readState, saveArticle, saveBrief, writeState } from "./lib/store.js";
import type { Article, WireItem } from "./lib/types.js";
import { buildRecap } from "./agents/recap.js";
import { BudgetError, editionBudget, spentThisRun } from "./lib/budget.js";
import { dubaiParts, hash, log, mapLimit, slugify } from "./lib/util.js";

const arg = process.argv.find((a) => a.startsWith("--edition="))?.split("=")[1];
const editionName = (arg ?? (dubaiParts().hour >= 4 && dubaiParts().hour < 8 ? "morning" : "update")) as "morning" | "update";
const edition = newsroom.editions[editionName];

interface RunReport { started_at: string; edition: string; wire_items: number; published: string[]; updated: string[]; held: { story: string; reason: string }[]; errors: { story: string; error: string }[]; budget?: string; spent_usd?: number; skipped_for_budget?: string[] }

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
  const report: RunReport = { started_at: new Date().toISOString(), edition: editionName, wire_items: 0, published: [], updated: [], held: [], errors: [] };
  log(`Edition: ${editionName}`, edition);

  // Spending guard: this edition's allowance. With nothing left, publish nothing new and spend nothing.
  const budget = editionBudget();
  report.budget = budget.note;
  report.skipped_for_budget = [];
  if (budget.usd < newsroom.budget.minEditionUSD) {
    log("No budget left for this edition. Skipping the newsroom; the site is rebuilt from existing content.");
    const runs = readState<RunReport[]>("runs", []);
    writeState("runs", [{ ...report, spent_usd: 0 }, ...runs].slice(0, 120));
    return;
  }

  // Year in review: compiled once while the section is live (at most two attempts).
  await buildRecap().catch((e) => log("Recap failed:", (e as Error).message));

  // 1. Wire Desk: RSS + web search, in parallel.
  const all = loadArticles();
  const recent = all.filter((a) => Date.now() - Date.parse(a.updated_at) < 48 * 3600_000);
  const [wire, searched] = await Promise.all([
    pullWire(feeds, edition.lookbackHours),
    newsroom.webSearchDiscovery
      ? discoverWithSearch(edition.lookbackHours, recent.map((a) => a.en.headline)).catch((e) => { log("Web search discovery failed:", e.message); return [] as WireItem[]; })
      : Promise.resolve([] as WireItem[]),
  ]);
  writeState("feed-health", wire.health);

  // Drop items we already used in earlier editions.
  const seen = readState<Record<string, string>>("seen", {});
  const pool = [...wire.items, ...searched].filter((i, idx, arr) => !seen[i.id] && arr.findIndex((x) => x.id === i.id) === idx);
  report.wire_items = pool.length;
  const byId = new Map(pool.map((i) => [i.id, i]));

  // 2. Assignment Editor.
  const plan = await planEdition(pool, recent, edition.maxNew, edition.maxUpdates);
  log(`Plan: ${plan.length} stories`, plan.map((p) => `${p.action}:${p.story_key}`));

  // 3. Each story: research -> write -> fact-check -> translate. Several at a time.
  await mapLimit(plan, newsroom.concurrency, async (a: Assignment) => {
    // Stories are planned most important first, so the ones cut for budget are the least important.
    if (spentThisRun() >= budget.usd) { report.skipped_for_budget!.push(a.story_key); return; }
    try {
      const items = a.item_ids.map((id) => byId.get(id)).filter((x): x is WireItem => !!x);
      if (!items.length) return;
      const existing = a.action === "update" ? all.find((x) => x.slug === a.update_slug) : undefined;
      if (a.action === "update" && !existing) a.action = "new";
      // A story a human editor has edited is theirs: the newsroom leaves it alone.
      if (existing?.locked) { log(`Skipped update of ${existing.slug}: locked by an editor`); return; }

      const facts = await buildFactSheet(items, a.angle, existing ? JSON.stringify(existing.en) : undefined);
      const draft = await writeArticle(facts, a.angle, a.category, existing?.en);
      const check = await factCheck(draft.article, facts);
      const passes = check.score >= newsroom.minFactcheckScore;
      const now = new Date().toISOString();

      if (!passes || !newsroom.autoPublish) {
        report.held.push({ story: a.story_key, reason: passes ? "autoPublish is off" : `fact-check score ${check.score}: ${check.issues.join("; ")}` });
      }
      const ar = passes ? await translateToArabic(check.corrected).catch((e) => { log(`Arabic failed for ${a.story_key}:`, e.message); return undefined; }) : undefined;

      // Photo Desk: a new story gets a photo; an update keeps the one it has.
      const slug = existing?.slug ?? uniqueSlug(slugify(check.corrected.headline), all);
      const image = existing?.image ?? (passes
        ? await findPhoto(slug, existing?.published_at ?? now, check.corrected, draft.image_queries).catch((e) => { log(`Photo failed for ${a.story_key}:`, e.message); return undefined; })
        : undefined);

      const article: Article = existing
        ? {
            ...existing,
            en: check.corrected, ar: ar ?? existing.ar, image,
            sources: dedupeSources([...draft.sources, ...existing.sources]),
            social: draft.social, factcheck: { score: check.score, notes: check.issues.join("; ") },
            breaking: draft.breaking || a.breaking, updated_at: now,
            updates: [...existing.updates, { at: now, note: draft.update_note || "Updated with new information." }],
            status: passes && newsroom.autoPublish ? "published" : existing.status,
          }
        : {
            id: hash(a.story_key + now),
            slug, image, image_queries: draft.image_queries, photo_tries: passes ? 1 : 0,
            story_key: a.story_key, category: draft.category || a.category, countries: draft.countries,
            published_at: now, updated_at: now, updates: [],
            sources: dedupeSources(draft.sources), en: check.corrected, ar,
            social: draft.social, factcheck: { score: check.score, notes: check.issues.join("; ") },
            breaking: draft.breaking || a.breaking,
            status: passes && newsroom.autoPublish ? "published" : "held",
          };
      // A held update keeps the old published text live; store the draft separately for an editor.
      if (existing && article.status === "published" && !(passes && newsroom.autoPublish)) {
        writeState(`held-${article.slug}`, { ...article, status: "held" });
      } else {
        saveArticle(article);
        all.unshift(article);
      }
      for (const it of items) seen[it.id] = now;
      if (article.status === "published" && passes) {
        (existing ? report.updated : report.published).push(article.slug);
        queueSocial(article, !!existing);
      }
      log(`${existing ? "Updated" : "Wrote"} ${article.slug} (score ${check.score}, ${article.status})`);
    } catch (e) {
      if (e instanceof BudgetError) { report.skipped_for_budget!.push(a.story_key); return; }
      log(`Story ${a.story_key} failed:`, (e as Error).message);
      report.errors.push({ story: a.story_key, error: (e as Error).message });
    }
  });

  // 4. Morning Brief.
  if (edition.brief) {
    const today = dubaiParts().date;
    const last24 = loadArticles().filter((a) => a.status === "published" && Date.now() - Date.parse(a.updated_at) < 24 * 3600_000);
    if (last24.length >= 3 && spentThisRun() < budget.usd * 1.2) {
      try { saveBrief(await writeBrief(today, last24)); log(`Morning Brief ${today} written`); }
      catch (e) { report.errors.push({ story: "morning-brief", error: (e as Error).message }); }
    }
  }

  // Forget seen items after 7 days.
  const cutoff = Date.now() - 7 * 86400_000;
  flushPhotoLog();
  // Stories that ran without a picture get a second try with fresh search terms.
  if (spentThisRun() < budget.usd) await backfillPhotos(newsroom.photoBackfillPerEdition).catch((e) => log("Photo backfill failed:", e.message));
  writeState("seen", Object.fromEntries(Object.entries(seen).filter(([, t]) => Date.parse(t) > cutoff)));
  const runs = readState<RunReport[]>("runs", []);
  report.spent_usd = Math.round(spentThisRun() * 1000) / 1000;
  if (report.skipped_for_budget!.length) log(`Skipped for budget: ${report.skipped_for_budget!.join(", ")}`);
  writeState("runs", [report, ...runs].slice(0, 120));
  log(`Spent this edition: $${report.spent_usd} (allowance $${budget.usd.toFixed(2)})`);
  log(`Done: ${report.published.length} new, ${report.updated.length} updated, ${report.held.length} held, ${report.errors.length} errors`);
  if (plan.length > 0 && report.published.length + report.updated.length === 0 && report.errors.length === plan.length) process.exitCode = 1;
}

function dedupeSources(s: { name: string; url: string }[]) {
  return s.filter((x, i) => x.url?.startsWith("http") && s.findIndex((y) => y.url === x.url) === i).slice(0, 8);
}

function uniqueSlug(base: string, all: Article[]) {
  const taken = new Set(all.map((a) => a.slug));
  let slug = base, n = 2;
  while (taken.has(slug)) slug = `${base}-${n++}`;
  return slug;
}

function queueSocial(a: Article, isUpdate: boolean) {
  const q = readState<{ slug: string; published_at: string; is_update: boolean; queued_at: string }[]>("social-queue", []);
  if (!q.some((x) => x.slug === a.slug)) q.push({ slug: a.slug, published_at: a.published_at, is_update: isUpdate, queued_at: new Date().toISOString() });
  writeState("social-queue", q);
}

main().catch((e) => {
  console.error(e);
  // Keep a short, secret-free note of the failure with the content so it can be diagnosed later.
  const err = e as { message?: string; status?: number; name?: string };
  try { writeState("last-error", { at: new Date().toISOString(), name: err.name, status: err.status, message: String(err.message ?? e).slice(0, 1500) }); } catch { /* ignore */ }
  process.exit(1);
});
