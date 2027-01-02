import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PortalDB } from "./lib/db.mjs";
import { attachRemoteRelay } from "./lib/ws-relay.mjs";
import {
  describeFeatures,
  loadSigningKey,
  signLiteBoxLicense,
} from "./lib/license.mjs";
import { getPlanById } from "./lib/plans.mjs";
import {
  SlidingRateLimiter,
  clearAdminSessionCookie,
  createAdminSessionCookie,
  getClientIP,
  isAdminAuthenticated,
  verifyPassword,
} from "./lib/auth.mjs";
import {
  renderActivatePage,
  renderAdminPage,
  renderAlbumPage,
  renderDeployPage,
  renderFileRelayPage,
  renderHomePage,
  renderLiteBoxPage,
  renderNotFoundPage,
  renderRecoverPage,
  renderStorePage,
} from "./lib/pages.mjs";
import { renderRemotePage } from "./lib/remote-page.mjs";
import { buildZipBuffer } from "./lib/zip-builder.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
};

const DOWNLOAD_MIME_TYPES = {
  ".dmg": "application/x-apple-diskimage",
  ".zip": "application/zip",
  ".exe": "application/vnd.microsoft.portable-executable",
  ".pkg": "application/octet-stream",
};

function sendSecurityHeaders(res, isHtml = false, customCsp = null) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  if (isHtml) {
    res.setHeader(
      "Content-Security-Policy",
      customCsp ||
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    );
  }
}

function sendHtml(res, status, html, customCsp = null) {
  sendSecurityHeaders(res, true, customCsp);
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
}

function sendJson(res, status, body, extraHeaders = {}) {
  sendSecurityHeaders(res, false);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error("请求体过大");
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("请求数据不是合法 JSON");
  }
}

