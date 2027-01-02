import { LITEBOX_PLANS } from "./plans.mjs";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function liteBoxSubNav(activeSub) {
  const items = [
    { href: "/projects/litebox", label: "产品概览", key: "overview" },
    { href: "/projects/litebox/store", label: "获取兑换码", key: "store" },
    { href: "/projects/litebox/activate", label: "绑定激活", key: "activate" },
    { href: "/projects/litebox/recover", label: "找回激活码", key: "recover" },
  ];
  const links = items
    .map(
      (item) =>
        `<a class="subnav-link${activeSub === item.key ? " is-active" : ""}" href="${item.href}">${item.label}</a>`
    )
    .join("");
  return `
  <div class="subnav-bar">
    <div class="container subnav-inner">
      <span class="subnav-project">LiteBox</span>
      <span class="subnav-divider" aria-hidden="true">/</span>
      <nav class="subnav-links" aria-label="LiteBox 模块导航">
        ${links}
      </nav>
    </div>
  </div>`;
}

function layout(cfg, { title, activeNav = "", subNavHtml = "", description = "", bodyHtml, scripts = [] }) {
  const navItems = [
    { href: "/", label: "首页", key: "home" },
    { href: "/projects/litebox", label: "LiteBox", key: "litebox" },
    { href: "/projects/album", label: "私人相册", key: "album" },
    { href: "/projects/file-relay", label: "FileRelay", key: "file-relay" },
  ];

  const navHtml = navItems
    .map(
      (item) =>
        `<a class="nav-link${activeNav === item.key ? " is-active" : ""}" href="${item.href}">${item.label}</a>`
    )
    .join("");

  const allScripts = ["/public/site.js", ...scripts];
  const scriptTags = allScripts.map((src) => `<script src="${src}" defer></script>`).join("\n");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} · ${escapeHtml(cfg.siteName)}</title>
  <meta name="description" content="${escapeHtml(description || "Kenneth 独立项目与自托管工具官网")}" />
  <link rel="stylesheet" href="/public/style.css" />
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="/">
        <span class="brand-dot" aria-hidden="true"></span>
        <span>${escapeHtml(cfg.siteName)}</span>
      </a>
      <nav class="site-nav" aria-label="主导航">
        ${navHtml}
      </nav>
      <div id="navDevicePill" class="device-pill" hidden>
        <a id="navDeviceLink" href="/activate" title="当前已关联的 LiteBox 设备码，点击前往激活">
          <span class="device-pill-dot" aria-hidden="true"></span>
          <span class="device-pill-label">设备</span>
          <code id="navDeviceCode"></code>
        </a>
        <button type="button" id="navDeviceClear" class="device-pill-clear" title="清除当前记忆的设备码" aria-label="清除设备码">×</button>
      </div>
    </div>
  </header>
  ${subNavHtml}

  <main class="site-main">
    ${bodyHtml}
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-left">
        <span>© ${new Date().getFullYear()} ${escapeHtml(cfg.siteName)}</span>
        <span class="sep">·</span>
        <span>独立开发 · 轻量原生 · 注重隐私</span>
      </div>
      <div class="footer-links">
        <a href="/">首页</a>
        <a href="/projects/litebox">LiteBox</a>
        <a href="/projects/album">私人相册</a>
        <a href="/projects/file-relay">FileRelay</a>
        <a href="/admin" class="muted-link">管理后台</a>
      </div>
    </div>
  </footer>
  ${scriptTags}
</body>
</html>`;
}

export function renderHomePage(cfg) {
  const bodyHtml = `
  <section class="hero">
    <div class="container">
      <div class="eyebrow">独立项目与自托管产品集</div>
      <h1 class="hero-title">轻量、原生、<br />把控制权留给本地的小工具。</h1>
      <p class="hero-subtitle">
        这里汇总了我个人开发与长期自用的桌面工具与私有云服务。每个项目都保持极简克制——无广告、无订阅绑架、数据留在你自己的设备与 NAS 上。
      </p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="#projects">浏览全部项目</a>
        <a class="btn btn-secondary" href="/projects/litebox">进入 LiteBox 工具箱 →</a>
      </div>
    </div>
  </section>

  <section class="section" id="projects">
    <div class="container">
      <div class="section-head">
        <h2>全部项目</h2>
        <p class="section-desc">按项目独立分区，点击卡片进入对应介绍页或直达线上服务。</p>
      </div>

      <div class="project-grid">
        <article class="project-card">
          <div class="card-top">
            <div class="project-icon icon-blue" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
            </div>
            <span class="badge badge-blue">桌面端 · 100% 离线</span>
          </div>
          <h3>LiteBox 轻量工具箱</h3>
          <p class="card-desc">
            面向 macOS 与 Windows 的原生极简效率合集：把截图贴图与原图 OCR、平滑滚轮、剪贴板历史、菜单栏折叠与高清录屏收纳进一个超低占用的小工具。
          </p>
          <div class="tag-row">
            <span class="tag">截图免费送</span>
            <span class="tag">原图划词 OCR</span>
            <span class="tag">剪贴板跨端</span>
            <span class="tag">终身买断</span>
          </div>
          <div class="card-actions">
            <a class="btn btn-primary btn-sm" href="/projects/litebox">进入项目</a>
            <a class="btn btn-ghost btn-sm" href="/projects/litebox/store">兑换码</a>
            <a class="btn btn-ghost btn-sm" href="/projects/litebox/activate">激活</a>
            <a class="btn btn-ghost btn-sm" href="/projects/litebox/recover">找回</a>
          </div>
        </article>

        <article class="project-card">
          <div class="card-top">
            <div class="project-icon icon-rose" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
            </div>
            <span class="badge badge-rose">私有云 · 自托管</span>
          </div>
          <h3>私人云相册</h3>
          <p class="card-desc">
            运行在个人 NAS 上的私密影像与回忆空间。原图直存不压缩，按时间轴与相册整理日常点滴，通过加密隧道随时随地安全访问。
          </p>
          <div class="tag-row">
            <span class="tag">原图留存</span>
            <span class="tag">时光轴</span>
            <span class="tag">私密鉴权</span>
            <span class="tag">NAS 托管</span>
          </div>
          <div class="card-actions">
            <a class="btn btn-primary btn-sm" href="/projects/album">项目介绍</a>
            <span class="muted-small">私有部署 · 仅内部访问</span>
          </div>
        </article>

        <article class="project-card">
          <div class="card-top">
            <div class="project-icon icon-emerald" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v13"/><path d="m16 6-4-4-4 4"/><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M8 19h8"/></svg>
            </div>
            <span class="badge badge-emerald">私有云 · 跨端中转</span>
          </div>
          <h3>FileRelay 文件中转站</h3>
          <p class="card-desc">
            轻量高效的跨设备文件与剪贴板中转服务。支持按需传输、过期自动清理、目录实时同步分享，以及与 LiteBox 无缝对接的外网剪贴板同步。
          </p>
          <div class="tag-row">
            <span class="tag">按需拉取</span>
            <span class="tag">剪贴板卡片</span>
            <span class="tag">目录实时同步</span>
            <span class="tag">私有自托管</span>
          </div>
          <div class="card-actions">
            <a class="btn btn-primary btn-sm" href="/projects/file-relay">项目介绍</a>
            <span class="muted-small">私有部署 · 仅内部访问</span>
          </div>
        </article>
      </div>
    </div>
  </section>

  <section class="section section-muted">
    <div class="container">
      <div class="principles">
        <div class="principle">
          <h4>原生低占用</h4>
          <p>桌面端直接基于系统原生框架（macOS AppKit / Windows .NET WinForms）编写，告别臃肿套壳。</p>
        </div>
        <div class="principle">
          <h4>本地与隐私优先</h4>
          <p>LiteBox 离线运行零遥测；相册与文件中转全部运行在可控的自托管 NAS 节点。</p>
        </div>
        <div class="principle">
          <h4>简单透明</h4>
          <p>按需按模块终身解锁，无复杂账号绑定，通过非对称离线签名即可持久验证。</p>
        </div>
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: "首页",
    activeNav: "home",
    description: "Kenneth 独立开发项目首页：LiteBox 桌面工具箱、私人云相册、FileRelay 文件中转站。",
    bodyHtml,
  });
}

