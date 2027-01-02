import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import dgram from "node:dgram";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { attachRemoteRelay } from "./ws-relay.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.RELAY_PORT || process.env.PORT || 8090);
const RELAY_USER = String(process.env.RELAY_USER || "admin").trim();
const RELAY_PASSWORD = String(process.env.RELAY_PASSWORD || "change-me-please");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
const UPLOADS_DIR = path.join(DATA_DIR, ".uploads");
const META_PATH = path.join(DATA_DIR, ".meta.json");
const BIN_DIR = path.join(DATA_DIR, ".bin");
const DEFAULT_RETENTION_DAYS = Math.max(1, Math.min(365, Number(process.env.RETENTION_DAYS || 7)));
const HOST_NAME = String(process.env.HOST_NAME || os.hostname() || "FileRelay-Lite");
const CONFIGURED_PUBLIC_URL = String(process.env.PUBLIC_URL || "").trim().replace(/\/+$/, "");
const CF_TUNNEL_TOKEN = String(process.env.CF_TUNNEL_TOKEN || "").trim();
const ENABLE_QUICK_TUNNEL = /^(1|true|yes|on)$/i.test(String(process.env.ENABLE_QUICK_TUNNEL || "").trim());
const DATE_DIR_RE = /^\d{4}-\d{2}-\d{2}$/;

let dynamicTunnelUrl = "";
let tunnelState = CONFIGURED_PUBLIC_URL ? "configured" : "stopped";
let tunnelProc = null;

function effectivePublicUrl() {
  return CONFIGURED_PUBLIC_URL || dynamicTunnelUrl || "";
}

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, "litebox-clipboard"), { recursive: true });

const WEB_UI_HTML = fs.existsSync(path.join(__dirname, "local_relay_ui.html"))
  ? fs.readFileSync(path.join(__dirname, "local_relay_ui.html"), "utf8")
  : "<!doctype html><meta charset=utf-8><body><h2>LiteBox Hub</h2></body>";

const REMOTE_ASSETS = new Set(["remote.html", "remote.css", "remote.js", "remote-manifest.json", "remote-icon.svg"]);
const onlineDevices = new Map(); // deviceId -> device payload

function pruneOnlineDevices() {
  const now = Date.now();
  for (const [k, v] of onlineDevices.entries()) {
    if (now - (v.lastSeenMs || 0) > 95_000) onlineDevices.delete(k);
  }
}

function loadMeta() {
  try {
    if (fs.existsSync(META_PATH)) {
      const m = JSON.parse(fs.readFileSync(META_PATH, "utf8"));
      return {
        projectRetentionDays: m.projectRetentionDays || {},
        fileExpirations: m.fileExpirations || {},
      };
    }
  } catch {}
  return { projectRetentionDays: {}, fileExpirations: {} };
}

function saveMeta(meta) {
  try {
    const tmp = META_PATH + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(meta, null, 2), "utf8");
    fs.renameSync(tmp, META_PATH);
  } catch {}
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, HEAD, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, X-Relay-Username, X-Relay-Password, X-Relay-Project, X-Relay-Filename, X-Relay-Path, X-Relay-Overwrite, X-Relay-Expires-At, Range",
  };
}

function sendJson(res, status, obj) {
  const buf = Buffer.from(JSON.stringify(obj), "utf8");
  res.writeHead(status, {
    ...corsHeaders(),
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": String(buf.length),
  });
  res.end(buf);
}