export function createPortalApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(__dirname, "data", "portal.db");
  const downloadsDir =
    options.downloadsDir || process.env.DOWNLOADS_DIR || path.join(path.dirname(dbPath), "downloads");
  const privateKeyPath = options.privateKeyPath || process.env.PRIVATE_KEY_PATH || "";
  const adminPassword = options.adminPassword ?? process.env.ADMIN_PASSWORD ?? "";
  const siteConfig = {
    siteName: options.siteName || process.env.SITE_NAME || "Kenneth Studio",
    siteDomain: options.siteDomain || process.env.SITE_DOMAIN || "example.com",
    liteBoxMacDownloadUrl:
      options.liteBoxMacDownloadUrl ||
      process.env.LITEBOX_MAC_DOWNLOAD_URL ||
      "https://github.com/HIHIKenneth/LiteBox-Releases/releases/latest/download/LiteBox-1.0.0-arm64.dmg",
    liteBoxWinDownloadUrl:
      options.liteBoxWinDownloadUrl ||
      process.env.LITEBOX_WIN_DOWNLOAD_URL ||
      "https://github.com/HIHIKenneth/LiteBox-Releases/releases/latest/download/LiteBox-1.0.0-win-x64-portable.zip",
    liteBoxReleasesPageUrl:
      options.liteBoxReleasesPageUrl ||
      process.env.LITEBOX_RELEASES_PAGE_URL ||
      "https://github.com/HIHIKenneth/LiteBox-Releases/releases",
  };

  const db = new PortalDB(dbPath);
  const keyPair = loadSigningKey(privateKeyPath);
  const selfClaimEnabled =
    options.selfClaimEnabled !== undefined
      ? Boolean(options.selfClaimEnabled)
      : String(process.env.SELF_CLAIM_ENABLED || "true").toLowerCase() !== "false";
  const publicRateLimiter = new SlidingRateLimiter({ windowMs: 60_000, maxAttempts: 25 });
  const claimRateLimiter = new SlidingRateLimiter({ windowMs: 10 * 60_000, maxAttempts: 20 });
  const loginRateLimiter = new SlidingRateLimiter({ windowMs: 15 * 60_000, maxAttempts: 10 });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const pathname = url.pathname.replace(/\/+$/, "") || "/";
      const method = (req.method || "GET").toUpperCase();

      // Health check
      if ((method === "GET" || method === "HEAD") && pathname === "/healthz") {
        return sendJson(res, 200, {
          ok: true,
          signingReady: Boolean(keyPair?.privateKey),
          adminConfigured: Boolean(adminPassword),
        });
      }

      // Static assets in /public
      if (method === "GET" && pathname.startsWith("/public/")) {
        const rel = pathname.slice("/public/".length);
        if (!rel || rel.includes("..") || rel.includes("\\")) {
          return sendHtml(res, 404, renderNotFoundPage(siteConfig));
        }
        const filePath = path.join(PUBLIC_DIR, rel);
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          const ext = path.extname(filePath).toLowerCase();
          sendSecurityHeaders(res, false);
          res.writeHead(200, {
            "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
            "Cache-Control": "public, max-age=300",
          });
          fs.createReadStream(filePath).pipe(res);
          return;
        }
        return sendHtml(res, 404, renderNotFoundPage(siteConfig));
      }

      // Dynamic zero-dependency LiteBox Hub self-hosting bundle (.zip: FileRelay + /ws/remote + /remote)
      if ((method === "GET" || method === "HEAD") && pathname === "/downloads/filerelay-lite-deploy.zip") {
        const bundleDir = path.join(__dirname, "lib", "filerelay-lite");
        const bundleFiles = [
          "docker-compose.yml",
          "Dockerfile",
          "server.mjs",
          "ws-relay.mjs",
          "local_relay_ui.html",
          "remote.html",
          "remote.css",
          "remote.js",
          "remote-manifest.json",
          "remote-icon.svg",
          "README.md",
        ];
        const entries = bundleFiles
          .map((fn) => {
            const fp = path.join(bundleDir, fn);
            return fs.existsSync(fp) ? { name: `filerelay-lite/${fn}`, data: fs.readFileSync(fp) } : null;
          })
          .filter(Boolean);
        const zipBuf = buildZipBuffer(entries);
        sendSecurityHeaders(res, false);
        res.writeHead(200, {
          "Content-Type": "application/zip",
          "Content-Length": String(zipBuf.length),
          "Content-Disposition": 'attachment; filename="filerelay-lite-deploy.zip"',
          "Cache-Control": "public, max-age=300",
        });
        res.end(method === "HEAD" ? undefined : zipBuf);
        return;
      }

      // Direct installer downloads in /data/downloads (strictly allowlisted extensions, no path traversal)
      if ((method === "GET" || method === "HEAD") && pathname.startsWith("/downloads/")) {
        const name = decodeURIComponent(pathname.slice("/downloads/".length));
        if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
          return sendHtml(res, 404, renderNotFoundPage(siteConfig));
        }
        const ext = path.extname(name).toLowerCase();
        const mime = DOWNLOAD_MIME_TYPES[ext];
        if (!mime) {
          return sendHtml(res, 404, renderNotFoundPage(siteConfig));
        }
        const filePath = path.join(downloadsDir, name);
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
          return sendHtml(
            res,
            404,
            renderNotFoundPage(siteConfig, "安装包暂未上传", `未找到下载文件 ${name}，请稍后再试。`)
          );
        }
        const stat = fs.statSync(filePath);
        sendSecurityHeaders(res, false);
        res.writeHead(200, {
          "Content-Type": mime,
          "Content-Length": String(stat.size),
          "Content-Disposition": `attachment; filename="${name.replace(/"/g, "")}"`,
          "Cache-Control": "public, max-age=3600",
        });
        if (method === "HEAD") {
          res.end();
          return;
        }
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      // ---- SSR Pages ----
      if (method === "GET" || method === "HEAD") {
        if (pathname === "/") {
          return sendHtml(res, 200, renderHomePage(siteConfig));
        }
        if (pathname === "/projects/litebox" || pathname === "/litebox") {
          return sendHtml(res, 200, renderLiteBoxPage(siteConfig));
        }
        if (pathname === "/store" || pathname === "/projects/litebox/store" || pathname === "/redeem-center") {
          return sendHtml(
            res,
            200,
            renderStorePage(siteConfig, {
              selfClaimEnabled,
              initialMid: url.searchParams.get("mid") || "",
              initialPlatform: url.searchParams.get("platform") || "",
            })
          );
        }
        if (pathname === "/activate" || pathname === "/projects/litebox/activate") {
          return sendHtml(
            res,
            200,
            renderActivatePage(siteConfig, {
              signingReady: Boolean(keyPair?.privateKey),
              initialMid: url.searchParams.get("mid") || "",
              initialPlatform: url.searchParams.get("platform") || "",
              initialFeature: url.searchParams.get("feature") || "",
              initialCode: url.searchParams.get("code") || "",
            })
          );
        }
        if (pathname === "/recover" || pathname === "/projects/litebox/recover") {
          return sendHtml(
            res,
            200,
            renderRecoverPage(siteConfig, {
              initialMid: url.searchParams.get("mid") || "",
              initialPlatform: url.searchParams.get("platform") || "",
            })
          );
        }
        if (pathname === "/projects/album" || pathname === "/album") {
          return sendHtml(res, 200, renderAlbumPage(siteConfig));
        }
        if (pathname === "/projects/file-relay" || pathname === "/file-relay") {
          return sendHtml(res, 200, renderFileRelayPage(siteConfig));
        }
        if (pathname === "/deploy" || pathname === "/projects/file-relay/deploy") {
          return sendHtml(res, 200, renderDeployPage(siteConfig));
        }
        if (pathname === "/remote") {
          return sendHtml(
            res,
            200,
            renderRemotePage(siteConfig),
            "default-src 'self'; connect-src 'self' ws: wss:; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; manifest-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
          );
        }
        if (pathname === "/admin") {
          return sendHtml(
            res,
            200,
            renderAdminPage(siteConfig, {
              authenticated: isAdminAuthenticated(db, req),
              signingReady: Boolean(keyPair?.privateKey),
              adminConfigured: Boolean(adminPassword),
            })
          );
        }
      }

      // ---- Public LiteBox Version Endpoint (for on-demand Update Checker) ----
      if (method === "GET" && pathname === "/api/litebox/version") {
        const platform = (url.searchParams.get("platform") || "macos").toLowerCase();
        const isWin = platform === "windows" || platform === "win";
        const versionInfo = isWin
          ? {
              ok: true,
              platform: "windows",
              version: process.env.LITEBOX_WIN_VERSION || "1.0.0",
              commit: process.env.LITEBOX_WIN_COMMIT || "",
              notes: process.env.LITEBOX_WIN_NOTES || "LiteBox Windows 正式版（截图贴图 OCR + 剪贴板历史 + 屏幕录制 + LiteRemote 远程控制与 Agent CLI 接管）",
              downloadUrl: `${(siteConfig.siteUrl || "https://kennethserver.xyz").replace(/\/+$/, "")}/projects/litebox`,
            }
          : {
              ok: true,
              platform: "macos",
              version: process.env.LITEBOX_MAC_VERSION || "1.0.0",
              commit: process.env.LITEBOX_MAC_COMMIT || "",
              notes: process.env.LITEBOX_MAC_NOTES || "LiteBox macOS 正式版（全功能效率工具箱，含 LiteRemote 与 LiteLaunch 应用启动台）",
              downloadUrl: `${(siteConfig.siteUrl || "https://kennethserver.xyz").replace(/\/+$/, "")}/projects/litebox`,
            };
        return sendJson(res, 200, versionInfo);
      }

      // ---- Public LiteBox Store & Activation APIs ----
      if (method === "POST" && pathname === "/api/litebox/plans/claim") {
        if (!selfClaimEnabled) {
          return sendJson(res, 403, { ok: false, error: "当前暂未开放免费自助签发，请联系站长获取兑换码" });
        }
        const ip = getClientIP(req);
        const rl = claimRateLimiter.check(`claim:${ip}`);
        if (!rl.allowed) {
          return sendJson(res, 429, {
            ok: false,
            error: `领取过于频繁，请 ${Math.ceil(rl.retryAfterSec / 60)} 分钟后再试`,
          });
        }
        const body = await readJsonBody(req);
        const plan = getPlanById(body.planId);
        if (!plan) {
          return sendJson(res, 400, { ok: false, error: "无效的套餐类型" });
        }
        const [created] = db.createRedeemCodes({
          features: plan.features,
          count: 1,
          channel: "官网签发中心",
          note: `${plan.name} (暂定 ¥${plan.price})`,
        });
        return sendJson(res, 200, {
          ok: true,
          code: created.code,
          plan: {
            id: plan.id,
            name: plan.name,
            price: plan.price,
            features: plan.features,
          },
          features: plan.features,
          featureNames: describeFeatures(plan.features),
        });
      }

      if (method === "POST" && pathname === "/api/litebox/redeem") {
        const ip = getClientIP(req);
        const rl = publicRateLimiter.check(`redeem:${ip}`);
        if (!rl.allowed) {
          return sendJson(res, 429, {
            ok: false,
            error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试`,
          });
        }
        if (!keyPair?.privateKey) {
          return sendJson(res, 503, { ok: false, error: "发码签名服务暂未就绪，请联系站长" });
        }
        const body = await readJsonBody(req);
        const result = db.redeemCode({
          rawCode: body.code,
          rawMid: body.mid,
          platform: body.platform,
          privateKey: keyPair.privateKey,
        });
        if (!result.ok) {
          return sendJson(res, result.httpStatus || 400, { ok: false, error: result.error });
        }
        return sendJson(res, 200, {
          ok: true,
          reused: result.reused,
          code: result.code,
          mid: result.mid,
          features: result.features,
          featureNames: describeFeatures(result.features),
          token: result.token,
          redeemedAt: result.redeemed_at,
        });
      }

      if (method === "POST" && pathname === "/api/litebox/recover") {
        const ip = getClientIP(req);
        const rl = publicRateLimiter.check(`recover:${ip}`);
        if (!rl.allowed) {
          return sendJson(res, 429, {
            ok: false,
            error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试`,
          });
        }
        const body = await readJsonBody(req);
        const result = db.recoverByCode({ rawCode: body.code, rawMid: body.mid });
        if (!result.ok) {
          return sendJson(res, result.httpStatus || 400, { ok: false, error: result.error });
        }
        const licenses = (result.licenses || []).map((item) => ({
          mid: item.mid,
          features: item.features,
          featureNames: describeFeatures(item.features),
          token: item.token,
          redeemedAt: item.redeemed_at,
        }));
        return sendJson(res, 200, {
          ok: true,
          code: result.code || "",
          mid: result.mid,
          features: result.features,
          featureNames: describeFeatures(result.features),
          token: result.token,
          redeemedAt: result.redeemed_at,
          licenses,
        });
      }

      // ---- Admin Auth & Management APIs ----
      if (method === "POST" && pathname === "/api/admin/login") {
        if (!adminPassword) {
          return sendJson(res, 503, { ok: false, error: "服务端未设置 ADMIN_PASSWORD，管理后台已禁用" });
        }
        const ip = getClientIP(req);
        const rl = loginRateLimiter.check(`login:${ip}`);
        if (!rl.allowed) {
          return sendJson(res, 429, {
            ok: false,
            error: `登录失败次数过多，请 ${Math.ceil(rl.retryAfterSec / 60)} 分钟后再试`,
          });
        }
        const body = await readJsonBody(req);
        if (!verifyPassword(String(body.password || ""), adminPassword)) {
          return sendJson(res, 401, { ok: false, error: "管理员密码错误" });
        }
        loginRateLimiter.reset(`login:${ip}`);
        const cookie = createAdminSessionCookie(db, req);
        return sendJson(res, 200, { ok: true }, { "Set-Cookie": cookie });
      }

      if (method === "POST" && pathname === "/api/admin/logout") {
        const cookie = clearAdminSessionCookie(db, req);
        return sendJson(res, 200, { ok: true }, { "Set-Cookie": cookie });
      }

      if (pathname.startsWith("/api/admin/")) {
        if (!isAdminAuthenticated(db, req)) {
          return sendJson(res, 401, { ok: false, error: "请先登录管理员后台" });
        }
        if (method !== "GET" && req.headers["x-requested-with"] !== "fetch") {
          return sendJson(res, 403, { ok: false, error: "缺少安全请求头" });
        }

        if (method === "GET" && pathname === "/api/admin/overview") {
          const status = url.searchParams.get("status") || "";
          const query = url.searchParams.get("q") || "";
          return sendJson(res, 200, {
            ok: true,
            signingReady: Boolean(keyPair?.privateKey),
            stats: db.getStats(),
            codes: db.listRedeemCodes({ status, query, limit: 200 }),
            directLicenses: db.listDirectLicenses(50),
          });
        }

        if (method === "POST" && pathname === "/api/admin/codes/generate") {
          const body = await readJsonBody(req);
          const created = db.createRedeemCodes({
            features: body.features,
            count: body.count,
            channel: body.channel,
            note: body.note,
          });
          return sendJson(res, 200, { ok: true, created });
        }

        if (method === "POST" && pathname === "/api/admin/codes/revoke") {
          const body = await readJsonBody(req);
          const result = db.revokeCode(body.code);
          if (!result.ok) {
            return sendJson(res, result.httpStatus || 400, { ok: false, error: result.error });
          }
          return sendJson(res, 200, { ok: true, code: result.code });
        }

        if (method === "POST" && pathname === "/api/admin/licenses/issue") {
          if (!keyPair?.privateKey) {
            return sendJson(res, 503, { ok: false, error: "服务端未挂载签名私钥" });
          }
          const body = await readJsonBody(req);
          const { token, payload } = signLiteBoxLicense({
            mid: body.mid,
            features: body.features,
            orderRef: body.orderRef || `DIRECT${Date.now()}`,
            privateKey: keyPair.privateKey,
          });
          const record = db.recordDirectLicense({
            mid: payload.mid,
            features: payload.f,
            orderRef: payload.ord,
            note: body.note,
            token,
          });
          return sendJson(res, 200, {
            ok: true,
            record,
            featureNames: describeFeatures(payload.f),
          });
        }
      }

      return sendHtml(res, 404, renderNotFoundPage(siteConfig));
    } catch (err) {
      const msg = err?.message || "服务内部错误";
      if ((req.url || "").startsWith("/api/")) {
        return sendJson(res, 400, { ok: false, error: msg });
      }
      return sendHtml(res, 500, renderNotFoundPage(siteConfig, "500 · 服务异常", msg));
    }
  });

  const relay = attachRemoteRelay(server);
  return { server, db, keyPair, relay };
}

// Direct CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8095);
  const host = process.env.HOST || "0.0.0.0";
  const { server, keyPair } = createPortalApp();
  server.listen(port, host, () => {
    console.log(`[kenneth-portal] listening on http://${host}:${port}`);
    console.log(`[kenneth-portal] signing key: ${keyPair ? "loaded (P-256)" : "NOT configured"}`);
  });
}
