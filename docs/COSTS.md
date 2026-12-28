# Costs and the spending guard

The newsroom is built to spend about **$50 a month** on the Claude API and never more than **$90** by its own count (kept under a $100 limit to leave a margin).

## How spending is controlled

1. **Cheaper models.** Every agent runs on Claude Haiku 5.5 ($0.10 / $0.50 per million tokens). Only the Standards Editor (fact-check) runs on Claude Sonnet 5.6 ($2 / $10), because that is the step that protects accuracy. The earlier setup ran everything on Claude Opus 5.5 ($4 / $20).
2. **Fewer paid web searches.** Web search costs $10 per 1,000 searches. Research now gets 1 search per story (was 3) and reads the source pages instead, which costs only tokens. Search-based story discovery is off; the feeds supply the stories.
3. **Smaller editions.** Morning: up to 10 new stories and 2 updates. Each update edition: up to 7 new and 2 updates.
4. **A spending guard** (`src/lib/budget.ts`). Every Claude call is priced from the usage the API reports and added to `content/state/spend.json`.
   - Each edition gets an allowance: the month's remaining target spread over the days left, never more than 1.5x the even daily rate, split across the editions left that day (the morning edition takes a double share).
   - When an edition's allowance is used up it stops starting stories. The least important planned stories are the ones dropped, and the run report lists them under `skipped_for_budget`.
   - At the monthly hard cap no Claude call is made at all until the next month. The site stays up with what it has.

## Settings (`config/newsroom.json`)

| Setting | Meaning |
|---|---|
| `budget.monthlyTargetUSD` | What the newsroom paces itself to (50) |
| `budget.monthlyHardCapUSD` | Where it stops calling Claude (90) |
| `budget.maxDailyFactor` | A day may use at most this many times the even daily rate (1.5) |
| `model` / `models` | Default model, and per-agent overrides |
| `researchWebSearches`, `maxWebFetches`, `maxFetchTokens` | Search and page-reading limits per story |
| `editions.*.maxNew` / `maxUpdates` | Story limits per edition |

## Where to look

- `content/state/spend.json`: spend per day and per month, split by agent.
- `content/state/runs.json`: each edition's allowance, what it spent and what it skipped.

## Limits of the guard

The ledger is an estimate at public list prices, not the invoice, and it only counts calls made by this code. **Set a monthly spend limit of $100 on the workspace in the Claude Console** as the real backstop.
