# Becoming the most-read news site in the UAE and GCC

Nobody can promise the number 1 ranking: Gulf News, Khaleej Times, The National, Al Khaleej and Emarat Al Youm have decades of authority. What the system gives you is speed, volume, two languages and a clean technical base. The rest is consistency and trust built over months.

## Already built in
- Static HTML, no frameworks: very fast pages (Core Web Vitals)
- `NewsArticle`, `BreadcrumbList`, `NewsMediaOrganization` structured data, with `datePublished`/`dateModified` and source citations
- Google News sitemap (last 48h), full article sitemap with English/Arabic `hreflang` pairs, RSS in both languages
- Open Graph and X cards with a generated 1200×630 image per story
- Trust pages Google looks for: About (ownership), Editorial standards and AI policy, Corrections, Contact
- AI disclosure on every article, sources linked on every article

## What moves rankings (your job)
1. **Google News Publisher Center**: submit voom.news. This is where most news traffic comes from.
2. **A real, named editor-in-chief** with a bio and LinkedIn: authors and accountability (E-E-A-T).
3. **Arabic**: most of the GCC searches in Arabic. The Arabic edition is built in; promote it.
4. **Evergreen explainers** that people search every week: UAE public holidays, fuel prices this month, visa rules, Salik and parking fees, school calendars, Ramadan timings, gold rates. The weekly Growth report proposes these; add them as articles.
5. **Speed on official news**: WAM is the first feed. The 6-hourly schedule can go to every 3 hours (edit the cron) once quality is proven.
6. **Social and WhatsApp distribution**: in the Gulf, WhatsApp channels and Instagram drive a large share of news reading.
7. **Backlinks**: get listed in UAE news directories, partner with community sites, offer the Morning Brief to companies for their staff.

## Measure
Search Console (queries, Google News and Discover traffic), GA4 or Plausible. Export Search Console data to `reports/search-console.csv` weekly and the Growth agent will use it.
