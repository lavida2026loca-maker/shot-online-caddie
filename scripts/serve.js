// Vorschau-Server für docs/, nur auf diesem Rechner erreichbar: http://localhost:8123
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.join(__dirname, "..", "docs"), PORT = 8123;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json" };

function handle(req, res) {
  let file;
  try { file = path.join(ROOT, decodeURIComponent(req.url.split("?")[0])); } catch { res.writeHead(400).end(); return; }
  if (file.endsWith(path.sep)) file += "index.html";
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(404).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end("Nicht gefunden"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" }).end(data);
  });
}
// IPv4 und IPv6, weil "localhost" je nach Programm beides bedeuten kann
for (const host of ["127.0.0.1", "::1"]) {
  http.createServer(handle)
    .on("error", e => { console.error(`${host}: ${e.message}`); if (host === "127.0.0.1") process.exit(1); })
    .listen(PORT, host, () => console.log(`Bereit auf ${host}:${PORT}`));
}
