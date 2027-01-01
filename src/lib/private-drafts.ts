import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

/** This directory is deliberately outside content/public and ignored by Git.
 * No hosted public-repo action can put unpublished material into public artifacts/logs. */
export function savePrivateDraft(draft: unknown, dir = path.resolve("preview", "drafts")) {
  if (process.env.GITHUB_ACTIONS) throw new Error("Private drafts require a private local execution environment");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(dir).isSymbolicLink()) throw new Error("Unsafe private output directory");
  const file = path.join(dir, randomUUID() + ".json");
  fs.writeFileSync(file, JSON.stringify(draft, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  return file;
}
