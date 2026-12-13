import { site } from "../lib/config.js";
import { esc } from "../lib/util.js";

const p = site.publisher;
const eic = site.editorInChief.name ? `<p><strong>Editor-in-chief:</strong> ${esc(site.editorInChief.name)}. ${esc(site.editorInChief.bio)}</p>` : "";

/** Trust pages. Google News and readers both look for these (ownership, standards, corrections, contact). */
export const staticPages: { slug: string; title: string; description: string; html: string }[] = [
  { slug: "about", title: "About Voom News", description: "Who we are, how the Voom newsroom works, and how to reach us.", html: `
<p>Voom News is a digital news publication for the United Arab Emirates and the Gulf. We publish the stories that matter to people who live, work, invest and travel in the region, in English and Arabic, in a format you can read in 30 seconds or in full.</p>
<h2>How we work</h2>
<p>Our newsroom combines editors with AI tools. Every edition starts at 5 AM Gulf time and is refreshed every six hours. AI agents monitor official news agencies and established publications, research each story from its original sources, draft it in the Voom format, and check every claim against those sources before publication. Each article lists the sources it relies on.</p>
${eic}
<h2>Ownership</h2><p>Voom News is published by ${esc(p.legalName)}, ${esc(p.address)}.${p.mediaLicence ? ` ${esc(p.mediaLicence)}.` : ""}</p>
<h2>Contact</h2><p>Newsroom: <a href="mailto:${p.email}">${p.email}</a> · Corrections: <a href="mailto:${p.correctionsEmail}">${p.correctionsEmail}</a> · Advertising: <a href="mailto:${p.advertisingEmail}">${p.advertisingEmail}</a></p>` },
  { slug: "editorial-standards", title: "Editorial standards and AI policy", description: "How Voom News verifies stories, uses AI, attributes sources and corrects mistakes.", html: `
<h2>Accuracy</h2><p>We only publish facts that appear in identifiable sources: official statements, government news agencies and established news organisations. Every claim is attributed. When sources disagree, we say so.</p>
<h2>Our use of AI</h2><p>We use AI to monitor sources, research, draft, translate and check stories. A separate AI standards editor reviews each article against the source material and blocks publication of any article that does not meet our accuracy threshold. Editors oversee the newsroom, review flagged stories and handle corrections. We disclose AI assistance on every article.</p>
<h2>Originality</h2><p>We write our own reports and link to the sources we used. We do not republish other publications' articles or photographs.</p>
<h2>Fairness and law</h2><p>We follow the media laws of the United Arab Emirates. We do not publish unverified accusations, identify minors or victims, or speculate about investigations before official statements.</p>
<h2>Updates</h2><p>When a story develops we update the article, change its "Updated" time and add a note saying what changed.</p>
<h2>Corrections</h2><p>See our <a href="/corrections/">corrections policy</a>.</p>` },
  { slug: "corrections", title: "Corrections", description: "How to report an error to Voom News and how we correct it.", html: `
<p>If we get something wrong, we fix it quickly and say so. Email <a href="mailto:${p.correctionsEmail}">${p.correctionsEmail}</a> with the article link and the correction. We review every report, normally within 24 hours. Corrected articles carry a note at the end describing the change.</p>` },
  { slug: "contact", title: "Contact Voom News", description: "Contact the Voom newsroom, corrections desk and advertising team.", html: `
<p>Newsroom and tips: <a href="mailto:${p.email}">${p.email}</a></p><p>Corrections: <a href="mailto:${p.correctionsEmail}">${p.correctionsEmail}</a></p><p>Advertising and partnerships: <a href="mailto:${p.advertisingEmail}">${p.advertisingEmail}</a></p><p>${esc(p.address)}</p>` },
  { slug: "advertise", title: "Advertise with Voom News", description: "Reach readers across the UAE and GCC with display, sponsorship, newsletter and social campaigns.", html: `
<p>Voom reaches residents, professionals and decision-makers across the UAE and the Gulf, in English and Arabic, on the web, in the 5 AM Morning Brief and across our social channels.</p>
<h2>Formats</h2><ul>
<li><strong>Morning Brief sponsorship:</strong> one sponsor per day in the 5 AM newsletter and on the brief page.</li>
<li><strong>Section sponsorship:</strong> own the Business, Tech, Sport or Life section for a week or a month.</li>
<li><strong>Display:</strong> leaderboard, in-article and sidebar placements.</li>
<li><strong>Social packages:</strong> sponsored posts across X, Instagram, Facebook, LinkedIn, Telegram and WhatsApp.</li>
<li><strong>Startup, venue and project features:</strong> sponsored profiles in Fintech &amp; Startups, Entertainment &amp; Tourism and Property, always labelled "Sponsored".</li>
<li><strong>Partner content:</strong> clearly labelled sponsored articles, written to our standards and never presented as news.</li></ul>
<p>Email <a href="mailto:${p.advertisingEmail}">${p.advertisingEmail}</a> for the media kit and rates.</p>` },
  { slug: "submit", title: "Tell Voom about your startup, event or project", description: "Launching a startup in the UAE or GCC, an event, an attraction or a property project? Send it to the Voom newsroom.", html: `
<p>Voom covers the startups arriving in the UAE and GCC, the events and attractions that bring visitors here, and the property market. If you have news, send it to us.</p>
<h2>What to send</h2><ul>
<li><strong>Startups and fintech:</strong> what you do, founders, funding and investors, licences, launch date, a link to your official announcement.</li>
<li><strong>Events and attractions:</strong> dates, venue, ticket prices, booking link, official photos we may use with credit.</li>
<li><strong>Property:</strong> project, developer, location, starting price, payment plan, handover date, DLD project registration.</li></ul>
<p>Email <a href="mailto:${p.email}">${p.email}</a>. Editorial coverage is free and decided by our editors on news value; we verify every claim. Paid promotion is separate, always labelled "Sponsored": see <a href="/advertise/">Advertise</a>.</p>` },
  { slug: "privacy", title: "Privacy policy", description: "How Voom News handles your data.", html: `
<p>We collect the minimum data needed to run the site. If analytics or advertising are enabled, our partners (such as Google) may use cookies to measure traffic and show ads; you can control cookies in your browser. Newsletter sign-ups are handled by our email provider and used only to send the newsletter; you can unsubscribe at any time. We comply with the UAE Personal Data Protection Law (Federal Decree-Law No. 45 of 2021). Questions: <a href="mailto:${p.email}">${p.email}</a>.</p>` },
  { slug: "terms", title: "Terms of use", description: "Terms for using voom.news.", html: `
<p>Content on voom.news is provided for information. You may share links and short quotes with attribution. Do not republish full articles without permission. Linked third-party sites are not under our control. These terms are governed by the laws of the United Arab Emirates and the Emirate of Dubai.</p>` },
];
