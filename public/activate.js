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
  const extraLicensesWrap = document.getElementById("extraLicensesWrap");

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
    const list = Array.isArray(data.licenses) && data.licenses.length ? data.licenses : [data];
    const first = list[0];
    resMid.textContent = first.mid || data.mid || "";
    resFeatures.textContent = (first.featureNames || first.features || []).join("、");
    resToken.value = first.token || data.token || "";

    if (extraLicensesWrap) {
      extraLicensesWrap.innerHTML = "";
      if (list.length > 1) {
        const title = document.createElement("p");
        title.className = "field-hint";
        title.textContent = `该设备共找回 ${list.length} 份离线激活码（上方为最新一份，其余 ${list.length - 1} 份如下，可逐个导入叠加）：`;
        extraLicensesWrap.appendChild(title);

        list.slice(1).forEach((item) => {
          const card = document.createElement("div");
          card.className = "extra-license-item";
          const head = document.createElement("div");
          head.className = "output-bar";
          const lbl = document.createElement("span");
          lbl.textContent = (item.featureNames || item.features || []).join("、");
          const cbtn = document.createElement("button");
          cbtn.type = "button";
          cbtn.className = "btn btn-secondary btn-sm";
          cbtn.textContent = "复制此激活码";
          cbtn.addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(item.token);
              cbtn.textContent = "已复制 ✓";
              setTimeout(() => { cbtn.textContent = "复制此激活码"; }, 1600);
            } catch {
              window.prompt("请复制激活码：", item.token);
            }
          });
          head.append(lbl, cbtn);
          const ta = document.createElement("textarea");
          ta.className = "token-box";
          ta.readOnly = true;
          ta.rows = 3;
          ta.value = item.token;
          card.append(head, ta);
          extraLicensesWrap.appendChild(card);
        });
        extraLicensesWrap.hidden = false;
      } else {
        extraLicensesWrap.hidden = true;
      }
    }

    if (mode === "recover") {
      resultBadge.textContent = list.length > 1 ? `已找回 ${list.length} 份激活码` : "已找回激活码";
      resultTitle.textContent = list.length > 1
        ? `已找回该设备绑定的全部 ${list.length} 份离线激活码`
        : "已取回对应的离线激活码";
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
