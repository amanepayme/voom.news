import Anthropic from "@anthropic-ai/sdk";
import { assertWithinHardCap, estimateReservation, reserveRequest, recordUsage } from "./budget.js";
import { newsroom, type Agent } from "./config.js";

// Reads ANTHROPIC_API_KEY from the environment (a GitHub Actions secret in production).
// Keys that are not scoped to a workspace also need ANTHROPIC_WORKSPACE_ID.
const workspaceId = process.env.ANTHROPIC_WORKSPACE_ID?.trim();
export const client = new Anthropic({ maxRetries: 0, ...(workspaceId ? { defaultHeaders: { "anthropic-workspace-id": workspaceId } } : {}) });

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

interface CallOpts {
  agent: Agent; // picks the model and labels the spend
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
  const model = newsroom.models?.[opts.agent] ?? newsroom.model;
  // Do not silently upgrade to a more expensive fallback model.
  const caps: Record<Agent, number> = { wire: 4000, scout: 5000, research: 6000, writer: 6000, factcheck: 8000, translator: 5000, brief: 5000, photo: 2000, growth: 8000 };
  const maxTokens = Math.min(opts.maxTokens ?? caps[opts.agent], caps[opts.agent]);
  const thinking = model.startsWith("claude-haiku") && ["writer", "translator", "photo"].includes(opts.agent) ? { thinking: { type: "disabled" as const } } : {};
  let searches = 0, fetches = 0;
  for (const t of opts.tools ?? []) {
    if (t.type === "web_search_20260318" && typeof t.max_uses === "number") searches += t.max_uses;
    else if (t.type === "web_fetch_20260318" && typeof t.max_uses === "number" && typeof t.max_content_tokens === "number" && t.max_content_tokens <= newsroom.maxFetchTokens) fetches += t.max_uses;
    else throw new Error("Unbudgeted tool refused");
  }
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: opts.prompt }];
  let schemaRetries = 0;
  for (let turn = 0; turn < 3; turn++) {
    assertWithinHardCap();
    const request = {
      model,
      system: [{ type: "text" as const, text: opts.system, cache_control: { type: "ephemeral" as const } }],
      messages,
      ...thinking,
      output_config: { effort: opts.effort, ...(opts.schema ? { format: { type: "json_schema" as const, schema: opts.schema } } : {}) },
      ...(opts.tools ? { tools: opts.tools } : {}),
    };
    // Token count is free. If it fails, fail closed rather than guessing the prompt size.
    const count = await client.beta.messages.countTokens(request);
    const reservation = reserveRequest(estimateReservation(model, count.input_tokens, maxTokens, searches, fetches, newsroom.maxFetchTokens));
    const stream = client.beta.messages.stream({ ...request, max_tokens: maxTokens });
    const msg = await stream.finalMessage();
    recordUsage(msg.model ?? model, opts.agent, msg.usage, reservation);
    const stop = msg.stop_reason as string | null;
    if (stop === "refusal") throw new RefusalError(msg.stop_details?.explanation ?? "refused");
    if (stop === "pause_turn") {
      messages.push({ role: "assistant", content: msg.content });
      continue;
    }
    // Structured output occasionally fails schema enforcement: discard that response and ask once more.
    if (stop === "schema_enforcement_failed") {
      if (schemaRetries++ < 1) continue;
      throw new Error("Structured output failed schema enforcement twice");
    }
    if (stop === "max_tokens") throw new Error("Response hit max_tokens");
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

export const webSearch = (max: number): Anthropic.Beta.BetaToolUnion => ({ type: "web_search_20260318", name: "web_search", max_uses: max });
export const webFetch = (max: number): Anthropic.Beta.BetaToolUnion => ({ type: "web_fetch_20260318", name: "web_fetch", max_uses: max, max_content_tokens: newsroom.maxFetchTokens });
