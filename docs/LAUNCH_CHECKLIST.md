# Launch checklist

## 1. Legal (do this before going live)
- [ ] **UAE media licence.** News websites operating in or from the UAE need a licence from the **UAE Media Council** under the Media Regulation Law (Federal Decree-Law No. 55 of 2023), which also sets content standards and penalties for unlicensed activity. Apply through the UAE Media Council (uaemc.gov.ae) or a free-zone media authority (e.g. Dubai Media City / Dubai Development Authority, twofour54 in Abu Dhabi) as part of setting up the company. Confirm the exact requirements with the Council or a UAE media lawyer. When licensed, put the licence number in `config/site.json` → `publisher.mediaLicence` (it shows in the footer and About page).
- [ ] **Company and trade licence** in the name you publish under. Set `publisher.legalName` and `address`.
- [ ] **A named human editor.** Put a real editor-in-chief in `config/site.json` → `editorInChief`. Google News and readers trust named, accountable editors, and the law holds the publisher responsible for what is published. Someone should read the held stories and the run log every day.
- [ ] **Copyright.** The agents write original reports with links to sources and never copy articles or photos. Photos come only from licensed libraries with credit (docs/PHOTOS.md). Do not add photos you do not have rights to.

## 2. Domain and hosting
- [ ] GitHub repo created, code pushed, `ANTHROPIC_API_KEY` secret added
- [ ] Pages source set to GitHub Actions, custom domain `voom.news`, HTTPS enforced
- [ ] DNS A and CNAME records set (see README)
- [ ] Email addresses working: newsroom@, corrections@, ads@ voom.news (Google Workspace, Zoho or your registrar's mail)

## 3. First week
- [ ] Run the `morning` edition by hand and read every article
- [ ] Check `content/state/feed-health.json`; replace failing feeds in `config/sources.json`
- [ ] If quality is not where you want it, set `"autoPublish": false` in `config/newsroom.json`: stories are then saved as held for an editor to approve
- [ ] Google Search Console: verify voom.news, submit `/sitemap.xml` and `/sitemap-news.xml`
- [ ] Google News Publisher Center: add the publication (needs the About, Contact and Editorial standards pages, which are built in)
- [ ] Bing Webmaster Tools: import from Search Console
- [ ] Analytics: add a GA4 ID or Plausible domain in `config/site.json`
- [ ] Photos: add a free `PEXELS_API_KEY` secret; ask WAM and the media offices for photo permission (docs/PHOTOS.md)
- [ ] Create social accounts and connect them (docs/SOCIAL.md)
- [ ] Newsletter: create a Beehiiv or Buttondown publication, put its form URL in `config/site.json` → `newsletter.formAction`

## 4. After 2 to 4 weeks of steady publishing
- [ ] Apply for Google AdSense (docs/REVENUE.md)
- [ ] Send the media kit to the first advertisers
