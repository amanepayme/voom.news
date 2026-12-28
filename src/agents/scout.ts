import { arr, askJSON, bool, enm, int, obj, str } from "../lib/claude.js";
import { newsroom, site } from "../lib/config.js";
import type { Article, WireItem } from "../lib/types.js";
import { HOUSE_STYLE } from "./style.js";

export interface Assignment {
  story_key: string;
  action: "new" | "update";
  update_slug: string;
  priority: number;
  category: string;
  breaking: boolean;
  item_ids: string[];
  angle: string;
}

/**
 * Assignment Editor: clusters wire items into stories, ranks them for UAE and world audiences,
 * and decides whether each is a new story or an update to one we already published.
 */
export async function planEdition(items: WireItem[], recent: Article[], maxNew: number, maxUpdates: number): Promise<Assignment[]> {
  if (!items.length) return [];
  const wire = items
    .sort((a, b) => b.weight - a.weight || b.published.localeCompare(a.published))
    .slice(0, 250)
    .map((i) => `[${i.id}] (${i.source}, ${i.published.slice(0, 16)}Z) ${i.title} :: ${i.summary.slice(0, 220)}`)
    .join("\n");
  const ours = recent.slice(0, 60).map((a) => `{${a.slug}} (${a.updated_at.slice(0, 16)}Z) ${a.en.headline}`).join("\n");

  const res = await askJSON<{ assignments: Assignment[] }>({
    system: HOUSE_STYLE + "\n\nYou are the Assignment Editor. You decide what Voom covers in this edition.",
    agent: "scout",
    effort: newsroom.effort.scout,
    schema: obj({
      assignments: arr(obj({
        story_key: str("short kebab-case key for the story, e.g. dubai-metro-blue-line-opening"),
        action: enm(["new", "update"]),
        update_slug: str("slug of our existing article when action is update, otherwise empty"),
        priority: int("1 to 10, 10 is the biggest story for UAE/GCC readers"),
        category: enm(site.categories.map((c) => c.slug)),
        breaking: bool("true only for urgent, fast-moving news of wide public interest"),
        item_ids: arr(str(), "ids of the wire items that cover this story, best sources first, max 6"),
        angle: str("one sentence: the specific angle for UAE/GCC readers"),
      })),
    }),
    prompt: `WIRE ITEMS (id, source, time, title :: summary):
${wire}

STORIES WE ALREADY PUBLISHED IN THE LAST 48 HOURS (slug, last update, headline):
${ours || "(none yet)"}

Plan this edition:
- Group wire items about the same event into one story.
- Choose at most ${maxNew} NEW stories and at most ${maxUpdates} UPDATES. An update is only for a story we already published where the wire items contain genuinely new facts (new numbers, official decisions, outcomes). Never create a new story that duplicates one of ours.
- FLAGSHIP SECTIONS lead the home page and are why readers come to Voom. Include at least ${newsroom.flagshipMinPerEdition} stories for EACH of them in every edition whenever the wire has credible items (they count within the limit above):
${site.categories.filter((c) => c.featured).map((c) => `  * ${c.slug} (${c.en}): ${c.editorial ?? ""}`).join("\n")}
- TWO FRONT PAGES: visitors in the UAE see UAE news first, visitors elsewhere see world news first. So every edition needs both: at least ${newsroom.uaeMinPerEdition} UAE stories (category "uae") and at least ${newsroom.worldMinPerEdition} major WORLD stories (category "world": the biggest international news of the day by global importance, such as wars and diplomacy, elections, disasters, the world economy and markets, science and health, major tech), whenever the wire has them. World stories do not need a Gulf angle.
- Rank UAE and Gulf stories by importance to people there: official UAE announcements, laws, visas, safety, cost of living, transport, weather alerts, schools, markets, then major Gulf news. Then sport, tech and lifestyle (regional or global).
- Prefer stories with at least one reliable source (official news agencies, established newspapers). Skip rumours, press releases with no news value, opinion columns, obituaries of private people, and celebrity gossip.
- Order by priority, highest first.`,
  });
  return res.assignments.filter((a) => a.item_ids.length > 0);
}
