/** `npm run recap`: (re)build the year-in-review highlights now. */
import { buildRecap } from "./agents/recap.js";
import { flushPhotoLog } from "./agents/photo.js";
import { log } from "./lib/util.js";

if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
const n = await buildRecap(true);
flushPhotoLog();
log(`Recap highlights saved: ${n}`);
