/**
 * Screen Wake Lock API (navigator.wakeLock) バックグラウンド制御モジュール
 * 既存の水平5秒検知・暗転画面タイマー・Firebase連携等のロジックやDOMには一切干渉せず、
 * タイマー動作中（暗転オーバーレイ表示中／タイマー進行中）のみOSへ画面消灯防止をリクエストします。
 * 画面上へのステータス表示は行いません。
 */
(() => {
  let wakeLockSentinel = null;
  let isTimerRunning = false;

  /**
   * ブラウザが Screen Wake Lock API に対応しているか判定
   */
  function isSupported() {
    return typeof navigator !== "undefined" && "wakeLock" in navigator;
  }

  /**
   * OSに対して画面スリープ防止（screen）をリクエスト
   */
  async function requestWakeLock() {
    isTimerRunning = true;

    if (!isSupported()) return false;
    if (wakeLockSentinel && !wakeLockSentinel.released) return true;

    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
      });
      return true;
    } catch (err) {
      // 省電力モードやバックグラウンド状態などでOSから拒否された場合は静かに無視
      console.warn("Screen Wake Lock リクエスト保留:", err);
      return false;
    }
  }

  /**
   * OSへの画面スリープ防止リクエストを解放
   */
  async function releaseWakeLock() {
    isTimerRunning = false;

    if (!wakeLockSentinel) return;

    try {
      await wakeLockSentinel.release();
    } catch (_) {
      // 既に解放済みのエラーは無視
    } finally {
      wakeLockSentinel = null;
    }
  }

  /**
   * ブラウザ仕様上、別タブやホーム画面へ移動するとWake Lockは自動解放されるため、
   * 再度アプリ画面に戻った際にタイマー動作中であれば自動的に再取得する
   */
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState === "visible" && isTimerRunning) {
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

  /**
   * 既存のタイマー動作状態（暗転画面の表示状態やタイマーの進行）を自動検知して連動させる
   */
  function observeExistingTimerState() {
    // 1. タイマー数値の進行・リセットを監視
    const timerDisplay = document.getElementById("timerDisplay");
    let lastTimerText = timerDisplay ? timerDisplay.textContent : "";

    function evaluateState() {
      // 暗転画面（デトックス中の黒いオーバーレイ画面）が表示されているか判定
      const darkOverlays = document.querySelectorAll(
        '[id*="dark" i], [id*="blackout" i], [id*="lock" i], [id*="overlay" i], [class*="dark" i], [class*="blackout" i], [class*="overlay" i]'
      );
      let isDarkScreenVisible = false;
      for (const el of darkOverlays) {
        if (el.id === "friendDetailModal") continue;
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity) > 0 &&
          rect.width >= window.innerWidth * 0.8 &&
          rect.height >= window.innerHeight * 0.8
        ) {
          isDarkScreenVisible = true;
          break;
        }
      }

      // タイマー表示が "00:00:00" 以外で動いているか判定
      const currentTimerText = timerDisplay ? timerDisplay.textContent.trim() : "";
      const isCounting =
        currentTimerText !== "" &&
        currentTimerText !== "00:00:00" &&
        currentTimerText !== lastTimerText;
      lastTimerText = currentTimerText;

      if (isDarkScreenVisible || isCounting) {
        if (!isTimerRunning) {
          requestWakeLock();
        }
      } else if (currentTimerText === "00:00:00" && !isDarkScreenVisible) {
        if (isTimerRunning) {
          releaseWakeLock();
        }
      }
    }

    // DOMのクラス変更・style変更・テキスト変化を監視（既存処理への副作用なし）
    const observer = new MutationObserver(() => {
      evaluateState();
    });

    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class", "style", "hidden"],
      childList: true,
      characterData: true,
      subtree: true
    });

    // カスタムイベントによる明示的制御にも対応
    window.addEventListener("detox:timer-start", () => requestWakeLock());
    window.addEventListener("detox:timer-stop", () => releaseWakeLock());
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", observeExistingTimerState);
  } else {
    observeExistingTimerState();
  }

  // 必要に応じて外部スクリプトから直接呼べるグローバル参照
  window.detoxWakeLock = {
    request: requestWakeLock,
    release: releaseWakeLock
  };
})();
})();
