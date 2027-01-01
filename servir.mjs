// Petit serveur pour regarder le site sur ce PC : node servir.mjs 4320
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const racine = import.meta.dirname;
const types = { html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript", png: "image/png", jpg: "image/jpeg", webp: "image/webp", mjs: "text/javascript", json: "application/json", woff2: "font/woff2" };
createServer(async (q, r) => {
  const p = path.join(racine, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  try {
    if (!p.startsWith(racine)) throw 0;
    const f = await readFile(p);
    r.writeHead(200, { "content-type": types[p.split(".").pop()] ?? "application/octet-stream", "cache-control": "no-store" }).end(f);
  } catch {
    r.writeHead(404).end("Introuvable");
  }
}).listen(Number(process.argv[2] ?? 4320), "127.0.0.1");
