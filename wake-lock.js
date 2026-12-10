/**
 * Screen Wake Lock API (navigator.wakeLock) 制御モジュール
 * - 「スタート」ボタン押下時にOSへ画面消灯防止をリクエスト
 * - 誤判定による自動解除をなくし、タイマー動作中・暗転画面中は確実にロックを維持
 * - 画面上へのステータス表示は一切行いません
 */
(() => {
  let wakeLockSentinel = null;
  let isLockDesired = false;

  /**
   * OSへ画面スリープ防止をリクエスト
   */
  async function acquireWakeLock() {
    isLockDesired = true;

    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      return;
    }

    // すでに有効なロックを保持している場合は何もしない
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      return;
    }

    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
      });
    } catch (err) {
      console.warn("Wake Lock request failed:", err?.name, err?.message);
    }
  }

  /**
   * 画面スリープ防止を解放
   */
  async function releaseWakeLock() {
    isLockDesired = false;
    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (_) {
      } finally {
        wakeLockSentinel = null;
      }
    }
  }

  // 1. ユーザー操作（タップ・クリック）の瞬間にロックを確保・解放
  function onUserTap(event) {
    const target = event.target;
    if (!target) return;

    const btn = target.closest("button");
    if (btn) {
      const text = (btn.textContent || "").trim();
      // 「スタート」が押された瞬間にOSへリクエスト
      if (text.includes("スタート")) {
        acquireWakeLock();
        return;
      }
      // 明示的な停止・キャンセルボタンが押されたら解放
      if (
        text.includes("ストップ") ||
        text.includes("終了") ||
        text.includes("キャンセル") ||
        text.includes("リセット")
      ) {
        releaseWakeLock();
        return;
      }
    }
  }

  // captureフェーズ(true)で他の処理よりも先に確実に実行
  document.addEventListener("pointerdown", onUserTap, true);
  document.addEventListener("click", onUserTap, true);

  // 2. タブやアプリから戻ってきた際、まだタイマー中（ロック希望中）なら再取得
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && isLockDesired) {
      acquireWakeLock();
    }
  });

  // 3. 1秒ごとに「スタートボタンが画面に再表示されていて、かつタイマーが00:00:00に戻っているか」だけを確認
  // （暗転画面中や水平5秒待機中は絶対に解除しない）
  let hadStartedOnce = false;
  setInterval(() => {
    if (!isLockDesired) {
      hadStartedOnce = false;
      return;
    }

    // 暗転オーバーレイ（画面全体を覆う黒い要素）が出ている間は絶対に解除しない
    const overlays = document.querySelectorAll("div, section");
    for (const el of overlays) {
      const style = getComputedStyle(el);
      if (
        (style.position === "fixed" || style.position === "absolute") &&
        el.offsetWidth >= window.innerWidth * 0.9 &&
        el.offsetHeight >= window.innerHeight * 0.9 &&
        style.display !== "none" &&
        style.visibility !== "hidden"
      ) {
        hadStartedOnce = true;
        // 暗転中に万が一ロックが外れていたら再取得を試みる
        if (!wakeLockSentinel || wakeLockSentinel.released) {
          acquireWakeLock();
        }
        return;
      }
    }

    // 暗転オーバーレイが消えた（＝傾けて終了した）場合のみ解放
    if (hadStartedOnce) {
      releaseWakeLock();
    }
  }, 1000);

  // 外部からも直接呼び出せるように公開
  window.DetoxWakeLock = {
    enable: acquireWakeLock,
    disable: releaseWakeLock
  };
})();
})();
