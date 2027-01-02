# FileRelay Lite · LiteBox 配套轻量中转服务

零第三方依赖单文件 Node.js 服务，自带 FileRelay 同款深色网页端（支持剪贴板卡片视图、一键复制、原文件状态已存/未传、按需召唤回传、网页拖拽上传、到期自动清理），100% 兼容 macOS 与 Windows 版 LiteBox。

## 三步快速部署（绿联 / 飞牛 / 群晖 / Linux VPS 通用）

1. 解压本压缩包到你的 NAS 或服务器目录（例如 `/volume1/docker/filerelay-lite`）。
2. 打开 `docker-compose.yml`，把 `RELAY_PASSWORD` 改成你自己的强密码（也可调整端口 `8090` 与保留天数）。
3. 在目录内执行：
   ```bash
   docker compose up -d --build
   ```
4. 浏览器打开 `http://<你的NAS内网IP>:8090` 即可使用 FileRelay 网页端，点击顶部 **「复制 LiteBox 连接口令」**，粘贴到 Mac / Windows 版 LiteBox 的 **「剪贴板 → 跨设备同步 → 粘贴口令一键导入」** 即可完成配置！

## 外网访问（可选）
配合 Cloudflare Tunnel / FRP / Nginx 反代将 `8090` 暴露为 HTTPS 域名后，把该域名填入 LiteBox 的 **「外网备用」** 栏，即可实现回家自动走局域网、出门自动切外网同步。
