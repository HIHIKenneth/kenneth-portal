import crypto from "node:crypto";
import fs from "node:fs";

export const VALID_FEATURES = new Set(["scroll", "paste", "bar", "rec", "menu", "md", "remote", "launch", "all"]);

export const FEATURE_META = {
  all: { name: "全功能打包", desc: "解锁 LiteScroll + LitePaste + LiteBar + LiteRec + LiteMenu + LiteMD + LiteRemote + LiteLaunch 全部付费模块" },
  scroll: { name: "平滑滚轮 (LiteScroll)", desc: "独立鼠标滚轮反转与 120Hz 平滑滚动" },
  paste: { name: "剪贴板历史 (LitePaste)", desc: "历史检索、分组收藏与跨端同步" },
  bar: { name: "菜单栏管理 (LiteBar)", desc: "菜单栏图标折叠隐藏与刘海屏悬浮展开" },
  rec: { name: "屏幕录制 (LiteRec)", desc: "区域/窗口/应用/全屏高清录屏与音频内录" },
  menu: { name: "右键增强 (LiteMenu)", desc: "访达右键新建文件、复制剪切粘贴、返回上一层与发送到常用目录" },
  md: { name: "Markdown 阅读器 (LiteMD)", desc: "双击秒开带格式 Markdown 阅读与编辑、行号、目录大纲与一键默认程序" },
  remote: { name: "远程控制 (LiteRemote)", desc: "低延迟跨端远程桌面控制、硬件 H.264 串流、多屏切换、隐私防窥屏、悬浮球与 Agent CLI 接管" },
  launch: { name: "应用启动台 (LiteLaunch)", desc: "经典 macOS 全屏/窗口化启动台、拖拽合并文件夹、拼音首字母秒搜与一键导入旧 Launchpad 布局" },
};

const REDEEM_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function b64urlEncode(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function b64urlDecode(str) {
  const norm = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 === 0 ? "" : "=".repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, "base64");
}

export function normalizeMachineID(raw) {
  const clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 12) {
    throw new Error("设备码格式应为 12 位字母或数字（例如 LBX4-9K2P-7M8Q）");
  }
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
}

export function normalizeRedeemCode(raw) {
  const clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length < 8 || clean.length > 32) {
    throw new Error("兑换码格式不正确，请检查是否完整复制");
  }
  if (clean.startsWith("LBX") && clean.length === 15) {
    return `LBX-${clean.slice(3, 7)}-${clean.slice(7, 11)}-${clean.slice(11, 15)}`;
  }
  return String(raw || "").trim().toUpperCase();
}

export function generateRedeemCode() {
  const bytes = crypto.randomBytes(12);
  let chars = "";
  for (let i = 0; i < 12; i++) {
    chars += REDEEM_ALPHABET[bytes[i] % REDEEM_ALPHABET.length];
  }
  return `LBX-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function normalizeFeatures(featuresInput) {
  const rawList = Array.isArray(featuresInput)
    ? featuresInput
    : String(featuresInput || "").split(",");
  const list = rawList
    .map((s) => String(s).trim().toLowerCase())
    .filter(Boolean);
  if (!list.length) {
    throw new Error("请至少选择一个授权模块");
  }
  for (const f of list) {
    if (!VALID_FEATURES.has(f)) {
      throw new Error(`未知的授权模块：${f}`);
    }
  }
  return list.includes("all") ? ["all"] : Array.from(new Set(list)).sort();
}

export function loadSigningKey(privateKeyPath) {
  if (!privateKeyPath || !fs.existsSync(privateKeyPath)) {
    return null;
  }
  const pem = fs.readFileSync(privateKeyPath, "utf8");
  const privateKey = crypto.createPrivateKey(pem);
  const publicKey = crypto.createPublicKey(privateKey);
  return { privateKey, publicKey };
}

export function signLiteBoxLicense({ mid, features, orderRef, privateKey }) {
  if (!privateKey) {
    throw new Error("服务器尚未配置签名私钥，无法签发激活码");
  }
  const normalizedMid = normalizeMachineID(mid);
  const normalizedFeatures = normalizeFeatures(features);
  const ord = String(orderRef || `LB${Date.now()}`)
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 40) || `LB${Date.now()}`;

  const payload = {
    v: 1,
    mid: normalizedMid,
    f: normalizedFeatures,
    t: "lifetime",
    iat: Math.floor(Date.now() / 1000),
    ord,
  };

  const payloadBytes = Buffer.from(JSON.stringify(payload), "utf8");
  const sig64 = crypto.sign("sha256", payloadBytes, {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  if (sig64.length !== 64) {
    throw new Error(`ECDSA signature length mismatch: ${sig64.length}`);
  }

  const token = `LBX1.${b64urlEncode(payloadBytes)}.${b64urlEncode(sig64)}`;
  return { token, payload };
}

export function verifyLiteBoxLicense(token, publicKey) {
  const trimmed = String(token || "").trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== "LBX1") {
    return { valid: false, error: "Invalid format" };
  }
  try {
    const payloadBytes = b64urlDecode(parts[1]);
    const sig64 = b64urlDecode(parts[2]);
    if (sig64.length !== 64) {
      return { valid: false, error: "Invalid signature length" };
    }
    const ok = crypto.verify(
      "sha256",
      payloadBytes,
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      sig64
    );
    if (!ok) {
      return { valid: false, error: "Signature mismatch" };
    }
    const payload = JSON.parse(payloadBytes.toString("utf8"));
    return { valid: true, payload };
  } catch (err) {
    return { valid: false, error: err.message };
  }
}

export function describeFeatures(features) {
  const list = Array.isArray(features) ? features : [];
  if (list.includes("all")) {
    return ["全部付费模块（平滑滚轮 / 剪贴板历史 / 菜单栏管理 / 屏幕录制 / 右键增强 / MD 阅读器 / 远程控制）"];
  }
  return list.map((f) => FEATURE_META[f]?.name || f);
}
