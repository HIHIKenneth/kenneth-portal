(() => {
  const loginForm = document.getElementById("adminLoginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("adminLoginError");
      errEl.hidden = true;
      const password = document.getElementById("adminPassword").value;
      try {
        const res = await fetch("/api/admin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
          body: JSON.stringify({ password }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          errEl.textContent = data.error || "登录失败";
          errEl.hidden = false;
          return;
        }
        window.location.reload();
      } catch {
        errEl.textContent = "网络请求失败";
        errEl.hidden = false;
      }
    });
    return;
  }

  const FEATURE_LABELS = {
    all: "全功能",
    scroll: "滚轮",
    paste: "剪贴板",
    bar: "菜单栏",
    rec: "录屏",
    menu: "右键",
    md: "MD阅读",
    remote: "远程控制",
    launch: "启动台",
  };

  let cachedCodes = [];

  function wireFeatureCheckboxes(containerId) {
    const wrap = document.getElementById(containerId);
    if (!wrap) return;
    const boxes = Array.from(wrap.querySelectorAll('input[type="checkbox"]'));
    const allBox = boxes.find((b) => b.value === "all");
    const others = boxes.filter((b) => b.value !== "all");
    boxes.forEach((b) => {
      b.addEventListener("change", () => {
        if (b === allBox && allBox.checked) {
          others.forEach((o) => { o.checked = false; });
        } else if (b !== allBox && b.checked && allBox) {
          allBox.checked = false;
        }
      });
    });
  }

  function getSelectedFeatures(containerId) {
    const wrap = document.getElementById(containerId);
    if (!wrap) return [];
    return Array.from(wrap.querySelectorAll('input[type="checkbox"]:checked')).map((b) => b.value);
  }

  function fmtTime(sec) {
    if (!sec) return "-";
    const d = new Date(sec * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fmtFeatures(arr) {
    return (arr || []).map((f) => FEATURE_LABELS[f] || f).join(" + ");
  }

  function escapeText(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = "已复制 ✓";
        setTimeout(() => { btn.textContent = orig; }, 1400);
      }
    } catch {
      window.prompt("请手动复制：", text);
    }
  }

  function statusBadge(st) {
    if (st === "unused") return '<span class="badge badge-blue">待核销</span>';
    if (st === "redeemed") return '<span class="badge badge-emerald">已核销</span>';
    return '<span class="badge badge-rose">已作废</span>';
  }

  async function loadOverview() {
    const status = document.getElementById("statusFilter")?.value || "";
    const q = document.getElementById("searchInput")?.value.trim() || "";
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (q) params.set("q", q);

    const res = await fetch(`/api/admin/overview?${params.toString()}`, {
      headers: { "X-Requested-With": "fetch" },
    });
    if (res.status === 401) {
      window.location.reload();
      return;
    }
    const data = await res.json();
    if (!data.ok) return;

    document.getElementById("statTotal").textContent = data.stats.total;
    document.getElementById("statUnused").textContent = data.stats.unused;
    document.getElementById("statRedeemed").textContent = data.stats.redeemed;
    document.getElementById("statDirect").textContent = data.stats.direct;

    cachedCodes = data.codes || [];
    const tbody = document.getElementById("codesTableBody");
    if (!cachedCodes.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">暂无匹配的兑换码</td></tr>';
    } else {
      tbody.innerHTML = cachedCodes
        .map((c) => {
          const meta = [c.channel, c.note].filter(Boolean).join(" · ") || "-";
          const midInfo = c.redeemed_mid
            ? `<code>${escapeText(c.redeemed_mid)}</code>${c.redeemed_platform ? ` <span class="muted-small">(${escapeText(c.redeemed_platform)})</span>` : ""}`
            : "-";
          const actions = [];
          actions.push(`<button type="button" class="btn-mini" data-copy="${escapeText(c.code)}">复制卡密</button>`);
          if (c.license_token) {
            actions.push(`<button type="button" class="btn-mini" data-copy="${escapeText(c.license_token)}">复制激活码</button>`);
          }
          if (c.status === "unused") {
            actions.push(`<button type="button" class="btn-danger-link" data-revoke="${escapeText(c.code)}">作废</button>`);
          }
          return `<tr>
            <td><code>${escapeText(c.code)}</code></td>
            <td>${escapeText(fmtFeatures(c.features))}</td>
            <td>${statusBadge(c.status)}</td>
            <td>${midInfo}</td>
            <td>${escapeText(meta)}</td>
            <td>${fmtTime(c.redeemed_at || c.created_at)}</td>
            <td><div class="cell-actions">${actions.join("")}</div></td>
          </tr>`;
        })
        .join("");
    }

    const directBody = document.getElementById("directTableBody");
    const directs = data.directLicenses || [];
    if (!directs.length) {
      directBody.innerHTML = '<tr><td colspan="6" class="empty-cell">暂无人工直发记录</td></tr>';
    } else {
      directBody.innerHTML = directs
        .map(
          (r) => `<tr>
          <td><code>${escapeText(r.mid)}</code></td>
          <td>${escapeText(fmtFeatures(r.features))}</td>
          <td><code>${escapeText(r.order_ref || "-")}</code></td>
          <td>${escapeText(r.note || "-")}</td>
          <td>${fmtTime(r.created_at)}</td>
          <td><button type="button" class="btn-mini" data-copy="${escapeText(r.license_token)}">复制激活码</button></td>
        </tr>`
        )
        .join("");
    }
  }

  wireFeatureCheckboxes("genFeaturesGroup");
  wireFeatureCheckboxes("directFeaturesGroup");

  document.getElementById("genCodesForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.getElementById("genMsg");
    const outWrap = document.getElementById("genOutputWrap");
    const outBox = document.getElementById("genOutput");
    msg.hidden = true;

    const features = getSelectedFeatures("genFeaturesGroup");
    if (!features.length) {
      msg.className = "form-msg is-error";
      msg.textContent = "请至少选择一个授权模块";
      msg.hidden = false;
      return;
    }

    const res = await fetch("/api/admin/codes/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
      body: JSON.stringify({
        features,
        count: Number(document.getElementById("genCount").value || 1),
        channel: document.getElementById("genChannel").value.trim(),
        note: document.getElementById("genNote").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      msg.className = "form-msg is-error";
      msg.textContent = data.error || "生成失败";
      msg.hidden = false;
      return;
    }
    msg.className = "form-msg is-ok";
    msg.textContent = `已生成 ${data.created.length} 枚兑换码`;
    msg.hidden = false;
    outBox.value = data.created.map((x) => x.code).join("\n");
    outWrap.hidden = false;
    loadOverview();
  });

  document.getElementById("directIssueForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.getElementById("directMsg");
    const outWrap = document.getElementById("directOutputWrap");
    const outBox = document.getElementById("directOutput");
    msg.hidden = true;

    const features = getSelectedFeatures("directFeaturesGroup");
    if (!features.length) {
      msg.className = "form-msg is-error";
      msg.textContent = "请至少选择一个授权模块";
      msg.hidden = false;
      return;
    }

    const res = await fetch("/api/admin/licenses/issue", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
      body: JSON.stringify({
        mid: document.getElementById("directMid").value.trim(),
        features,
        orderRef: document.getElementById("directOrder").value.trim(),
        note: document.getElementById("directNote").value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      msg.className = "form-msg is-error";
      msg.textContent = data.error || "签发失败";
      msg.hidden = false;
      return;
    }
    msg.className = "form-msg is-ok";
    msg.textContent = `已为设备 ${data.record.mid} 签发离线激活码`;
    msg.hidden = false;
    outBox.value = data.record.token;
    outWrap.hidden = false;
    loadOverview();
  });

  document.getElementById("copyGenCodesBtn")?.addEventListener("click", (e) => {
    copyText(document.getElementById("genOutput").value, e.currentTarget);
  });

  document.getElementById("copyDirectTokenBtn")?.addEventListener("click", (e) => {
    copyText(document.getElementById("directOutput").value, e.currentTarget);
  });

  document.getElementById("exportUnusedBtn")?.addEventListener("click", (e) => {
    const unused = cachedCodes.filter((c) => c.status === "unused").map((c) => c.code);
    if (!unused.length) {
      alert("当前筛选结果中没有待核销的卡密");
      return;
    }
    copyText(unused.join("\n"), e.currentTarget);
  });

  document.addEventListener("click", async (e) => {
    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      copyText(copyBtn.getAttribute("data-copy"), copyBtn);
      return;
    }
    const revokeBtn = e.target.closest("[data-revoke]");
    if (revokeBtn) {
      const code = revokeBtn.getAttribute("data-revoke");
      if (!confirm(`确定作废兑换码 ${code} 吗？作废后不可恢复。`)) return;
      const res = await fetch("/api/admin/codes/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alert(data.error || "作废失败");
        return;
      }
      loadOverview();
    }
  });

  document.getElementById("statusFilter")?.addEventListener("change", loadOverview);
  let searchTimer = null;
  document.getElementById("searchInput")?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadOverview, 220);
  });
  document.getElementById("refreshAdminBtn")?.addEventListener("click", loadOverview);
  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    await fetch("/api/admin/logout", { method: "POST", headers: { "X-Requested-With": "fetch" } });
    window.location.reload();
  });

  loadOverview();
})();
