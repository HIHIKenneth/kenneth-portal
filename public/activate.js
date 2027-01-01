(() => {
  const tabs = document.querySelectorAll(".tab-btn");
  const panels = document.querySelectorAll("[data-panel]");
  const redeemForm = document.getElementById("redeemForm");
  const recoverForm = document.getElementById("recoverForm");
  const resultPanel = document.getElementById("resultPanel");
  const resMid = document.getElementById("resMid");
  const resFeatures = document.getElementById("resFeatures");
  const resToken = document.getElementById("resToken");
  const resultBadge = document.getElementById("resultBadge");
  const resultTitle = document.getElementById("resultTitle");
  const copyTokenBtn = document.getElementById("copyTokenBtn");
  const downloadLicenseBtn = document.getElementById("downloadLicenseBtn");

  let latestResult = null;

  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tab");
      tabs.forEach((t) => {
        const active = t === btn;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
      });
      panels.forEach((p) => {
        p.hidden = p.getAttribute("data-panel") !== target;
      });
    });
  });

  function showError(el, msg) {
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.textContent = msg;
    el.hidden = false;
  }

  function showResult(data, mode) {
    latestResult = data;
    resMid.textContent = data.mid || "";
    resFeatures.textContent = (data.featureNames || data.features || []).join("、");
    resToken.value = data.token || "";
    if (mode === "recover") {
      resultBadge.textContent = "已找回激活码";
      resultTitle.textContent = "已取回该兑换码对应的离线激活码";
    } else if (data.reused) {
      resultBadge.textContent = "同设备已绑定";
      resultTitle.textContent = "该兑换码此前已绑定到本设备，已为你重新取回激活码";
    } else {
      resultBadge.textContent = "绑定并签发成功";
      resultTitle.textContent = "你的专属离线激活码已生成";
    }
    resultPanel.hidden = false;
    resultPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  if (redeemForm) {
    redeemForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("redeemError");
      const btn = document.getElementById("redeemSubmit");
      showError(errEl, "");
      btn.disabled = true;
      btn.textContent = "正在签发…";

      try {
        const res = await fetch("/api/litebox/redeem", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: document.getElementById("redeemCode").value.trim(),
            mid: document.getElementById("deviceMid").value.trim(),
            platform: document.getElementById("platformInput")?.value || "unknown",
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showError(errEl, data.error || "兑换失败，请检查输入信息");
          return;
        }
        showResult(data, "redeem");
      } catch {
        showError(errEl, "网络请求失败，请稍后重试");
      } finally {
        btn.disabled = false;
        btn.textContent = "生成离线激活码";
      }
    });
  }

  if (recoverForm) {
    recoverForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("recoverError");
      const btn = document.getElementById("recoverSubmit");
      showError(errEl, "");
      btn.disabled = true;
      btn.textContent = "正在查询…";

      try {
        const res = await fetch("/api/litebox/recover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: document.getElementById("recoverCode").value.trim(),
            mid: document.getElementById("recoverMid").value.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showError(errEl, data.error || "查询失败");
          return;
        }
        showResult(data, "recover");
      } catch {
        showError(errEl, "网络请求失败，请稍后重试");
      } finally {
        btn.disabled = false;
        btn.textContent = "找回离线激活码";
      }
    });
  }

  if (copyTokenBtn) {
    copyTokenBtn.addEventListener("click", async () => {
      if (!resToken.value) return;
      try {
        await navigator.clipboard.writeText(resToken.value);
        const orig = copyTokenBtn.textContent;
        copyTokenBtn.textContent = "已复制 ✓";
        setTimeout(() => { copyTokenBtn.textContent = orig; }, 1800);
      } catch {
        resToken.select();
        document.execCommand("copy");
      }
    });
  }

  if (downloadLicenseBtn) {
    downloadLicenseBtn.addEventListener("click", () => {
      if (!latestResult?.token) return;
      const blob = new Blob([latestResult.token + "\n"], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `LiteBox-${latestResult.mid || "license"}.liteboxlicense`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }
})();