export function renderLiteBoxPage(cfg) {
  const bodyHtml = `
  <section class="sub-hero">
    <div class="container">
      <a class="back-link" href="/">← 返回项目首页</a>
      <div class="eyebrow">macOS & Windows · 100% 离线原生工具箱</div>
      <h1 class="sub-title">LiteBox 轻量工具箱</h1>
      <p class="hero-subtitle">
        把日常高频的 5 个桌面效率小工具合而为一：截图贴图与原图 OCR、独立鼠标平滑滚轮、剪贴板历史、菜单栏图标收纳、轻量化屏幕录制。全功能本地离线运行，截图永久免费。
      </p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="${escapeHtml(cfg.liteBoxMacDownloadUrl)}" target="_blank" rel="noopener">下载 macOS 版 (.dmg)</a>
        <a class="btn btn-secondary" href="${escapeHtml(cfg.liteBoxWinDownloadUrl)}" target="_blank" rel="noopener">下载 Windows 版 (.zip · 含一键安装)</a>
        <a class="btn btn-accent" href="/projects/litebox/store">获取兑换码 →</a>
      </div>
      <p class="field-hint">macOS 版适用于 Apple Silicon（macOS 14+）；Windows 版为免装运行库独立单文件包，解压后双击 <code>Install-LiteBox.bat</code> 即可一键安装。<a class="inline-link" href="${escapeHtml(cfg.liteBoxReleasesPageUrl)}" target="_blank" rel="noopener">查看全部版本发布页 ↗</a></p>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="section-head">
        <h2>八大内置模块</h2>
        <p class="section-desc">所有模块均支持独立开关与快捷键自定义；关闭后立即停用对应后台钩子与入口，零多余资源占用。</p>
      </div>

      <div class="feature-grid">
        <div class="feature-card">
          <div class="feature-top">
            <h3>截图与贴图 (LiteShot)</h3>
            <span class="badge badge-emerald">永久免费</span>
          </div>
          <p>窗口自动磁吸选区、标注（矩形/箭头/马赛克/可调透明荧光笔/文字/序号）、滚动长图拼接、置顶悬浮贴图，以及直接在截图画面上左键滑选复制的原图离线 OCR。</p>
        </div>

        <div class="feature-card">
          <div class="feature-top">
            <h3>平滑滚轮 (LiteScroll)</h3>
            <span class="badge badge-blue">macOS · 买断解锁</span>
          </div>
          <p>仅对独立鼠标生效的滚轮方向翻转与 120Hz 高刷平滑插值，完美透传触控板原生手势，不影响高回报率无线鼠标轮询，闲置 0% CPU。</p>
        </div>

        <div class="feature-card">
          <div class="feature-top">
            <h3>剪贴板历史 (LitePaste)</h3>
            <span class="badge badge-blue">双端 · 买断解锁</span>
          </div>
          <p>快捷键随时呼出贴边侧栏，按天自定义留存周期，实时检索与分组收藏。可选对接自建 FileRelay 中转站，实现按需传输的跨端文件与文本同步。</p>
        </div>

        <div class="feature-card">
          <div class="feature-top">
            <h3>菜单栏管理 (LiteBar)</h3>
            <span class="badge badge-blue">macOS · 买断解锁</span>
          </div>
          <p>一键折叠收纳冗杂的顶部菜单栏图标，点击「…」在刘海屏下方弹出悬浮展开胶囊栏，支持始终隐藏与快速展开。</p>
        </div>

        <div class="feature-card">
          <div class="feature-top">
            <h3>屏幕录制 (LiteRec)</h3>
            <span class="badge badge-blue">双端 · 买断解锁</span>
          </div>
          <p>全屏、自定义区域、指定应用或窗口高清录制，支持系统内录声音与麦克风混音，并可直接从截图工具栏一键切换录屏当前选区。</p>
        </div>

        <div class="feature-card">
          <div class="feature-top">
            <h3>右键增强 (LiteMenu)</h3>
            <span class="badge badge-blue">macOS · 买断解锁</span>
          </div>
          <p>原生访达扩展：文件夹内右键一键「返回上一层」、新建 TXT/Markdown/Word/Excel/PPT 及自定义模板、Windows 式复制剪切粘贴、发送到常用目录与彻底删除。</p>
        </div>

        <div class="feature-card">
          <div class="feature-top">
            <h3>Markdown 阅读器 (LiteMD)</h3>
            <span class="badge badge-blue">macOS · 买断解锁</span>
          </div>
          <p>告别笨重 IDE：双击 .md 文件秒开带格式阅读视图，自带源文行号、目录大纲、代码块一键复制、实时分栏与编辑视图，支持一键设为系统默认 .md 打开程序。</p>
        </div>

        <div class="feature-card">
          <div class="feature-top">
            <h3>远程控制 (LiteRemote)</h3>
            <span class="badge badge-blue">双端 · 买断解锁</span>
          </div>
          <p>低延迟远程桌面控制：支持局域网 / Tailscale 直连与 9 位设备码中继、硬件 H.264 串流、防窥隐私屏、多屏切换、悬浮球与一键生成 Agent CLI 接管接口。</p>
        </div>

        <div class="feature-card">
          <div class="feature-top">
            <h3>应用启动台 (LiteLaunch)</h3>
            <span class="badge badge-blue">macOS · 买断解锁</span>
          </div>
          <p>原生 120Hz 经典 macOS 全屏/窗口化启动台：支持拖拽合并文件夹、拼音首字母秒搜、自定义网格与图标大小、右键卸载，以及一键导入系统旧版 Launchpad 布局。</p>
        </div>
      </div>
    </div>
  </section>

  <section class="section section-muted">
    <div class="container">
      <div class="section-head">
        <h2>离线授权说明</h2>
        <p class="section-desc">不强制注册账号、不需要联网校验，把离线软件应有的纯粹体验做到位。</p>
      </div>
      <div class="pricing-grid">
        <div class="price-card">
          <div class="price-label">基础版</div>
          <div class="price-value">永久免费</div>
          <ul class="check-list">
            <li>LiteShot 截图、标注、贴图、原图 OCR 永久免费</li>
            <li>其余付费模块开箱即享 14 天免登录本地完整试用</li>
            <li>无需注册账号，App 自身零外网请求</li>
          </ul>
        </div>
        <div class="price-card price-card-highlight">
          <div class="price-label">单模块 / 全功能买断</div>
          <div class="price-value">一次买断 · 终身有效</div>
          <ul class="check-list">
            <li>按需只买自己用得到的模块，或一次打包全功能</li>
            <li>采用 ECDSA P-256 离线签名，绑定本机设备码永久有效</li>
            <li>多张单模块激活码自动叠加合并，凭兑换码随时找回</li>
          </ul>
          <div class="price-cta">
            <a class="btn btn-primary" href="/projects/litebox/store">获取兑换码</a>
            <a class="btn btn-secondary" href="/projects/litebox/activate">绑定激活</a>
            <a class="btn btn-ghost" href="/projects/litebox/recover">找回激活码</a>
          </div>
        </div>
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: "LiteBox 轻量工具箱",
    activeNav: "litebox",
    subNavHtml: liteBoxSubNav("overview"),
    description: "LiteBox 轻量原生桌面效率工具箱（macOS / Windows）：截图贴图、原图 OCR、平滑滚轮、剪贴板历史、菜单栏收纳与屏幕录制。",
    bodyHtml,
  });
}

export function renderStorePage(cfg, { selfClaimEnabled, initialMid = "", initialPlatform = "" }) {
  const carryQuery = new URLSearchParams();
  if (initialMid) carryQuery.set("mid", initialMid);
  if (initialPlatform) carryQuery.set("platform", initialPlatform);
  const activateHref = carryQuery.toString()
    ? `/projects/litebox/activate?${carryQuery.toString()}`
    : "/projects/litebox/activate";

  const cardsHtml = LITEBOX_PLANS.map((plan) => {
    const origPriceHtml = plan.originalPrice
      ? `<span class="price-original">¥${plan.originalPrice}</span>`
      : "";
    const listHtml = plan.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("");
    return `
      <article class="plan-card${plan.highlight ? " is-featured" : ""}">
        <div class="plan-head">
          <span class="badge ${plan.highlight ? "badge-blue" : "badge-emerald"}">${escapeHtml(plan.badge)}</span>
          <span class="muted-small">${escapeHtml(plan.platforms)}</span>
        </div>
        <h3>${escapeHtml(plan.name)}</h3>
        <div class="plan-price-row">
          <span class="plan-price">¥${plan.price}</span>
          ${origPriceHtml}
          <span class="plan-billing">${escapeHtml(plan.billingLabel)}</span>
        </div>
        <p class="card-desc">${escapeHtml(plan.summary)}</p>
        <ul class="check-list">
          ${listHtml}
        </ul>
        <div class="plan-footer">
          ${
            selfClaimEnabled
              ? `<button type="button" class="btn ${plan.highlight ? "btn-accent" : "btn-primary"} btn-block" data-claim-plan="${escapeHtml(plan.id)}">点击立即签发兑换码</button>`
              : `<button type="button" class="btn btn-secondary btn-block" disabled>暂未开放自助领取</button>`
          }
        </div>
      </article>`;
  }).join("");

  const bodyHtml = `
  <section class="sub-hero sub-hero-compact">
    <div class="container">
      <div class="eyebrow">LiteBox · 按模块终身买断（现版本点击即发）</div>
      <h1 class="sub-title">获取兑换码</h1>
      <p class="hero-subtitle">
        选择你需要解锁的模块套餐，点击按钮即可实时签发一枚专属兑换码（<code>LBX-...</code>）。拿到兑换码后，前往「绑定激活」即可生成永久离线激活码。
      </p>
      <div class="hero-actions">
        <a class="btn btn-secondary btn-sm" href="${escapeHtml(activateHref)}">已有兑换码？直接去绑定激活 →</a>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div id="dynamicMidBanner" class="notice notice-info" hidden></div>
      <div class="notice notice-info">
        <strong>说明：</strong>LiteShot 截图、贴图与原图 OCR <strong>永久免费（无需兑换码）</strong>；以下定价为首发暂定价格，当前试运行阶段支持<strong>一键免支付点击即发</strong>，方便体验与分发，后续可直接平滑切换在线支付回调。
      </div>

      <div id="claimError" class="form-msg is-error" hidden></div>

      <div id="claimResultPanel" class="panel result-panel" hidden>
        <div class="result-head">
          <div>
            <span class="badge badge-emerald">兑换码已签发</span>
            <h3 id="claimedPlanName">已生成专属兑换码</h3>
          </div>
          <div class="result-actions">
            <button type="button" id="copyClaimedCodeBtn" class="btn btn-secondary btn-sm">一键复制兑换码</button>
            <a id="goActivateWithCodeLink" class="btn btn-accent btn-sm" href="${escapeHtml(activateHref)}">带着兑换码去绑定激活 →</a>
          </div>
        </div>

        <div class="claimed-code-box">
          <code id="claimedCode"></code>
        </div>
        <p class="field-hint">解锁模块：<span id="claimedFeatures"></span>。请妥善保存此兑换码，重装系统后仍可凭它找回同设备的离线激活码。</p>
      </div>

      <div class="store-grid">
        ${cardsHtml}
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: "LiteBox · 获取兑换码",
    activeNav: "litebox",
    subNavHtml: liteBoxSubNav("store"),
    description: "按套餐选择并一键签发 LiteBox 模块兑换码，支持全家桶终身版与各单模块独立买断。",
    bodyHtml,
    scripts: ["/public/store.js"],
  });
}