function decodeHeader(req, key) {
  const raw = req.headers[key.toLowerCase()];
  if (!raw) return "";
  const str = Array.isArray(raw) ? raw[0] : String(raw);
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

function checkAuth(req) {
  const u = decodeHeader(req, "x-relay-username").trim();
  const p = decodeHeader(req, "x-relay-password");
  return Boolean(RELAY_PASSWORD) && u === RELAY_USER && p === RELAY_PASSWORD;
}

function safeProjectDir(project) {
  const clean = String(project || "").trim();
  if (!clean || clean.length > 64 || clean.includes("/") || clean.includes("\\") || clean.includes("..") || clean.startsWith(".")) {
    return null;
  }
  return path.join(DATA_DIR, clean);
}

function safeResolve(projDir, relPath) {
  const norm = String(relPath || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const rootFull = path.resolve(projDir);
  if (!norm) return rootFull;
  const parts = norm.split("/").filter(Boolean);
  if (parts.some((p) => p === ".." || p === ".")) return null;
  const target = path.resolve(rootFull, ...parts);
  if (target !== rootFull && !target.startsWith(rootFull + path.sep)) return null;
  return target;
}

function sanitizeFileName(raw, fallback) {
  const base = path.basename(String(raw || "").replace(/\\/g, "/")).trim();
  if (!base || base === "." || base === "..") return fallback;
  return base;
}

function resolveCollision(dir, filename, overwrite) {
  const initial = path.join(dir, filename);
  if (overwrite || !fs.existsSync(initial)) return initial;
  const ext = path.extname(filename);
  const stem = filename.slice(0, filename.length - ext.length);
  for (let i = 1; i <= 999; i++) {
    const cand = path.join(dir, `${stem} (${i})${ext}`);
    if (!fs.existsSync(cand)) return cand;
  }
  return initial;
}

function mimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  return (
    {
      ".json": "application/json; charset=utf-8",
      ".txt": "text/plain; charset=utf-8",
      ".md": "text/plain; charset=utf-8",
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".svg": "image/svg+xml",
      ".pdf": "application/pdf",
      ".zip": "application/zip",
      ".mp4": "video/mp4",
    }[ext] || "application/octet-stream"
  );
}

function readBody(req, maxBytes = 120 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error("PAYLOAD_TOO_LARGE"));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function formatDateKey(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatStamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function pruneExpired() {
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const meta = loadMeta();
    let dirty = false;

    for (const [k, exp] of Object.entries(meta.fileExpirations)) {
      if (exp > 0 && exp < nowSec) {
        const idx = k.indexOf("/");
        if (idx > 0) {
          const pd = safeProjectDir(k.slice(0, idx));
          const fp = pd ? safeResolve(pd, k.slice(idx + 1)) : null;
          if (fp && fs.existsSync(fp)) fs.rmSync(fp, { force: true });
        }
        delete meta.fileExpirations[k];
        dirty = true;
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (const dirent of fs.readdirSync(DATA_DIR, { withFileTypes: true })) {
      if (!dirent.isDirectory() || dirent.name.startsWith(".")) continue;
      const projDir = path.join(DATA_DIR, dirent.name);
      const days = Math.max(1, Math.min(365, Number(meta.projectRetentionDays[dirent.name] || DEFAULT_RETENTION_DAYS)));
      const cutoff = new Date(today.getTime() - days * 86400 * 1000);
      for (const sub of fs.readdirSync(projDir, { withFileTypes: true })) {
        if (sub.isDirectory() && DATE_DIR_RE.test(sub.name)) {
          const dt = new Date(`${sub.name}T00:00:00`);
          if (!Number.isNaN(dt.getTime()) && dt < cutoff) {
            fs.rmSync(path.join(projDir, sub.name), { recursive: true, force: true });
          }
        }
      }
    }

    for (const up of fs.readdirSync(UPLOADS_DIR, { withFileTypes: true })) {
      const p = path.join(UPLOADS_DIR, up.name);
      const st = fs.statSync(p);
      if (Date.now() - st.mtimeMs > 12 * 3600 * 1000) {
        fs.rmSync(p, { recursive: true, force: true });
      }
    }

    if (dirty) saveMeta(meta);
  } catch {}
}

setInterval(pruneExpired, 30 * 60 * 1000);
pruneExpired();

const server = http.createServer(async (req, res) => {
  try {
    const method = (req.method || "GET").toUpperCase();
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    if (method === "OPTIONS") {
      res.writeHead(204, corsHeaders());
      res.end();
      return;
    }

    if ((method === "GET" || method === "HEAD") && (pathname === "/" || pathname === "/index.html")) {
      const buf = Buffer.from(WEB_UI_HTML, "utf8");
      const pubUrl = effectivePublicUrl();
      res.writeHead(200, {
        ...corsHeaders(),
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-LiteBox-Host": encodeURIComponent(HOST_NAME),
        ...(pubUrl ? { "X-LiteBox-Public-URL": pubUrl } : {}),
        "Content-Length": String(buf.length),
      });
      res.end(method === "HEAD" ? undefined : buf);
      return;
    }

    // Unauthenticated non-sensitive hub discovery metadata (LAN + Public URL, never exposes password)
    if (method === "GET" && pathname === "/api/hub/info") {
      const lanIp = primaryLanIp();
      return sendJson(res, 200, {
        ok: true,
        kind: "nas",
        hostName: HOST_NAME,
        lanUrl: `http://${lanIp}:${PORT}`,
        publicUrl: effectivePublicUrl(),
        tunnelState,
        username: RELAY_USER,
        project: "litebox-clipboard",
      });
    }

    if ((method === "GET" || method === "HEAD") && (pathname === "/remote" || pathname === "/remote/")) {
      const fp = path.join(__dirname, "remote.html");
      const buf = fs.existsSync(fp) ? fs.readFileSync(fp) : Buffer.from("<!doctype html><body>LiteRemote</body>");
      res.writeHead(200, { ...corsHeaders(), "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "Content-Length": String(buf.length) });
      res.end(method === "HEAD" ? undefined : buf);
      return;
    }

    if ((method === "GET" || method === "HEAD") && pathname.startsWith("/public/")) {
      const rel = pathname.slice("/public/".length);
      if (REMOTE_ASSETS.has(rel)) {
        const fp = path.join(__dirname, rel);
        if (fs.existsSync(fp)) {
          const buf = fs.readFileSync(fp);
          res.writeHead(200, { ...corsHeaders(), "Content-Type": mimeType(rel), "Cache-Control": "public, max-age=300", "Content-Length": String(buf.length) });
          res.end(method === "HEAD" ? undefined : buf);
          return;
        }
      }
      return sendJson(res, 404, { ok: false, message: "Not Found" });
    }

    if (!checkAuth(req)) {
      return sendJson(res, 401, { ok: false, error: "AUTH_FAILED", message: "账号或密码错误" });
    }

    // Unified Hub Online Device Directory
    if (method === "POST" && pathname === "/api/hub/devices/heartbeat") {
      const body = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8") || "{}");
      if (!body.deviceId) return sendJson(res, 400, { ok: false, message: "缺少 deviceId" });
      onlineDevices.set(String(body.deviceId), { ...body, lastSeenMs: Date.now() });
      pruneOnlineDevices();
      return sendJson(res, 200, { ok: true });
    }
    if (method === "GET" && pathname === "/api/hub/devices") {
      pruneOnlineDevices();
      const list = Array.from(onlineDevices.values()).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
      return sendJson(res, 200, { ok: true, devices: list });
    }

    // Web UI endpoints
    if (method === "GET" && pathname === "/api/web/projects") {
      const meta = loadMeta();
      const names = new Set(["litebox-clipboard"]);
      for (const d of fs.readdirSync(DATA_DIR, { withFileTypes: true })) {
        if (d.isDirectory() && !d.name.startsWith(".")) names.add(d.name);
      }
      const projects = [];
      for (const name of Array.from(names).sort()) {
        const dir = safeProjectDir(name);
        if (!dir) continue;
        fs.mkdirSync(dir, { recursive: true });
        let fileCount = 0;
        let totalSize = 0;
        const walk = (p) => {
          for (const e of fs.readdirSync(p, { withFileTypes: true })) {
            if (e.name.startsWith(".")) continue;
            const full = path.join(p, e.name);
            if (e.isDirectory()) walk(full);
            else if (e.isFile()) {
              fileCount++;
              totalSize += fs.statSync(full).size;
            }
          }
        };
        walk(dir);
        const low = name.toLowerCase();
        projects.push({
          name,
          fileCount,
          totalSize,
          isClipboard: low.includes("clipboard") || low.includes("litepaste"),
          retentionDays: meta.projectRetentionDays[name] || DEFAULT_RETENTION_DAYS,
        });
      }
      projects.sort((a, b) => (a.isClipboard !== b.isClipboard ? (a.isClipboard ? -1 : 1) : a.name.localeCompare(b.name)));
      return sendJson(res, 200, { ok: true, hostName: HOST_NAME, projects });
    }

    const extractProject = () =>
      decodeHeader(req, "x-relay-project").trim() || url.searchParams.get("project") || "litebox-clipboard";

    if (method === "GET" && pathname === "/api/web/clipboard") {
      const project = extractProject();
      const filterDate = url.searchParams.get("date") || "";
      const projDir = safeProjectDir(project);
      if (!projDir || !fs.existsSync(projDir)) {
        return sendJson(res, 200, { ok: true, project, dates: [], items: [] });
      }
      const dateDirs = fs
        .readdirSync(projDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && DATE_DIR_RE.test(d.name))
        .map((d) => d.name)
        .sort()
        .reverse();

      const reqStatusByStem = {};
      for (const dk of dateDirs.slice(0, 3)) {
        for (const f of fs.readdirSync(path.join(projDir, dk))) {
          if (f.endsWith(".req.json")) {
            try {
              const r = JSON.parse(fs.readFileSync(path.join(projDir, dk, f), "utf8"));
              if (r && r.stem) reqStatusByStem[r.stem] = r.status || "";
            } catch {}
          }
        }
      }

      const dates = [];
      const items = [];
      for (const dk of dateDirs) {
        const dirPath = path.join(projDir, dk);
        const jsons = fs.readdirSync(dirPath).filter((f) => f.endsWith(".json") && !f.endsWith(".req.json"));
        if (jsons.length) dates.push(dk);
        if (filterDate && dk !== filterDate) continue;
        for (const jf of jsons) {
          try {
            const env = JSON.parse(fs.readFileSync(path.join(dirPath, jf), "utf8"));
            const stem = jf.slice(0, -5);
            let stored = true;
            let mediaSize = 0;
            const files = [];
            if (env.kind === "image") {
              const mp = env.mediaRemotePath ? safeResolve(projDir, env.mediaRemotePath) : null;
              if (mp && fs.existsSync(mp)) {
                stored = true;
                mediaSize = fs.statSync(mp).size;
              } else {
                stored = false;
              }
            } else if (env.kind === "file") {
              const fNames = env.fileNames || [];
              const rPaths = env.remoteFilePaths || [];
              const count = Math.max(fNames.length, rPaths.length);
              let allStored = count > 0;
              for (let i = 0; i < count; i++) {
                const name = fNames[i] || path.basename(rPaths[i] || "file");
                const rp = rPaths[i] || "";
                const fp = rp ? safeResolve(projDir, rp) : null;
                const ok = Boolean(fp && fs.existsSync(fp));
                if (!ok) allStored = false;
                files.push({ name, remotePath: rp, stored: ok, size: ok ? fs.statSync(fp).size : 0 });
              }
              stored = allStored;
            }
            const tp = env.thumbRemotePath ? safeResolve(projDir, env.thumbRemotePath) : null;
            items.push({
              id: env.id,
              stem,
              dayKey: dk,
              envelopePath: `${dk}/${jf}`,
              kind: env.kind,
              text: env.text || "",
              sourceAppName: env.sourceAppName || "",
              sourceDevice: env.sourceDevice || "",
              timestampUnixMs: env.timestampUnixMs || 0,
              imagePixelSize: env.imagePixelSize || "",
              thumbRemotePath: tp && fs.existsSync(tp) ? env.thumbRemotePath : "",
              mediaRemotePath: env.mediaRemotePath || "",
              mediaSize,
              stored,
              requestStatus: reqStatusByStem[stem] || "",
              files,
            });
          } catch {}
        }
      }
      items.sort((a, b) => (b.timestampUnixMs || 0) - (a.timestampUnixMs || 0));
      return sendJson(res, 200, { ok: true, project, dates, items });
    }

    if (method === "POST" && pathname === "/api/web/clipboard/summon") {
      const body = JSON.parse((await readBody(req, 1024 * 1024)).toString("utf8") || "{}");
      const project = body.project || extractProject();
      const projDir = safeProjectDir(project);
      const envFp = projDir ? safeResolve(projDir, body.envelopePath || "") : null;
      if (!projDir || !envFp || !fs.existsSync(envFp)) {
        return sendJson(res, 404, { ok: false, message: "记录不存在" });
      }
      const env = JSON.parse(fs.readFileSync(envFp, "utf8"));
      const todayKey = formatDateKey();
      const stem = path.basename(envFp, ".json");
      const reqObj = {
        stem,
        hashPrefix: String(env.contentHash || "").slice(0, 12),
        contentHash: env.contentHash || "",
        recordId: env.id || "",
        dayKey: body.dayKey || path.basename(path.dirname(envFp)),
        envelopePath: body.envelopePath,
        kind: env.kind,
        targetDeviceId: env.sourceDeviceId || null,
        requesterDeviceId: "web-ui",
        requesterDevice: "FileRelay Web",
        requestedAtUnixMs: Date.now(),
        status: "pending",
        progress: 0,
        mediaRemotePath: env.mediaRemotePath || null,
        remoteFilePaths: env.remoteFilePaths || null,
        fileNames: env.fileNames || null,
      };
      const todayDir = path.join(projDir, todayKey);
      fs.mkdirSync(todayDir, { recursive: true });
      fs.writeFileSync(path.join(todayDir, `${stem}.req.json`), JSON.stringify(reqObj), "utf8");
      return sendJson(res, 200, { ok: true });
    }

    if (method === "POST" && pathname === "/api/web/clipboard/text") {
      const body = JSON.parse((await readBody(req, 4 * 1024 * 1024)).toString("utf8") || "{}");
      const text = String(body.text || "");
      if (!text.trim()) return sendJson(res, 400, { ok: false, message: "文本不能为空" });
      const project = body.project || extractProject();
      const projDir = safeProjectDir(project);
      if (!projDir) return sendJson(res, 400, { ok: false, message: "项目名不合法" });
      const now = new Date();
      const dayKey = formatDateKey(now);
      const hash = crypto.createHash("sha256").update(text, "utf8").digest("hex");
      const stem = `${formatStamp(now)}_${hash.slice(0, 12)}`;
      const trimmed = text.trim();
      const kind = /^https?:\/\//i.test(trimmed) ? "link" : "text";
      const env = {
        schemaVersion: 3,
        id: crypto.randomUUID(),
        kind,
        text,
        contentHash: hash,
        sourceAppName: "FileRelay Web",
        sourceDevice: "浏览器网页端",
        sourceDeviceId: "web-ui",
        timestampUnixMs: Date.now(),
        payloadState: "inline",
        retentionDays: DEFAULT_RETENTION_DAYS,
      };
      const dayDir = path.join(projDir, dayKey);
      fs.mkdirSync(dayDir, { recursive: true });
      fs.writeFileSync(path.join(dayDir, `${stem}.json`), JSON.stringify(env), "utf8");
      return sendJson(res, 200, { ok: true, path: `${dayKey}/${stem}.json` });
    }

    if (method === "DELETE" && pathname === "/api/web/clipboard/item") {
      const body = JSON.parse((await readBody(req, 512 * 1024)).toString("utf8") || "{}");
      const project = body.project || extractProject();
      const projDir = safeProjectDir(project);
      const envFp = projDir ? safeResolve(projDir, body.envelopePath || "") : null;
      if (!projDir || !envFp) return sendJson(res, 400, { ok: false, message: "路径不合法" });
      if (fs.existsSync(envFp)) {
        try {
          const env = JSON.parse(fs.readFileSync(envFp, "utf8"));
          const rels = [env.thumbRemotePath, env.mediaRemotePath, ...(env.remoteFilePaths || [])].filter(Boolean);
          for (const r of rels) {
            const fp = safeResolve(projDir, r);
            if (fp && fs.existsSync(fp)) fs.rmSync(fp, { force: true });
          }
        } catch {}
        const reqFp = path.join(path.dirname(envFp), `${path.basename(envFp, ".json")}.req.json`);
        if (fs.existsSync(reqFp)) fs.rmSync(reqFp, { force: true });
        fs.rmSync(envFp, { force: true });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (method === "DELETE" && pathname === "/api/web/files") {
      const project = extractProject();
      const rel = url.searchParams.get("path") || "";
      const projDir = safeProjectDir(project);
      const target = projDir && rel ? safeResolve(projDir, rel) : null;
      if (!projDir || !target || target === path.resolve(projDir)) {
        return sendJson(res, 400, { ok: false, message: "路径不合法" });
      }
      fs.rmSync(target, { recursive: true, force: true });
      return sendJson(res, 200, { ok: true });
    }

    // Standard FileRelay v1 API
    const project = extractProject();
    const projDir = safeProjectDir(project);
    if (!projDir) return sendJson(res, 400, { ok: false, error: "INVALID_PROJECT", message: "项目名不合法" });

    if ((method === "GET" && pathname === "/api/v1/ping") || (method === "POST" && pathname === "/api/v1/auth/check")) {
      fs.mkdirSync(projDir, { recursive: true });
      return sendJson(res, 200, {
        ok: true,
        username: RELAY_USER,
        project,
        projectExists: true,
        readableFolders: ["/"],
        recommendedChunkSize: 20 * 1024 * 1024,
        hostName: HOST_NAME,
        hubCapabilities: ["filerelay", "remote-relay", "devices"],
      });
    }

    if (method === "GET" && pathname === "/api/v1/readable-folders") {
      return sendJson(res, 200, { ok: true, project, readableFolders: ["/"] });
    }

    if (method === "GET" && pathname === "/api/v1/files") {
      const rel = url.searchParams.get("path") || "";
      const dir = safeResolve(projDir, rel);
      if (!dir) return sendJson(res, 400, { ok: false, message: "路径不合法" });
      if (!fs.existsSync(dir)) {
        if (!rel) {
          fs.mkdirSync(projDir, { recursive: true });
          return sendJson(res, 200, { ok: true, project, path: "", readable: true, entries: [] });
        }
        return sendJson(res, 404, { ok: false, error: "NOT_FOUND", message: "目录不存在" });
      }
      const entries = [];
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name.startsWith(".")) continue;
        const full = path.join(dir, e.name);
        const st = fs.statSync(full);
        const relItem = path.relative(projDir, full).replace(/\\/g, "/");
        entries.push({
          name: e.name,
          path: relItem,
          isDir: e.isDirectory(),
          size: e.isDirectory() ? 0 : st.size,
          mtime: Math.floor(st.mtimeMs / 1000),
          mimeType: e.isDirectory() ? "inode/directory" : mimeType(e.name),
          apiReadable: true,
        });
      }
      entries.sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name)));
      return sendJson(res, 200, { ok: true, project, path: rel, readable: true, entries });
    }

    if (method === "GET" && pathname === "/api/v1/files/meta") {
      const rel = url.searchParams.get("path") || "";
      const fp = rel ? safeResolve(projDir, rel) : null;
      if (!fp || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
        return sendJson(res, 404, { ok: false, error: "NOT_FOUND", message: "文件不存在" });
      }
      const st = fs.statSync(fp);
      return sendJson(res, 200, {
        ok: true,
        project,
        name: path.basename(fp),
        path: rel,
        size: st.size,
        mtime: Math.floor(st.mtimeMs / 1000),
        mimeType: mimeType(fp),
      });
    }

    if ((method === "GET" || method === "HEAD") && pathname === "/api/v1/files/download") {
      const rel = url.searchParams.get("path") || "";
      const fp = rel ? safeResolve(projDir, rel) : null;
      if (!fp || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
        return sendJson(res, 404, { ok: false, error: "NOT_FOUND", message: "文件不存在" });
      }
      const st = fs.statSync(fp);
      const total = st.size;
      let start = 0;
      let end = Math.max(0, total - 1);
      let isRange = false;
      if (req.headers.range && req.headers.range.startsWith("bytes=")) {
        const [s, e] = req.headers.range.slice(6).split(",")[0].split("-");
        if (s !== "") {
          start = Math.max(0, Math.min(Number(s) || 0, total));
          if (e !== "") end = Math.min(Number(e) || end, Math.max(0, total - 1));
          isRange = true;
        }
      }
      const len = total === 0 ? 0 : Math.max(0, end - start + 1);
      const dlName = url.searchParams.get("downloadName") || path.basename(fp);
      const headers = {
        ...corsHeaders(),
        "Content-Type": mimeType(fp),
        "Accept-Ranges": "bytes",
        "Content-Length": String(len),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(dlName)}`,
      };
      if (isRange && total > 0) headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
      res.writeHead(isRange && total > 0 ? 206 : 200, headers);
      if (method === "HEAD" || len === 0) return res.end();
      fs.createReadStream(fp, { start, end }).pipe(res);
      return;
    }

    if (method === "POST" && pathname === "/api/v1/files/upload") {
      const filename = sanitizeFileName(decodeHeader(req, "x-relay-filename"), `upload_${Date.now()}.bin`);
      const subdir = decodeHeader(req, "x-relay-path").replace(/^\/+|\/+$/g, "");
      const overwrite = decodeHeader(req, "x-relay-overwrite").toLowerCase() !== "false";
      const expiresAt = Number(decodeHeader(req, "x-relay-expires-at") || 0);
      const targetDir = safeResolve(projDir, subdir);
      if (!targetDir) return sendJson(res, 400, { ok: false, message: "目录不合法" });
      const body = await readBody(req);
      fs.mkdirSync(targetDir, { recursive: true });
      const dest = resolveCollision(targetDir, filename, overwrite);
      fs.writeFileSync(dest, body);
      const relPath = path.relative(projDir, dest).replace(/\\/g, "/");
      if (expiresAt > 0) {
        const meta = loadMeta();
        meta.fileExpirations[`${project}/${relPath}`] = expiresAt;
        saveMeta(meta);
      }
      const sha256 = crypto.createHash("sha256").update(body).digest("hex");
      return sendJson(res, 200, {
        ok: true,
        project,
        file: { project, name: path.basename(dest), path: relPath, fullPath: `${project}/${relPath}`, size: body.length, sha256 },
      });
    }

    if (method === "POST" && pathname === "/api/v1/uploads/init") {
      const body = JSON.parse((await readBody(req, 1024 * 1024)).toString("utf8") || "{}");
      const filename = sanitizeFileName(body.filename, "upload.bin");
      const subdir = String(body.path || "").replace(/^\/+|\/+$/g, "");
      const totalSize = Number(body.totalSize || 0);
      const chunkSize = Math.max(1024 * 1024, Math.min(Number(body.chunkSize || 20 * 1024 * 1024), 64 * 1024 * 1024));
      const totalChunks = Math.max(1, Math.ceil(totalSize / chunkSize));
      const uploadId = "up_" + crypto.randomBytes(10).toString("hex");
      const sDir = path.join(UPLOADS_DIR, uploadId);
      fs.mkdirSync(sDir, { recursive: true });
      fs.writeFileSync(
        path.join(sDir, "session.json"),
        JSON.stringify({ uploadId, project, filename, subdir, totalSize, chunkSize, totalChunks, overwrite: body.overwrite !== false, expiresAt: body.expiresAt || null }),
        "utf8"
      );
      return sendJson(res, 200, { ok: true, uploadId, project, chunkSize, totalChunks });
    }

    if (pathname.startsWith("/api/v1/uploads/")) {
      const parts = pathname.slice("/api/v1/uploads/".length).split("/").filter(Boolean);
      const uploadId = parts[0] || "";
      if (!uploadId || uploadId.includes("..") || uploadId.includes("/")) {
        return sendJson(res, 400, { ok: false, message: "参数非法" });
      }
      const sDir = path.join(UPLOADS_DIR, uploadId);
      const metaFp = path.join(sDir, "session.json");
      if (!fs.existsSync(metaFp)) return sendJson(res, 404, { ok: false, message: "分片任务不存在" });
      const session = JSON.parse(fs.readFileSync(metaFp, "utf8"));

      if (method === "PUT" && parts.length === 3 && parts[1] === "chunks") {
        const idx = Number(parts[2]);
        if (!Number.isInteger(idx) || idx < 0 || idx >= session.totalChunks) {
          return sendJson(res, 400, { ok: false, message: "分片索引越界" });
        }
        const chunk = await readBody(req);
        fs.writeFileSync(path.join(sDir, `chunk_${idx}`), chunk);
        const uploadedCount = fs.readdirSync(sDir).filter((f) => f.startsWith("chunk_")).length;
        return sendJson(res, 200, { ok: true, chunkIndex: idx, uploadedCount, totalChunks: session.totalChunks });
      }

      if (method === "POST" && parts.length === 2 && parts[1] === "complete") {
        const targetDir = safeResolve(projDir, session.subdir || "");
        if (!targetDir) return sendJson(res, 400, { ok: false, message: "目录不合法" });
        fs.mkdirSync(targetDir, { recursive: true });
        const dest = resolveCollision(targetDir, session.filename, session.overwrite !== false);
        const ws = fs.createWriteStream(dest);
        const hash = crypto.createHash("sha256");
        let total = 0;
        for (let i = 0; i < session.totalChunks; i++) {
          const buf = fs.readFileSync(path.join(sDir, `chunk_${i}`));
          ws.write(buf);
          hash.update(buf);
          total += buf.length;
        }
        await new Promise((resolve, reject) => {
          ws.end();
          ws.on("finish", resolve);
          ws.on("error", reject);
        });
        fs.rmSync(sDir, { recursive: true, force: true });
        const relPath = path.relative(projDir, dest).replace(/\\/g, "/");
        if (session.expiresAt > 0) {
          const meta = loadMeta();
          meta.fileExpirations[`${project}/${relPath}`] = Number(session.expiresAt);
          saveMeta(meta);
        }
        return sendJson(res, 200, {
          ok: true,
          file: { project, name: path.basename(dest), path: relPath, fullPath: `${project}/${relPath}`, size: total, sha256: hash.digest("hex") },
        });
      }
    }

    if (method === "POST" && pathname === "/api/v1/project/retention") {
      const body = JSON.parse((await readBody(req, 64 * 1024)).toString("utf8") || "{}");
      const days = Math.max(1, Math.min(365, Number(body.retentionDays || DEFAULT_RETENTION_DAYS)));
      const meta = loadMeta();
      meta.projectRetentionDays[project] = days;
      saveMeta(meta);
      pruneExpired();
      return sendJson(res, 200, { ok: true, project, retentionDays: days });
    }

    return sendJson(res, 404, { ok: false, error: "NOT_FOUND", message: "接口不存在" });
  } catch (err) {
    const code = err?.message === "PAYLOAD_TOO_LARGE" ? 413 : 500;
    sendJson(res, code, { ok: false, message: err?.message || "Internal Server Error" });
  }
});

attachRemoteRelay(server);

// Optional UDP 19831 LAN discovery responder so LiteBox "My Devices" auto-discovers this NAS/Hub
function primaryLanIp() {
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    for (const info of entries || []) {
      if (info.family === "IPv4" && !info.internal && !info.address.startsWith("169.254.")) {
        return info.address;
      }
    }
  }
  return "127.0.0.1";
}

try {
  const udp = dgram.createSocket({ type: "udp4", reuseAddr: true });
  udp.on("message", (msg, rinfo) => {
    try {
      const obj = JSON.parse(msg.toString("utf8"));
      if (obj && obj.t === "filerelay_discover") {
        const reply = Buffer.from(
          JSON.stringify({
            t: "filerelay_offer",
            nodeKind: "nas",
            host: HOST_NAME,
            ip: primaryLanIp(),
            port: PORT,
            publicUrl: effectivePublicUrl(),
            username: RELAY_USER,
            project: "litebox-clipboard",
            os: "nas",
          }),
          "utf8"
        );
        udp.send(reply, rinfo.port, rinfo.address);
      }
    } catch {}
  });
  udp.on("error", () => {});
  udp.bind(Number(process.env.DISCOVERY_PORT || 19831));
} catch {}

// Optional built-in Cloudflare Tunnel (ENABLE_QUICK_TUNNEL=true or CF_TUNNEL_TOKEN=...)
async function ensureCloudflaredBinary() {
  for (const p of ["/usr/local/bin/cloudflared", "/usr/bin/cloudflared", path.join(BIN_DIR, "cloudflared")]) {
    if (fs.existsSync(p)) return p;
  }
  const archMap = { x64: "amd64", arm64: "arm64", arm: "arm" };
  const cfArch = archMap[process.arch];
  if (!cfArch) throw new Error(`Unsupported arch for cloudflared: ${process.arch}`);
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const dst = path.join(BIN_DIR, "cloudflared");
  const tmp = dst + ".tmp";
  const url = `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${cfArch}`;
  console.log(`[tunnel] Downloading cloudflared (${cfArch}) -> ${dst} ...`);
  const resp = await fetch(url, { redirect: "follow" });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} downloading cloudflared`);
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.writeFileSync(tmp, buf);
  fs.chmodSync(tmp, 0o755);
  fs.renameSync(tmp, dst);
  return dst;
}

async function startBuiltInTunnelIfEnabled() {
  if (!CF_TUNNEL_TOKEN && !ENABLE_QUICK_TUNNEL) return;
  try {
    tunnelState = "starting";
    const bin = await ensureCloudflaredBinary();
    const args = CF_TUNNEL_TOKEN
      ? ["tunnel", "--no-autoupdate", "--protocol", "http2", "run", "--token", CF_TUNNEL_TOKEN]
      : ["tunnel", "--no-autoupdate", "--protocol", "http2", "--url", `http://127.0.0.1:${PORT}`];
    tunnelProc = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    const urlRe = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
    let pendingUrl = "";
    let registered = false;
    const onChunk = (chunk) => {
      const text = chunk.toString("utf8");
      const m = text.match(urlRe);
      if (m && !pendingUrl) pendingUrl = m[0];
      if (/Registered tunnel connection/i.test(text)) registered = true;
      if (registered && pendingUrl && !dynamicTunnelUrl) {
        dynamicTunnelUrl = pendingUrl;
        tunnelState = "running";
        console.log(`[tunnel] Public HTTPS ready (http2 registered): ${dynamicTunnelUrl} (Web Remote: ${dynamicTunnelUrl}/remote)`);
      }
    };
    tunnelProc.stdout.on("data", onChunk);
    tunnelProc.stderr.on("data", onChunk);
    if (CF_TUNNEL_TOKEN) {
      tunnelState = "running";
      console.log(`[tunnel] Fixed Cloudflare Tunnel started${CONFIGURED_PUBLIC_URL ? ` (${CONFIGURED_PUBLIC_URL})` : ""}`);
    }
    tunnelProc.on("exit", (code) => {
      tunnelProc = null;
      if (tunnelState !== "stopped") {
        tunnelState = "reconnecting";
        console.log(`[tunnel] cloudflared exited (code ${code}), restarting in 8s...`);
        setTimeout(() => { startBuiltInTunnelIfEnabled(); }, 8000);
      }
    });
  } catch (err) {
    tunnelState = "failed";
    console.error(`[tunnel] Failed to start built-in tunnel:`, err?.message || err);
  }
}

process.on("SIGTERM", () => {
  tunnelState = "stopped";
  try { tunnelProc?.kill("SIGTERM"); } catch {}
  process.exit(0);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`LiteBox Hub (FileRelay + LiteRemote Relay + UDP Discovery) listening on http://0.0.0.0:${PORT} (data: ${DATA_DIR})`);
  if (CONFIGURED_PUBLIC_URL) {
    console.log(`LiteBox Hub configured PUBLIC_URL: ${CONFIGURED_PUBLIC_URL}`);
  }
  startBuiltInTunnelIfEnabled();
});
