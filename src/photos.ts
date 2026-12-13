// Photo backfill on its own: `npm run photos`. Tries again for recent stories that have no picture.
import { backfillPhotos } from "./agents/photo.js";

if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
backfillPhotos(Number(process.env.PHOTO_LIMIT ?? 30)).catch((e) => { console.error(e); process.exit(1); });
