import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(path.join(root, p), "utf8")) as T;

export interface Category { slug: string; en: string; ar: string; featured?: boolean; color?: string; blurb?: string; blurbAr?: string; editorial?: string }
export interface SiteConfig {
  name: string; shortName: string; nameAr: string; tagline: string; taglineAr: string;
  url: string; timezone: string; languages: string[];
  publisher: { legalName: string; email: string; advertisingEmail: string; correctionsEmail: string; foundingDate: string; address: string; mediaLicence: string };
  editorInChief: { name: string; bio: string };
  social: Record<string, string>;
  monetization: { adsenseClientId: string; adSlots: { top: string; inArticle: string; sidebar: string }; sponsorOfTheDay: null | { name: string; url: string; text: string } };
  analytics: { ga4Id: string; plausibleDomain: string };
  newsletter: { formAction: string; emailFieldName: string };
  categories: Category[];
  repository?: string; // owner/name on GitHub, used by the admin panel
}
type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type Agent = "wire" | "scout" | "research" | "writer" | "factcheck" | "translator" | "brief" | "photo" | "growth";
export interface Edition { lookbackHours: number; maxNew: number; maxUpdates: number; brief: boolean }
export interface NewsroomConfig {
  model: string; // default model for every agent
  models?: Partial<Record<Agent, string>>; // per-agent overrides
  budget: { monthlyTargetUSD: number; monthlyHardCapUSD: number; maxDailyFactor: number; minEditionUSD: number; editionHoursDubai: number[] };
  researchWebSearches: number; maxFetchTokens: number; photoBackfillPerEdition: number;
  effort: Record<"wire" | "scout" | "research" | "writer" | "factcheck" | "translator" | "brief", Effort>;
  editions: Record<"morning" | "update", Edition>;
  webSearchDiscovery: boolean; maxWebSearches: number; maxWebFetches: number;
  flagshipMinPerEdition: number; worldMinPerEdition: number; uaeMinPerEdition: number; concurrency: number; autoPublish: boolean; minFactcheckScore: number; audience: string;
}
export interface Feed { name: string; url: string; region: string; weight: number }

export const CONTENT_DIR = path.join(root, process.env.CONTENT_DIR ?? "content");
export const site = readJson<SiteConfig>("config/site.json");
// Sections edited in the admin panel replace the ones in config/site.json.
try {
  const p = path.join(CONTENT_DIR, "admin", "sections.json");
  if (fs.existsSync(p)) { const c = (JSON.parse(fs.readFileSync(p, "utf8")) as { categories?: Category[] }).categories; if (c?.length) site.categories = c; }
} catch { /* keep the defaults */ }
export const newsroom = readJson<NewsroomConfig>("config/newsroom.json");
export const feeds = readJson<{ feeds: Feed[] }>(process.env.SOURCES_FILE ?? "config/sources.json").feeds;
export const OUT_DIR = path.join(root, process.env.OUT_DIR ?? "dist");
export const PUBLIC_DIR = path.join(root, "public");
