(() => {
  const buttons = document.querySelectorAll("[data-claim-plan]");
  const resultBox = document.getElementById("claimResultPanel");
  const errorBox = document.getElementById("claimError");
  const resCode = document.getElementById("claimedCode");
  const resPlanName = document.getElementById("claimedPlanName");
  const resFeatures = document.getElementById("claimedFeatures");
  const copyBtn = document.getElementById("copyClaimedCodeBtn");
  const goActivateLink = document.getElementById("goActivateWithCodeLink");

  const pageParams = new URLSearchParams(window.location.search);
  const carryMid = pageParams.get("mid") || "";
  const carryPlatform = pageParams.get("platform") || "";

  function showErr(msg) {
    if (!errorBox) return;
    if (!msg) {
      errorBox.hidden = true;
      errorBox.textContent = "";
      return;
    }
    errorBox.textContent = msg;
    errorBox.hidden = false;
  }

  buttons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const planId = btn.getAttribute("data-claim-plan");
      if (!planId) return;
      showErr("");
      const origText = btn.textContent;
      buttons.forEach((b) => { b.disabled = true; });
      btn.textContent = "正在签发兑换码…";

      try {
        const res = await fetch("/api/litebox/plans/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          showErr(data.error || "签发失败，请稍后重试");
          return;
        }

        resCode.textContent = data.code;
        resPlanName.textContent = `${data.plan.name}（暂定 ¥${data.plan.price}）`;
        resFeatures.textContent = (data.featureNames || []).join("、");

        const nextParams = new URLSearchParams();
        nextParams.set("code", data.code);
        if (carryMid) nextParams.set("mid", carryMid);
        if (carryPlatform) nextParams.set("platform", carryPlatform);
        goActivateLink.href = `/activate?${nextParams.toString()}`;

        resultBox.hidden = false;
        resultBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch {
        showErr("网络请求失败，请检查网络连接后重试");
      } finally {
        buttons.forEach((b) => { b.disabled = false; });
        btn.textContent = origText;
      }
    });
  });

  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const code = resCode?.textContent?.trim();
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        const orig = copyBtn.textContent;
        copyBtn.textContent = "已复制 ✓";
        setTimeout(() => { copyBtn.textContent = orig; }, 1600);
      } catch {
        window.prompt("请复制兑换码：", code);
      }
    });
  }
})();
