import fs from "node:fs";
import path from "node:path";
import { CONTENT_DIR } from "./config.js";
import type { Article, Brief } from "./types.js";

const articlesDir = path.join(CONTENT_DIR, "articles");
const briefsDir = path.join(CONTENT_DIR, "briefs");
const stateDir = path.join(CONTENT_DIR, "state");

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".json") ? [path.join(dir, e.name)] : [],
  );
}

export function loadArticles(): Article[] {
  return walk(articlesDir)
    .map((f) => JSON.parse(fs.readFileSync(f, "utf8")) as Article)
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
}

export function articlePath(a: Pick<Article, "slug" | "published_at">) {
  const [y, m] = a.published_at.slice(0, 7).split("-");
  return path.join(articlesDir, y, m, `${a.slug}.json`);
}

export function saveArticle(a: Article) {
  const p = articlePath(a);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(a, null, 2) + "\n");
}

export function loadBriefs(): Brief[] {
  return walk(briefsDir)
    .map((f) => JSON.parse(fs.readFileSync(f, "utf8")) as Brief)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function saveBrief(b: Brief) {
  fs.mkdirSync(briefsDir, { recursive: true });
  fs.writeFileSync(path.join(briefsDir, `${b.date}.json`), JSON.stringify(b, null, 2) + "\n");
}

export function readState<T>(name: string, fallback: T): T {
  const p = path.join(stateDir, `${name}.json`);
  return fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, "utf8")) as T) : fallback;
}

export function writeState(name: string, data: unknown) {
  fs.mkdirSync(stateDir, { recursive: true });
  const dest = path.join(stateDir, `${name}.json`);
  const tmp = dest + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(tmp, dest);
}
