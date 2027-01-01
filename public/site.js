(() => {
  const MID_KEY = "kp_litebox_mid";
  const PLATFORM_KEY = "kp_litebox_platform";
  const FEATURE_KEY = "kp_litebox_feature";
  const CODE_KEY = "kp_litebox_redeem_code";

  function normalizeMid(raw) {
    const clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length !== 12) return "";
    return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
  }

  function safeGet(storage, key) {
    try { return storage.getItem(key) || ""; } catch { return ""; }
  }

  function safeSet(storage, key, val) {
    try {
      if (val) storage.setItem(key, val);
      else storage.removeItem(key);
    } catch { /* ignore private mode */ }
  }

  const urlParams = new URLSearchParams(window.location.search);
  const urlMid = normalizeMid(urlParams.get("mid"));
  const urlPlatform = (urlParams.get("platform") || "").trim().toLowerCase();
  const urlFeature = (urlParams.get("feature") || "").trim().toLowerCase();
  const urlCode = (urlParams.get("code") || "").trim().toUpperCase();

  if (urlMid) {
    safeSet(localStorage, MID_KEY, urlMid);
    if (urlPlatform) safeSet(localStorage, PLATFORM_KEY, urlPlatform);
    if (urlFeature) safeSet(sessionStorage, FEATURE_KEY, urlFeature);
  }
  if (urlCode) {
    safeSet(sessionStorage, CODE_KEY, urlCode);
  }

  function getContext() {
    return {
      mid: urlMid || normalizeMid(safeGet(localStorage, MID_KEY)),
      platform: urlPlatform || safeGet(localStorage, PLATFORM_KEY) || "",
      feature: urlFeature || safeGet(sessionStorage, FEATURE_KEY) || "",
      code: urlCode || safeGet(sessionStorage, CODE_KEY) || "",
    };
  }

  function setMid(rawMid, platform) {
    const norm = normalizeMid(rawMid);
    if (!norm) return;
    safeSet(localStorage, MID_KEY, norm);
    if (platform) safeSet(localStorage, PLATFORM_KEY, platform);
    applySiteContext();
  }

  function setCode(code) {
    safeSet(sessionStorage, CODE_KEY, String(code || "").trim().toUpperCase());
    applySiteContext();
  }

  function clearMid() {
    safeSet(localStorage, MID_KEY, "");
    safeSet(localStorage, PLATFORM_KEY, "");
    safeSet(sessionStorage, FEATURE_KEY, "");
    if (window.location.search.includes("mid=")) {
      const next = new URL(window.location.href);
      next.searchParams.delete("mid");
      next.searchParams.delete("platform");
      next.searchParams.delete("feature");
      window.history.replaceState({}, "", next.pathname + next.search);
    }
    window.location.reload();
  }

  function decorateUrl(href, extra = {}) {
    try {
      const u = new URL(href, window.location.origin);
      if (u.origin !== window.location.origin) return href;
      const ctx = getContext();
      if (ctx.mid && !u.searchParams.has("mid")) u.searchParams.set("mid", ctx.mid);
      if (ctx.platform && !u.searchParams.has("platform")) u.searchParams.set("platform", ctx.platform);
      if (extra.code) u.searchParams.set("code", extra.code);
      return u.pathname + (u.search ? u.search : "") + (u.hash || "");
    } catch {
      return href;
    }
  }

  function applySiteContext() {
    const ctx = getContext();

    // 1. Header device pill
    const pill = document.getElementById("navDevicePill");
    const pillCode = document.getElementById("navDeviceCode");
    const pillLink = document.getElementById("navDeviceLink");
    if (pill && pillCode && pillLink) {
      if (ctx.mid) {
        pillCode.textContent = ctx.mid;
        pillLink.href = decorateUrl("/projects/litebox/activate");
        pill.hidden = false;
      } else {
        pill.hidden = true;
      }
    }

    // 2. Dynamic banner on /store and /activate
    const banner = document.getElementById("dynamicMidBanner");
    if (banner) {
      if (ctx.mid) {
        const plat = ctx.platform ? `（${ctx.platform}）` : "";
        const feat = ctx.feature ? ` · 目标模块：${ctx.feature}` : "";
        banner.innerHTML = "";
        const strong = document.createElement("strong");
        strong.textContent = "已自动关联设备码：";
        const codeEl = document.createElement("code");
        codeEl.textContent = ctx.mid;
        const tail = document.createTextNode(`${plat}${feat}，全站表单已自动填充。`);
        banner.append(strong, codeEl, tail);
        banner.hidden = false;
      } else {
        banner.hidden = true;
      }
    }

    // 3. Auto-fill device code / platform / redeem code inputs
    if (ctx.mid) {
      document.querySelectorAll("[data-autofill-mid]").forEach((el) => {
        if (!el.value) el.value = ctx.mid;
      });
    }
    if (ctx.platform) {
      document.querySelectorAll("[data-autofill-platform]").forEach((el) => {
        if (!el.value || el.value === "unknown") el.value = ctx.platform;
      });
    }
    if (ctx.code) {
      document.querySelectorAll("[data-autofill-code]").forEach((el) => {
        if (!el.value) el.value = ctx.code;
      });
    }

    // 4. Dynamically carry ?mid=&platform= across internal LiteBox/portal links
    if (ctx.mid) {
      const carryPaths = new Set([
        "/",
        "/projects/litebox",
        "/litebox",
        "/store",
        "/projects/litebox/store",
        "/redeem-center",
        "/activate",
        "/projects/litebox/activate",
        "/recover",
        "/projects/litebox/recover",
      ]);
      document.querySelectorAll("a[href]").forEach((a) => {
        const rawHref = a.getAttribute("href");
        if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:")) return;
        try {
          const parsed = new URL(rawHref, window.location.origin);
          if (parsed.origin !== window.location.origin) return;
          const p = parsed.pathname.replace(/\/+$/, "") || "/";
          if (carryPaths.has(p)) {
            a.setAttribute("href", decorateUrl(rawHref));
          }
        } catch { /* ignore */ }
      });
    }
  }

  window.KennethPortalContext = {
    normalizeMid,
    getContext,
    setMid,
    setCode,
    clearMid,
    decorateUrl,
    applySiteContext,
  };

  document.addEventListener("DOMContentLoaded", () => {
    applySiteContext();

    const clearBtn = document.getElementById("navDeviceClear");
    if (clearBtn) {
      clearBtn.addEventListener("click", (e) => {
        e.preventDefault();
        clearMid();
      });
    }

    document.querySelectorAll("[data-autofill-mid]").forEach((el) => {
      el.addEventListener("change", () => {
        const norm = normalizeMid(el.value);
        if (norm) {
          el.value = norm;
          setMid(norm);
        }
      });
    });
  });
})();
