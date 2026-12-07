/**
 * Screen Wake Lock API (navigator.wakeLock) バックグラウンド制御モジュール
 * 
 * ブラウザのセキュリティ仕様（ユーザージェスチャーの直後でないと Wake Lock が拒否される制約）に対応するため、
 * 「スタート」ボタンがタップされた瞬間に同期的に OS へ画面スリープ防止（screen）をリクエストします。
 * その後、5秒間の水平待機がキャンセルされた場合や、タイマーが停止・リセットされた場合に自動解放します。
 * 画面上へのステータス表示は一切行いません。
 */
(() => {
  let wakeLockSentinel = null;
  let shouldKeepAwake = false;

  /**
   * ブラウザが Screen Wake Lock API に対応しているか判定
   */
  function isSupported() {
    return typeof navigator !== "undefined" && "wakeLock" in navigator;
  }

  /**
   * OS へ画面スリープ防止（screen）をリクエスト
   */
  async function requestWakeLock() {
    shouldKeepAwake = true;
    if (!isSupported()) return;

    // すでに有効なロックを保持している場合は重複リクエストしない
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      return;
    }

    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
      });
    } catch (err) {
      // 省電力モードやバックグラウンド状態などでOSに拒否された場合
      console.warn("Wake Lock request failed:", err?.name, err?.message);
    }
  }

  /**
   * 保持している画面スリープ防止を解放
   */
  async function releaseWakeLock() {
    shouldKeepAwake = false;
    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (_) {
        // すでに解放済みの場合は無視
      } finally {
        wakeLockSentinel = null;
      }
    }
  }

  /**
   * 画面のテキストや状態から、タイマーが現在「停止・待機状態」に戻ったかを判定
   */
  function isTimerStoppedState() {
    const startBtn = document.querySelector("#startButton, #startTimerBtn, button[data-action='start']");
    if (startBtn) {
      const text = (startBtn.textContent || "").trim();
      const visible = startBtn.offsetParent !== null && getComputedStyle(startBtn).display !== "none";
      if (visible && text === "スタート") {
        return true;
      }
    }
    return false;
  }

  // 1. スタートボタンが押された「瞬間（ユーザータップの同期タイミング）」に即座に Wake Lock を確保
  document.addEventListener(
    "pointerdown",
    event => {
      const btn = event.target.closest("button");
      if (!btn) return;
      const label = (btn.textContent || "").trim();
      if (label.includes("スタート")) {
        requestWakeLock();
      } else if (label.includes("ストップ") || label.includes("終了") || label.includes("キャンセル") || label.includes("リセット")) {
        releaseWakeLock();
      }
    },
    true
  );

  // キーボード操作（Enter / Space）でのスタートにも対応
  document.addEventListener(
    "click",
    event => {
      const btn = event.target.closest("button");
      if (!btn) return;
      const label = (btn.textContent || "").trim();
      if (label.includes("スタート")) {
        requestWakeLock();
      } else if (label.includes("ストップ") || label.includes("終了") || label.includes("キャンセル") || label.includes("リセット")) {
        releaseWakeLock();
      }
    },
    true
  );

  // 2. 他のアプリやタブから戻ってきた際、まだタイマー計測中であれば自動で再取得
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && shouldKeepAwake) {
      if (isTimerStoppedState()) {
        releaseWakeLock();
      } else {
        requestWakeLock();
      }
    }
  });

  // 3. スマホの傾きキャンセル（5秒未満）や就寝時間による自動停止など、
  //    タイマーが「スタート」待機画面に戻ったことを検知して自動解放
  const observer = new MutationObserver(() => {
    if (shouldKeepAwake && isTimerStoppedState()) {
      releaseWakeLock();
    }
  });

  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden"]
    });
  } else {
    window.addEventListener("DOMContentLoaded", () => {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style", "hidden"]
      });
    });
  }

  // 外部スクリプトからも直接呼び出せるように公開
  window.DetoxWakeLock = {
    enable: requestWakeLock,
    disable: releaseWakeLock
  };
})();
})();
