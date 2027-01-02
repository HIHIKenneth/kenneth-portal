export function renderRemotePage(site) {
  const title = `LiteRemote 网页远控 · ${site.siteName}`;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="LiteRemote">
  <meta name="theme-color" content="#0b0f17">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(title)}</title>
  <link rel="manifest" href="/public/remote-manifest.json">
  <link rel="icon" type="image/svg+xml" href="/public/remote-icon.svg">
  <link rel="apple-touch-icon" href="/public/remote-icon.svg">
  <link rel="stylesheet" href="/public/remote.css">
</head>
<body>
  <section id="connectView" class="connect-view">
    <div class="connect-card">
      <div class="brand-row">
        <img class="brand-icon" src="/public/remote-icon.svg" alt="LiteRemote">
        <div>
          <h1 class="brand-title">LiteRemote 网页远控</h1>
          <p class="brand-sub">支持 iPad 外接键盘 / 触控板 · 60fps 硬件解码</p>
        </div>
      </div>

      <div id="routeBadge" class="route-badge">
        <span class="route-dot"></span>
        <span id="routeBadgeText">中继通道就绪</span>
      </div>

      <form id="connectForm" autocomplete="off">
        <div class="field-group">
          <label class="field-label" for="codeInput">9 位设备码</label>
          <input id="codeInput" class="field-input" type="text" inputmode="numeric" placeholder="例如：123 456 789" maxlength="15" required>
        </div>

        <div class="field-row-2">
          <div class="field-group">
            <label class="field-label" for="passInput">访问密码</label>
            <input id="passInput" class="field-input" type="password" placeholder="6 位访问密码" autocomplete="off" required>
          </div>
          <div class="field-group">
            <label class="field-label" for="labelInput">设备备注（选填）</label>
            <input id="labelInput" class="field-input text-normal" type="text" placeholder="如：家里 Mac / 台式机">
          </div>
        </div>

        <div class="connect-options">
          <label class="checkbox-label">
            <input id="saveDeviceCheck" type="checkbox" checked>
            <span>记住在本机浏览器（仅存本地）</span>
          </label>
        </div>

        <button id="connectBtn" class="primary-btn" type="submit">连接远程桌面</button>
        <div id="connectError" class="connect-error hidden"></div>
      </form>

      <div id="savedSection" class="saved-section hidden">
        <div class="saved-header">最近连接（保存在当前设备本地）</div>
        <div id="savedList" class="saved-list"></div>
      </div>

      <p class="pwa-tip">
        iPad 建议：点击 Safari「分享 → 添加到主屏幕」后打开，可全屏隐藏地址栏并获得更佳外接键盘与触控板体验。
      </p>
    </div>
  </section>

  <section id="sessionView" class="session-view hidden">
    <canvas id="remoteCanvas" class="remote-canvas" tabindex="0"></canvas>
    <div id="virtualCursor" class="virtual-cursor hidden"></div>
    <div id="statusBanner" class="status-banner">正在连接中继服务器…</div>

    <button id="floatingOrb" class="floating-orb" type="button" title="点击展开/收起控制台，拖动可移动位置">
      <span class="orb-dot"></span>
      <span id="orbText">连接中…</span>
    </button>

    <div id="hudCard" class="hud-card hidden">
      <div id="hudTelemetry" class="hud-telemetry">连接中…</div>

      <div class="hud-row">
        <span class="hud-row-label">画质</span>
        <div class="seg-group" id="qualitySeg">
          <button type="button" class="seg-btn" data-quality="smooth">流畅</button>
          <button type="button" class="seg-btn active" data-quality="hd">高清</button>
          <button type="button" class="seg-btn" data-quality="original">原画</button>
        </div>
      </div>

      <div class="hud-row">
        <span class="hud-row-label">显示器</span>
        <select id="displaySelect" class="hud-select">
          <option value="0">主显示器</option>
        </select>
      </div>

      <div class="hud-row">
        <span class="hud-row-label">触屏手势</span>
        <div class="seg-group" id="touchModeSeg">
          <button type="button" class="seg-btn active" data-touch="trackpad">虚拟触控板</button>
          <button type="button" class="seg-btn" data-touch="direct">直接点按</button>
        </div>
      </div>

      <div class="hud-grid">
        <button id="swapCmdCtrlBtn" class="hud-btn" type="button">⌘↔Ctrl 互换：关</button>
        <button id="shortcutBarBtn" class="hud-btn active" type="button">快捷栏：开</button>
        <button id="cleanModeBtn" class="hud-btn" type="button">干净全屏：关</button>
        <button id="privacyBtn" class="hud-btn" type="button">隐私防窥：关</button>
        <button id="textInputBtn" class="hud-btn" type="button">发送文本 / 软键盘</button>
        <button id="sendFileBtn" class="hud-btn" type="button">📁 发送文件到远端</button>
        <button id="sendClipBtn" class="hud-btn" type="button">发送剪贴板</button>
        <button id="keyframeBtn" class="hud-btn" type="button">刷新画面</button>
        <button id="lockBtn" class="hud-btn" type="button">远端锁屏</button>
        <button id="disconnectBtn" class="hud-btn danger" type="button">断开远程连接</button>
      </div>
    </div>

    <div id="shortcutDock" class="shortcut-dock">
      <button type="button" id="dragLockDockBtn" class="dock-key" data-action="dragLock" title="Option+左键也可开关拖拽锁定">✊ 拖拽</button>
      <button type="button" class="dock-key" data-action="esc">Esc</button>
      <button type="button" class="dock-key" data-action="taskSwitch" title="⌘Tab / Alt+Tab">切应用</button>
      <button type="button" class="dock-key" data-action="spotlight">⌘Space</button>
      <button type="button" class="dock-key" data-action="closeWin">关闭窗口</button>
      <button type="button" class="dock-key" data-action="copy">复制</button>
      <button type="button" class="dock-key" data-action="paste">粘贴</button>
      <button type="button" class="dock-key" data-action="undo">撤销</button>
      <button type="button" class="dock-key" data-action="rightClick">右键</button>
      <button type="button" class="dock-key" data-action="cad">任务管理</button>
      <button type="button" class="dock-key" data-action="textModal">⌨️ 发文字</button>
      <button type="button" class="dock-key dock-key-subtle" data-action="cleanMode" title="隐藏快捷栏并半透明极简悬浮球">⛶ 干净</button>
      <button type="button" class="dock-key dock-key-subtle" data-action="hideDock" title="隐藏快捷栏（点悬浮球可重新开启）">✕ 隐藏</button>
    </div>

    <div id="textModal" class="text-modal hidden">
      <textarea id="textModalInput" placeholder="输入中文或任意文字发送到远端光标位置（支持换行）…"></textarea>
      <div class="text-modal-actions">
        <button id="textModalCancel" class="mini-btn" type="button">取消</button>
        <button id="textModalSend" class="mini-btn connect" type="button">发送到远端</button>
      </div>
    </div>

    <input id="fileUploadInput" class="hidden" type="file" multiple>
    <input id="imeBridge" class="ime-bridge" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-hidden="true">
  </section>

  <div id="toast" class="toast hidden"></div>
  <script src="/public/remote.js" defer></script>
</body>
</html>`;
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
