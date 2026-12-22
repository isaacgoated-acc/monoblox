const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "public");
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8"
};
http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname); }
  catch { res.writeHead(400); return res.end("Bad request"); }
  if (pathname === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    return res.end("ok");
  }
  if (pathname === "/config.js") {
    const config = {
      supabaseUrl: process.env.SUPABASE_URL || "",
      supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || ""
    };
    res.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    return res.end("window.MONOBLOX_CONFIG = " + JSON.stringify(config).replace(/</g, "\\u003c") + ";");
  }
  if (pathname === "/download") {
    const target = process.env.MONOBLOX_DOWNLOAD_URL || "https://github.com/isaacgoated-acc/monoblox/archive/refs/heads/main.zip";
    let parsed;
    try { parsed = new URL(target); } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Download is not configured correctly.");
    }
    if (parsed.protocol !== "https:" || parsed.hostname !== "github.com" || !parsed.pathname.includes("/archive/refs/heads/")) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Download destination is not allowed.");
    }
    res.writeHead(302, { "Location": parsed.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    return res.end();
  }
  const requested = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
  const relative = path.relative(root, requested);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  fs.stat(requested, (statError, stat) => {
    const file = !statError && stat.isFile() ? requested : path.join(root, "index.html");
    fs.readFile(file, (readError, data) => {
      if (readError) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, {
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Content-Security-Policy": "default-src 'self' https://cdn.jsdelivr.net https://*.supabase.co; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.supabase.co; connect-src 'self' https://*.supabase.co wss://*.supabase.co; media-src 'self' blob: https://*.supabase.co; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
      });
      res.end(data);
    });
  });
}).listen(process.env.PORT || 10000, "0.0.0.0", () => console.log("Monoblox listening"));
