# The Voom agent team

Every agent runs on Claude (Claude Haiku 5.5, with the fact-check on Claude Sonnet 5.6; set in `config/newsroom.json`, see `docs/COSTS.md`), shares one house-style prompt (`src/agents/style.ts`), and has one job. They run inside GitHub Actions, so nothing needs a server.

| Agent | File | Runs | Job |
|---|---|---|---|
| **Wire Desk** | `src/lib/feeds.ts`, `src/agents/wire.ts` | every edition | Pulls 21 RSS feeds in parallel and searches the web for news from the last hours that feeds missed. Logs feed health. |
| **Assignment Editor** | `src/agents/scout.ts` | every edition | Groups reports about the same event, ranks stories for UAE/GCC readers, decides new story vs update to one we already ran, picks the category and the angle. |
| **Researcher** | `src/agents/research.ts` | per story | Reads the original source pages and searches for the latest official statement. Writes a fact sheet with numbered sources. Writes no prose. |
| **Reporter** (+ SEO + Social copy) | `src/agents/writer.ts` | per story | Writes the article in the Voom format from the fact sheet only, plus headline, meta description and keywords, and posts for X, Telegram, Facebook, Instagram, LinkedIn and WhatsApp. On updates, rewrites so the new facts lead and logs what changed. |
| **Standards Editor** | `src/agents/factcheck.ts` | per story | Checks every claim against the fact sheet, removes anything unsupported or legally risky, scores 1 to 10. Below `minFactcheckScore` (8), the story is held, not published. |
| **Photo Desk + Photo Editor** | `src/agents/photo.ts` | per story | Searches Wikimedia Commons and Pexels for a licensed photo, looks at the candidates, picks one that is accurate and not misleading (or none), crops it, writes caption, alt text and credit. See docs/PHOTOS.md. |
| **Arabic Desk** | `src/agents/translator.ts` | per story | Writes the Arabic edition in Gulf newsroom Modern Standard Arabic, with Arabic SEO fields. |
| **Brief Editor** | `src/agents/brief.ts` | 5 AM | Writes the Voom Morning Brief (English and Arabic) for the site, newsletter and WhatsApp. |
| **Social Desk** | `src/publish/social-post.ts` | after deploy | Posts new stories and updates to every connected platform, breaking news first, max 8 per run, retries failures. |
| **Growth & Revenue Manager** | `src/agents/growth.ts` | Sundays | Reviews the week (output, failures, feeds, social, Search Console export if provided) and writes `reports/growth-<date>.md`: coverage gaps, SEO actions, social and newsletter tactics, revenue actions, config changes. |

## Human roles the agents do not replace
- **Editor-in-chief (1 person, part-time to start):** reads the run log daily, approves held stories, handles corrections and legal questions, owns the licence.
- **Sales (later):** sells sponsorships using the media kit; the Growth agent suggests targets every week.

## Controls
- `autoPublish: false` → everything is held for approval (good for the first week).
- `minFactcheckScore` → raise to 9 for stricter publishing.
- `editions.*.maxNew` → stories per edition (and cost).
- `effort` per agent → raise `writer`/`research` to `high` for better quality at higher cost.
