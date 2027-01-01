import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  generateRedeemCode,
  normalizeFeatures,
  normalizeMachineID,
  normalizeRedeemCode,
  signLiteBoxLicense,
} from "./license.mjs";

export class PortalDB {
  constructor(dbPath) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.initSchema();
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS redeem_codes (
        code TEXT PRIMARY KEY,
        features_json TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'unused',
        redeemed_mid TEXT NOT NULL DEFAULT '',
        redeemed_platform TEXT NOT NULL DEFAULT '',
        license_token TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        redeemed_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_redeem_status_created
        ON redeem_codes (status, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_redeem_mid
        ON redeem_codes (redeemed_mid);

      CREATE TABLE IF NOT EXISTS direct_licenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mid TEXT NOT NULL,
        features_json TEXT NOT NULL,
        order_ref TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        license_token TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_sessions (
        token_hash TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
    `);
  }

  close() {
    this.db.close();
  }

  // ---- Admin Sessions ----

  saveSession(tokenHash, expiresAt) {
    const now = Math.floor(Date.now() / 1000);
    this.db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(now);
    this.db
      .prepare("INSERT OR REPLACE INTO admin_sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)")
      .run(tokenHash, now, expiresAt);
  }

  hasValidSession(tokenHash) {
    const now = Math.floor(Date.now() / 1000);
    const row = this.db
      .prepare("SELECT token_hash FROM admin_sessions WHERE token_hash = ? AND expires_at > ?")
      .get(tokenHash, now);
    return Boolean(row);
  }

  deleteSession(tokenHash) {
    this.db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").run(tokenHash);
  }

  // ---- Redeem Codes ----

  createRedeemCodes({ features, count = 1, channel = "", note = "" }) {
    const normalizedFeatures = normalizeFeatures(features);
    const safeCount = Math.min(Math.max(1, Number(count) || 1), 100);
    const safeChannel = String(channel || "").trim().slice(0, 40);
    const safeNote = String(note || "").trim().slice(0, 120);
    const featuresJson = JSON.stringify(normalizedFeatures);
    const now = Math.floor(Date.now() / 1000);

    const insertStmt = this.db.prepare(`
      INSERT INTO redeem_codes (code, features_json, channel, note, status, created_at)
      VALUES (?, ?, ?, ?, 'unused', ?)
    `);

    const created = [];
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (let i = 0; i < safeCount; i++) {
        let code = "";
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate = generateRedeemCode();
          const exists = this.db.prepare("SELECT 1 FROM redeem_codes WHERE code = ?").get(candidate);
          if (!exists) {
            code = candidate;
            break;
          }
        }
        if (!code) throw new Error("生成唯一兑换码失败，请重试");
        insertStmt.run(code, featuresJson, safeChannel, safeNote, now);
        created.push({
          code,
          features: normalizedFeatures,
          channel: safeChannel,
          note: safeNote,
          status: "unused",
          created_at: now,
        });
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return created;
  }

  redeemCode({ rawCode, rawMid, platform = "unknown", privateKey }) {
    const code = normalizeRedeemCode(rawCode);
    const mid = normalizeMachineID(rawMid);
    const safePlatform = ["macos", "windows"].includes(String(platform || "").toLowerCase())
      ? String(platform).toLowerCase()
      : "unknown";

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db.prepare("SELECT * FROM redeem_codes WHERE code = ?").get(code);
      if (!row) {
        this.db.exec("ROLLBACK");
        return { ok: false, httpStatus: 404, error: "未找到该兑换码，请检查输入是否有误" };
      }
      if (row.status === "revoked") {
        this.db.exec("ROLLBACK");
        return { ok: false, httpStatus: 403, error: "该兑换码已被作废，如有疑问请联系作者" };
      }

      const features = JSON.parse(row.features_json);

      if (row.status === "redeemed") {
        if (row.redeemed_mid === mid) {
          this.db.exec("COMMIT");
          return {
            ok: true,
            reused: true,
            code: row.code,
            mid,
            features,
            token: row.license_token,
            redeemed_at: row.redeemed_at,
          };
        }
        this.db.exec("ROLLBACK");
        return {
          ok: false,
          httpStatus: 409,
          error: `该兑换码已绑定至设备 ${row.redeemed_mid}，每枚兑换码仅限绑定一台设备`,
        };
      }

      const orderRef = code.replace(/[^A-Z0-9]/g, "");
      const { token } = signLiteBoxLicense({ mid, features, orderRef, privateKey });
      const now = Math.floor(Date.now() / 1000);

      this.db
        .prepare(`
          UPDATE redeem_codes
          SET status = 'redeemed',
              redeemed_mid = ?,
              redeemed_platform = ?,
              license_token = ?,
              redeemed_at = ?
          WHERE code = ? AND status = 'unused'
        `)
        .run(mid, safePlatform, token, now, code);

      this.db.exec("COMMIT");
      return {
        ok: true,
        reused: false,
        code,
        mid,
        features,
        token,
        redeemed_at: now,
      };
    } catch (err) {
      try { this.db.exec("ROLLBACK"); } catch { /* ignore */ }
      throw err;
    }
  }

  recoverByCode({ rawCode = "", rawMid = "" }) {
    const hasCode = Boolean(rawCode && String(rawCode).trim());
    const hasMid = Boolean(rawMid && String(rawMid).trim());

    if (!hasCode && !hasMid) {
      return { ok: false, httpStatus: 400, error: "请填写本机设备码，或填写已使用的兑换码" };
    }

    if (hasCode) {
      const code = normalizeRedeemCode(rawCode);
      const row = this.db.prepare("SELECT * FROM redeem_codes WHERE code = ?").get(code);
      if (!row) {
        return { ok: false, httpStatus: 404, error: "未找到该兑换码，请检查是否填写正确" };
      }
      if (row.status === "revoked") {
        return { ok: false, httpStatus: 403, error: "该兑换码已被作废" };
      }
      if (row.status !== "redeemed" || !row.license_token) {
        return { ok: false, httpStatus: 400, error: "该兑换码尚未绑定设备，请切换到「凭兑换码绑定并生成」标签页进行首次绑定" };
      }
      if (hasMid) {
        const mid = normalizeMachineID(rawMid);
        if (row.redeemed_mid !== mid) {
          return {
            ok: false,
            httpStatus: 409,
            error: `该兑换码已绑定至设备 ${row.redeemed_mid}，与当前填写的设备码 ${mid} 不一致`,
          };
        }
      }
      const item = {
        mid: row.redeemed_mid,
        features: JSON.parse(row.features_json),
        token: row.license_token,
        redeemed_at: row.redeemed_at,
        source: "redeem",
      };
      return {
        ok: true,
        code: row.code,
        mid: item.mid,
        features: item.features,
        token: item.token,
        redeemed_at: item.redeemed_at,
        licenses: [item],
      };
    }

    // Recover all licenses bound to this device code (safe because LBX1 tokens are cryptographically locked to this mid)
    const mid = normalizeMachineID(rawMid);
    const redeemedRows = this.db
      .prepare("SELECT * FROM redeem_codes WHERE status = 'redeemed' AND redeemed_mid = ? AND license_token != '' ORDER BY redeemed_at DESC")
      .all(mid);
    const directRows = this.db
      .prepare("SELECT * FROM direct_licenses WHERE mid = ? AND license_token != '' ORDER BY created_at DESC")
      .all(mid);

    const seenTokens = new Set();
    const licenses = [];
    for (const r of redeemedRows) {
      if (seenTokens.has(r.license_token)) continue;
      seenTokens.add(r.license_token);
      licenses.push({
        mid: r.redeemed_mid,
        features: JSON.parse(r.features_json),
        token: r.license_token,
        redeemed_at: r.redeemed_at,
        source: "redeem",
      });
    }
    for (const r of directRows) {
      if (seenTokens.has(r.license_token)) continue;
      seenTokens.add(r.license_token);
      licenses.push({
        mid: r.mid,
        features: JSON.parse(r.features_json),
        token: r.license_token,
        redeemed_at: r.created_at,
        source: "direct",
      });
    }

    if (!licenses.length) {
      return {
        ok: false,
        httpStatus: 404,
        error: `未查到设备码 ${mid} 的已绑定激活记录（请先使用兑换码绑定一次，或核对设备码）`,
      };
    }

    const first = licenses[0];
    return {
      ok: true,
      mid,
      features: first.features,
      token: first.token,
      redeemed_at: first.redeemed_at,
      licenses,
    };
  }

  revokeCode(rawCode) {
    const code = normalizeRedeemCode(rawCode);
    const row = this.db.prepare("SELECT status FROM redeem_codes WHERE code = ?").get(code);
    if (!row) return { ok: false, httpStatus: 404, error: "兑换码不存在" };
    if (row.status === "redeemed") {
      return { ok: false, httpStatus: 409, error: "已核销签发的离线激活码无法远程吊销" };
    }
    this.db.prepare("UPDATE redeem_codes SET status = 'revoked' WHERE code = ?").run(code);
    return { ok: true, code };
  }

  recordDirectLicense({ mid, features, orderRef, note, token }) {
    const now = Math.floor(Date.now() / 1000);
    const normalizedMid = normalizeMachineID(mid);
    const normalizedFeatures = normalizeFeatures(features);
    const info = this.db
      .prepare(`
        INSERT INTO direct_licenses (mid, features_json, order_ref, note, license_token, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        normalizedMid,
        JSON.stringify(normalizedFeatures),
        String(orderRef || "").trim().slice(0, 40),
        String(note || "").trim().slice(0, 120),
        token,
        now
      );
    return {
      id: Number(info.lastInsertRowid),
      mid: normalizedMid,
      features: normalizedFeatures,
      order_ref: String(orderRef || "").trim().slice(0, 40),
      note: String(note || "").trim().slice(0, 120),
      token,
      created_at: now,
    };
  }

  getStats() {
    const counts = this.db
      .prepare(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'unused' THEN 1 ELSE 0 END) AS unused,
          SUM(CASE WHEN status = 'redeemed' THEN 1 ELSE 0 END) AS redeemed,
          SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) AS revoked
        FROM redeem_codes
      `)
      .get();
    const direct = this.db.prepare("SELECT COUNT(*) AS count FROM direct_licenses").get();
    return {
      total: Number(counts.total || 0),
      unused: Number(counts.unused || 0),
      redeemed: Number(counts.redeemed || 0),
      revoked: Number(counts.revoked || 0),
      direct: Number(direct.count || 0),
    };
  }

  listRedeemCodes({ status = "", query = "", limit = 200 } = {}) {
    const clauses = [];
    const params = [];
    if (status && ["unused", "redeemed", "revoked"].includes(status)) {
      clauses.push("status = ?");
      params.push(status);
    }
    if (query && String(query).trim()) {
      const q = `%${String(query).trim().toUpperCase()}%`;
      clauses.push("(UPPER(code) LIKE ? OR UPPER(redeemed_mid) LIKE ? OR UPPER(channel) LIKE ? OR UPPER(note) LIKE ?)");
      params.push(q, q, q, q);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const safeLimit = Math.min(Math.max(1, Number(limit) || 200), 500);
    params.push(safeLimit);

    const rows = this.db
      .prepare(`SELECT * FROM redeem_codes ${where} ORDER BY created_at DESC LIMIT ?`)
      .all(...params);
    return rows.map((r) => ({
      code: r.code,
      features: JSON.parse(r.features_json),
      channel: r.channel,
      note: r.note,
      status: r.status,
      redeemed_mid: r.redeemed_mid,
      redeemed_platform: r.redeemed_platform,
      license_token: r.license_token,
      created_at: r.created_at,
      redeemed_at: r.redeemed_at,
    }));
  }

  listDirectLicenses(limit = 50) {
    const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 200);
    const rows = this.db
      .prepare("SELECT * FROM direct_licenses ORDER BY created_at DESC LIMIT ?")
      .all(safeLimit);
    return rows.map((r) => ({
      id: r.id,
      mid: r.mid,
      features: JSON.parse(r.features_json),
      order_ref: r.order_ref,
      note: r.note,
      license_token: r.license_token,
      created_at: r.created_at,
    }));
  }
}
