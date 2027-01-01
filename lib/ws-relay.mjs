import crypto from "node:crypto";

const WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_FRAME_BYTES = 8 * 1024 * 1024; // 8 MB max single frame
const MAX_ROOMS = 200;

function encodeWsFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf);
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

class MinimalWebSocket {
  constructor(socket, head) {
    this.socket = socket;
    this.closed = false;
    this.buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
    this.fragOpcode = 0;
    this.fragChunks = [];
    this.fragBytes = 0;
    this.onMessage = null;
    this.onClose = null;

    socket.setNoDelay(true);
    socket.on("data", (chunk) => this._onData(chunk));
    socket.on("close", () => this._handleClosed());
    socket.on("error", () => this._handleClosed());

    if (this.buffer.length > 0) {
      this._drainFrames();
    }
  }

  sendBinary(buf) {
    if (this.closed || this.socket.destroyed) return false;
    // Drop non-critical frames if peer is severely backed up to prevent memory bloat
    if (this.socket.writableLength > 6 * 1024 * 1024) return false;
    try {
      this.socket.write(encodeWsFrame(0x2, buf));
      return true;
    } catch {
      return false;
    }
  }

  sendText(objOrString) {
    if (this.closed || this.socket.destroyed) return false;
    const str = typeof objOrString === "string" ? objOrString : JSON.stringify(objOrString);
    try {
      this.socket.write(encodeWsFrame(0x1, Buffer.from(str, "utf8")));
      return true;
    } catch {
      return false;
    }
  }

  sendPing() {
    if (this.closed || this.socket.destroyed) return;
    try {
      this.socket.write(encodeWsFrame(0x9, Buffer.alloc(0)));
    } catch { /* ignore */ }
  }

  close(code = 1000, reason = "") {
    if (this.closed) return;
    this.closed = true;
    try {
      const reasonBuf = Buffer.from(String(reason).slice(0, 100), "utf8");
      const payload = Buffer.alloc(2 + reasonBuf.length);
      payload.writeUInt16BE(code, 0);
      reasonBuf.copy(payload, 2);
      this.socket.end(encodeWsFrame(0x8, payload));
    } catch {
      try { this.socket.destroy(); } catch { /* ignore */ }
    }
    this._fireClose();
  }

  _onData(chunk) {
    if (this.closed) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    this._drainFrames();
  }

  _drainFrames() {
    while (!this.closed && this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        const big = this.buffer.readBigUInt64BE(2);
        if (big > BigInt(MAX_FRAME_BYTES)) {
          this.close(1009, "Frame too large");
          return;
        }
        payloadLen = Number(big);
        offset = 10;
      }

      if (payloadLen > MAX_FRAME_BYTES) {
        this.close(1009, "Frame too large");
        return;
      }

      const maskLen = masked ? 4 : 0;
      const totalLen = offset + maskLen + payloadLen;
      if (this.buffer.length < totalLen) return;

      let payload = this.buffer.subarray(offset + maskLen, totalLen);
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ mask[i & 3];
        }
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      this.buffer = this.buffer.subarray(totalLen);

      if (opcode === 0x8) {
        this.close(1000);
        return;
      }
      if (opcode === 0x9) {
        // Ping -> Pong
        try { this.socket.write(encodeWsFrame(0xa, payload)); } catch { /* ignore */ }
        continue;
      }
      if (opcode === 0xa) {
        continue;
      }

      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          this.onMessage?.(opcode, payload);
        } else {
          this.fragOpcode = opcode;
          this.fragChunks = [payload];
          this.fragBytes = payload.length;
        }
      } else if (opcode === 0x0 && this.fragOpcode) {
        this.fragBytes += payload.length;
        if (this.fragBytes > MAX_FRAME_BYTES) {
          this.close(1009, "Message too large");
          return;
        }
        this.fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(this.fragChunks);
          const op = this.fragOpcode;
          this.fragOpcode = 0;
          this.fragChunks = [];
          this.fragBytes = 0;
          this.onMessage?.(op, full);
        }
      }
    }
  }

  _handleClosed() {
    if (this.closed) return;
    this.closed = true;
    this._fireClose();
  }

  _fireClose() {
    const fn = this.onClose;
    this.onClose = null;
    fn?.();
  }
}

