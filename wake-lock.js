/**
 * Screen Wake Lock API (navigator.wakeLock) 管理モジュール
 * タイマー動作中にOSへ「画面をスリープさせないでください」とリクエストを送り、
 * タブ復帰時の自動再取得や、タイマー停止時の安全な解放を行います。
 */
(() => {
  // Wake Lock の保持状態
  let wakeLockSentinel = null;
  // タイマーが動作中であるかどうかのフラグ
  let isTimerActive = false;

  const statusBadge = document.getElementById("wakeLockStatus");

  /**
   * 画面上のWake Lock状態バッジを更新する
   * @param {"idle" | "active" | "unsupported" | "error"} state
   * @param {string} [detail]
   */
  function updateBadge(state, detail = "") {
    if (!statusBadge) return;
    statusBadge.classList.remove("active", "unsupported");

    if (state === "unsupported") {
      statusBadge.classList.add("unsupported");
      statusBadge.innerHTML = `<span>⚠️ このブラウザは画面スリープ防止に非対応です</span>`;
      return;
    }

    if (state === "active") {
      statusBadge.classList.add("active");
      statusBadge.innerHTML = `<span>🔆 画面スリープ防止: 有効（画面消灯をブロック中）</span>`;
      return;
    }

    if (state === "error") {
      statusBadge.innerHTML = `<span>🌙 画面スリープ防止: 待機中${detail ? ` (${detail})` : ""}</span>`;
      return;
    }

    statusBadge.innerHTML = `<span>🔆 画面スリープ防止: 待機中</span>`;
  }

  /**
   * Screen Wake Lock API のサポート有無を確認
   */
  function isSupported() {
    return typeof navigator !== "undefined" && "wakeLock" in navigator;
  }

  /**
   * OSに対して画面スリープ防止をリクエストする
   */
  async function requestWakeLock() {
    isTimerActive = true;

    if (!isSupported()) {
      updateBadge("unsupported");
      return false;
    }

    // すでに有効なロックを取得済みの場合は重複リクエストしない
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      updateBadge("active");
      return true;
    }

    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      updateBadge("active");

      // OS側（省電力モード移行や画面切り替え等）でロックが解除された際の検知
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
        if (!isTimerActive) {
          updateBadge("idle");
        }
      });

      return true;
    } catch (err) {
      // バッテリー残量低下やバックグラウンド状態などで拒否された場合
      console.warn("Screen Wake Lock の取得に失敗しました:", err);
      updateBadge("error", "省電力設定等により保留");
      return false;
    }
  }

  /**
   * OSへの画面スリープ防止リクエストを解放する
   */
  async function releaseWakeLock() {
    isTimerActive = false;

    if (!wakeLockSentinel) {
      if (isSupported()) updateBadge("idle");
      return;
    }

    try {
      await wakeLockSentinel.release();
    } catch (err) {
      console.warn("Screen Wake Lock の解放時にエラーが発生しました:", err);
    } finally {
      wakeLockSentinel = null;
      if (isSupported()) updateBadge("idle");
    }
  }

  /**
   * ページが再びフォアグラウンド（表示状態）に戻ったとき、
   * タイマーが動作中であれば自動的に Wake Lock を再取得する
   * （ブラウザ仕様により、タブ非表示時にWake Lockは自動解放されるため必須）
   */
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && isTimerActive) {
      await requestWakeLock();
    }
  });

  // ページ離脱時のクリーンアップ
  window.addEventListener("pagehide", () => {
    if (wakeLockSentinel) {
      wakeLockSentinel.release().catch(() => {});
      wakeLockSentinel = null;
    }
  });

  // 既存のタイマーUI（ボタン表示やタイマーテキスト変化）と自動連動させる監視処理
  function setupTimerAutoSync() {
    const startBtn = document.getElementById("startButton");
    const stopBtn = document.getElementById("stopButton");
    const timerDisplay = document.getElementById("timerDisplay");

    if (startBtn) {
      startBtn.addEventListener("click", () => {
        const label = startBtn.textContent || "";
        // 「ストップ」「停止」「一時停止」状態のボタンが押された場合は解除、それ以外は有効化
        if (label.includes("ストップ") || label.includes("停止") || label.includes("終了")) {
          releaseWakeLock();
        } else {
          requestWakeLock();
        }
      });

      // ボタンのテキスト変化（「スタート」⇔「ストップ」等）を監視して状態を同期
      const btnObserver = new MutationObserver(() => {
        const label = startBtn.textContent || "";
        if (label.includes("ストップ") || label.includes("停止") || label.includes("計測中")) {
          if (!isTimerActive) requestWakeLock();
        } else if (label.includes("スタート") || label.includes("開始")) {
          if (isTimerActive) releaseWakeLock();
        }
      });
      btnObserver.observe(startBtn, { childList: true, characterData: true, subtree: true });
    }

    if (stopBtn) {
      stopBtn.addEventListener("click", () => {
        releaseWakeLock();
      });
    }

    // タイマー表示のカウントアップを検知してロックを維持（自動停止時は00:00:00リセットや履歴保存で解除）
    if (timerDisplay) {
      let lastText = timerDisplay.textContent;
      const timerObserver = new MutationObserver(() => {
        const currentText = timerDisplay.textContent;
        if (currentText !== lastText) {
          lastText = currentText;
          if (currentText === "00:00:00") {
            if (isTimerActive) releaseWakeLock();
          } else if (!isTimerActive && /^([0-9]{2}:){2}[0-9]{2}$/.test(currentText.trim())) {
            requestWakeLock();
          }
        }
      });
      timerObserver.observe(timerDisplay, { childList: true, characterData: true, subtree: true });
    }
  }

  // カスタムイベント経由での連携にも対応
  window.addEventListener("detox:timer-start", () => {
    requestWakeLock();
  });

  window.addEventListener("detox:timer-stop", () => {
    releaseWakeLock();
  });

  // 初期表示時のサポートチェックとタイマー連動の開始
  if (!isSupported()) {
    updateBadge("unsupported");
  } else {
    updateBadge("idle");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setupTimerAutoSync);
  } else {
    setupTimerAutoSync();
  }

  // グローバルAPIとして公開
  window.detoxWakeLock = {
    request: requestWakeLock,
    release: releaseWakeLock,
    isActive: () => Boolean(wakeLockSentinel && !wakeLockSentinel.released)
  };
})();
})();
