import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPortalApp } from "../server.mjs";
import { verifyLiteBoxLicense } from "../lib/license.mjs";

test("Portal end-to-end: SSR pages, admin code generation, self-service redeem/recover, and P-256 signature verification", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kenneth-portal-test-"));
  const privPath = path.join(tmpDir, "test_p256_private.pem");
  const dbPath = path.join(tmpDir, "portal.db");

  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  fs.writeFileSync(privPath, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  const downloadsDir = path.join(tmpDir, "downloads");
  fs.mkdirSync(downloadsDir, { recursive: true });
  fs.writeFileSync(path.join(downloadsDir, "LiteBox-1.0.0-arm64.dmg"), "dummy-dmg");

  const { server, db } = createPortalApp({
    dbPath,
    downloadsDir,
    privateKeyPath: privPath,
    adminPassword: "super-secret-test-pass",
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.signingReady, true);
    assert.equal(health.adminConfigured, true);

    // 2. SSR pages
    for (const route of [
      "/",
      "/projects/litebox",
      "/projects/litebox/store",
      "/projects/litebox/activate?mid=LBX4-9K2P-7M8Q&platform=macos&feature=rec",
      "/projects/litebox/recover?mid=LBX4-9K2P-7M8Q&platform=macos",
      "/projects/album",
      "/projects/file-relay",
      "/store",
      "/activate?mid=LBX4-9K2P-7M8Q&platform=macos&feature=rec",
      "/recover?mid=LBX4-9K2P-7M8Q&platform=macos",
      "/admin",
      "/public/style.css",
      "/public/site.js",
      "/public/store.js",
      "/public/activate.js",
      "/public/admin.js",
      "/downloads/LiteBox-1.0.0-arm64.dmg",
    ]) {
      const r = await fetch(`${baseUrl}${route}`);
      assert.equal(r.status, 200, `Expected 200 for ${route}`);
      const text = await r.text();
      if (route.startsWith("/activate")) {
        assert.match(text, /LBX4-9K2P-7M8Q/);
      }
    }

    // 3. Admin auth: reject bad password
    const badLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
      body: JSON.stringify({ password: "wrong" }),
    });
    assert.equal(badLogin.status, 401);

    // 4. Admin login success
    const goodLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
      body: JSON.stringify({ password: "super-secret-test-pass" }),
    });
    assert.equal(goodLogin.status, 200);
    const setCookie = goodLogin.headers.get("set-cookie");
    assert.ok(setCookie && setCookie.includes("kp_admin_session="));
    const cookieHeader = setCookie.split(";")[0];

    // 5. Generate 2 redeem codes
    const genRes = await fetch(`${baseUrl}/api/admin/codes/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "fetch",
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        features: ["scroll", "paste"],
        count: 2,
        channel: "爱发电",
        note: "测试批次",
      }),
    });
    assert.equal(genRes.status, 200);
    const genData = await genRes.json();
    assert.equal(genData.created.length, 2);
    const [code1, code2] = genData.created.map((x) => x.code);

    // 6. User redeems code1 on device A
    const redeemRes = await fetch(`${baseUrl}/api/litebox/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code1, mid: "lbx49k2p7m8q", platform: "macos" }),
    });
    assert.equal(redeemRes.status, 200);
    const redeemData = await redeemRes.json();
    assert.equal(redeemData.ok, true);
    assert.equal(redeemData.reused, false);
    assert.equal(redeemData.mid, "LBX4-9K2P-7M8Q");
    assert.deepEqual(redeemData.features, ["paste", "scroll"]);

    // Verify ECDSA P-256 IEEE P1363 signature
    const verified = verifyLiteBoxLicense(redeemData.token, publicKey);
    assert.equal(verified.valid, true);
    assert.equal(verified.payload.mid, "LBX4-9K2P-7M8Q");
    assert.deepEqual(verified.payload.f, ["paste", "scroll"]);
    assert.equal(verified.payload.t, "lifetime");

    // 7. Same device re-redeems code1 -> idempotent reuse
    const reuseRes = await fetch(`${baseUrl}/api/litebox/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code1, mid: "LBX4-9K2P-7M8Q", platform: "macos" }),
    });
    assert.equal(reuseRes.status, 200);
    const reuseData = await reuseRes.json();
    assert.equal(reuseData.reused, true);
    assert.equal(reuseData.token, redeemData.token);

    // 8. Different device tries code1 -> 409 Conflict
    const hijackRes = await fetch(`${baseUrl}/api/litebox/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code1, mid: "ZZZZ-1111-2222", platform: "windows" }),
    });
    assert.equal(hijackRes.status, 409);

    // 9. Recover by code1 AND recover by device code alone (without redeem code)
    const recoverRes = await fetch(`${baseUrl}/api/litebox/recover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code1 }),
    });
    assert.equal(recoverRes.status, 200);
    const recoverData = await recoverRes.json();
    assert.equal(recoverData.token, redeemData.token);

    const recoverByMidRes = await fetch(`${baseUrl}/api/litebox/recover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mid: "LBX4-9K2P-7M8Q" }),
    });
    assert.equal(recoverByMidRes.status, 200);
    const recoverByMidData = await recoverByMidRes.json();
    assert.equal(recoverByMidData.token, redeemData.token);
    assert.equal(recoverByMidData.licenses.length, 1);

    // 10. Revoke unused code2 and confirm it cannot be redeemed
    const revokeRes = await fetch(`${baseUrl}/api/admin/codes/revoke`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "fetch",
        Cookie: cookieHeader,
      },
      body: JSON.stringify({ code: code2 }),
    });
    assert.equal(revokeRes.status, 200);

    const revokedRedeem = await fetch(`${baseUrl}/api/litebox/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code2, mid: "LBX4-9K2P-7M8Q" }),
    });
    assert.equal(revokedRedeem.status, 403);

    // 11. Admin direct license issue
    const directRes = await fetch(`${baseUrl}/api/admin/licenses/issue`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "fetch",
        Cookie: cookieHeader,
      },
      body: JSON.stringify({ mid: "ABCD-1234-EF56", features: ["all"], note: "直发测试" }),
    });
    assert.equal(directRes.status, 200);
    const directData = await directRes.json();
    const verifiedDirect = verifyLiteBoxLicense(directData.record.token, publicKey);
    assert.equal(verifiedDirect.valid, true);
    assert.deepEqual(verifiedDirect.payload.f, ["all"]);

    // 12. Self-service store claim by plan + redeem into P-256 offline license
    const claimRes = await fetch(`${baseUrl}/api/litebox/plans/claim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: "rec" }),
    });
    assert.equal(claimRes.status, 200);
    const claimData = await claimRes.json();
    assert.equal(claimData.ok, true);
    assert.match(claimData.code, /^LBX-/);
    assert.deepEqual(claimData.features, ["rec"]);

    const claimRedeemRes = await fetch(`${baseUrl}/api/litebox/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: claimData.code, mid: "REC1-2222-3333", platform: "windows" }),
    });
    assert.equal(claimRedeemRes.status, 200);
    const claimRedeemData = await claimRedeemRes.json();
    const verifiedRec = verifyLiteBoxLicense(claimRedeemData.token, publicKey);
    assert.equal(verifiedRec.valid, true);
    assert.deepEqual(verifiedRec.payload.f, ["rec"]);
    assert.equal(verifiedRec.payload.mid, "REC1-2222-3333");

    // 13. WebSocket /ws/remote 9-digit relay pairing + binary frame forwarding
    const wsUrlBase = `ws://127.0.0.1:${addr.port}/ws/remote`;
    const hostWs = new WebSocket(`${wsUrlBase}?code=842917305&role=host`);
    await new Promise((resolve, reject) => {
      hostWs.addEventListener("message", (ev) => {
        if (typeof ev.data === "string" && ev.data.includes("relay_registered")) resolve();
      }, { once: true });
      hostWs.addEventListener("error", reject, { once: true });
    });

    const clientWs = new WebSocket(`${wsUrlBase}?code=842917305&role=client`);
    const hostPaired = new Promise((resolve) => {
      hostWs.addEventListener("message", (ev) => {
        if (typeof ev.data === "string" && ev.data.includes("relay_paired")) resolve();
      });
    });
    const clientPaired = new Promise((resolve) => {
      clientWs.addEventListener("message", (ev) => {
        if (typeof ev.data === "string" && ev.data.includes("relay_paired")) resolve();
      });
    });
    await Promise.all([hostPaired, clientPaired]);

    const receivedByClient = new Promise((resolve) => {
      clientWs.addEventListener("message", async (ev) => {
        if (typeof ev.data !== "string") {
          const ab = ev.data instanceof Blob ? await ev.data.arrayBuffer() : ev.data;
          resolve(Buffer.from(ab));
        }
      });
    });
    hostWs.send(new Uint8Array([0x00, 0x00, 0x00, 0x03, 0x11, 0xaa, 0xbb]));
    const forwarded = await receivedByClient;
    assert.deepEqual(forwarded, Buffer.from([0x00, 0x00, 0x00, 0x03, 0x11, 0xaa, 0xbb]));
    clientWs.close();
    hostWs.close();

    // 14. Standalone /remote PWA web client page + static assets + CSP
    const remoteRes = await fetch(`${baseUrl}/remote`);
    assert.equal(remoteRes.status, 200);
    const remoteCsp = remoteRes.headers.get("content-security-policy") || "";
    assert.match(remoteCsp, /connect-src 'self' ws: wss:/);
    const remoteHtml = await remoteRes.text();
    assert.match(remoteHtml, /\/public\/remote\.js/);
    assert.match(remoteHtml, /\/public\/remote-manifest\.json/);

    const manifestRes = await fetch(`${baseUrl}/public/remote-manifest.json`);
    assert.equal(manifestRes.status, 200);
    const manifestJson = await manifestRes.json();
    assert.equal(manifestJson.start_url, "/remote");
    assert.equal(manifestJson.display, "standalone");

    const jsRes = await fetch(`${baseUrl}/public/remote.js`);
    assert.equal(jsRes.status, 200);
    assert.match(await jsRes.text(), /VideoDecoder/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
