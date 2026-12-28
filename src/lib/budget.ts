/**
 * Spending guard. Every Claude call is priced from the usage the API reports and added to
 * content/state/spend.json. The newsroom paces itself to the monthly target and refuses to call
 * Claude at all once the monthly hard cap is reached.
 *
 * This is an estimate at public list prices, not the invoice: also set a spend limit in the Claude Console.
 */
import { newsroom } from "./config.js";
import { readState, writeState } from "./store.js";
import { dubaiParts, log } from "./util.js";

// USD per million tokens. Source: https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-28).
interface Price { in: number; out: number; cacheRead: number; cacheWrite: number; long?: { over: number; in: number; out: number; cacheRead: number; cacheWrite: number } }
const PRICES: [prefix: string, price: Price][] = [
  ["claude-haiku-5-5", { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125, long: { over: 100_000, in: 0.5, out: 2.5, cacheRead: 0.05, cacheWrite: 0.625 } }],
  ["claude-sonnet-5", { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 }],
  ["claude-opus-5-5", { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 }],
  ["claude-opus-5-6", { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 }],
];
// A model that is not listed is priced like the most expensive one here, so the guard errs on the safe side.
const FALLBACK_PRICE: Price = { in: 10, out: 50, cacheRead: 1, cacheWrite: 12.5 };
const WEB_SEARCH_USD = 0.01; // $10 per 1,000 searches

export interface Usage {
  input_tokens?: number | null; output_tokens?: number | null;
  cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
}

export function costOf(model: string, u: Usage): number {
  let p = PRICES.find(([prefix]) => model.startsWith(prefix))?.[1] ?? FALLBACK_PRICE;
  const inp = u.input_tokens ?? 0, out = u.output_tokens ?? 0, cw = u.cache_creation_input_tokens ?? 0, cr = u.cache_read_input_tokens ?? 0;
  if (p.long && inp + cw + cr > p.long.over) p = p.long;
  return (inp * p.in + out * p.out + cw * p.cacheWrite + cr * p.cacheRead) / 1e6 + (u.server_tool_use?.web_search_requests ?? 0) * WEB_SEARCH_USD;
}

interface Bucket { usd: number; calls: number; searches: number; input_tokens: number; output_tokens: number; by_agent: Record<string, number> }
interface Spend { months: Record<string, Bucket>; days: Record<string, Bucket> }
const empty = (): Bucket => ({ usd: 0, calls: 0, searches: 0, input_tokens: 0, output_tokens: 0, by_agent: {} });
const round = (n: number) => Math.round(n * 1e5) / 1e5;

const today = () => dubaiParts().date; // YYYY-MM-DD in Dubai
const load = () => readState<Spend>("spend", { months: {}, days: {} });

export class BudgetError extends Error {}

let runSpent = 0;
export const spentThisRun = () => runSpent;
export const spentThisMonth = () => load().months[today().slice(0, 7)]?.usd ?? 0;

/** Throws when the monthly hard cap is reached. Called before every Claude request. */
export function assertWithinHardCap() {
  const spent = spentThisMonth();
  if (spent >= newsroom.budget.monthlyHardCapUSD) throw new BudgetError(`Monthly hard cap reached: $${spent.toFixed(2)} of $${newsroom.budget.monthlyHardCapUSD}. No Claude calls until next month.`);
}

/** Add one response's cost to the ledger (saved straight away, so a crash cannot lose it). */
export function recordUsage(model: string, agent: string, u: Usage): number {
  const usd = costOf(model, u);
  runSpent += usd;
  const s = load(), day = today(), month = day.slice(0, 7);
  for (const b of [(s.months[month] ??= empty()), (s.days[day] ??= empty())]) {
    b.usd = round(b.usd + usd); b.calls++; b.searches += u.server_tool_use?.web_search_requests ?? 0;
    b.input_tokens += (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    b.output_tokens += u.output_tokens ?? 0;
    b.by_agent[agent] = round((b.by_agent[agent] ?? 0) + usd);
  }
  // Keep 62 days and 24 months of history.
  s.days = Object.fromEntries(Object.entries(s.days).sort().slice(-62));
  s.months = Object.fromEntries(Object.entries(s.months).sort().slice(-24));
  writeState("spend", s);
  return usd;
}

/**
 * How much this edition may spend. The month's remaining target is spread evenly over the days left,
 * a single day never gets more than maxDailyFactor x the even daily rate, and what is left of today's
 * allowance is split across the editions still to run today.
 */
export function editionBudget(): { usd: number; note: string } {
  const b = newsroom.budget, s = load(), day = today(), month = day.slice(0, 7);
  const [y, m, d] = day.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const spentMonth = s.months[month]?.usd ?? 0, spentDay = s.days[day]?.usd ?? 0;
  const evenDaily = b.monthlyTargetUSD / daysInMonth;
  const dayAllowance = Math.min(Math.max(0, b.monthlyTargetUSD - (spentMonth - spentDay)) / (daysInMonth - d + 1), evenDaily * b.maxDailyFactor);
  const editionsLeft = 1 + b.editionHoursDubai.filter((h) => h > dubaiParts().hour).length;
  const hardRoom = Math.max(0, b.monthlyHardCapUSD - spentMonth);
  // The morning edition is the main one of the day, so it takes a double share.
  const share = dubaiParts().hour < 8 && editionsLeft > 1 ? 2 / (editionsLeft + 1) : 1 / editionsLeft;
  const usd = Math.min(Math.max(0, dayAllowance - spentDay) * share, hardRoom);
  const note = `month $${spentMonth.toFixed(2)} of $${b.monthlyTargetUSD} target ($${b.monthlyHardCapUSD} cap), today $${spentDay.toFixed(2)} of $${dayAllowance.toFixed(2)}, this edition $${usd.toFixed(2)}`;
  log(`Budget: ${note}`);
  return { usd, note };
}
