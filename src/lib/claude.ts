import Anthropic from "@anthropic-ai/sdk";
import { newsroom } from "./config.js";

// Reads ANTHROPIC_API_KEY from the environment (a GitHub Actions secret in production).
// Keys that are not scoped to a workspace also need ANTHROPIC_WORKSPACE_ID.
const workspaceId = process.env.ANTHROPIC_WORKSPACE_ID?.trim();
export const client = new Anthropic(workspaceId ? { defaultHeaders: { "anthropic-workspace-id": workspaceId } } : {});

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

interface CallOpts {
  system: string;
  prompt: string | Anthropic.Beta.BetaContentBlockParam[];
  effort: Effort;
  tools?: Anthropic.Beta.BetaToolUnion[];
  schema?: Record<string, unknown>;
  maxTokens?: number;
}

export class RefusalError extends Error {}

/**
 * One request to Claude. Streams (long outputs), follows pause_turn for server tools,
 * opts into server-side refusal fallbacks, and returns the final text.
 */
export async function ask(opts: CallOpts): Promise<string> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.prompt }];
  for (let turn = 0; turn < 6; turn++) {
    const stream = client.beta.messages.stream({
      model: newsroom.model,
      max_tokens: opts.maxTokens ?? 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
      messages,
      output_config: { effort: opts.effort, ...(opts.schema ? { format: { type: "json_schema", schema: opts.schema } } : {}) },
      ...(opts.tools ? { tools: opts.tools } : {}),
    });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") throw new RefusalError(msg.stop_details?.explanation ?? "refused");
    if (msg.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    if (msg.stop_reason === "max_tokens") throw new Error("Response hit max_tokens");
    return msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  }
  throw new Error("Too many pause_turn continuations");
}

/** Structured output: the API guarantees JSON matching the schema. */
export async function askJSON<T>(opts: Omit<CallOpts, "schema"> & { schema: Record<string, unknown> }): Promise<T> {
  return JSON.parse(await ask(opts)) as T;
}

/** Pull the last ```json block (or bare JSON) out of free text, for tool-using calls. */
export function extractJSON<T>(s: string): T | null {
  const fenced = [...s.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  for (const c of [...fenced.reverse(), s]) {
    const start = c.search(/[[{]/);
    if (start < 0) continue;
    try { return JSON.parse(c.slice(start, Math.max(c.lastIndexOf("}"), c.lastIndexOf("]")) + 1)) as T; } catch { /* next */ }
  }
  return null;
}

// JSON-schema helpers: structured outputs need every property required and no extras.
export const str = (description?: string) => ({ type: "string", ...(description ? { description } : {}) });
export const int = (description?: string) => ({ type: "integer", ...(description ? { description } : {}) });
export const bool = (description?: string) => ({ type: "boolean", ...(description ? { description } : {}) });
export const arr = (items: object, description?: string) => ({ type: "array", items, ...(description ? { description } : {}) });
export const enm = (values: string[], description?: string) => ({ type: "string", enum: values, ...(description ? { description } : {}) });
export const obj = (properties: Record<string, object>, description?: string) => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false, ...(description ? { description } : {}),
});

export const webSearch = (max: number): Anthropic.Beta.BetaToolUnion => ({ type: "web_search_20260318", name: "web_search", max_uses: max, user_location: { type: "approximate", country: "AE", city: "Dubai", timezone: "Asia/Dubai" } });
export const webFetch = (max: number): Anthropic.Beta.BetaToolUnion => ({ type: "web_fetch_20260318", name: "web_fetch", max_uses: max });
