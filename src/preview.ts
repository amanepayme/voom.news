/** Private, one-off miniature edition. No calls to site build, social, recap or Photo Desk.
 * Requires a locally configured API key. Never run this in a public CI job. */
import fs from "node:fs";
import path from "node:path";
import type { WireItem } from "./lib/types.js";

async function main() {
  if (process.env.GITHUB_ACTIONS || process.env.CI) throw new Error("Use an isolated private local environment");
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("An existing authorized Anthropic API key must be configured locally");
  const out = fs.mkdtempSync(path.join(process.cwd(), "preview-run-"));
  fs.chmodSync(out, 0o700);
  process.env.CONTENT_DIR = path.relative(process.cwd(), path.join(out, "ledger"));
  const [{ planEdition }, { reviewStory }, { savePrivateDraft }, { setRunLimit, spentThisRun, reservedThisRun }, { feeds }, { pullWire }] =
    await Promise.all([import("./agents/scout.js"), import("./lib/editorial.js"), import("./lib/private-drafts.js"), import("./lib/budget.js"), import("./lib/config.js"), import("./lib/feeds.js")]);
  const budgetArg = process.argv.find(a => a.startsWith("--budget="))?.split("=")[1] ?? "0.5";
  const budget = Number(budgetArg);
  if (!Number.isFinite(budget) || budget <= 0 || budget > 5) throw new Error("Preview budget must be between 0 and 5 USD");
  setRunLimit(budget);
  const wireFile = process.argv.find(a => a.startsWith("--wire="))?.slice(7);
  const wire = wireFile ? JSON.parse(fs.readFileSync(wireFile, "utf8")) as WireItem[] : (await pullWire(feeds, 7)).items;
  const items = wire.slice(0, 25), byId = new Map(items.map(x => [x.id, x]));
  const plan = (await planEdition(items, [], 2, 0)).filter(a => a.action === "new").slice(0, 2);
  let passed = 0, held = 0, failed = 0;
  for (const a of plan) {
    const assigned = a.item_ids.map(id => byId.get(id)).filter((i): i is WireItem => !!i).slice(0, 6);
    if (!assigned.length) continue;
    try {
      const reviewed = await reviewStory(assigned, a.angle, a.category);
      savePrivateDraft(reviewed, path.join(out, "drafts"));
      reviewed.passes ? passed++ : held++;
    } catch { failed++; break; }
  }
  console.log(JSON.stringify({ private_preview: true, planned: plan.length, passed, held, failed, estimated_usd: spentThisRun(), outstanding_reservations_usd: reservedThisRun(), directory: path.basename(out) }));
  if (failed || !plan.length) process.exitCode = 1;
}
main().catch(e => { console.error("Private preview stopped:", (e as Error).name); process.exitCode = 1; });
