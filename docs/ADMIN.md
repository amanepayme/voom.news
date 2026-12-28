# Admin panel

Open **https://voom.news/admin/**. It is the editor's back office: edit or write stories, upload photos, put up a news flash, manage sections, the year recap, magazines and sponsors.

## How it works

The site has no server and no database. The panel talks straight to GitHub with the editor's own access token. Every save is a commit to this repository, and the **Publish site** workflow rebuilds voom.news about two minutes later. Every earlier version of everything can be restored from the repository history.

## Signing in

Each editor needs a GitHub account with write access to this repository, and their own token:

1. GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
2. Repository access: **Only select repositories** → this repository.
3. Permissions → Repository permissions → **Contents: Read and write**. Nothing else.
4. Set an expiry, generate, and paste the token into the sign-in page.

The token stays in the browser's memory unless "Keep me signed in on this device" is ticked. To remove an editor, remove their access to the repository on GitHub.

## What each page does

| Page | What it does | Saved to |
|---|---|---|
| Dashboard | Stories waiting for an editor, recent editions, AI spend, pinned top story | reads `content/state/` |
| Stories | Edit any story (English and Arabic), write a new one, upload a photo, hold, publish, delete, mark breaking, pin to the top | `content/articles/`, `content/images/` |
| Breaking news | A flash on every page: a bar, a pop-up, or a big full-width headline. Expires by itself | `content/admin/breaking.json` |
| Year recap | The year-in-review section at the top of the home page and its full page | `content/admin/recap.json` |
| Sections | Add, remove, rename, reorder and highlight sections | `content/admin/sections.json` |
| Magazines | Business magazines and online journals, listed on the Business section and `/magazines/` | `content/admin/magazines.json` |
| Advertisers | Sponsor bookings for the top slot, and the enquiry form address | `content/admin/ads.json` |

Stories an editor has saved are marked `locked` and the AI newsroom never rewrites them.

## Limits to know about

- **Everything saved is public.** The repository is public, including held stories. Do not keep private information or contact details in the panel.
- **Messages from advertisers and publishers** need a private inbox, which a public static site cannot provide. Connect a form service on the Advertisers page; its inbox holds the conversations.
- **A news flash is not instant.** It appears after the rebuild, about two minutes after saving. Pages already open pick it up within a minute after that.
- **No roles.** Anyone with write access to the repository can do everything in the panel.

## Year recap

The section shows until the date set on the Year recap page (5 January 2027, Dubai time) and then comes down by itself; `/2026/` stays as an archive. Highlights come from two places: an editor types them in, or the AI newsroom compiles them once from web sources, with each item checked against its source by the Standards Editor (`src/agents/recap.ts`). To compile them now, push a commit whose message contains `[recap]`. Until there are highlights the section shows our own entertainment stories.
