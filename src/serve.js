// Local server: serves web/ and refreshes the observations every 10 minutes.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collect } from "./collect.js";
import { publish } from "./publish.js";
const web = fileURLToPath(new URL("../web/", import.meta.url)), port = Number(process.env.PORT ?? 4173);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml" };
http.createServer((req, res) => {
  let name;
  try { name = decodeURIComponent(new URL(req.url, "http://localhost").pathname); } catch { res.writeHead(400).end(); return; }
  const file = path.join(web, name === "/" ? "index.html" : name);
  if (!file.startsWith(web) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end("Not found"); return; }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-cache" });
  fs.createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`StationWatch: http://localhost:${port}`));
async function loop() {
  try { const r = await collect(); publish(); console.log(new Date().toISOString(), `${r.rows} records, ${r.failed.length} failed requests, ${r.cities.filter((c) => c.today?.status === "unusual").length} unusual`); }
  catch (e) { console.error(new Date().toISOString(), "collection failed:", e.message); }
  setTimeout(loop, 10 * 60 * 1000);
}
loop();
