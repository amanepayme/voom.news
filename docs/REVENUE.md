# Revenue channels

Ordered by how soon each one can earn. The site already has the slots and pages for all of them.

| # | Channel | When | How to switch it on |
|---|---|---|---|
| 1 | **Direct sponsorship**: "Sponsor of the day" in the top slot, Morning Brief sponsor, section sponsor | Week 1 (sell to people you know) | `config/site.json` → `monetization.sponsorOfTheDay: {"name","url","text"}`. Links get `rel="sponsored"`. |
| 2 | **Newsletter (Voom Morning Brief)** | Week 1 | Beehiiv (has a built-in ad network and paid subscriptions) or Buttondown. Put the form URL in `newsletter.formAction`. Paste each day's brief from `/brief/<date>/`. |
| 3 | **Google AdSense** | After 2 to 4 weeks of steady publishing with real traffic | Apply at adsense.google.com with voom.news. When approved, set `monetization.adsenseClientId` (`ca-pub-…`) and the three `adSlots` IDs. `ads.txt` is generated automatically. |
| 4 | **Social packages** | When accounts pass ~5k followers | Sponsored posts across X, Instagram, Telegram and WhatsApp channel, sold with the site placements. |
| 5 | **Partner content** | Month 2+ | Clearly labelled "Sponsored" articles. UAE rules require ads to be identifiable as ads; never present them as news. |
| 6 | **Affiliate** (travel, credit cards, telecom, property portals) | Month 2+ | Add affiliate links in Life, Business and evergreen explainers, marked `rel="sponsored"`. |
| 7 | **Premium ad networks** (e.g. Ezoic, Mediavine, Raptive, or Gulf networks) | Above their traffic minimums | Replace AdSense for higher rates. |

## Media kit basics
Audience (UAE/GCC, English + Arabic), monthly users and page views (from GA4/Plausible), newsletter subscribers and open rate, social followers, formats and rates. The `/advertise/` page already lists the formats; ads@voom.news receives enquiries.

## Who buys
Real estate developers and brokers, banks and fintech, telecoms, airlines and travel, schools and universities, car dealers, recruitment, government and event campaigns (Expo City, GITEX, Dubai Shopping Festival seasons).
