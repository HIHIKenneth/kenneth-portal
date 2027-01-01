import crypto from "node:crypto";

export const ADMIN_COOKIE_NAME = "kp_admin_session";
const SESSION_TTL_SEC = 7 * 86_400;

export function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

export function verifyPassword(input, expected) {
  if (!expected || typeof input !== "string") return false;
  const a = crypto.createHash("sha256").update(input, "utf8").digest();
  const b = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function getClientIP(req) {
  const cf = req.headers["cf-connecting-ip"];
  if (typeof cf === "string" && cf.trim()) return cf.trim();
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  return req.socket?.remoteAddress || "unknown";
}

export function isHttpsRequest(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  if (proto === "https") return true;
  const cfVisitor = String(req.headers["cf-visitor"] || "");
  if (cfVisitor.includes('"https"')) return true;
  return false;
}

export function createAdminSessionCookie(db, req) {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  db.saveSession(hashToken(rawToken), expiresAt);
  const secure = isHttpsRequest(req) ? "; Secure" : "";
  return `${ADMIN_COOKIE_NAME}=${rawToken}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

export function clearAdminSessionCookie(db, req) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[ADMIN_COOKIE_NAME];
  if (rawToken) {
    db.deleteSession(hashToken(rawToken));
  }
  const secure = isHttpsRequest(req) ? "; Secure" : "";
  return `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

export function isAdminAuthenticated(db, req) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[ADMIN_COOKIE_NAME];
  if (!rawToken) return false;
  return db.hasValidSession(hashToken(rawToken));
}

export class SlidingRateLimiter {
  constructor({ windowMs, maxAttempts }) {
    this.windowMs = windowMs;
    this.maxAttempts = maxAttempts;
    this.buckets = new Map();
  }

  check(key) {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    let list = this.buckets.get(key) || [];
    list = list.filter((t) => t > cutoff);
    if (list.length >= this.maxAttempts) {
      this.buckets.set(key, list);
      const retryAfterSec = Math.ceil((list[0] + this.windowMs - now) / 1000);
      return { allowed: false, retryAfterSec: Math.max(1, retryAfterSec) };
    }
    list.push(now);
    this.buckets.set(key, list);
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets.entries()) {
        if (!v.length || v[v.length - 1] <= cutoff) this.buckets.delete(k);
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  reset(key) {
    this.buckets.delete(key);
  }
}
