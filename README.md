# Kenneth Portal · 独立项目官网 & LiteBox 离线激活中心

零外部依赖的极简个人产品官网（基于 Node.js 22 原生 `node:http` + `node:sqlite` + `node:crypto`），用于统一展示并区分多个独立项目，同时提供 **LiteBox 100% 离线激活码自助签发与卡密管理后台**。

## 站点两级模块架构

- **顶层导航（按项目区分）**
  - `/` — 首页（项目总览）
  - `/projects/litebox` — LiteBox 桌面效率工具箱
    - `/projects/litebox` — 产品概览与下载
    - `/projects/litebox/store`（兼容 `/store`）— 获取兑换码（多套餐签发中心）
    - `/projects/litebox/activate`（兼容 `/activate`）— 绑定设备并生成离线激活码
    - `/projects/litebox/recover`（兼容 `/recover`）— 找回已绑定离线激活码（独立模块）
  - `/projects/album` — 私人云相册独立介绍页（仅介绍，不暴露私有访问地址）
  - `/projects/file-relay` — FileRelay 文件中转站独立介绍页（仅介绍，不暴露私有地址与源码）
- **运维与后台**
  - `/admin` — 管理员后台（密码登录保护，支持批量生成兑换码、按设备码人工直发、筛选核销记录、作废未用卡密）
  - `/healthz` — 健康检查接口

## 本地开发与测试

需要 Node.js 22+：

```bash
# 运行自动化端到端测试
node --test test/portal.test.mjs

# 本地启动预览
ADMIN_PASSWORD=devpass PRIVATE_KEY_PATH=~/.litebox-keys/litebox_p256_private.pem node --no-warnings server.mjs
```

## 安全说明

- ECDSA P-256 签名私钥（`litebox_p256_private.pem`）与 `.env` 管理员密码**严禁提交到 Git**；在容器内私钥仅以只读方式挂载在 `/secrets/litebox_p256_private.pem`。
- 同一枚兑换码首次绑定设备后永久锁定到该 `mid`；同一设备重复提交会幂等返回同一激活码，换其他设备将被 `409` 拦截。
- 管理员登录使用 `crypto.timingSafeEqual` 校验、`HttpOnly + SameSite=Strict` 会话 Cookie 以及单 IP 失败限流。
