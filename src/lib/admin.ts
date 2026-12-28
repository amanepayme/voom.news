/**
 * Editor-controlled content. The admin panel (/admin/) saves these files under content/admin/;
 * the site build and the newsroom read them here. Every file is optional.
 */
import fs from "node:fs";
import path from "node:path";
import { CONTENT_DIR } from "./config.js";

const dir = path.join(CONTENT_DIR, "admin");
function read<T>(name: string, fallback: T): T {
  const p = path.join(dir, `${name}.json`);
  try { return fs.existsSync(p) ? { ...fallback, ...(JSON.parse(fs.readFileSync(p, "utf8")) as T) } : fallback; } catch { return fallback; }
}
export function writeAdmin(name: string, data: unknown) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(data, null, 2) + "\n");
}

/** A news flash shown on every page: a bar, a pop-up, or a full-width takeover of the home page. */
export interface Flash {
  active: boolean; mode: "bar" | "popup" | "takeover";
  headline: string; headline_ar: string; text: string; text_ar: string; link: string;
  expires_at: string; updated_at: string;
}
export const loadFlash = () => read<Flash>("breaking", { active: false, mode: "bar", headline: "", headline_ar: "", text: "", text_ar: "", link: "", expires_at: "", updated_at: "" });

export interface RecapItem {
  id: string; month: string; title: string; text: string; title_ar?: string; text_ar?: string;
  image?: string; image_credit?: string; link?: string; source_name?: string; source_url?: string; by: "editor" | "ai";
}
export interface Recap {
  enabled: boolean; year: number; until: string; // ISO time the section comes down
  title: string; title_ar: string; intro: string; intro_ar: string;
  items: RecapItem[]; generated_at?: string;
}
export const loadRecap = () => read<Recap>("recap", {
  enabled: true, year: 2026, until: "2027-01-05T23:59:59+04:00",
  title: "2026 in Dubai: the year in entertainment", title_ar: "دبي 2026: عام من الترفيه",
  intro: "The shows, openings, festivals and records that brought the world to Dubai this year.",
  intro_ar: "العروض والافتتاحات والمهرجانات والأرقام القياسية التي جذبت العالم إلى دبي هذا العام.",
  items: [],
});
export const recapIsLive = (r: Recap, at = Date.now()) => r.enabled && at < Date.parse(r.until);

export interface Publication {
  slug: string; title: string; publisher: string; description: string; cover?: string; url?: string;
  issues: { title: string; date: string; url: string }[];
}
export const loadMagazines = () => read<{ publications: Publication[] }>("magazines", { publications: [] });

export interface Sponsor { name: string; url: string; text: string; from: string; to: string }
export interface Ads { enquiryFormAction: string; sponsors: Sponsor[] }
export const loadAds = () => read<Ads>("ads", { enquiryFormAction: "", sponsors: [] });
/** The sponsor whose dates cover today (Dubai date, YYYY-MM-DD). */
export const activeSponsor = (a: Ads, today: string) => a.sponsors.find((s) => s.name && (!s.from || s.from <= today) && (!s.to || s.to >= today));

export const loadHome = () => read<{ pinned_slug: string }>("home", { pinned_slug: "" });