export function renderActivatePage(cfg, { signingReady, initialMid, initialPlatform, initialFeature, initialCode = "" }) {
  const storeQuery = new URLSearchParams();
  if (initialMid) storeQuery.set("mid", initialMid);
  if (initialPlatform) storeQuery.set("platform", initialPlatform);
  const qs = storeQuery.toString();
  const storeHref = qs ? `/projects/litebox/store?${qs}` : "/projects/litebox/store";
  const recoverHref = qs ? `/projects/litebox/recover?${qs}` : "/projects/litebox/recover";

  const signingWarn = !signingReady
    ? `<div class="notice notice-warn">提示：服务端尚未挂载签名私钥，当前暂无法自助签发激活码，请联系站长完成配置。</div>`
    : "";

  const bodyHtml = `
  <section class="sub-hero sub-hero-compact">
    <div class="container">
      <div class="eyebrow">LiteBox · ECDSA P-256 离线签名</div>
      <h1 class="sub-title">绑定设备并生成离线激活码</h1>
      <p class="hero-subtitle">
        将兑换码绑定至你的 12 位本机设备码，立即签发专属离线激活码（<code>LBX1...</code>）。复制粘贴回 LiteBox 即可永久解锁。
      </p>
    </div>
  </section>

  <section class="section">
    <div class="container narrow">
      <div id="dynamicMidBanner" class="notice notice-info"${initialMid ? "" : " hidden"}>${
        initialMid
          ? `<strong>已自动关联设备码：</strong><code>${escapeHtml(initialMid)}</code>${
              initialPlatform ? `（${escapeHtml(initialPlatform)}）` : ""
            }${initialFeature ? ` · 目标模块：${escapeHtml(initialFeature)}` : ""}，全站表单已自动填充。`
          : ""
      }</div>
      ${signingWarn}

      <div class="panel">
        <form id="redeemForm" class="form-stack">
          <div class="field">
            <label for="redeemCode">兑换码</label>
            <input id="redeemCode" name="code" type="text" autocomplete="off" spellcheck="false" data-autofill-code="1"
              value="${escapeHtml(initialCode)}" placeholder="例如 LBX-A7K9-M2P4-Q8R3" required />
            <p class="field-hint">还没有兑换码？<a class="inline-link" href="${escapeHtml(storeHref)}">前往「获取兑换码」一键领取 →</a></p>
          </div>

          <div class="field">
            <label for="deviceMid">本机设备码（12 位）</label>
            <input id="deviceMid" name="mid" type="text" autocomplete="off" spellcheck="false" data-autofill-mid="1"
              value="${escapeHtml(initialMid)}" placeholder="在 LiteBox → 授权与激活 页面复制，例如 LBX4-9K2P-7M8Q" required />
          </div>

          <input id="platformInput" type="hidden" data-autofill-platform="1" value="${escapeHtml(initialPlatform || "unknown")}" />

          <div class="form-footer">
            <button id="redeemSubmit" class="btn btn-primary" type="submit">生成离线激活码</button>
            <a class="btn btn-ghost btn-sm" href="${escapeHtml(recoverHref)}">已绑定过？去「找回激活码」→</a>
          </div>
          <div id="redeemError" class="form-msg is-error" hidden></div>
        </form>
      </div>

      <div id="resultPanel" class="panel result-panel" hidden>
        <div class="result-head">
          <div>
            <span class="badge badge-emerald" id="resultBadge">签发成功</span>
            <h3 id="resultTitle">你的专属离线激活码已生成</h3>
          </div>
          <div class="result-actions">
            <button type="button" id="copyTokenBtn" class="btn btn-primary btn-sm">一键复制激活码</button>
            <button type="button" id="downloadLicenseBtn" class="btn btn-secondary btn-sm">保存 .liteboxlicense</button>
          </div>
        </div>

        <div class="meta-grid">
          <div><span class="meta-label">绑定设备码</span><code id="resMid"></code></div>
          <div><span class="meta-label">解锁模块</span><span id="resFeatures"></span></div>
        </div>

        <textarea id="resToken" class="token-box" readonly rows="4"></textarea>
        <div id="extraLicensesWrap" class="extra-licenses" hidden></div>

        <ol class="steps-list">
          <li>点击上方「一键复制激活码」。</li>
          <li>回到 LiteBox 客户端，打开左侧「授权与激活」页面。</li>
          <li>将激活码粘贴到输入框中，点击「立即离线激活」即可永久生效。</li>
        </ol>
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: "LiteBox · 绑定激活",
    activeNav: "litebox",
    subNavHtml: liteBoxSubNav("activate"),
    description: "凭兑换码与本机设备码自助生成 LiteBox 离线激活码（ECDSA P-256 本地签名，无需客户端联网）。",
    bodyHtml,
    scripts: ["/public/activate.js"],
  });
}

export function renderRecoverPage(cfg, { initialMid, initialPlatform }) {
  const carryQuery = new URLSearchParams();
  if (initialMid) carryQuery.set("mid", initialMid);
  if (initialPlatform) carryQuery.set("platform", initialPlatform);
  const qs = carryQuery.toString();
  const activateHref = qs ? `/projects/litebox/activate?${qs}` : "/projects/litebox/activate";

  const bodyHtml = `
  <section class="sub-hero sub-hero-compact">
    <div class="container">
      <div class="eyebrow">LiteBox · 已购授权自助找回</div>
      <h1 class="sub-title">找回离线激活码</h1>
      <p class="hero-subtitle">
        重装系统、清空本地数据或遗失离线激活码时，凭本机设备码即可一键找回该设备绑定的全部离线激活码，或按具体兑换码精准找回。
      </p>
    </div>
  </section>

  <section class="section">
    <div class="container narrow">
      <div id="dynamicMidBanner" class="notice notice-info"${initialMid ? "" : " hidden"}>${
        initialMid
          ? `<strong>已自动关联设备码：</strong><code>${escapeHtml(initialMid)}</code>${
              initialPlatform ? `（${escapeHtml(initialPlatform)}）` : ""
            }，可直接点击下方按钮一键找回该设备的全部离线激活码。`
          : ""
      }</div>

      <div class="panel">
        <form id="recoverForm" class="form-stack">
          <div class="field">
            <label for="recoverMid">本机设备码（12 位，可按设备码直接找回全部已绑定授权）</label>
            <input id="recoverMid" name="mid" type="text" autocomplete="off" spellcheck="false" data-autofill-mid="1"
              value="${escapeHtml(initialMid)}" placeholder="在 LiteBox → 授权与激活 页面复制，例如 LBX4-9K2P-7M8Q" />
          </div>

          <div class="field">
            <label for="recoverCode">已使用的兑换码（选填）</label>
            <input id="recoverCode" name="code" type="text" autocomplete="off" spellcheck="false"
              placeholder="留空则按设备码找回该机全部授权；填写则精准查找该枚卡密" />
            <p class="field-hint">离线激活码与硬件设备码绑定，按本机设备码找回同样安全可靠。</p>
          </div>

          <div class="form-footer">
            <button id="recoverSubmit" class="btn btn-primary" type="submit">找回离线激活码</button>
            <a class="btn btn-ghost btn-sm" href="${escapeHtml(activateHref)}">有新兑换码？去「绑定激活」→</a>
          </div>
          <div id="recoverError" class="form-msg is-error" hidden></div>
        </form>
      </div>

      <div id="resultPanel" class="panel result-panel" hidden>
        <div class="result-head">
          <div>
            <span class="badge badge-emerald" id="resultBadge">已找回激活码</span>
            <h3 id="resultTitle">已取回对应的离线激活码</h3>
          </div>
          <div class="result-actions">
            <button type="button" id="copyTokenBtn" class="btn btn-primary btn-sm">一键复制激活码</button>
            <button type="button" id="downloadLicenseBtn" class="btn btn-secondary btn-sm">保存 .liteboxlicense</button>
          </div>
        </div>

        <div class="meta-grid">
          <div><span class="meta-label">绑定设备码</span><code id="resMid"></code></div>
          <div><span class="meta-label">解锁模块</span><span id="resFeatures"></span></div>
        </div>

        <textarea id="resToken" class="token-box" readonly rows="4"></textarea>
        <div id="extraLicensesWrap" class="extra-licenses" hidden></div>

        <ol class="steps-list">
          <li>点击上方「一键复制激活码」（如有多份单模块授权，可依次复制导入自动叠加）。</li>
          <li>回到 LiteBox 客户端，打开左侧「授权与激活」页面。</li>
          <li>粘贴激活码并点击「立即离线激活」即可恢复永久解锁。</li>
        </ol>
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: "LiteBox · 找回激活码",
    activeNav: "litebox",
    subNavHtml: liteBoxSubNav("recover"),
    description: "凭本机设备码或原兑换码自助找回已绑定的 LiteBox 离线激活码。",
    bodyHtml,
    scripts: ["/public/activate.js"],
  });
}

