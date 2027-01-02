(() => {
  const $ = (id) => document.getElementById(id);

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function flashBtn(btn, msg) {
    if (!btn) return;
    const orig = btn.dataset.origLabel || btn.textContent;
    btn.dataset.origLabel = orig;
    btn.textContent = msg;
    clearTimeout(btn._t);
    btn._t = setTimeout(() => {
      btn.textContent = orig;
    }, 2200);
  }

  const copyPromptBtn = $("copyAiPromptBtn");
  const promptBox = $("aiPromptBox");
  if (copyPromptBtn && promptBox) {
    copyPromptBtn.addEventListener("click", async () => {
      const ok = await copyText(promptBox.value);
      flashBtn(copyPromptBtn, ok ? "✓ 已复制 AI 部署 Prompt" : "复制失败，请手动全选复制");
    });
  }

  const copyCmdBtn = $("copyDockerCmdBtn");
  const cmdBox = $("dockerCmdBox");
  if (copyCmdBtn && cmdBox) {
    copyCmdBtn.addEventListener("click", async () => {
      const ok = await copyText(cmdBox.value);
      flashBtn(copyCmdBtn, ok ? "✓ 已复制命令" : "复制失败");
    });
  }

  const inviteForm = $("inviteGenForm");
  const inviteOutWrap = $("inviteOutWrap");
  const inviteOut = $("inviteOutBox");
  const copyInviteOutBtn = $("copyInviteOutBtn");

  if (inviteForm && inviteOut && inviteOutWrap) {
    inviteForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const url = ($("invUrl")?.value || "").trim();
      const fallbackUrl = ($("invFallback")?.value || "").trim();
      const username = ($("invUser")?.value || "admin").trim() || "admin";
      const password = $("invPass")?.value || "";
      const project = ($("invProj")?.value || "litebox-clipboard").trim() || "litebox-clipboard";
      if (!url || !password) return;
      const payload = { v: 1, url, fallbackUrl, username, password, project };
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      let bin = "";
      bytes.forEach((b) => (bin += String.fromCharCode(b)));
      const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const code = `litebox-relay://${b64}`;
      inviteOut.value = code;
      inviteOutWrap.hidden = false;
      const ok = await copyText(code);
      if (ok) flashBtn(copyInviteOutBtn, "✓ 已自动复制");
    });
  }

  if (copyInviteOutBtn && inviteOut) {
    copyInviteOutBtn.addEventListener("click", async () => {
      const ok = await copyText(inviteOut.value);
      flashBtn(copyInviteOutBtn, ok ? "✓ 已复制口令" : "复制失败");
    });
  }
})();
