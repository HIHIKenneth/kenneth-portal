# LiteBox Hub（FileRelay + LiteRemote 中继 + 网页远控三合一）

零第三方依赖单容器 Node.js 服务，自带 FileRelay 同款深色网页端、剪贴板卡片、按需召唤回传、到期自动清理、9 位设备码远程中继（`/ws/remote`）、iPad / 手机网页远控（`/remote`）以及局域网自动发现（UDP `19831`），100% 兼容 macOS 与 Windows 版 LiteBox。

## 三步快速部署（绿联 / 飞牛 / 群晖 / Linux VPS 通用）

1. 解压本压缩包到你的 NAS 或服务器目录（例如 `/volume1/docker/filerelay-lite`）。
2. 打开 `docker-compose.yml`，把 `RELAY_PASSWORD` 改成你自己的强密码；如需外网同步与远程控制，按需配置：
   - **零域名一键免费公网**：将 `ENABLE_QUICK_TUNNEL` 改为 `true`（启动后自动获取 `https://*.trycloudflare.com`）。
   - **自有固定域名 / 已有反代**：填写 `PUBLIC_URL=https://你的域名`（如使用 Cloudflare Tunnel 也可同时填写 `CF_TUNNEL_TOKEN`）。
3. 在目录内执行：
   ```bash
   docker compose up -d --build
   ```
   > 若国内 NAS 拉取 `node:22-alpine` 较慢，可先在 NAS Docker 设置中配置镜像源，或将 `Dockerfile` 首行改为你可用的镜像代理前缀。

## 部署后如何使用（全局自动优先内网、跨网自动切外网）

- **方式一（最简单，局域网自动发现）**：打开 Mac / Windows 版 LiteBox → **「我的设备」** → 点击 **「扫描局域网（设备 + NAS）」**，点击拓扑图中自动出现的 NAS 节点并输入密码即可；若已配置 `PUBLIC_URL` 或开启 `ENABLE_QUICK_TUNNEL=true`，**扫描时会自动把内网 + 外网双地址一起带入**。
- **方式二（口令一键导入）**：浏览器打开 `http://<你的NAS内网IP>:8090` 登录，点击右上角 **「复制 LiteBox 连接口令」**（自动包含内网主地址 + 外网备用地址），粘贴到 LiteBox **「我的设备 → 粘贴口令一键导入」** 即可同时打通剪贴板同步与远程控制。
- **方式三（iPad / 手机浏览器远控）**：直接打开 `http://<NAS内网IP>:8090/remote` 或 `<外网HTTPS>/remote`，输入电脑 9 位设备码即可远控。
