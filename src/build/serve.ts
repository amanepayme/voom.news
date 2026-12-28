import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { OUT_DIR } from "../lib/config.js";

const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".xml": "application/xml", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".js": "text/javascript", ".json": "application/json", ".jpg": "image/jpeg" };
const port = Number(process.env.PORT ?? 4321);
http.createServer((req, res) => {
  let p = path.join(OUT_DIR, decodeURIComponent((req.url ?? "/").split("?")[0]));
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  if (!fs.existsSync(p)) { res.writeHead(404, { "content-type": types[".html"] }); return res.end(fs.readFileSync(path.join(OUT_DIR, "404.html"))); }
  res.writeHead(200, { "content-type": types[path.extname(p)] ?? "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
}).listen(port, () => console.log(`Preview: http://localhost:${port}`));
