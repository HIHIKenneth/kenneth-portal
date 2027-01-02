(() => {
  "use strict";

  const PACKET = {
    AUTH_CHALLENGE: 0x01,
    AUTH_RESPONSE: 0x02,
    AUTH_RESULT: 0x03,
    VIDEO_CONFIG: 0x10,
    VIDEO_H264_FRAME: 0x11,
    VIDEO_JPEG_FRAME: 0x12,
    SNAPSHOT_FRAME: 0x13,
    INPUT_EVENT: 0x20,
    CONTROL_CMD: 0x21,
    CLIPBOARD_TEXT: 0x22,
    FILE_REQUEST: 0x26,
    FILE_RESPONSE: 0x27,
    PING: 0x30,
    PONG: 0x31,
  };

  const STORAGE_KEY = "literemote_web_devices_v1";
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder();

  // DOM elements
  const $ = (id) => document.getElementById(id);
  const connectView = $("connectView");
  const sessionView = $("sessionView");
  const routeBadgeText = $("routeBadgeText");
  const connectForm = $("connectForm");
  const codeInput = $("codeInput");
  const passInput = $("passInput");
  const labelInput = $("labelInput");
  const saveDeviceCheck = $("saveDeviceCheck");
  const connectBtn = $("connectBtn");
  const connectError = $("connectError");
  const savedSection = $("savedSection");
  const savedList = $("savedList");

  const canvas = $("remoteCanvas");
  const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
  const virtualCursor = $("virtualCursor");
  const statusBanner = $("statusBanner");
  const floatingOrb = $("floatingOrb");
  const orbText = $("orbText");
  const hudCard = $("hudCard");
  const hudTelemetry = $("hudTelemetry");
  const qualitySeg = $("qualitySeg");
  const displaySelect = $("displaySelect");
  const touchModeSeg = $("touchModeSeg");
  const swapCmdCtrlBtn = $("swapCmdCtrlBtn");
  const shortcutBarBtn = $("shortcutBarBtn");
  const cleanModeBtn = $("cleanModeBtn");
  const privacyBtn = $("privacyBtn");
  const textInputBtn = $("textInputBtn");
  const sendFileBtn = $("sendFileBtn");
  const fileUploadInput = $("fileUploadInput");
  const sendClipBtn = $("sendClipBtn");
  const keyframeBtn = $("keyframeBtn");
  const lockBtn = $("lockBtn");
  const disconnectBtn = $("disconnectBtn");
  const shortcutDock = $("shortcutDock");
  const dragLockDockBtn = $("dragLockDockBtn");
  const textModal = $("textModal");
  const textModalInput = $("textModalInput");
  const textModalCancel = $("textModalCancel");
  const textModalSend = $("textModalSend");
  const toastEl = $("toast");

  // Session state
  let ws = null;
  let rxBuf = new Uint8Array(0);
  let activePassword = "";
  let activeCode9 = "";
  let isConnected = false;
  let remoteOS = "unknown";
  let remoteHostName = "";
  let activeCodec = "h264";
  let currentQuality = "hd";
  let privacyEnabled = false;
  let swapCmdCtrl = false;
  let touchMode = "trackpad"; // "trackpad" | "direct"
  let shortcutBarVisible = true;
  let cleanMode = false;
  let videoWidth = 1920;
  let videoHeight = 1080;

  // Video decoding state
  let videoDecoder = null;
  let waitingForKeyFrame = true;
  let decoderConfigured = false;
  let jpegBusy = false;
  let pendingJpeg = null;

  // Telemetry
  const fileWaiters = new Map();
  let fileTransferBusy = false;
  let framesInSec = 0;
  let bytesInSec = 0;
  let lastFps = 0;
  let lastMbps = 0;
  let lastRttMs = -1;
  let pingTimer = null;
  let statsTimer = null;
  let toastTimer = null;

  // Pointer & touch state
  let cursorNX = 0.5;
  let cursorNY = 0.5;
  let mouseDownButton = -1;
  let dragLockActive = false;
  let ignoreNextPointerUp = false;
  let lastRightPointerDownAt = 0;
  let pendingMoveEvent = null;
  let moveRafId = 0;

  function updateDragLockUI() {
    if (!dragLockDockBtn) return;
    dragLockDockBtn.classList.toggle("active", dragLockActive);
    dragLockDockBtn.textContent = dragLockActive ? "✊ 拖拽中" : "✊ 拖拽";
    canvas.style.cursor = dragLockActive ? "grabbing" : "default";
  }

  function startDragLockAt(x, y, clearAlt = false) {
    if (!isConnected || dragLockActive) return;
    if (clearAlt) {
      // Release Option/Alt on remote first so drag is pure left-drag (never Option+drag copy or Alt menu)
      sendInput({ kind: "keyUp", macKeyCode: 58, winVK: 0x12, modifiers: 0 });
      sendInput({ kind: "keyUp", macKeyCode: 61, winVK: 0x12, modifiers: 0 });
    }
    dragLockActive = true;
    cursorNX = x;
    cursorNY = y;
    sendInput({ kind: "down", x, y, button: 0, modifiers: 0 });
    updateDragLockUI();
    showToast("拖拽已锁定：移动光标拖动，再点左键或按 Esc 松手", 2600);
  }

  function releaseDragLock(sendUp = true, silent = false) {
    if (!dragLockActive) return;
    dragLockActive = false;
    updateDragLockUI();
    if (sendUp && isConnected) {
      sendInput({ kind: "up", x: cursorNX, y: cursorNY, button: 0, modifiers: 0 });
    }
    if (!silent) {
      showToast("已松开拖拽", 1100);
    }
  }

  const isLanOrigin = (() => {
    const h = window.location.hostname;
    return (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h.startsWith("192.168.") ||
      h.startsWith("10.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h.endsWith(".local")
    );
  })();
  const linkShortTag = isLanOrigin ? "内网中继" : "中继";

  routeBadgeText.textContent = isLanOrigin
    ? `局域网内网通道就绪 (${window.location.host})`
    : `安全加密中继就绪 (${window.location.host})`;

  // ===== Toast =====
  function showToast(msg, duration = 2200) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), duration);
  }

  function showConnectError(msg) {
    connectError.textContent = msg;
    connectError.classList.remove("hidden");
  }

  function clearConnectError() {
    connectError.classList.add("hidden");
    connectError.textContent = "";
  }

  function format9Code(raw) {
    const d = String(raw || "").replace(/\D/g, "").slice(0, 9);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)} ${d.slice(3)}`;
    return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  }

  // ===== Saved Devices (Browser localStorage only) =====
  function loadSavedDevices() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveDeviceEntry(code9, password, label) {
    const list = loadSavedDevices().filter((d) => d.code !== code9);
    list.unshift({
      code: code9,
      password,
      label: (label || "").trim() || format9Code(code9),
      updatedAt: Date.now(),
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 12)));
    } catch { /* ignore quota */ }
    renderSavedDevices();
  }

  function deleteSavedDevice(code9) {
    const list = loadSavedDevices().filter((d) => d.code !== code9);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch { /* ignore */ }
    renderSavedDevices();
  }

  function renderSavedDevices() {
    const list = loadSavedDevices();
    savedList.innerHTML = "";
    if (!list.length) {
      savedSection.classList.add("hidden");
      return;
    }
    savedSection.classList.remove("hidden");
    for (const dev of list) {
      const row = document.createElement("div");
      row.className = "saved-item";

      const info = document.createElement("div");
      info.className = "saved-info";
      const nameEl = document.createElement("div");
      nameEl.className = "saved-name";
      nameEl.textContent = dev.label || format9Code(dev.code);
      const codeEl = document.createElement("div");
      codeEl.className = "saved-code";
      codeEl.textContent = format9Code(dev.code);
      info.append(nameEl, codeEl);
      info.addEventListener("click", () => {
        codeInput.value = format9Code(dev.code);
        passInput.value = dev.password || "";
        labelInput.value = dev.label || "";
      });

      const actions = document.createElement("div");
      actions.className = "saved-actions";
      const connBtn = document.createElement("button");
      connBtn.type = "button";
      connBtn.className = "mini-btn connect";
      connBtn.textContent = "连接";
      connBtn.addEventListener("click", () => {
        codeInput.value = format9Code(dev.code);
        passInput.value = dev.password || "";
        labelInput.value = dev.label || "";
        startConnection(dev.code, dev.password || "", dev.label || "");
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-btn danger";
      delBtn.textContent = "删";
      delBtn.addEventListener("click", () => deleteSavedDevice(dev.code));

      actions.append(connBtn, delBtn);
      row.append(info, actions);
      savedList.appendChild(row);
    }
  }

  // ===== Pure-JS SHA-256 & HMAC-SHA256 Fallback (works on plain HTTP LAN too!) =====
  function sha256Fallback(bytes) {
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

    const bitLen = bytes.length * 8;
    const padLen = ((bytes.length + 9 + 63) & ~63);
    const padded = new Uint8Array(padLen);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(padLen - 4, bitLen >>> 0, false);

    const w = new Uint32Array(64);
    for (let off = 0; off < padLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    const out = new Uint8Array(32);
    const odv = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => odv.setUint32(i * 4, v, false));
    return out;
  }

  async function computeAuthHmacHex(password, nonce) {
    const keyBytes = textEncoder.encode(password);
    const msgBytes = textEncoder.encode(nonce);
    if (window.crypto && window.crypto.subtle) {
      try {
        const key = await crypto.subtle.importKey(
          "raw",
          keyBytes,
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"]
        );
        const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, msgBytes));
        return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
      } catch { /* fall through to JS fallback */ }
    }
    const blockSize = 64;
    let k = keyBytes.length > blockSize ? sha256Fallback(keyBytes) : keyBytes;
    const paddedKey = new Uint8Array(blockSize);
    paddedKey.set(k);
    const ipad = new Uint8Array(blockSize + msgBytes.length);
    const opad = new Uint8Array(blockSize + 32);
    for (let i = 0; i < blockSize; i++) {
      ipad[i] = paddedKey[i] ^ 0x36;
      opad[i] = paddedKey[i] ^ 0x5c;
    }
    ipad.set(msgBytes, blockSize);
    const inner = sha256Fallback(ipad);
    opad.set(inner, blockSize);
    const mac = sha256Fallback(opad);
    return Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  // ===== Wire Protocol Framing =====
  function encodePacket(type, payloadBytes) {
    const bodyLen = 1 + payloadBytes.length;
    const out = new Uint8Array(5 + payloadBytes.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, bodyLen, false);
    out[4] = type;
    out.set(payloadBytes, 5);
    return out;
  }

  function sendPacket(type, payloadBytes) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(encodePacket(type, payloadBytes));
  }

  function sendJSON(type, obj) {
    sendPacket(type, textEncoder.encode(JSON.stringify(obj)));
  }

  function sendInput(ev) {
    if (!isConnected) return;
    sendJSON(PACKET.INPUT_EVENT, ev);
  }

  function sendControl(cmd) {
    if (!isConnected) return;
    sendJSON(PACKET.CONTROL_CMD, cmd);
  }

  function appendRx(chunk) {
    const merged = new Uint8Array(rxBuf.length + chunk.length);
    merged.set(rxBuf, 0);
    merged.set(chunk, rxBuf.length);
    rxBuf = merged;

    let offset = 0;
    const dv = new DataView(rxBuf.buffer, rxBuf.byteOffset, rxBuf.byteLength);
    while (rxBuf.length - offset >= 5) {
      const bodyLen = dv.getUint32(offset, false);
      if (bodyLen < 1 || bodyLen > 8 * 1024 * 1024) {
        rxBuf = new Uint8Array(0);
        return;
      }
      const total = 4 + bodyLen;
      if (rxBuf.length - offset < total) break;
      const pktType = rxBuf[offset + 4];
      const payload = rxBuf.subarray(offset + 5, offset + total);
      offset += total;
      handlePacket(pktType, payload);
    }
    if (offset > 0) {
      rxBuf = rxBuf.slice(offset);
    }
  }

  // ===== Canvas Sizing & Aspect-Fit Geometry =====
  function syncCanvasSize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function getVideoDrawRect(targetW, targetH) {
    const vw = Math.max(1, videoWidth);
    const vh = Math.max(1, videoHeight);
    const scale = Math.min(targetW / vw, targetH / vh);
    const drawW = vw * scale;
    const drawH = vh * scale;
    const ox = (targetW - drawW) * 0.5;
    const oy = (targetH - drawH) * 0.5;
    return { ox, oy, drawW, drawH };
  }

  function clientPointToNormalized(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const { ox, oy, drawW, drawH } = getVideoDrawRect(rect.width, rect.height);
    let nx = (clientX - rect.left - ox) / Math.max(1, drawW);
    let ny = (clientY - rect.top - oy) / Math.max(1, drawH);
    nx = Math.min(1, Math.max(0, nx));
    ny = Math.min(1, Math.max(0, ny));
    // Gentle edge snap so reaching macOS auto-hide Dock at bottom/sides is effortless on iPad Safari
    if (ny >= 0.992) ny = 1.0;
    else if (ny <= 0.004) ny = 0.0;
    if (nx >= 0.994) nx = 1.0;
    else if (nx <= 0.004) nx = 0.0;
    return { x: nx, y: ny };
  }

  function updateVirtualCursorDOM() {
    const rect = canvas.getBoundingClientRect();
    const { ox, oy, drawW, drawH } = getVideoDrawRect(rect.width, rect.height);
    virtualCursor.style.left = `${rect.left + ox + cursorNX * drawW}px`;
    virtualCursor.style.top = `${rect.top + oy + cursorNY * drawH}px`;
  }

  function drawSourceToCanvas(source, srcW, srcH) {
    if (srcW > 0 && srcH > 0) {
      videoWidth = srcW;
      videoHeight = srcH;
    }
    syncCanvasSize();
    const cw = canvas.width;
    const ch = canvas.height;
    const { ox, oy, drawW, drawH } = getVideoDrawRect(cw, ch);
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(source, ox, oy, drawW, drawH);
  }

  // ===== Hardware H.264 WebCodecs Decoder + JPEG Fallback =====
  function buildAvcC(sps, pps) {
    const out = new Uint8Array(11 + sps.length + pps.length);
    let o = 0;
    out[o++] = 1;           // configurationVersion
    out[o++] = sps[1] || 0x64; // AVCProfileIndication
    out[o++] = sps[2] || 0x00; // profile_compatibility
    out[o++] = sps[3] || 0x2a; // AVCLevelIndication
    out[o++] = 0xff;        // lengthSizeMinusOne = 3 (4-byte AVCC NAL lengths)
    out[o++] = 0xe1;        // numOfSequenceParameterSets = 1
    out[o++] = (sps.length >> 8) & 0xff;
    out[o++] = sps.length & 0xff;
    out.set(sps, o); o += sps.length;
    out[o++] = 1;           // numOfPictureParameterSets = 1
    out[o++] = (pps.length >> 8) & 0xff;
    out[o++] = pps.length & 0xff;
    out.set(pps, o);
    return out;
  }

  function closeVideoDecoder() {
    if (videoDecoder) {
      try { videoDecoder.close(); } catch { /* ignore */ }
      videoDecoder = null;
    }
    decoderConfigured = false;
    waitingForKeyFrame = true;
  }

  function configureH264Decoder(w, h, sps, pps) {
    activeCodec = "h264";
    videoWidth = Math.max(1, w);
    videoHeight = Math.max(1, h);
    if (typeof window.VideoDecoder !== "function") return;

    closeVideoDecoder();
    const hex = (n) => (n || 0).toString(16).padStart(2, "0");
    const codecStr = `avc1.${hex(sps[1])}${hex(sps[2])}${hex(sps[3])}`;
    const avcC = buildAvcC(sps, pps);

    try {
      videoDecoder = new VideoDecoder({
        output: (frame) => {
          try {
            statusBanner.classList.add("hidden");
            drawSourceToCanvas(frame, frame.displayWidth || videoWidth, frame.displayHeight || videoHeight);
          } finally {
            frame.close();
          }
        },
        error: () => {
          waitingForKeyFrame = true;
          sendControl({ cmd: "requestKeyframe" });
        },
      });
      videoDecoder.configure({
        codec: codecStr,
        codedWidth: w,
        codedHeight: h,
        description: avcC,
        optimizeForLatency: true,
        hardwareAcceleration: "prefer-hardware",
      });
      decoderConfigured = true;
      waitingForKeyFrame = true;
    } catch {
      closeVideoDecoder();
    }
  }

  function enqueueH264Frame(isKey, ptsMs, avccBytes) {
    if (!videoDecoder || !decoderConfigured || videoDecoder.state !== "configured") return;
    if (waitingForKeyFrame) {
      if (!isKey) return;
      waitingForKeyFrame = false;
    }
    // Drop delta frames if decoder queue builds up to keep ultra-low latency
    if (!isKey && videoDecoder.decodeQueueSize > 3) {
      waitingForKeyFrame = true;
      sendControl({ cmd: "requestKeyframe" });
      return;
    }
    try {
      const chunk = new EncodedVideoChunk({
        type: isKey ? "key" : "delta",
        timestamp: ptsMs * 1000,
        data: avccBytes,
      });
      videoDecoder.decode(chunk);
    } catch {
      waitingForKeyFrame = true;
      sendControl({ cmd: "requestKeyframe" });
    }
  }

  function enqueueJpegFrame(w, h, jpegBytes) {
    activeCodec = "jpeg";
    if (jpegBusy) {
      pendingJpeg = { w, h, bytes: jpegBytes.slice() };
      return;
    }
    decodeAndRenderJpeg(w, h, jpegBytes);
  }

  async function decodeAndRenderJpeg(w, h, jpegBytes) {
    jpegBusy = true;
    try {
      const blob = new Blob([jpegBytes], { type: "image/jpeg" });
      if (typeof createImageBitmap === "function") {
        const bmp = await createImageBitmap(blob);
        statusBanner.classList.add("hidden");
        drawSourceToCanvas(bmp, w || bmp.width, h || bmp.height);
        bmp.close();
      } else {
        const url = URL.createObjectURL(blob);
        await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            statusBanner.classList.add("hidden");
            drawSourceToCanvas(img, w || img.naturalWidth, h || img.naturalHeight);
            URL.revokeObjectURL(url);
            resolve();
          };
          img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
          img.src = url;
        });
      }
    } catch { /* ignore bad frame */ }
    jpegBusy = false;
    if (pendingJpeg) {
      const next = pendingJpeg;
      pendingJpeg = null;
      decodeAndRenderJpeg(next.w, next.h, next.bytes);
    }
  }

  // ===== Packet Dispatch =====
  async function handlePacket(type, payload) {
    switch (type) {
      case PACKET.AUTH_CHALLENGE: {
        let ch;
        try { ch = JSON.parse(textDecoder.decode(payload)); } catch { return; }
        remoteHostName = ch.hostName || "";
        remoteOS = (ch.os || "unknown").toLowerCase();
        // Auto-enable Cmd<->Ctrl swap when iPad/Mac controls Windows!
        swapCmdCtrl = remoteOS === "windows";
        updateHudToggleButtons();

        const hmac = await computeAuthHmacHex(activePassword, ch.nonce || "");
        const canH264 = typeof window.VideoDecoder === "function";
        const codecs = Array.isArray(ch.codecs) ? ch.codecs : [];
        const preferred = canH264 && codecs.includes("h264") ? "h264" : "jpeg";
        const ua = navigator.userAgent || "";
        const clientName = /iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1
          ? "iPad Web"
          : /iPhone/.test(ua) ? "iPhone Web" : "Web Browser";

        sendJSON(PACKET.AUTH_RESPONSE, {
          hmac,
          clientName,
          os: "macos",
          preferredCodec: preferred,
          quality: currentQuality,
        });
        break;
      }

      case PACKET.AUTH_RESULT: {
        let res;
        try { res = JSON.parse(textDecoder.decode(payload)); } catch { return; }
        if (!res.ok) {
          const err = res.error || "访问密码错误";
          statusBanner.textContent = `鉴权失败：${err}`;
          statusBanner.classList.remove("hidden");
          showToast(`鉴权失败：${err}`, 3200);
          return;
        }
        isConnected = true;
        activeCodec = res.codec || "h264";
        if (res.width) videoWidth = res.width;
        if (res.height) videoHeight = res.height;
        if (res.hostName) remoteHostName = res.hostName;
        if (res.os) {
          remoteOS = String(res.os).toLowerCase();
          swapCmdCtrl = remoteOS === "windows";
        }
        privacyEnabled = Boolean(res.privacyEnabled);
        updateHudToggleButtons();

        if (Array.isArray(res.displays) && res.displays.length > 0) {
          displaySelect.innerHTML = "";
          for (const d of res.displays) {
            const opt = document.createElement("option");
            opt.value = String(d.index);
            opt.textContent = `${d.name} (${d.width}×${d.height})`;
            displaySelect.appendChild(opt);
          }
          if (typeof res.displayIndex === "number") {
            displaySelect.value = String(res.displayIndex);
          }
        }

        statusBanner.textContent = "已连接，等待画面…";
        orbText.textContent = `${linkShortTag} 已连`;
        startTelemetryTimers();
        canvas.focus({ preventScroll: true });
        if (saveDeviceCheck.checked) {
          saveDeviceEntry(activeCode9, activePassword, labelInput.value || remoteHostName);
        }
        break;
      }

      case PACKET.VIDEO_CONFIG: {
        if (payload.length < 8) return;
        const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        const w = dv.getUint16(0, false);
        const h = dv.getUint16(2, false);
        const spsLen = dv.getUint16(4, false);
        if (payload.length < 8 + spsLen) return;
        const sps = payload.slice(6, 6 + spsLen);
        const ppsLen = dv.getUint16(6 + spsLen, false);
        if (payload.length < 8 + spsLen + ppsLen) return;
        const pps = payload.slice(8 + spsLen, 8 + spsLen + ppsLen);
        configureH264Decoder(w, h, sps, pps);
        break;
      }

      case PACKET.VIDEO_H264_FRAME: {
        if (payload.length <= 9) return;
        const isKey = (payload[0] & 1) !== 0;
        const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        const hi = dv.getUint32(1, false);
        const lo = dv.getUint32(5, false);
        const ptsMs = hi * 4294967296 + lo;
        const avcc = payload.subarray(9);
        framesInSec += 1;
        bytesInSec += payload.length;
        enqueueH264Frame(isKey, ptsMs, avcc);
        break;
      }

      case PACKET.VIDEO_JPEG_FRAME: {
        if (payload.length <= 12) return;
        const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        const w = dv.getUint16(0, false);
        const h = dv.getUint16(2, false);
        const jpg = payload.subarray(12);
        framesInSec += 1;
        bytesInSec += payload.length;
        enqueueJpegFrame(w, h, jpg);
        break;
      }

      case PACKET.CLIPBOARD_TEXT: {
        const text = textDecoder.decode(payload);
        if (text && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).catch(() => {});
        }
        break;
      }

      case PACKET.FILE_RESPONSE: {
        let res;
        try { res = JSON.parse(textDecoder.decode(payload)); } catch { return; }
        if (res && res.id && fileWaiters.has(res.id)) {
          const resolve = fileWaiters.get(res.id);
          fileWaiters.delete(res.id);
          resolve(res);
        }
        break;
      }

      case PACKET.PONG: {
        if (payload.length !== 8) return;
        const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        const hi = dv.getUint32(0, false);
        const lo = dv.getUint32(4, false);
        const sentMs = hi * 4294967296 + lo;
        const nowMs = Date.now();
        lastRttMs = nowMs >= sentMs ? Math.round(nowMs - sentMs) : 0;
        orbText.textContent = `${linkShortTag} ${lastRttMs}ms`;
        floatingOrb.classList.toggle("warn", lastRttMs >= 80);
        break;
      }

      default:
        break;
    }
  }

  // ===== Connection Lifecycle =====
  function startConnection(rawCode, password, label) {
    const code9 = String(rawCode || "").replace(/\D/g, "");
    if (code9.length !== 9) {
      showConnectError("请输入正确的 9 位设备码");
      return;
    }
    if (!password) {
      showConnectError("请输入访问密码");
      return;
    }
    clearConnectError();
    cleanupSession(false);

    activeCode9 = code9;
    activePassword = password;
    connectView.classList.add("hidden");
    sessionView.classList.remove("hidden");
    hudCard.classList.add("hidden");
    statusBanner.textContent = `正在呼叫设备 ${format9Code(code9)}…`;
    statusBanner.classList.remove("hidden");
    orbText.textContent = `${linkShortTag}…`;
    floatingOrb.classList.remove("warn");
    syncCanvasSize();

    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${wsProto}//${window.location.host}/ws/remote?code=${encodeURIComponent(code9)}&role=client`;
    const sock = new WebSocket(wsUrl);
    sock.binaryType = "arraybuffer";
    ws = sock;

    sock.onopen = () => {
      statusBanner.textContent = "已连上中继，等待目标设备响应…";
    };

    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      if (typeof ev.data === "string") {
        try {
          const obj = JSON.parse(ev.data);
          if (obj.type === "relay_paired") {
            statusBanner.textContent = "已配对目标设备，正在验证密码…";
          } else if (obj.type === "relay_error") {
            statusBanner.textContent = obj.error || "中继连接失败";
            statusBanner.classList.remove("hidden");
          } else if (obj.type === "relay_peer_left") {
            statusBanner.textContent = "目标设备已断开连接";
            statusBanner.classList.remove("hidden");
            isConnected = false;
            stopTelemetryTimers();
          }
        } catch { /* ignore */ }
      } else if (ev.data instanceof ArrayBuffer) {
        appendRx(new Uint8Array(ev.data));
      }
    };

    sock.onerror = () => {
      if (ws !== sock) return;
      statusBanner.textContent = "WebSocket 连接异常，请检查网络或代理直连规则";
      statusBanner.classList.remove("hidden");
    };

    sock.onclose = () => {
      if (ws !== sock) return;
      isConnected = false;
      stopTelemetryTimers();
      closeVideoDecoder();
      if (!sessionView.classList.contains("hidden")) {
        if (statusBanner.classList.contains("hidden")) {
          statusBanner.textContent = "远程连接已断开";
          statusBanner.classList.remove("hidden");
        }
        orbText.textContent = "已断开";
        floatingOrb.classList.add("warn");
      }
    };
  }

  function cleanupSession(returnToLogin = true) {
    releaseDragLock(true, true);
    ignoreNextPointerUp = false;
    cleanMode = false;
    floatingOrb.classList.remove("clean-mode");
    isConnected = false;
    for (const [, resolve] of fileWaiters) resolve({ ok: false, error: "连接已断开" });
    fileWaiters.clear();
    fileTransferBusy = false;
    stopTelemetryTimers();
    closeVideoDecoder();
    rxBuf = new Uint8Array(0);
    pendingJpeg = null;
    jpegBusy = false;
    virtualCursor.classList.add("hidden");
    if (ws) {
      const old = ws;
      ws = null;
      try { old.close(); } catch { /* ignore */ }
    }
    if (returnToLogin) {
      sessionView.classList.add("hidden");
      connectView.classList.remove("hidden");
      textModal.classList.add("hidden");
      hudCard.classList.add("hidden");
    }
  }

  function startTelemetryTimers() {
    stopTelemetryTimers();
    const sendPing = () => {
      if (!isConnected) return;
      const now = Date.now();
      const buf = new Uint8Array(8);
      const dv = new DataView(buf.buffer);
      dv.setUint32(0, Math.floor(now / 4294967296), false);
      dv.setUint32(4, now >>> 0, false);
      sendPacket(PACKET.PING, buf);
    };
    sendPing();
    pingTimer = setInterval(sendPing, 1500);
    statsTimer = setInterval(() => {
      lastFps = framesInSec;
      lastMbps = (bytesInSec * 8) / 1_000_000;
      framesInSec = 0;
      bytesInSec = 0;
      const rttStr = lastRttMs >= 0 ? `${lastRttMs}ms` : "--";
      const osTag = remoteOS === "macos" ? "macOS" : remoteOS === "windows" ? "Windows" : remoteOS;
      hudTelemetry.textContent = `${remoteHostName || format9Code(activeCode9)} (${osTag}) · ${linkShortTag} ${rttStr} · ${lastFps} FPS · ${lastMbps.toFixed(1)} Mbps · ${activeCodec.toUpperCase()} ${videoWidth}×${videoHeight}`;
    }, 1000);
  }

  function stopTelemetryTimers() {
    clearInterval(pingTimer); pingTimer = null;
    clearInterval(statsTimer); statsTimer = null;
  }

  // ===== Pointer / Trackpad / Mouse Handling (iPad Trackpad + Desktop Mouse) =====
  function scheduleMoveSend(x, y, button) {
    pendingMoveEvent = { kind: "move", x, y, button };
    if (!moveRafId) {
      moveRafId = requestAnimationFrame(() => {
        moveRafId = 0;
        if (pendingMoveEvent) {
          sendInput(pendingMoveEvent);
          pendingMoveEvent = null;
        }
      });
    }
  }

  function mouseButtonIndex(btn) {
    if (btn === 2) return 1; // right
    if (btn === 1) return 2; // middle
    return 0;                // left
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") return; // handled by touch engine below
    if (!isConnected) return;
    e.preventDefault();
    hudCard.classList.add("hidden");
    virtualCursor.classList.add("hidden");
    canvas.focus({ preventScroll: true });

    const pt = clientPointToNormalized(e.clientX, e.clientY);
    cursorNX = pt.x;
    cursorNY = pt.y;
    const btn = mouseButtonIndex(e.button);

    // Sticky Drag Lock:
    // - When locked: a simple left click releases the held left button
    // - When unlocked: Option/Alt + left click locks left button down so moving pointer drags effortlessly!
    if (btn === 0 && dragLockActive) {
      ignoreNextPointerUp = true;
      releaseDragLock(true);
      return;
    }
    if (btn === 0 && e.altKey && !e.ctrlKey && !e.metaKey) {
      ignoreNextPointerUp = true;
      startDragLockAt(pt.x, pt.y, true);
      return;
    }

    mouseDownButton = btn;
    if (btn === 1) lastRightPointerDownAt = performance.now();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    sendInput({ kind: "down", x: pt.x, y: pt.y, button: btn, modifiers: modifierMask(e) });
  });

  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    if (!isConnected) return;
    const pt = clientPointToNormalized(e.clientX, e.clientY);
    cursorNX = pt.x;
    cursorNY = pt.y;
    let btn = dragLockActive ? 0 : -1;
    if (!dragLockActive) {
      if (e.buttons & 1) btn = 0;
      else if (e.buttons & 2) btn = 1;
      else if (e.buttons & 4) btn = 2;
    }
    scheduleMoveSend(pt.x, pt.y, btn);
  });

  canvas.addEventListener("pointerup", (e) => {
    if (e.pointerType === "touch") return;
    if (!isConnected) return;
    e.preventDefault();
    const btn = mouseButtonIndex(e.button);
    if (ignoreNextPointerUp && btn === 0) {
      ignoreNextPointerUp = false;
      return;
    }
    if (dragLockActive && btn === 0) return;
    const pt = clientPointToNormalized(e.clientX, e.clientY);
    cursorNX = pt.x;
    cursorNY = pt.y;
    mouseDownButton = -1;
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    sendInput({ kind: "up", x: pt.x, y: pt.y, button: btn, modifiers: modifierMask(e) });
  });

  // iPad trackpad two-finger tap triggers contextmenu on Safari sometimes without button=2 pointerdown
  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!isConnected) return;
    if (performance.now() - lastRightPointerDownAt < 350) return; // already sent via pointerdown(2)
    const pt = clientPointToNormalized(e.clientX, e.clientY);
    cursorNX = pt.x;
    cursorNY = pt.y;
    sendInput({ kind: "down", x: pt.x, y: pt.y, button: 1, modifiers: modifierMask(e) });
    sendInput({ kind: "up", x: pt.x, y: pt.y, button: 1, modifiers: modifierMask(e) });
  });

  canvas.addEventListener("wheel", (e) => {
    if (!isConnected) return;
    e.preventDefault();
    const pt = clientPointToNormalized(e.clientX, e.clientY);
    cursorNX = pt.x;
    cursorNY = pt.y;
    const scale = e.deltaMode === 1 ? 18 : 1;
    // Invert browser deltaY -> remote wheel dy (matches macOS/Windows Viewer convention)
    const dx = Math.max(-40, Math.min(40, -(e.deltaX * scale) / 14));
    const dy = Math.max(-40, Math.min(40, -(e.deltaY * scale) / 14));
    sendInput({ kind: "wheel", x: pt.x, y: pt.y, dx, dy, modifiers: modifierMask(e) });
  }, { passive: false });

  // ===== Touch Engine (iPhone / iPad finger touch: Virtual Trackpad + Direct Mode) =====
  let touchState = null;
  let lastTapAt = 0;

  canvas.addEventListener("touchstart", (e) => {
    if (!isConnected) return;
    e.preventDefault();
    hudCard.classList.add("hidden");

    const now = performance.now();
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const isDoubleTapDrag = touchMode === "trackpad" && (now - lastTapAt) < 280;
      touchState = {
        fingers: 1,
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        lastY: t.clientY,
        moved: false,
        draggingLeft: isDoubleTapDrag,
        startAt: now,
      };
      if (touchMode === "direct") {
        const pt = clientPointToNormalized(t.clientX, t.clientY);
        cursorNX = pt.x;
        cursorNY = pt.y;
        virtualCursor.classList.add("hidden");
        sendInput({ kind: "down", x: pt.x, y: pt.y, button: 0 });
      } else {
        virtualCursor.classList.remove("hidden");
        updateVirtualCursorDOM();
        if (isDoubleTapDrag) {
          sendInput({ kind: "down", x: cursorNX, y: cursorNY, button: 0 });
        }
      }
    } else if (e.touches.length === 2) {
      const t0 = e.touches[0], t1 = e.touches[1];
      const mx = (t0.clientX + t1.clientX) * 0.5;
      const my = (t0.clientY + t1.clientY) * 0.5;
      if (touchState && touchState.draggingLeft) {
        sendInput({ kind: "up", x: cursorNX, y: cursorNY, button: 0 });
      }
      touchState = {
        fingers: 2,
        startX: mx,
        startY: my,
        lastX: mx,
        lastY: my,
        moved: false,
        draggingLeft: false,
        startAt: now,
      };
    }
  }, { passive: false });

  canvas.addEventListener("touchmove", (e) => {
    if (!isConnected || !touchState) return;
    e.preventDefault();

    if (e.touches.length === 1 && touchState.fingers === 1) {
      const t = e.touches[0];
      const dx = t.clientX - touchState.lastX;
      const dy = t.clientY - touchState.lastY;
      if (Math.hypot(t.clientX - touchState.startX, t.clientY - touchState.startY) > 6) {
        touchState.moved = true;
      }
      touchState.lastX = t.clientX;
      touchState.lastY = t.clientY;

      if (touchMode === "direct") {
        const pt = clientPointToNormalized(t.clientX, t.clientY);
        cursorNX = pt.x;
        cursorNY = pt.y;
        scheduleMoveSend(pt.x, pt.y, 0);
      } else {
        const rect = canvas.getBoundingClientRect();
        const { drawW, drawH } = getVideoDrawRect(rect.width, rect.height);
        const speed = 1.35;
        cursorNX = Math.min(1, Math.max(0, cursorNX + (dx * speed) / Math.max(1, drawW)));
        cursorNY = Math.min(1, Math.max(0, cursorNY + (dy * speed) / Math.max(1, drawH)));
        updateVirtualCursorDOM();
        scheduleMoveSend(cursorNX, cursorNY, (touchState.draggingLeft || dragLockActive) ? 0 : -1);
      }
    } else if (e.touches.length === 2) {
      const t0 = e.touches[0], t1 = e.touches[1];
      const mx = (t0.clientX + t1.clientX) * 0.5;
      const my = (t0.clientY + t1.clientY) * 0.5;
      const dx = mx - touchState.lastX;
      const dy = my - touchState.lastY;
      if (Math.hypot(mx - touchState.startX, my - touchState.startY) > 8) {
        touchState.moved = true;
      }
      touchState.lastX = mx;
      touchState.lastY = my;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        sendInput({ kind: "wheel", x: cursorNX, y: cursorNY, dx: dx * 0.45, dy: dy * 0.45 });
      }
    }
  }, { passive: false });

  canvas.addEventListener("touchend", (e) => {
    if (!isConnected || !touchState) return;
    e.preventDefault();
    if (e.touches.length > 0) return;

    const st = touchState;
    touchState = null;

    if (touchMode === "direct") {
      if (st.fingers === 1) {
        sendInput({ kind: "up", x: cursorNX, y: cursorNY, button: 0 });
      } else if (st.fingers === 2 && !st.moved) {
        sendInput({ kind: "down", x: cursorNX, y: cursorNY, button: 1 });
        sendInput({ kind: "up", x: cursorNX, y: cursorNY, button: 1 });
      }
      return;
    }

    // Trackpad mode release
    if (st.draggingLeft) {
      sendInput({ kind: "up", x: cursorNX, y: cursorNY, button: 0 });
      return;
    }
    if (!st.moved && (performance.now() - st.startAt) < 320) {
      if (st.fingers === 1) {
        if (dragLockActive) {
          releaseDragLock(true);
          return;
        }
        lastTapAt = performance.now();
        sendInput({ kind: "down", x: cursorNX, y: cursorNY, button: 0 });
        sendInput({ kind: "up", x: cursorNX, y: cursorNY, button: 0 });
      } else if (st.fingers === 2) {
        sendInput({ kind: "down", x: cursorNX, y: cursorNY, button: 1 });
        sendInput({ kind: "up", x: cursorNX, y: cursorNY, button: 1 });
      }
    }
  }, { passive: false });

  // ===== External Keyboard Mapping (KeyboardEvent.code -> [macKeyCode, winVK]) =====
  const KEY_MAP = {
    KeyA: [0, 0x41], KeyS: [1, 0x53], KeyD: [2, 0x44], KeyF: [3, 0x46],
    KeyH: [4, 0x48], KeyG: [5, 0x47], KeyZ: [6, 0x5a], KeyX: [7, 0x58],
    KeyC: [8, 0x43], KeyV: [9, 0x56], KeyB: [11, 0x42], KeyQ: [12, 0x51],
    KeyW: [13, 0x57], KeyE: [14, 0x45], KeyR: [15, 0x52], KeyY: [16, 0x59],
    KeyT: [17, 0x54], Digit1: [18, 0x31], Digit2: [19, 0x32], Digit3: [20, 0x33],
    Digit4: [21, 0x34], Digit6: [22, 0x36], Digit5: [23, 0x35], Equal: [24, 0xbb],
    Digit9: [25, 0x39], Digit7: [26, 0x37], Minus: [27, 0xbd], Digit8: [28, 0x38],
    Digit0: [29, 0x30], BracketRight: [30, 0xdd], KeyO: [31, 0x4f], KeyU: [32, 0x55],
    BracketLeft: [33, 0xdb], KeyI: [34, 0x49], KeyP: [35, 0x50], Enter: [36, 0x0d],
    KeyL: [37, 0x4c], KeyJ: [38, 0x4a], Quote: [39, 0xde], KeyK: [40, 0x4b],
    Semicolon: [41, 0xba], Backslash: [42, 0xdc], Comma: [43, 0xbc], Slash: [44, 0xbf],
    KeyN: [45, 0x4e], KeyM: [46, 0x4d], Period: [47, 0xbe], Tab: [48, 0x09],
    Space: [49, 0x20], Backquote: [50, 0xc0], Backspace: [51, 0x08], Escape: [53, 0x1b],
    MetaRight: [54, 0x5c], MetaLeft: [55, 0x5b], ShiftLeft: [56, 0x10], CapsLock: [57, 0x14],
    AltLeft: [58, 0x12], ControlLeft: [59, 0x11], ShiftRight: [60, 0x10],
    AltRight: [61, 0x12], ControlRight: [62, 0x11],
    F1: [122, 0x70], F2: [120, 0x71], F3: [99, 0x72], F4: [118, 0x73],
    F5: [96, 0x74], F6: [97, 0x75], F7: [98, 0x76], F8: [100, 0x77],
    F9: [101, 0x78], F10: [109, 0x79], F11: [103, 0x7a], F12: [111, 0x7b],
    Home: [115, 0x24], PageUp: [116, 0x21], Delete: [117, 0x2e],
    End: [119, 0x23], PageDown: [121, 0x22],
    ArrowLeft: [123, 0x25], ArrowRight: [124, 0x27], ArrowDown: [125, 0x28], ArrowUp: [126, 0x26],
    NumpadEnter: [76, 0x0d],
  };

  function modifierMask(e) {
    let m = 0;
    if (e.shiftKey) m |= 1;
    let ctrl = Boolean(e.ctrlKey);
    let meta = Boolean(e.metaKey);
    if (swapCmdCtrl) {
      const tmp = ctrl;
      ctrl = meta;
      meta = tmp;
    }
    if (ctrl) m |= 2;
    if (e.altKey) m |= 4;
    if (meta) m |= 8;
    return m;
  }

  function mapKeyForEvent(e) {
    let code = e.code;
    if (swapCmdCtrl) {
      if (code === "MetaLeft") code = "ControlLeft";
      else if (code === "MetaRight") code = "ControlRight";
      else if (code === "ControlLeft") code = "MetaLeft";
      else if (code === "ControlRight") code = "MetaRight";
    }
    return KEY_MAP[code] || null;
  }

  function isTypingInOverlayInput(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  window.addEventListener("keydown", (e) => {
    if (!isConnected || sessionView.classList.contains("hidden")) return;
    if (isTypingInOverlayInput(e.target)) return;
    if (e.isComposing || e.keyCode === 229) return;
    if (dragLockActive && e.code === "Escape") {
      e.preventDefault();
      releaseDragLock(true);
      return;
    }

    const mapped = mapKeyForEvent(e);
    if (!mapped) {
      // Fallback for non-ASCII single printable characters
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        sendInput({ kind: "typeText", text: e.key });
      }
      return;
    }
    e.preventDefault();
    sendInput({
      kind: "keyDown",
      macKeyCode: mapped[0],
      winVK: mapped[1],
      modifiers: modifierMask(e),
    });
  });

  window.addEventListener("keyup", (e) => {
    if (!isConnected || sessionView.classList.contains("hidden")) return;
    if (isTypingInOverlayInput(e.target)) return;
    if (e.isComposing || e.keyCode === 229) return;

    const mapped = mapKeyForEvent(e);
    if (!mapped) return;
    e.preventDefault();
    sendInput({
      kind: "keyUp",
      macKeyCode: mapped[0],
      winVK: mapped[1],
      modifiers: modifierMask(e),
    });
  });

  // ===== Quick Shortcut Dock & Combo Helpers =====
  function sendKeyCombo(macKeyCode, winVK, modifiers) {
    sendInput({ kind: "keyDown", macKeyCode, winVK, modifiers });
    setTimeout(() => {
      sendInput({ kind: "keyUp", macKeyCode, winVK, modifiers });
    }, 35);
  }

  shortcutDock.addEventListener("click", (e) => {
    const btn = e.target.closest(".dock-key");
    if (!btn || !isConnected) return;
    const act = btn.dataset.action;
    const primaryMod = remoteOS === "windows" ? 2 : 8; // Ctrl on Win, Cmd on macOS
    switch (act) {
      case "dragLock":
        if (dragLockActive) releaseDragLock(true);
        else startDragLockAt(cursorNX, cursorNY);
        break;
      case "esc":
        if (dragLockActive) {
          releaseDragLock(true);
        } else {
          sendKeyCombo(53, 0x1b, 0);
        }
        break;
      case "taskSwitch":
        sendInput({ kind: "shortcut", shortcut: "taskSwitch" });
        break;
      case "spotlight":
        sendInput({ kind: "shortcut", shortcut: "spotlight" });
        break;
      case "closeWin":
        if (remoteOS === "windows") sendKeyCombo(118, 0x73, 4); // Alt+F4
        else sendKeyCombo(13, 0x57, 8); // Cmd+W
        break;
      case "copy":
        sendKeyCombo(8, 0x43, primaryMod);
        break;
      case "paste":
        sendKeyCombo(9, 0x56, primaryMod);
        break;
      case "undo":
        sendKeyCombo(6, 0x5a, primaryMod);
        break;
      case "rightClick":
        sendInput({ kind: "down", x: cursorNX, y: cursorNY, button: 1 });
        sendInput({ kind: "up", x: cursorNX, y: cursorNY, button: 1 });
        break;
      case "cad":
        sendInput({ kind: "shortcut", shortcut: "ctrlAltDel" });
        break;
      case "textModal":
        openTextModal();
        break;
      case "cleanMode":
        setCleanMode(true);
        break;
      case "hideDock":
        shortcutBarVisible = false;
        updateHudToggleButtons();
        showToast("已隐藏快捷栏（点击右上角悬浮球可重新开启）", 2000);
        break;
    }
    canvas.focus({ preventScroll: true });
  });

  function openTextModal() {
    hudCard.classList.add("hidden");
    textModal.classList.remove("hidden");
    textModalInput.value = "";
    textModalInput.focus();
  }

  textModalCancel.addEventListener("click", () => {
    textModal.classList.add("hidden");
    canvas.focus({ preventScroll: true });
  });

  textModalSend.addEventListener("click", () => {
    const val = textModalInput.value;
    if (val) {
      sendInput({ kind: "typeText", text: val });
      showToast(`已发送 ${val.length} 字到远端`);
    }
    textModal.classList.add("hidden");
    canvas.focus({ preventScroll: true });
  });

  textModalInput.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      textModalSend.click();
    } else if (e.key === "Escape") {
      e.preventDefault();
      textModalCancel.click();
    }
  });

  // ===== Draggable Floating Orb =====
  let orbDrag = null;
  floatingOrb.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const rect = floatingOrb.getBoundingClientRect();
    orbDrag = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
      moved: false,
    };
    try { floatingOrb.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });

  floatingOrb.addEventListener("pointermove", (e) => {
    if (!orbDrag || orbDrag.id !== e.pointerId) return;
    const dx = e.clientX - orbDrag.startX;
    const dy = e.clientY - orbDrag.startY;
    if (Math.hypot(dx, dy) > 4) orbDrag.moved = true;
    if (!orbDrag.moved) return;
    const maxL = window.innerWidth - floatingOrb.offsetWidth - 8;
    const maxT = window.innerHeight - floatingOrb.offsetHeight - 8;
    const left = Math.min(Math.max(8, orbDrag.origLeft + dx), Math.max(8, maxL));
    const top = Math.min(Math.max(8, orbDrag.origTop + dy), Math.max(8, maxT));
    floatingOrb.style.left = `${left}px`;
    floatingOrb.style.top = `${top}px`;
    floatingOrb.style.right = "auto";
  });

  floatingOrb.addEventListener("pointerup", (e) => {
    if (!orbDrag || orbDrag.id !== e.pointerId) return;
    const wasMoved = orbDrag.moved;
    orbDrag = null;
    try { floatingOrb.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!wasMoved) {
      hudCard.classList.toggle("hidden");
    }
  });

  // ===== HUD Controls =====
  function setCleanMode(enabled) {
    cleanMode = enabled;
    if (enabled) {
      shortcutBarVisible = false;
      hudCard.classList.add("hidden");
      floatingOrb.classList.add("clean-mode");
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      showToast("已进入干净全屏（点淡色悬浮球可恢复菜单）", 1800);
    } else {
      floatingOrb.classList.remove("clean-mode");
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      showToast("已退出干净全屏", 1400);
    }
    updateHudToggleButtons();
  }

  function updateHudToggleButtons() {
    swapCmdCtrlBtn.textContent = `⌘↔Ctrl 互换：${swapCmdCtrl ? "开" : "关"}`;
    swapCmdCtrlBtn.classList.toggle("active", swapCmdCtrl);
    shortcutBarBtn.textContent = `快捷栏：${shortcutBarVisible ? "开" : "关"}`;
    shortcutBarBtn.classList.toggle("active", shortcutBarVisible);
    shortcutDock.classList.toggle("hidden", !shortcutBarVisible);
    if (cleanModeBtn) {
      cleanModeBtn.textContent = `干净全屏：${cleanMode ? "开" : "关"}`;
      cleanModeBtn.classList.toggle("active", cleanMode);
    }
    privacyBtn.textContent = `隐私防窥：${privacyEnabled ? "开" : "关"}`;
    privacyBtn.classList.toggle("active", privacyEnabled);
  }

  qualitySeg.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    currentQuality = btn.dataset.quality || "hd";
    qualitySeg.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    sendControl({ cmd: "setQuality", quality: currentQuality });
    showToast(`已切换画质：${btn.textContent}`);
  });

  displaySelect.addEventListener("change", () => {
    const idx = parseInt(displaySelect.value, 10) || 0;
    sendControl({ cmd: "switchDisplay", displayIndex: idx });
  });

  touchModeSeg.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    touchMode = btn.dataset.touch || "trackpad";
    touchModeSeg.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    if (touchMode === "direct") virtualCursor.classList.add("hidden");
    showToast(touchMode === "trackpad" ? "触屏模式：虚拟触控板" : "触屏模式：直接点按");
  });

  swapCmdCtrlBtn.addEventListener("click", () => {
    swapCmdCtrl = !swapCmdCtrl;
    updateHudToggleButtons();
    showToast(swapCmdCtrl ? "已开启 ⌘ ↔ Ctrl 互换（推荐 iPad 控 Windows）" : "已关闭 ⌘ ↔ Ctrl 互换");
  });

  shortcutBarBtn.addEventListener("click", () => {
    shortcutBarVisible = !shortcutBarVisible;
    if (shortcutBarVisible && cleanMode) {
      cleanMode = false;
      floatingOrb.classList.remove("clean-mode");
    }
    updateHudToggleButtons();
  });

  if (cleanModeBtn) {
    cleanModeBtn.addEventListener("click", () => {
      setCleanMode(!cleanMode);
    });
  }

  privacyBtn.addEventListener("click", () => {
    privacyEnabled = !privacyEnabled;
    updateHudToggleButtons();
    sendControl({ cmd: "togglePrivacy", privacy: privacyEnabled });
    showToast(privacyEnabled ? "已开启被控端隐私防窥屏" : "已关闭被控端隐私防窥屏");
  });

  textInputBtn.addEventListener("click", openTextModal);

  function bytesToBase64(bytes) {
    let bin = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  async function computeSha256Hex(uint8) {
    if (window.crypto && window.crypto.subtle) {
      try {
        const dig = new Uint8Array(await crypto.subtle.digest("SHA-256", uint8));
        return Array.from(dig, (b) => b.toString(16).padStart(2, "0")).join("");
      } catch { /* fallback */ }
    }
    const dig = sha256Fallback(uint8);
    return Array.from(dig, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function sendFileRpc(req, timeoutMs = 30000) {
    return new Promise((resolve) => {
      if (!isConnected) { resolve({ ok: false, error: "尚未连接" }); return; }
      const timer = setTimeout(() => {
        if (fileWaiters.delete(req.id)) resolve({ ok: false, error: "远端响应超时" });
      }, timeoutMs);
      fileWaiters.set(req.id, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      sendJSON(PACKET.FILE_REQUEST, req);
    });
  }

  async function uploadBrowserFiles(fileList) {
    if (!isConnected || !fileList || fileList.length === 0) return;
    if (fileTransferBusy) {
      showToast("正在传输其他文件，请稍候…");
      return;
    }
    fileTransferBusy = true;
    try {
      for (const file of Array.from(fileList)) {
        if (!isConnected) break;
        const name = file.name || "uploaded_file";
        showToast(`正在发送：${name}…`, 30000);
        const ab = await file.arrayBuffer();
        const bytes = new Uint8Array(ab);
        const tid = `${Date.now().toString(16)}_${Math.random().toString(16).slice(2, 10)}`;

        const startRes = await sendFileRpc({
          id: `${tid}_start`,
          op: "uploadStart",
          transferId: tid,
          path: "@default",
          fileName: name,
          offset: 0,
          totalSize: bytes.length,
        });
        if (!startRes || !startRes.ok) {
          showToast(`发送失败：${(startRes && startRes.error) || name}`, 3200);
          continue;
        }

        const chunkSize = 256 * 1024;
        let ok = true;
        for (let offset = 0; offset < bytes.length; offset += chunkSize) {
          if (!isConnected) { ok = false; break; }
          const slice = bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize));
          const chunkRes = await sendFileRpc({
            id: `${tid}_${offset}`,
            op: "uploadChunk",
            transferId: tid,
            path: "@default",
            fileName: name,
            offset,
            length: slice.length,
            totalSize: bytes.length,
            dataBase64: bytesToBase64(slice),
          });
          if (!chunkRes || !chunkRes.ok) {
            showToast(`发送中断：${(chunkRes && chunkRes.error) || name}`, 3200);
            ok = false;
            break;
          }
          const pct = Math.min(99, Math.round(((offset + slice.length) / Math.max(1, bytes.length)) * 100));
          showToast(`正在发送 ${name} (${pct}%)…`, 30000);
        }
        if (!ok) continue;

        const sha = await computeSha256Hex(bytes);
        const endRes = await sendFileRpc({
          id: `${tid}_end`,
          op: "uploadEnd",
          transferId: tid,
          path: "@default",
          fileName: name,
          offset: bytes.length,
          totalSize: bytes.length,
          sha256: sha,
        });
        if (endRes && endRes.ok) {
          showToast(`已发送：${name} → ${endRes.path || "远端接收目录"}`, 3200);
        } else {
          showToast(`校验失败：${(endRes && endRes.error) || name}`, 3200);
        }
      }
    } finally {
      fileTransferBusy = false;
    }
  }

  if (sendFileBtn && fileUploadInput) {
    sendFileBtn.addEventListener("click", () => {
      if (!isConnected) { showToast("尚未连接到远程设备"); return; }
      hudCard.classList.add("hidden");
      fileUploadInput.value = "";
      fileUploadInput.click();
    });
    fileUploadInput.addEventListener("change", () => {
      if (fileUploadInput.files && fileUploadInput.files.length > 0) {
        uploadBrowserFiles(fileUploadInput.files);
      }
    });
  }

  canvas.addEventListener("dragover", (e) => {
    if (!isConnected) return;
    e.preventDefault();
  });
  canvas.addEventListener("drop", (e) => {
    if (!isConnected) return;
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      uploadBrowserFiles(e.dataTransfer.files);
    }
  });

  sendClipBtn.addEventListener("click", async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) {
        sendPacket(PACKET.CLIPBOARD_TEXT, textEncoder.encode(txt));
        showToast("已将本机剪贴板发送到远端");
      } else {
        showToast("本机剪贴板暂无文字");
      }
    } catch {
      openTextModal();
      showToast("浏览器限制自动读取剪贴板，请直接粘贴发送");
    }
  });

  keyframeBtn.addEventListener("click", () => {
    waitingForKeyFrame = true;
    sendControl({ cmd: "requestKeyframe" });
    showToast("已请求刷新关键帧");
  });

  lockBtn.addEventListener("click", () => {
    sendInput({ kind: "shortcut", shortcut: "lock" });
    showToast("已发送远端锁屏指令");
  });

  disconnectBtn.addEventListener("click", () => {
    cleanupSession(true);
  });

  // ===== Form & Startup =====
  codeInput.addEventListener("input", () => {
    const raw = codeInput.value;
    const sel = codeInput.selectionStart;
    const digitsBeforeCursor = sel === null ? null : raw.slice(0, sel).replace(/\D/g, "").length;
    const formatted = format9Code(raw);
    codeInput.value = formatted;
    if (digitsBeforeCursor !== null) {
      let newPos = digitsBeforeCursor;
      if (digitsBeforeCursor > 6) newPos += 2;
      else if (digitsBeforeCursor > 3) newPos += 1;
      newPos = Math.min(newPos, formatted.length);
      try { codeInput.setSelectionRange(newPos, newPos); } catch { /* ignore */ }
    }
  });

  connectForm.addEventListener("submit", (e) => {
    e.preventDefault();
    startConnection(codeInput.value, passInput.value, labelInput.value);
  });

  window.addEventListener("blur", () => {
    if (dragLockActive) releaseDragLock(true, true);
  });

  window.addEventListener("resize", () => {
    syncCanvasSize();
    if (!virtualCursor.classList.contains("hidden")) updateVirtualCursorDOM();
  });

  // Optional prefill via query param ?code=123456789
  const params = new URLSearchParams(window.location.search);
  const preCode = params.get("code");
  if (preCode) {
    codeInput.value = format9Code(preCode);
  }
  renderSavedDevices();
  updateHudToggleButtons();
})();
