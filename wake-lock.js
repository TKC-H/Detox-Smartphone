/**
 * Screen Wake Lock API + 無音キープアライブによる画面消灯防止モジュール
 * - 既存のタイマー（水平5秒検知・暗転画面）や設定画面には一切干渉しません
 * - 画面上へのステータス表示も行いません
 */
(() => {
  let wakeLockSentinel = null;
  let isLockDesired = false;
  let audioCtx = null;
  let keepAliveTimer = null;

  /**
   * iOS PWA / Safari 向け：完全無音の Web Audio でスリープ抑制を補助
   */
  function startSilentAudioKeepAlive() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      if (!audioCtx) {
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }

      if (!keepAliveTimer) {
        keepAliveTimer = setInterval(() => {
          if (!isLockDesired || !audioCtx) return;
          try {
            if (audioCtx.state === "suspended") {
              audioCtx.resume().catch(() => {});
            }
            // 1サンプルだけの完全無音バッファを再生してアクティブ状態を維持
            const buffer = audioCtx.createBuffer(1, 1, 22050);
            const source = audioCtx.createBufferSource();
            source.buffer = buffer;
            source.connect(audioCtx.destination);
            source.start(0);
          } catch (_) {}
        }, 15000);
      }
    } catch (_) {}
  }

  function stopSilentAudioKeepAlive() {
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
    if (audioCtx && audioCtx.state === "running") {
      audioCtx.suspend().catch(() => {});
    }
  }

  /**
   * OSへ画面スリープ防止をリクエスト
   */
  async function acquireWakeLock() {
    isLockDesired = true;
    startSilentAudioKeepAlive();

    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      return;
    }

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
    stopSilentAudioKeepAlive();

    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (_) {
      } finally {
        wakeLockSentinel = null;
      }
    }
  }

  // 1. 「スタート」ボタンがタップされた瞬間に同期でロックを取得
  function handleUserAction(event) {
    const target = event.target;
    if (!target) return;

    const btn = target.closest("button");
    if (!btn) return;

    const text = (btn.textContent || "").trim();
    if (text.includes("スタート")) {
      acquireWakeLock();
      return;
    }

    if (
      text.includes("ストップ") ||
      text.includes("終了") ||
      text.includes("キャンセル") ||
      text.includes("リセット")
    ) {
      releaseWakeLock();
    }
  }

  document.addEventListener("pointerdown", handleUserAction, true);
  document.addEventListener("click", handleUserAction, true);

  // 2. タブ・アプリ復帰時にまだロック希望中なら再取得
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && isLockDesired) {
      acquireWakeLock();
    }
  });

  // 3. 暗転画面（デトックス実行中の全画面オーバーレイ）の状態を監視して自動再取得・自動解放
  let wasOverlayActive = false;
  setInterval(() => {
    if (!isLockDesired) {
      wasOverlayActive = false;
      return;
    }

    let isOverlayNow = false;
    const candidates = document.querySelectorAll("div, section");
    for (const el of candidates) {
      const style = getComputedStyle(el);
      if (
        (style.position === "fixed" || style.position === "absolute") &&
        el.offsetWidth >= window.innerWidth * 0.9 &&
        el.offsetHeight >= window.innerHeight * 0.9 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity || 1) > 0.1
      ) {
        isOverlayNow = true;
        break;
      }
    }

    if (isOverlayNow) {
      wasOverlayActive = true;
      // 暗転画面表示中にロックが外れていたら再取得
      if (!wakeLockSentinel || wakeLockSentinel.released) {
        acquireWakeLock();
      }
    } else if (wasOverlayActive) {
      // 暗転画面が閉じた（＝計測完了・傾けて終了した）らロック解放
      wasOverlayActive = false;
      releaseWakeLock();
    }
  }, 1000);

  window.DetoxWakeLock = {
    enable: acquireWakeLock,
    disable: releaseWakeLock
  };
})();
})();