/**
 * Zero-dependency WebSocket relay for LiteRemote 9-digit device-code sessions.
 * Pure in-memory byte bridge — authentication & encryption stay end-to-end between host and client.
 */
export function attachRemoteRelay(httpServer) {
  const rooms = new Map(); // code -> { host: ws, client: ws | null, createdAt }

  const pingTimer = setInterval(() => {
    for (const room of rooms.values()) {
      room.host?.sendPing();
      room.client?.sendPing();
    }
  }, 20_000);
  pingTimer.unref?.();

  httpServer.on("close", () => {
    clearInterval(pingTimer);
    for (const room of rooms.values()) {
      room.host?.close(1001, "Server shutdown");
      room.client?.close(1001, "Server shutdown");
    }
    rooms.clear();
  });

  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const pathname = url.pathname.replace(/\/+$/, "");
      if (pathname !== "/ws/remote") {
        socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      const key = req.headers["sec-websocket-key"];
      if (!key || typeof key !== "string") {
        socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      const rawCode = String(url.searchParams.get("code") || "").replace(/[^0-9]/g, "");
      const role = String(url.searchParams.get("role") || "").toLowerCase();
      if (rawCode.length !== 9 || (role !== "host" && role !== "client")) {
        socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      const accept = crypto.createHash("sha1").update(key + WS_MAGIC).digest("base64");
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
      );

      const ws = new MinimalWebSocket(socket, head);

      if (role === "host") {
        if (!rooms.has(rawCode) && rooms.size >= MAX_ROOMS) {
          ws.sendText({ type: "relay_error", error: "中继节点房间已满，请稍后再试" });
          ws.close(1013, "Relay busy");
          return;
        }
        const existing = rooms.get(rawCode);
        if (existing) {
          existing.client?.sendText({ type: "relay_peer_left" });
          existing.client?.close(1001, "Host reconnected");
          existing.host?.close(1000, "Replaced");
        }
        const room = { host: ws, client: null, createdAt: Date.now() };
        rooms.set(rawCode, room);
        ws.sendText({ type: "relay_registered", code: rawCode });

        ws.onMessage = (opcode, payload) => {
          if (opcode === 0x2 && room.client) {
            room.client.sendBinary(payload);
          }
        };
        ws.onClose = () => {
          if (rooms.get(rawCode) === room) {
            rooms.delete(rawCode);
            if (room.client) {
              room.client.sendText({ type: "relay_peer_left" });
              room.client.close(1001, "Host offline");
              room.client = null;
            }
          }
        };
      } else {
        const room = rooms.get(rawCode);
        if (!room || !room.host || room.host.closed) {
          ws.sendText({ type: "relay_error", error: "目标设备未在线或未开启允许被控" });
          ws.close(4004, "Host offline");
          return;
        }
        if (room.client && !room.client.closed) {
          ws.sendText({ type: "relay_error", error: "目标设备正在被其他主控端连接中" });
          ws.close(4009, "Room occupied");
          return;
        }
        room.client = ws;
        room.host.sendText({ type: "relay_paired" });
        ws.sendText({ type: "relay_paired" });

        ws.onMessage = (opcode, payload) => {
          if (opcode === 0x2 && room.host && !room.host.closed) {
            room.host.sendBinary(payload);
          }
        };
        ws.onClose = () => {
          if (room.client === ws) {
            room.client = null;
            if (room.host && !room.host.closed) {
              room.host.sendText({ type: "relay_peer_left" });
            }
          }
        };
      }
    } catch {
      try { socket.destroy(); } catch { /* ignore */ }
    }
  });

  return {
    getActiveRoomCount: () => rooms.size,
  };
}
