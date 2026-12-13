# Social accounts

Creating accounts needs a person (phone and email verification, platform terms), so claim these yourself. Suggested handles are below; if one is taken, use the same fallback everywhere and update `config/site.json` → `social`.

| Platform | Handle | Bio |
|---|---|---|
| X | @voomnews | UAE & GCC news, fast and clear. Morning Brief at 5 AM GST. 🇦🇪 voom.news |
| Instagram | @voom.news | (same) |
| Facebook Page | Voom News (/voomnews) | (same) |
| LinkedIn Company | Voom News | Business and policy news for the UAE and GCC |
| TikTok | @voom.news | 60-second news from the UAE and Gulf |
| YouTube | @voomnews | (same) |
| Telegram channel | @voomnews | (same) |
| WhatsApp Channel | Voom News | (same; WhatsApp Channels has no posting API, so paste the Morning Brief by hand) |

Use the favicon (`public/favicon.svg`) as the profile picture.

## Connect auto-posting (add as GitHub Actions secrets)

| Platform | Secrets | How to get them |
|---|---|---|
| Telegram (easiest, free) | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Create a bot with @BotFather, add it as an admin of your channel, chat ID is `@voomnews` |
| X | `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET` | developer.x.com → project and app with Read and Write, generate user access tokens. Check the current API tier: the free tier has a low monthly post cap |
| Facebook Page | `FB_PAGE_ID`, `FB_PAGE_TOKEN` | Meta for Developers app → long-lived Page access token with `pages_manage_posts` |
| Instagram | `IG_USER_ID` (+ `FB_PAGE_TOKEN`) | Instagram professional account linked to the Facebook Page, `instagram_content_publish` permission |
| LinkedIn | `LINKEDIN_TOKEN`, `LINKEDIN_ORG_URN` (`urn:li:organization:123`) | LinkedIn developer app with Community Management API access (needs approval) |

Platforms without secrets are skipped. Results are logged in `content/state/social-log.json`.
