import { Resvg } from "@resvg/resvg-js";
import { esc } from "../lib/util.js";

const colors: Record<string, string> = { uae: "#ff5a1f", fintech: "#059669", entertainment: "#e11d48", property: "#b45309", gcc: "#0f766e", business: "#1d4ed8", world: "#334155", tech: "#7c3aed", sport: "#16a34a", lifestyle: "#db2777" };

function wrap(s: string, width: number, maxLines: number): string[] {
  const words = s.split(/\s+/), lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > width) { lines.push(cur.trim()); cur = w; } else cur += " " + w;
  }
  if (cur.trim()) lines.push(cur.trim());
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "…"); }
  return lines;
}

/** 1200x630 social card: brand bar, category, headline. Used by X, Facebook, WhatsApp, LinkedIn and Instagram posts. */
export function ogImage(headline: string, category: string, label: string, photo?: Buffer): Buffer {
  const c = colors[category] ?? "#ff5a1f";
  const lines = wrap(headline, 28, 4);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e0f12" stop-opacity=".25"/><stop offset=".5" stop-color="#0e0f12" stop-opacity=".62"/><stop offset="1" stop-color="#0e0f12" stop-opacity=".93"/></linearGradient></defs>
<rect width="1200" height="630" fill="#0e0f12"/>
${photo ? `<image href="data:image/jpeg;base64,${photo.toString("base64")}" x="0" y="-22" width="1200" height="675"/><rect width="1200" height="630" fill="url(#g)"/>` : ""}
<rect width="1200" height="14" fill="${c}"/>
<text x="70" y="120" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" font-weight="bold" fill="${c}" letter-spacing="4">${esc(label.toUpperCase())}</text>
${lines.map((l, i) => `<text x="70" y="${215 + i * 78}" font-family="DejaVu Serif, Georgia, serif" font-size="60" font-weight="bold" fill="#ffffff">${esc(l)}</text>`).join("")}
<text x="70" y="575" font-family="DejaVu Sans, Arial, sans-serif" font-size="44" font-weight="900" fill="#ffffff">V<tspan fill="#ff5a1f">OO</tspan>M <tspan font-size="26" font-weight="normal" fill="#9a9ca3">voom.news</tspan></text>
</svg>`;
  return new Resvg(svg, { font: { loadSystemFonts: true }, fitTo: { mode: "width", value: 1200 } }).render().asPng();
}