export function renderAlbumPage(cfg) {
  const bodyHtml = `
  <section class="sub-hero">
    <div class="container">
      <a class="back-link" href="/">← 返回项目首页</a>
      <div class="eyebrow">私有云 · NAS 自托管</div>
      <h1 class="sub-title">私人云相册</h1>
      <p class="hero-subtitle">
        为家庭与个人打造的私密影像与回忆空间。所有照片与视频原图保存在自有 NAS 存储卷中，不经过第三方网盘压缩与审查，通过独立域名随时随地流畅浏览。
      </p>
      <div class="hero-actions">
        <a class="btn btn-secondary" href="/">← 返回全部项目</a>
      </div>
      <p class="field-hint">该服务为个人私密自托管项目，不对外公开访问地址。</p>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="feature-grid">
        <div class="feature-card">
          <h3>原图完整保留</h3>
          <p>照片与视频直接落盘于本地 NAS 大容量阵列，保留原始分辨率与拍摄元数据，避免公有云限速与画质二次压缩。</p>
        </div>
        <div class="feature-card">
          <h3>时光轴与回忆浏览</h3>
          <p>按时间线整理日常点滴，兼顾手机与桌面端自适应浏览体验，随时回看重要时刻。</p>
        </div>
        <div class="feature-card">
          <h3>私密鉴权与外网直达</h3>
          <p>开启独立账号密码鉴权，通过加密 HTTPS 隧道安全穿透，无需安装客户端或记忆端口号。</p>
        </div>
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: "私人云相册",
    activeNav: "album",
    description: "自托管于个人 NAS 的私人云相册服务介绍与访问入口。",
    bodyHtml,
  });
}

export function renderFileRelayPage(cfg) {
  const bodyHtml = `
  <section class="sub-hero">
    <div class="container">
      <a class="back-link" href="/">← 返回项目首页</a>
      <div class="eyebrow">私有自托管 · 跨端文件与剪贴板中转</div>
      <h1 class="sub-title">FileRelay 文件中转站</h1>
      <p class="hero-subtitle">
        面向多设备协同的极速文件中转与剪贴板同步服务。支持按项目隔离、到期自动清理、目录实时同步分享，并原生对接 LiteBox 实现「复制仅留记录、需要时再按需传输」的轻量外网剪贴板。
      </p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="/deploy">NAS / 服务器自建部署指引 & 下载部署包</a>
        <a class="btn btn-secondary" href="/">← 返回全部项目</a>
      </div>
      <p class="field-hint">无 NAS 用户可直接在 LiteBox 剪贴板设置中一键启动内置本机服务；有 NAS / Linux 服务器用户可前往部署页下载轻量开源部署包。</p>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="feature-grid">
        <div class="feature-card">
          <h3>按需传输，拒绝无谓带宽消耗</h3>
          <p>配合 LiteBox 使用时，A 设备复制大文件先只同步元数据记录；只有 B 设备真正点击粘贴/下载时才自动触发回传与中转，已存文件直接复用。</p>
        </div>
        <div class="feature-card">
          <h3>剪贴板卡片与一键复制</h3>
          <p>网页端与接收分享页直接以人类可读的剪贴板卡片展示文本与原文件状态（已存 / 未传），告别满屏 JSON。</p>
        </div>
        <div class="feature-card">
          <h3>目录分享实时同步</h3>
          <p>已分享的项目目录后续新增文件时，接收方刷新即可实时获取最新内容，过期时间与 LiteBox 本地保留天数保持一致。</p>
        </div>
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: "FileRelay 文件中转站",
    activeNav: "file-relay",
    description: "FileRelay 跨设备文件与剪贴板中转站项目介绍与轻量自建部署入口。",
    bodyHtml,
  });
}

