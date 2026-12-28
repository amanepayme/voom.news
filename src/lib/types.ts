export type Lang = "en" | "ar";

export interface WireItem {
  id: string; // stable hash of the link
  title: string;
  summary: string;
  link: string;
  source: string;
  region: string;
  weight: number;
  published: string; // ISO
}

export interface ArticleText {
  headline: string;
  dek: string; // one-sentence standfirst
  key_points: string[]; // "Voom in 30 seconds"
  what_happened: string[]; // paragraphs
  why_it_matters: string[];
  whats_next: string[];
  meta_description: string;
  keywords: string[];
}

export interface SocialPosts {
  x: string;
  telegram: string;
  facebook: string;
  instagram: string;
  linkedin: string;
  whatsapp: string;
}

export interface ArticleImage {
  file: string; // site path, e.g. /images/2026/12/slug.jpg (1200x675)
  thumb: string; // 600x338
  kind: "file_photo" | "illustrative";
  alt: string;
  alt_ar: string;
  caption: string;
  caption_ar: string;
  credit: string; // e.g. "Jane Doe / Wikimedia Commons"
  license: string; // e.g. "CC BY-SA 4.0", "Pexels License"
  license_url: string;
  source_url: string; // the photo's page at the provider
  provider: "wikimedia" | "openverse" | "pexels" | "own";
}

export interface Article {
  image?: ArticleImage;
  image_queries?: string[]; // what the Photo Desk searched for
  photo_tries?: number; // backfill attempts so far
  id: string;
  slug: string;
  story_key: string;
  category: string;
  countries: string[];
  published_at: string;
  updated_at: string;
  updates: { at: string; note: string }[];
  sources: { name: string; url: string }[];
  en: ArticleText;
  ar?: ArticleText;
  social: SocialPosts;
  factcheck: { score: number; notes: string };
  breaking: boolean;
  status: "published" | "held";
  locked?: boolean; // edited by a human editor: the newsroom must not rewrite it
  byline?: string;
}

export interface Brief {
  date: string; // YYYY-MM-DD (Dubai)
  created_at: string;
  en: { title: string; intro: string; items: { slug: string; line: string }[] };
  ar?: { title: string; intro: string; items: { slug: string; line: string }[] };
}
