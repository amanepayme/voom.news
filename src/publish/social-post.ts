/**
 * Social Desk publisher. Runs after the site is deployed, so links resolve.
 * Each platform turns on only when its secrets are set (see docs/SOCIAL.md).
 */
import crypto from "node:crypto";
import { loadArticles, readState, writeState } from "../lib/store.js";
import type { Article } from "../lib/types.js";
import { abs, articleUrl } from "../build/templates.js";
import { log } from "../lib/util.js";

const env = process.env;
interface QueueItem { slug: string; published_at: string; is_update: boolean; queued_at: string; attempts?: number; done?: string[] }
type Poster = (a: Article, url: string, isUpdate: boolean) => Promise<string>;

async function check(res: Response) {
  const body = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 300)}`);
  return body;
}

const graph = env.FB_GRAPH_VERSION ?? "v23.0";

const platforms: Record<string, { enabled: boolean; post: Poster }> = {
  telegram: {
    enabled: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
    post: async (a, url, up) => check(await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: `${up ? "🔄 UPDATE\n" : ""}${a.social.telegram}\n\n${url}`, link_preview_options: { url, prefer_large_media: true } }),
    })),
  },
  x: {
    enabled: !!(env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET),
    post: async (a, url, up) => {
      const endpoint = "https://api.x.com/2/tweets";
      const text = `${up ? "UPDATE: " : ""}${a.social.x}`.slice(0, 255) + `\n${url}`;
      return check(await fetch(endpoint, { method: "POST", headers: { authorization: oauth1("POST", endpoint), "content-type": "application/json" }, body: JSON.stringify({ text }) }));
    },
  },
  facebook: {
    enabled: !!(env.FB_PAGE_ID && env.FB_PAGE_TOKEN),
    post: async (a, url, up) => check(await fetch(`https://graph.facebook.com/${graph}/${env.FB_PAGE_ID}/feed`, {
      method: "POST", body: new URLSearchParams({ message: `${up ? "UPDATE: " : ""}${a.social.facebook}`, link: url, access_token: env.FB_PAGE_TOKEN! }),
    })),
  },
  instagram: {
    // Instagram needs an image: we use the article's 1200x630 social card.
    enabled: !!(env.IG_USER_ID && env.FB_PAGE_TOKEN),
    post: async (a) => {
      const c = JSON.parse(await check(await fetch(`https://graph.facebook.com/${graph}/${env.IG_USER_ID}/media`, {
        method: "POST", body: new URLSearchParams({ image_url: abs(`/og/${a.slug}.png`), caption: a.social.instagram, access_token: env.FB_PAGE_TOKEN! }),
      }))) as { id: string };
      return check(await fetch(`https://graph.facebook.com/${graph}/${env.IG_USER_ID}/media_publish`, {
        method: "POST", body: new URLSearchParams({ creation_id: c.id, access_token: env.FB_PAGE_TOKEN! }),
      }));
    },
  },
  linkedin: {
    enabled: !!(env.LINKEDIN_TOKEN && env.LINKEDIN_ORG_URN),
    post: async (a, url) => check(await fetch("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: { authorization: `Bearer ${env.LINKEDIN_TOKEN}`, "content-type": "application/json", "LinkedIn-Version": env.LINKEDIN_VERSION ?? "202511", "X-Restli-Protocol-Version": "2.0.0" },
      body: JSON.stringify({ author: env.LINKEDIN_ORG_URN, commentary: a.social.linkedin, visibility: "PUBLIC", distribution: { feedDistribution: "MAIN_FEED" }, lifecycleState: "PUBLISHED",
        content: { article: { source: url, title: a.en.headline, description: a.en.dek } } }),
    })),
  },
};

/** OAuth 1.0a user-context signature for the X API (JSON body is not part of the signature). */
function oauth1(method: string, url: string): string {
  const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  const p: Record<string, string> = {
    oauth_consumer_key: env.X_API_KEY!, oauth_nonce: crypto.randomBytes(16).toString("hex"), oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(), oauth_token: env.X_ACCESS_TOKEN!, oauth_version: "1.0",
  };
  const base = [method, enc(url), enc(Object.keys(p).sort().map((k) => `${enc(k)}=${enc(p[k])}`).join("&"))].join("&");
  p.oauth_signature = crypto.createHmac("sha1", `${enc(env.X_API_SECRET!)}&${enc(env.X_ACCESS_SECRET!)}`).update(base).digest("base64");
  return "OAuth " + Object.keys(p).sort().map((k) => `${enc(k)}="${enc(p[k])}"`).join(", ");
}

async function main() {
  const active = Object.entries(platforms).filter(([, p]) => p.enabled).map(([k]) => k);
  const queue = readState<QueueItem[]>("social-queue", []);
  if (!active.length) { log(`No social platforms configured; ${queue.length} posts waiting in the queue.`); return; }
  const bySlug = new Map(loadArticles().map((a) => [a.slug, a]));
  const history = readState<{ slug: string; platform: string; at: string; ok: boolean; error?: string }[]>("social-log", []);
  const remaining: QueueItem[] = [];
  // Space posts out so a big edition does not flood followers: max 8 per run, breaking first.
  const ordered = queue.sort((a, b) => Number(bySlug.get(b.slug)?.breaking ?? 0) - Number(bySlug.get(a.slug)?.breaking ?? 0));
  for (const [i, item] of ordered.entries()) {
    const a = bySlug.get(item.slug);
    const stale = Date.now() - Date.parse(item.queued_at) > 18 * 3600_000;
    if (!a || a.status !== "published" || stale) continue;
    if (i >= 8) { remaining.push(item); continue; }
    const url = abs(articleUrl(a, "en"));
    const done = new Set(item.done ?? []);
    for (const name of active) {
      if (done.has(name)) continue;
      try { await platforms[name].post(a, url, item.is_update); done.add(name); history.unshift({ slug: a.slug, platform: name, at: new Date().toISOString(), ok: true }); log(`Posted ${a.slug} to ${name}`); }
      catch (e) { history.unshift({ slug: a.slug, platform: name, at: new Date().toISOString(), ok: false, error: (e as Error).message }); log(`${name} failed for ${a.slug}: ${(e as Error).message}`); }
    }
    const attempts = (item.attempts ?? 0) + 1;
    if (done.size < active.length && attempts < 3) remaining.push({ ...item, attempts, done: [...done] });
  }
  writeState("social-queue", remaining);
  writeState("social-log", history.slice(0, 500));
}

main().catch((e) => { console.error(e); process.exit(1); });