export function renderDeployPage(cfg) {
  const origin = cfg.siteDomain && cfg.siteDomain !== "example.com"
    ? `https://${cfg.siteDomain}`
    : "https://kennethserver.xyz";
  const bundleUrl = `${origin}/downloads/filerelay-lite-deploy.zip`;
  const deployUrl = `${origin}/deploy`;

  const aiPrompt = `请帮我在我的 NAS 或 Linux 服务器上部署 LiteBox 统一互联中继服务（LiteBox Hub：单容器同时提供 FileRelay 剪贴板/文件中转 + 同款网页端 / + LiteRemote 9位码远程中继 /ws/remote + iPad 网页远控 /remote + 局域网自动发现 UDP 19831）。

要求与步骤：
1. 从公开部署包下载并解压：${bundleUrl}（部署说明页：${deployUrl}）。
2. 询问我目标服务器的部署目录、映射端口（默认 8090）、管理员账号（默认 admin）、强密码，以及外网访问方式（三选一：① 仅内网；② 零域名一键开启免费公网穿透 ENABLE_QUICK_TUNNEL=true；③ 填写我自己的外网 HTTPS 域名 PUBLIC_URL，如有 Cloudflare Tunnel Token 则一并填 CF_TUNNEL_TOKEN）。
3. 修改 docker-compose.yml 对应环境变量并执行 docker compose up -d --build 启动服务（若国内拉取 node:22-alpine 较慢，先协助配置镜像源或代理前缀）。
4. 调用 GET http://<服务器IP>:<端口>/api/hub/info 与 GET http://<服务器IP>:<端口>/api/v1/ping（带 X-Relay-Username、X-Relay-Password、X-Relay-Project: litebox-clipboard）验证服务和外网地址均已就绪。
5. 部署完成后，帮我生成一串包含内网 + 外网双地址的 LiteBox 统一连接口令：litebox-relay://<base64url>，JSON 格式为 {"v":1,"url":"http://<内网IP>:<端口>","fallbackUrl":"<外网HTTPS地址或空>","username":"<账号>","password":"<密码>","project":"litebox-clipboard"}，让我直接粘贴进 LiteBox「我的设备 → 粘贴口令一键导入」（或直接点「扫描局域网」自动发现并带入内外网双地址），一次性打通剪贴板同步与远程控制。`;

  const dockerCmd = `mkdir -p filerelay-lite && cd filerelay-lite
curl -fsSL ${bundleUrl} -o filerelay-lite-deploy.zip
unzip -o filerelay-lite-deploy.zip
# 修改 docker-compose.yml：
#   1) 必改：RELAY_PASSWORD=你的强密码
#   2) 选配外网：设 ENABLE_QUICK_TUNNEL=true（免登录免费公网 HTTPS），或填 PUBLIC_URL=https://你的域名
docker compose up -d --build`;

  const bodyHtml = `
  <section class="sub-hero sub-hero-compact">
    <div class="container">
      <a class="back-link" href="/projects/file-relay">← 返回 FileRelay 介绍</a>
      <div class="eyebrow">LiteBox Hub · 剪贴板中转 + 远程中继 + 网页远控三合一</div>
      <h1 class="sub-title">LiteBox 统一互联中心部署指引</h1>
      <p class="hero-subtitle">
        只需在 LiteBox「我的设备」绑定一次，剪贴板同步、文件中转、电脑远程控制与 iPad <code>/remote</code> 网页远控全部共用同一套连接！无 NAS 可在电脑本机一键开启；有 NAS / VPS 可下载下方一体部署包或复制 AI Prompt 自动装好。
      </p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="/downloads/filerelay-lite-deploy.zip" download>下载 LiteBox Hub 一体部署包 (.zip)</a>
        <button type="button" id="copyAiPromptBtn" class="btn btn-secondary">✨ 一键复制 AI 部署 Prompt</button>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="feature-grid">
        <div class="feature-card">
          <div class="feature-top">
            <h3>方案 A：无 NAS · 本机一键启动</h3>
            <span class="badge badge-emerald">零部署推荐</span>
          </div>
          <p>在任意一台电脑打开 LiteBox → <strong>我的设备 → 本机互联服务</strong>，勾选开启即可提供剪贴板同步、FileRelay 网页端与 <code>/remote</code> 网页远控；勾选下方<strong>「外网 HTTPS 穿透」</strong>还可一键生成免费公网地址（或绑定固定 Token）。其他设备点击<strong>「扫描局域网」</strong>或<strong>「粘贴口令一键导入」</strong>即可自动带入内网 + 外网双地址，全局内网优先、跨网自动切外网。</p>
        </div>
        <div class="feature-card">
          <div class="feature-top">
            <h3>方案 B：NAS / 服务器自建</h3>
            <span class="badge badge-blue">24h 在线 + 双网自动发现</span>
          </div>
          <p>单容器纯 Node.js 零依赖（绿联 / 飞牛 / 群晖 / Linux VPS 通用），支持在 <code>docker-compose.yml</code> 中直接填 <code>PUBLIC_URL</code> 或设 <code>ENABLE_QUICK_TUNNEL=true</code> 一键开启免费外网穿透。启动后在 LiteBox <strong>「我的设备」</strong>点击扫描即可自动发现 NAS 并<strong>同时带入内网 + 外网双地址</strong>，全端优先走内网、出门自动切外网。</p>
        </div>
      </div>

      <div class="panel" style="margin-top:24px">
        <div class="result-head">
          <div>
            <span class="badge badge-blue">推荐给不懂 Docker 的用户</span>
            <h3>复制 Prompt 给 AI，自动完成部署</h3>
          </div>
          <div class="result-actions">
            <a class="btn btn-secondary btn-sm" href="/downloads/filerelay-lite-deploy.zip" download>下载部署包 (.zip)</a>
          </div>
        </div>
        <p class="section-desc">将下方提示词直接粘贴给 Antigravity、Cursor、Claude 或 ChatGPT，告诉它你的 NAS/服务器 SSH 或 Docker 面板信息，AI 会自动下载部署包、配置密码并输出 LiteBox 一键导入口令。</p>
        <textarea id="aiPromptBox" class="token-box" readonly rows="8">${escapeHtml(aiPrompt)}</textarea>
      </div>

      <div class="panel" style="margin-top:20px">
        <div class="result-head">
          <div>
            <h3>手动 Docker Compose 三步部署</h3>
          </div>
          <div class="result-actions">
            <button type="button" id="copyDockerCmdBtn" class="btn btn-secondary btn-sm">复制部署命令</button>
          </div>
        </div>
        <textarea id="dockerCmdBox" class="token-box" readonly rows="6">${escapeHtml(dockerCmd)}</textarea>
        <p class="field-hint">
          启动后有两种极简接入方式：① 打开 LiteBox <strong>「我的设备」→「扫描局域网（设备 + NAS）」</strong>，拓扑图自动发现 NAS 并<strong>同步带入内网与外网地址</strong>，输入密码即完成绑定；② 浏览器打开 <code>http://&lt;NAS内网IP&gt;:8090</code> 点顶部「复制 LiteBox 连接口令」一键导入。<br />
          💡 <strong>绿联 / 飞牛 / 群晖提示：</strong>若图形化 Docker 面板直接新建项目，可将压缩包解压到 NAS 目录后导入 <code>docker-compose.yml</code>；若国内拉取 <code>node:22-alpine</code> 较慢，请先在 NAS Docker 设置中配置镜像源。
        </p>
      </div>

      <div class="panel" style="margin-top:20px">
        <h3>LiteBox 一键连接口令生成器</h3>
        <p class="section-desc">在本地浏览器纯前端生成 <code>litebox-relay://...</code>（不上传密码到任何服务器），生成后到 LiteBox <strong>「我的设备 → 粘贴口令一键导入」</strong>即可自动填好内网主地址 + 外网备用地址，剪贴板同步与远程控制共用。</p>
        <form id="inviteGenForm" class="form-stack">
          <div class="two-col">
            <div class="field">
              <label for="invUrl">内网 / 主地址</label>
              <input id="invUrl" type="url" placeholder="http://192.168.x.x:8090" required />
            </div>
            <div class="field">
              <label for="invFallback">外网备用地址（选填）</label>
              <input id="invFallback" type="url" placeholder="https://relay.yourdomain.com" />
            </div>
          </div>
          <div class="two-col">
            <div class="field">
              <label for="invUser">账号</label>
              <input id="invUser" type="text" value="admin" required />
            </div>
            <div class="field">
              <label for="invPass">访问密码</label>
              <input id="invPass" type="password" placeholder="你在 docker-compose.yml 中设置的密码" required />
            </div>
          </div>
          <div class="field">
            <label for="invProj">项目名</label>
            <input id="invProj" type="text" value="litebox-clipboard" required />
          </div>
          <button type="submit" class="btn btn-primary">生成并复制 LiteBox 连接口令</button>
          <div id="inviteOutWrap" hidden>
            <div class="output-bar">
              <span>已生成一键导入口令：</span>
              <button type="button" id="copyInviteOutBtn" class="btn btn-secondary btn-sm">复制口令</button>
            </div>
            <textarea id="inviteOutBox" class="token-box" readonly rows="3"></textarea>
          </div>
        </form>
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: "FileRelay Lite 自建部署指引",
    activeNav: "file-relay",
    description: "LiteBox 配套 FileRelay Lite 轻量文件与剪贴板中转站自建部署包下载与 AI 一键部署指引。",
    bodyHtml,
    scripts: ["/public/deploy.js"],
  });
}

export function renderAdminPage(cfg, { authenticated, signingReady, adminConfigured }) {
  const loginSection = `
    <div class="panel narrow-card">
      <h2>管理员登录</h2>
      <p class="section-desc">用于批量生成 LiteBox 兑换码、查看核销绑定记录及人工直接签发离线激活码。</p>
      ${
        !adminConfigured
          ? `<div class="notice notice-warn">服务端未配置 <code>ADMIN_PASSWORD</code> 环境变量，管理后台已锁定。</div>`
          : ""
      }
      <form id="adminLoginForm" class="form-stack">
        <div class="field">
          <label for="adminPassword">管理员密码</label>
          <input id="adminPassword" type="password" autocomplete="current-password" required />
        </div>
        <button class="btn btn-primary" type="submit">登录后台</button>
        <div id="adminLoginError" class="form-msg is-error" hidden></div>
      </form>
    </div>`;

  const dashboardSection = `
    <div class="admin-top">
      <div>
        <h2>LiteBox 授权与卡密后台</h2>
        <p class="section-desc">签名状态：${
          signingReady
            ? '<span class="badge badge-emerald">P-256 私钥已就绪</span>'
            : '<span class="badge badge-rose">未挂载私钥</span>'
        }</p>
      </div>
      <div class="admin-top-actions">
        <button type="button" id="refreshAdminBtn" class="btn btn-secondary btn-sm">刷新数据</button>
        <button type="button" id="logoutBtn" class="btn btn-ghost btn-sm">退出登录</button>
      </div>
    </div>

    <div class="stats-grid" id="statsGrid">
      <div class="stat-card"><span class="stat-label">总兑换码</span><strong id="statTotal">-</strong></div>
      <div class="stat-card"><span class="stat-label">待核销</span><strong id="statUnused">-</strong></div>
      <div class="stat-card"><span class="stat-label">已绑定核销</span><strong id="statRedeemed">-</strong></div>
      <div class="stat-card"><span class="stat-label">人工直发</span><strong id="statDirect">-</strong></div>
    </div>

    <div class="admin-forms-grid">
      <div class="panel">
        <h3>批量生成兑换码</h3>
        <form id="genCodesForm" class="form-stack">
          <div class="field">
            <label>授权模块</label>
            <div class="checkbox-grid" id="genFeaturesGroup">
              <label class="check-pill"><input type="checkbox" value="all" checked /> 全功能打包</label>
              <label class="check-pill"><input type="checkbox" value="scroll" /> 平滑滚轮</label>
              <label class="check-pill"><input type="checkbox" value="paste" /> 剪贴板历史</label>
              <label class="check-pill"><input type="checkbox" value="bar" /> 菜单栏管理</label>
              <label class="check-pill"><input type="checkbox" value="rec" /> 屏幕录制</label>
              <label class="check-pill"><input type="checkbox" value="menu" /> 右键增强</label>
              <label class="check-pill"><input type="checkbox" value="md" /> MD 阅读器</label>
              <label class="check-pill"><input type="checkbox" value="remote" /> 远程控制</label>
              <label class="check-pill"><input type="checkbox" value="launch" /> 应用启动台</label>
            </div>
          </div>
          <div class="two-col">
            <div class="field">
              <label for="genCount">数量（1-100）</label>
              <input id="genCount" type="number" min="1" max="100" value="5" required />
            </div>
            <div class="field">
              <label for="genChannel">发放渠道（选填）</label>
              <input id="genChannel" type="text" placeholder="如 爱发电 / 闲鱼 / 微信" />
            </div>
          </div>
          <div class="field">
            <label for="genNote">备注（选填）</label>
            <input id="genNote" type="text" placeholder="如 首批上架卡密 / 朋友赠送" />
          </div>
          <button class="btn btn-primary" type="submit">生成兑换码</button>
          <div id="genMsg" class="form-msg" hidden></div>
          <div id="genOutputWrap" hidden>
            <div class="output-bar">
              <span>本次新生成：</span>
              <button type="button" id="copyGenCodesBtn" class="btn btn-secondary btn-sm">全部复制</button>
            </div>
            <textarea id="genOutput" class="token-box" readonly rows="4"></textarea>
          </div>
        </form>
      </div>

      <div class="panel">
        <h3>按设备码直接签发（免卡密）</h3>
        <form id="directIssueForm" class="form-stack">
          <div class="field">
            <label for="directMid">用户设备码（12 位）</label>
            <input id="directMid" type="text" placeholder="例如 LBX4-9K2P-7M8Q" required />
          </div>
          <div class="field">
            <label>授权模块</label>
            <div class="checkbox-grid" id="directFeaturesGroup">
              <label class="check-pill"><input type="checkbox" value="all" checked /> 全功能打包</label>
              <label class="check-pill"><input type="checkbox" value="scroll" /> 平滑滚轮</label>
              <label class="check-pill"><input type="checkbox" value="paste" /> 剪贴板历史</label>
              <label class="check-pill"><input type="checkbox" value="bar" /> 菜单栏管理</label>
              <label class="check-pill"><input type="checkbox" value="rec" /> 屏幕录制</label>
              <label class="check-pill"><input type="checkbox" value="menu" /> 右键增强</label>
              <label class="check-pill"><input type="checkbox" value="md" /> MD 阅读器</label>
              <label class="check-pill"><input type="checkbox" value="remote" /> 远程控制</label>
              <label class="check-pill"><input type="checkbox" value="launch" /> 应用启动台</label>
            </div>
          </div>
          <div class="two-col">
            <div class="field">
              <label for="directOrder">订单号（选填）</label>
              <input id="directOrder" type="text" placeholder="留空自动生成" />
            </div>
            <div class="field">
              <label for="directNote">备注（选填）</label>
              <input id="directNote" type="text" placeholder="如 微信转账 / 内测" />
            </div>
          </div>
          <button class="btn btn-primary" type="submit">立即签发离线激活码</button>
          <div id="directMsg" class="form-msg" hidden></div>
          <div id="directOutputWrap" hidden>
            <div class="output-bar">
              <span>签发结果：</span>
              <button type="button" id="copyDirectTokenBtn" class="btn btn-secondary btn-sm">复制激活码</button>
            </div>
            <textarea id="directOutput" class="token-box" readonly rows="3"></textarea>
          </div>
        </form>
      </div>
    </div>

    <div class="panel">
      <div class="table-toolbar">
        <h3>兑换码列表</h3>
        <div class="filter-bar">
          <select id="statusFilter">
            <option value="">全部状态</option>
            <option value="unused">待核销</option>
            <option value="redeemed">已核销</option>
            <option value="revoked">已作废</option>
          </select>
          <input id="searchInput" type="search" placeholder="搜索卡密 / 设备码 / 渠道 / 备注" />
          <button type="button" id="exportUnusedBtn" class="btn btn-secondary btn-sm">复制全部未用卡密</button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>兑换码</th>
              <th>模块</th>
              <th>状态</th>
              <th>绑定设备</th>
              <th>渠道 / 备注</th>
              <th>时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody id="codesTableBody">
            <tr><td colspan="7" class="empty-cell">加载中…</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <h3>最近人工直发记录</h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>设备码</th>
              <th>模块</th>
              <th>订单号</th>
              <th>备注</th>
              <th>签发时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody id="directTableBody">
            <tr><td colspan="6" class="empty-cell">暂无记录</td></tr>
          </tbody>
        </table>
      </div>
    </div>`;

  const bodyHtml = `
  <section class="section">
    <div class="container">
      ${authenticated ? dashboardSection : loginSection}
    </div>
  </section>`;

  return layout(cfg, {
    title: "管理后台",
    activeNav: "",
    description: "LiteBox 卡密与离线激活码管理后台",
    bodyHtml,
    scripts: ["/public/admin.js"],
  });
}

export function renderNotFoundPage(cfg, heading = "404 · 页面未找到", desc = "你访问的页面不存在或已迁移。") {
  const bodyHtml = `
  <section class="section">
    <div class="container narrow">
      <div class="panel empty-panel">
        <h1>${escapeHtml(heading)}</h1>
        <p class="section-desc">${escapeHtml(desc)}</p>
        <a class="btn btn-primary" href="/">返回官网首页</a>
      </div>
    </div>
  </section>`;

  return layout(cfg, {
    title: heading,
    bodyHtml,
  });
}
