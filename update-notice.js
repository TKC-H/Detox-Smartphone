(() => {
  const CHECK_INTERVAL_MS = 60_000;
  const MODULE_SELECTOR = 'script[type="module"]';
  const STYLE_SELECTOR = "style";
  let notice;
  let checking = false;

  function getFingerprint(html) {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    const moduleSource = [...parsed.querySelectorAll(MODULE_SELECTOR)]
      .map(script => script.textContent.trim())
      .join("\n");
    const styles = [...parsed.querySelectorAll(STYLE_SELECTOR)]
      .map(style => style.textContent.trim())
      .join("\n");
    return `${moduleSource}\n--styles--\n${styles}`;
  }

  function currentFingerprint() {
    const moduleSource = [...document.querySelectorAll(MODULE_SELECTOR)]
      .map(script => script.textContent.trim())
      .join("\n");
    const styles = [...document.querySelectorAll(STYLE_SELECTOR)]
      .map(style => style.textContent.trim())
      .join("\n");
    return `${moduleSource}\n--styles--\n${styles}`;
  }

  function showNotice() {
    if (notice) return;
    notice = document.createElement("aside");
    notice.setAttribute("role", "status");
    notice.setAttribute("aria-live", "polite");
    Object.assign(notice.style, {
      position: "fixed",
      top: "0",
      left: "0",
      right: "0",
      zIndex: "10000",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "12px",
      padding: "12px 16px",
      background: "#fef3c7",
      color: "#422006",
      boxShadow: "0 2px 12px #0005",
      font: "600 14px/1.5 system-ui, sans-serif"
    });
    const message = document.createElement("span");
    message.textContent = "アプリの新しいバージョンがあります。再読み込みしてください。";
    const reload = document.createElement("button");
    reload.type = "button";
    reload.textContent = "再読み込み";
    Object.assign(reload.style, {
      width: "auto",
      minHeight: "38px",
      padding: "6px 12px",
      border: "0",
      borderRadius: "8px",
      background: "#92400e",
      color: "white",
      font: "inherit",
      cursor: "pointer"
    });
    reload.addEventListener("click", () => window.location.reload());
    notice.append(message, reload);
    document.body.prepend(notice);
  }

  async function checkForUpdate() {
    if (checking || document.visibilityState === "hidden") return;
    checking = true;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("_update_check", String(Date.now()));
      const response = await fetch(url.href, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" }
      });
      if (!response.ok) return;
      const remoteFingerprint = getFingerprint(await response.text());
      if (remoteFingerprint !== currentFingerprint()) showNotice();
    } catch (error) {
      // Network failures should not interfere with the app.
      console.debug("更新確認をスキップしました。", error);
    } finally {
      checking = false;
    }
  }

  void checkForUpdate();
  window.setInterval(checkForUpdate, CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void checkForUpdate();
  });
})();
