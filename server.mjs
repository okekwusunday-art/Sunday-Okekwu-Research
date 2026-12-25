import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import Database from "better-sqlite3";
import { createD1Adapter, runMigrations } from "./railway-db.js";

import * as health from "./functions/api/health.js";
import * as auth from "./functions/api/auth.js";
import * as admin from "./functions/api/admin.js";
import * as articles from "./functions/api/articles.js";
import * as articleImport from "./functions/api/articles/import.js";
import * as articlePublish from "./functions/api/articles/publish.js";
import * as publications from "./functions/api/publications.js";
import * as referrals from "./functions/api/referrals.js";
import * as submissions from "./functions/api/submissions.js";
import * as wordpressImport from "./functions/api/import.js";
import * as xmlImport from "./functions/api/import-xml.js";
import * as support from "./functions/api/support.js";
import * as supportAI from "./functions/api/support-ai.js";
import * as ai from "./functions/api/ai.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const databasePath = process.env.GKE_DATABASE_PATH || "/data/gke.sqlite";
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const sqlite = new Database(databasePath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
sqlite.pragma("busy_timeout = 10000");
sqlite.pragma("synchronous = NORMAL");
runMigrations(sqlite, path.join(ROOT, "migrations"));
const GKE_DB = createD1Adapter(sqlite);

const env = {
  ...process.env,
  GKE_DB,
  GKE_EMAIL_FROM: process.env.GKE_EMAIL_FROM || "okekwusunday@gmail.com",
  CF_PAGES_BRANCH: process.env.RAILWAY_GIT_BRANCH || process.env.GKE_DEPLOYMENT_BRANCH || "railway",
  CF_PAGES_COMMIT_SHA: process.env.RAILWAY_GIT_COMMIT_SHA || process.env.GKE_DEPLOYMENT_COMMIT || "unknown"
};

const routes = new Map([
  ["/api/health", health],
  ["/api/auth", auth],
  ["/api/admin", admin],
  ["/api/articles", articles],
  ["/api/articles/import", articleImport],
  ["/api/articles/publish", articlePublish],
  ["/api/publications", publications],
  ["/api/referrals", referrals],
  ["/api/submissions", submissions],
  ["/api/import", wordpressImport],
  ["/api/import-xml", xmlImport],
  ["/api/support", support],
  ["/api/support-ai", supportAI],
  ["/api/ai", ai]
]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

function securityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("X-Frame-Options", "SAMEORIGIN");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}

async function dispatchAPI(req, res, module) {
  const protocol = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  const host = req.headers.host || "localhost";
  const url = new URL(req.url || "/", protocol + "://" + host);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : String(value));
  }

  const hasBody = !["GET", "HEAD"].includes(req.method || "GET");
  const request = new Request(url, {
    method: req.method,
    headers,
    ...(hasBody ? { body: Readable.toWeb(req), duplex: "half" } : {})
  });
  const methodName = "onRequest" + (req.method || "GET").toLowerCase().replace(/^./, c => c.toUpperCase());
  const handler = module[methodName] || module.onRequest;
  if (typeof handler !== "function") {
    res.writeHead(405, { "content-type": "application/json; charset=utf-8", "allow": "GET, POST, OPTIONS" });
    res.end(JSON.stringify({ error: "Method not allowed." }));
    return;
  }

  const context = { request, env, params: {}, waitUntil: promise => Promise.resolve(promise).catch(error => process.stderr.write(String(error) + "\n")) };
  const response = await handler(context);
  const responseHeaders = {};
  for (const [key, value] of response.headers.entries()) responseHeaders[key] = value;
  if (typeof response.headers.getSetCookie === "function") {
    const cookies = response.headers.getSetCookie();
    if (cookies.length) responseHeaders["set-cookie"] = cookies;
  }
  res.writeHead(response.status, responseHeaders);
  if (req.method === "HEAD" || response.body === null) {
    res.end();
  } else {
    res.end(Buffer.from(await response.arrayBuffer()));
  }
}

function serveStatic(req, res) {
  if (!["GET", "HEAD"].includes(req.method || "GET")) {
    res.writeHead(405, { allow: "GET, HEAD" });
    res.end("Method not allowed");
    return;
  }

  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname); }
  catch { res.writeHead(400); res.end("Bad request"); return; }

  if (pathname === "/") pathname = "/index.html";
  const relative = pathname.replace(/^\/+/, "");
  const extension = path.extname(relative).toLowerCase();
  const isAsset = relative.startsWith("assets/");
  const allowedRootFile = ["html", "xml", "txt", "json", "webmanifest"].includes(extension.slice(1))
    || relative === "service-worker.js";
  if (!isAsset && !allowedRootFile) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  const absolute = path.resolve(ROOT, relative);
  if (!absolute.startsWith(ROOT + path.sep)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  let stat;
  try { stat = fs.statSync(absolute); } catch { res.writeHead(404); res.end("Not found"); return; }
  if (!stat.isFile()) { res.writeHead(404); res.end("Not found"); return; }

  res.writeHead(200, {
    "content-type": MIME[extension] || "application/octet-stream",
    "content-length": stat.size,
    "cache-control": extension === ".html" || relative === "service-worker.js" ? "no-cache" : "public, max-age=3600"
  });
  if (req.method === "HEAD") res.end();
  else fs.createReadStream(absolute).pipe(res);
}

const server = http.createServer(async (req, res) => {
  securityHeaders(res);
  try {
    const pathname = new URL(req.url || "/", "http://localhost").pathname.replace(/\/$/, "") || "/";
    if (pathname === "/healthz") {
      sqlite.prepare("SELECT 1").get();
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify({ ok: true, database: "connected" }));
      return;
    }
    const api = routes.get(pathname);
    if (api) {
      await dispatchAPI(req, res, api);
      return;
    }
    serveStatic(req, res);
  } catch (error) {
    process.stderr.write("Request failed: " + (error?.stack || error) + "\n");
    if (!res.headersSent) res.writeHead(500, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify({ error: "The service could not complete this request." }));
  }
});

const port = Number(process.env.PORT || 3000);
server.listen(port, "0.0.0.0", () => {
  process.stdout.write("GKE Railway service listening on port " + port + "; database=" + databasePath + "\n");
});

function shutdown() {
  server.close(() => {
    try { sqlite.close(); } finally { process.exit(0); }
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
