# Photos

Copying photos from other news sites is copyright infringement, so the newsroom never does it. Instead the **Photo Desk** (`src/agents/photo.ts`) finds a photo Voom is allowed to use for every story.

## How it works (automatic)
1. The Reporter suggests 3 photo searches for the story's place, building, organisation or object (e.g. "Dubai Metro train").
2. The Photo Desk searches:
   - **Wikimedia Commons** (no key needed): real photos of places, landmarks, institutions, officials and events. Only CC0, public domain, CC BY and CC BY-SA licences are accepted.
   - **Pexels** (free key): good-quality stock for general topics. Get a key at pexels.com/api and add it as the GitHub secret `PEXELS_API_KEY`.
3. The **Photo Editor** (Claude, looking at the actual pictures) picks the best one, or none. It rejects anything misleading, disrespectful, low quality, or showing private people.
4. The photo is cropped to 16:9, saved in `content/images/`, and shown on the article, the home page and the social card, with an honest caption ("File photo: …" or "Illustrative image: …") and the credit and licence the photographer requires.
5. No suitable photo → the story runs with the branded text card. An update to a story keeps its photo.

## What this does not give you
Photos **of the news event itself** (today's press conference, today's match). Free libraries cannot have those. Ways to get them, best first:

| Option | Cost | How |
|---|---|---|
| **WAM photos** | Usually free with credit, by agreement | Ask WAM (wam.ae) for permission to use their photos with credit. Most official UAE news comes with WAM pictures. |
| **Government media offices** | Free with credit | Dubai Media Office, Abu Dhabi Media Office and ministries publish handout photos for media use. Register as media. |
| **Wire agency subscription** | Paid (monthly) | Reuters Connect, AFP, AP or Getty Images editorial. The standard for news sites. |
| **Your own photos** | Free | Put a 1200×675 JPG in `content/images/YYYY/MM/<slug>.jpg` (+ `-thumb.jpg` at 600×338) and set the article's `image` block with `"provider": "own"`. |

When you have one of these agreements, tell Claude to add it as a source in `src/agents/photo.ts`.

## Why not AI-generated pictures?
A realistic AI image on a news story can make readers think it shows the real event, which damages trust and can break UAE media rules on misleading content. Google also expects AI images to be labelled. If you want them for clearly illustrative use (explainers, features), it can be added as a labelled "AI illustration" option.

## Storage
Each story's photos take about 150 KB. GitHub Pages sites should stay under 1 GB, which is roughly 6 months at 30 stories a day. Before then, move `content/images` to image hosting (Cloudflare R2 or similar).

## Retries and the photo log

- Libraries searched, in order: Wikimedia Commons, Openverse (openly licensed photos from Flickr and others), and Pexels when `PEXELS_API_KEY` is set.
- Each edition gives recent stories that still have no picture one more try with fresh search terms (two tries per story at most).
- `npm run photos` runs that retry on its own. A push whose commit message contains `[photos]` runs it on GitHub.
- Every attempt is written to `content/state/photo-log.json`: what was searched, how many candidates each library returned, download errors, and what the Photo Editor decided.
