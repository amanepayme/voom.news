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

interface Bucket { usd: number; reserved_usd?: number; calls: number; searches: number; input_tokens: number; output_tokens: number; by_agent: Record<string, number> }
interface Spend { months: Record<string, Bucket>; days: Record<string, Bucket> }
const empty = (): Bucket => ({ usd: 0, calls: 0, searches: 0, input_tokens: 0, output_tokens: 0, by_agent: {} });
const round = (n: number) => Math.round(n * 1e5) / 1e5;

const today = () => dubaiParts().date; // YYYY-MM-DD in Dubai
const load = () => readState<Spend>("spend", { months: {}, days: {} });

export class BudgetError extends Error {}

let runSpent = 0;
let runReserved = 0;
let runLimit: number | undefined;
export const setRunLimit = (usd: number) => { if (!Number.isFinite(usd) || usd < 0) throw new BudgetError("Invalid run budget"); runLimit = usd; };
export const reservedThisRun = () => runReserved;
const total = (b?: Bucket) => {
  const usd = b?.usd ?? 0, reserved = b?.reserved_usd ?? 0;
  if (![usd, reserved].every(n => Number.isFinite(n) && n >= 0)) throw new BudgetError("Invalid saved spend ledger");
  return usd + reserved;
};
export const spentThisRun = () => runSpent;
export const spentThisMonth = () => total(load().months[today().slice(0, 7)]);

/** Preflight reserves an estimated upper allowance before a billable request,
 * synchronously and persistently, so concurrent calls do not share the same room.
 * Provider-side limits remain necessary: tool responses, failed calls, pricing changes
 * and process crashes can affect the invoice. No automatic release on an unknown failure. */
export interface Reservation { day: string; month: string; usd: number; settled: boolean }
export function assertWithinHardCap() {
  if (spentThisMonth() >= newsroom.budget.monthlyHardCapUSD) throw new BudgetError("Monthly estimated cap reached");
}
export function reserveRequest(usd: number): Reservation {
  if (!Number.isFinite(usd) || usd <= 0) throw new BudgetError("Invalid request reservation");
  if (runLimit === undefined) runLimit = editionBudget().usd;
  const s = load(), day = today(), month = day.slice(0, 7);
  const amount = Math.ceil(usd * 1e5) / 1e5;
  if (runSpent + runReserved + amount > runLimit + 1e-8 ||
      total(s.months[month]) + amount > newsroom.budget.monthlyHardCapUSD + 1e-8)
    throw new BudgetError("Insufficient estimated room for the next request");
  for (const b of [(s.months[month] ??= empty()), (s.days[day] ??= empty())])
    b.reserved_usd = round((b.reserved_usd ?? 0) + amount);
  writeState("spend", s);
  runReserved = round(runReserved + amount);
  return { day, month, usd: amount, settled: false };
}
export function estimateReservation(model: string, input: number, output: number, searches: number, fetches: number, fetchTokens: number) {
  if (![input, output, searches, fetches, fetchTokens].every(n => Number.isFinite(n) && n >= 0)) throw new BudgetError("Invalid token allowance");
  // Tool results are not known to the token-count call: budget generously for search
  // results, fetched pages, prompt overhead and tool-loop reprocessing.
  const toolInput = searches * 25000 + fetches * fetchTokens;
  const padded = Math.ceil((input + toolInput + 2000) * (searches + fetches > 0 ? 2 : 1.25));
  return Math.max(0.001, costOf(model, { cache_creation_input_tokens: padded, output_tokens: output, server_tool_use: { web_search_requests: searches } }));
}

/** Add one response's cost to the ledger (saved straight away, so a crash cannot lose it). */
export function recordUsage(model: string, agent: string, u: Usage, reservation?: Reservation): number {
  if (!Number.isFinite(u.input_tokens) || !Number.isFinite(u.output_tokens)) throw new BudgetError("Missing provider usage; reservation retained");
  const usd = costOf(model, u);
  if (!Number.isFinite(usd) || usd < 0) throw new BudgetError("Invalid provider usage; reservation retained");
  if (reservation?.settled) throw new BudgetError("Already settled request");
  const s = load(), day = reservation?.day ?? today(), month = reservation?.month ?? day.slice(0, 7);
  for (const b of [(s.months[month] ??= empty()), (s.days[day] ??= empty())]) {
    if (reservation) b.reserved_usd = round(Math.max(0, (b.reserved_usd ?? 0) - reservation.usd));
    b.usd = round(b.usd + usd); b.calls++; b.searches += u.server_tool_use?.web_search_requests ?? 0;
    b.input_tokens += (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    b.output_tokens += u.output_tokens ?? 0;
    b.by_agent[agent] = round((b.by_agent[agent] ?? 0) + usd);
  }
  // Keep 62 days and 24 months of history.
  s.days = Object.fromEntries(Object.entries(s.days).sort().slice(-62));
  s.months = Object.fromEntries(Object.entries(s.months).sort().slice(-24));
  writeState("spend", s);
  runSpent += usd;
  if (reservation) { reservation.settled = true; runReserved = round(Math.max(0, runReserved - reservation.usd)); }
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
  const spentMonth = total(s.months[month]), spentDay = total(s.days[day]);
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
