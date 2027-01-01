/**
 * Growth & Revenue Manager (weekly). Reviews what the newsroom published, what failed, and what readers
 * clicked (if a Search Console export is provided), then writes a plan: coverage gaps, SEO fixes,
 * social and newsletter moves, and revenue actions. Output: reports/growth-YYYY-MM-DD.md
 */
import fs from "node:fs";
import { ask } from "../lib/claude.js";
import { site } from "../lib/config.js";
import { loadArticles, readState } from "../lib/store.js";
import { dubaiParts } from "../lib/util.js";
import { HOUSE_STYLE } from "./style.js";

async function main() {
  const week = loadArticles().filter((a) => a.status === "published" && Date.now() - Date.parse(a.published_at) < 7 * 86400_000);
  const byCat = Object.entries(week.reduce<Record<string, number>>((m, a) => ((m[a.category] = (m[a.category] ?? 0) + 1), m), {}));
  const runs = readState<{ edition: string; published: string[]; updated: string[]; held: unknown[]; errors: unknown[]; started_at: string }[]>("runs", []).slice(0, 28);
  const feedHealth = readState<{ name: string; ok: boolean; items: number; error?: string }[]>("feed-health", []);
  const socialLog = readState<{ platform: string; ok: boolean; error?: string }[]>("social-log", []).slice(0, 200);
  const gsc = fs.existsSync("reports/search-console.csv") ? fs.readFileSync("reports/search-console.csv", "utf8").slice(0, 20000) : "(not provided: export Search Console 'Queries' and 'Pages' as reports/search-console.csv to include it)";

  const md = await ask({
    system: HOUSE_STYLE + "\n\nYou are the Growth & Revenue Manager of Voom News. You turn data into a short, concrete weekly plan. Be honest about what the data does and does not show.",
    agent: "growth",
    effort: "high",
    prompt: `Site: ${site.url}. Goal: become the most-read news site in the UAE and GCC, and grow revenue (AdSense, direct sponsorships, Morning Brief newsletter sponsorships, social packages, partner content).
Monetization config: ${JSON.stringify(site.monetization)}; newsletter form set: ${!!site.newsletter.formAction}; analytics set: ${!!(site.analytics.ga4Id || site.analytics.plausibleDomain)}.

THIS WEEK: ${week.length} articles. By category: ${JSON.stringify(byCat)}.
Headlines:\n${week.slice(0, 80).map((a) => `- [${a.category}] ${a.en.headline} (fact-check ${a.factcheck.score}, updates ${a.updates.length})`).join("\n")}

RUNS (latest first): ${JSON.stringify(runs.map((r) => ({ at: r.started_at, ed: r.edition, new: r.published.length, upd: r.updated.length, held: r.held.length, err: r.errors.length })))}
FEED HEALTH: ${JSON.stringify(feedHealth.filter((f) => !f.ok || f.items === 0))}
SOCIAL FAILURES: ${JSON.stringify(socialLog.filter((s) => !s.ok).slice(0, 20))}
SEARCH CONSOLE: ${gsc}

Write the weekly report in Markdown:
## Scorecard (numbers above, plus what is missing to measure)
## Newsroom health (failing feeds to fix, held stories, errors)
## Coverage gaps (topics UAE/GCC readers search for that we under-cover; propose 5 evergreen explainers, e.g. visa rules, public holidays, fuel prices, school calendars)
## SEO actions (5 specific actions)
## Social and newsletter (what to post more of, growth tactics per platform)
## Revenue (the 3 most realistic revenue actions this week, with who to contact by type of advertiser)
## Config changes (exact JSON edits to config/*.json you recommend, if any)`,
  });
  fs.mkdirSync("reports", { recursive: true });
  const file = `reports/growth-${dubaiParts().date}.md`;
  fs.writeFileSync(file, `# Voom growth report, week ending ${dubaiParts().date}\n\n${md}\n`);
  console.log(`Wrote ${file}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
