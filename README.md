# Voom News: voom.news

An AI-assisted newsroom for the UAE and GCC. It finds the news, writes it in the Voom format, fact-checks it, publishes it in English and Arabic, and posts it to social channels. It runs on its own:

| Dubai time | Edition |
|---|---|
| 04:40 → live ~05:00 | **Morning edition**: 24 hours of news, up to 12 new stories, plus the **Voom Morning Brief** |
| 10:40, 16:40, 22:40 | **Update editions**: new stories from the last 6 hours, and updates to stories that moved |
| any time | **Breaking news**: GitHub → Actions → Newsroom → Run workflow |

## How it works

```
RSS feeds (21) ─┐
                ├─► Assignment Editor ─► per story: Researcher ─► Reporter ─► Standards Editor ─► Arabic Desk ─► site + social queue
Web search ─────┘   (cluster, rank,        (reads sources,  (Voom format,  (checks every claim;
                     new vs update)         fact sheet)      SEO, social)   holds anything < 8/10)
                                                              then Photo Desk picks a licensed photo (docs/PHOTOS.md)
```
Then the static site is rebuilt and deployed to GitHub Pages, and the Social Desk posts to the platforms you connected. See [docs/AGENTIC_TEAM.md](docs/AGENTIC_TEAM.md).

**The Voom format:** headline · one-line dek · *Voom in 30 seconds* (3 points) · What happened · Why it matters (for UAE/GCC readers) · What's next · Sources.

## Set up (about 30 minutes)

Do [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) first: the legal step (UAE media licence) matters.

1. **Create a GitHub repo** (public, so GitHub Pages is free) and push this folder.
2. **Add the secret** `ANTHROPIC_API_KEY`: repo → Settings → Secrets and variables → Actions. Get a key at console.anthropic.com.
3. **Turn on Pages**: Settings → Pages → Source: **GitHub Actions**. Custom domain: `voom.news`, then tick **Enforce HTTPS**.
4. **Point DNS** at your registrar for voom.news:
   - `A` records for `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - `CNAME` for `www` → `<your-github-username>.github.io`
5. **First edition**: Actions → Newsroom → Run workflow → `morning`. After that it runs on schedule.
6. **Social, ads, newsletter, analytics**: add secrets and IDs per [docs/SOCIAL.md](docs/SOCIAL.md) and [docs/REVENUE.md](docs/REVENUE.md).

## Local commands

```bash
npm install
npm run demo && PORT=4321 OUT_DIR=dist-demo npm run preview   # preview the design with sample articles
ANTHROPIC_API_KEY=... npm run newsroom:morning                 # run an edition locally
npm run build && npm run preview                               # build and preview the real site
npm run growth                                                 # weekly growth & revenue report
```

## Configuration

| File | What it controls |
|---|---|
| `config/site.json` | Name, URLs, editor-in-chief, social links, AdSense IDs, sponsor of the day, newsletter form, analytics |
| `config/newsroom.json` | Model, effort per agent, stories per edition, fact-check threshold, `autoPublish` |
| `config/sources.json` | RSS feeds. Check `content/state/feed-health.json` after the first runs and fix any that fail |

## Running costs

Claude API: paced to about **$50 a month**, with a hard stop at $90 by the newsroom's own count. See `docs/COSTS.md`. GitHub Actions and Pages are free for a public repository.

## Content and state

- `content/articles/YYYY/MM/<slug>.json`: every article (English, Arabic, sources, social copy, fact-check score)
- `content/briefs/`: Morning Briefs
- `content/state/`: feed health, run log (`runs.json`), social queue and log, held update drafts
- Articles scoring below the threshold are saved with `"status": "held"` and not published. To publish one after review, set `"status": "published"` and push.

## Flagship sections

Fintech & Startups, Entertainment & Tourism, and Property are marked `"featured": true` in `config/site.json`. They sit directly under the main story on the home page, are highlighted in the menu, and get at least 2 stories each per edition (`flagshipMinPerEdition`). Each has an `editorial` brief in `config/site.json` that tells the agents what to cover and in what tone; edit that text to steer a section. Companies, venues and developers can send news through `/submit/`.

## Two front pages: UAE and World

The home page carries a World block and a UAE block. A visitor in the UAE sees UAE first; everyone else (and search engines) sees World first, then UAE. The choice is made in this order: the visitor's own pick on the "Edition: UAE | World" switch, then their IP country if the site is behind Cloudflare, then their device time zone (Asia/Dubai). GitHub Pages cannot read a visitor's IP on its own: to get true IP detection, put the domain behind Cloudflare's free plan (the page then reads `/cdn-cgi/trace`); until then the time-zone check does the job. Every edition includes at least 4 UAE and 4 world stories (`uaeMinPerEdition`, `worldMinPerEdition` in `config/newsroom.json`).

## Admin panel

Editors work at `/admin/`: stories, photos, breaking-news flashes, sections, the year recap, magazines and sponsors. See `docs/ADMIN.md`.

## Workflows

- **Publish site** (`.github/workflows/site.yml`): rebuilds and publishes the site on every content, settings or code change. No AI calls.
- **Newsroom** (`.github/workflows/newsroom.yml`): the scheduled AI editions. A push starts it only when the commit message contains `[edition:morning]`, `[edition:update]`, `[photos]` or `[recap]`.
