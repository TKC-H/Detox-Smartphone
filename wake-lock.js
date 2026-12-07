/**
 * Screen Wake Lock API (navigator.wakeLock) バックグラウンド制御モジュール
 * 
 * 修正点:
 * 1. スタートボタン押下直後の5秒水平カウント中に「スタートボタンがまだ画面にある」ことで
 *    誤って即座に Wake Lock を解除してしまうバグを修正（ボタン押下後6秒間は誤解除を防止し、
 *    実際にタイマーが動き出した後に「スタート」へ戻った時だけ解除）。
 * 2. iOS Safari（PWAモード等）で Wake Lock API が OS にブロックされる環境向けに、
 *    Web Audio API による完全無音（ゲイン0）の再生維持フォールバックを自動併用。
 * 3. 画面上へのステータス表示は一切行いません。
 */
(() => {
  let wakeLockSentinel = null;
  let shouldKeepAwake = false;
  let lockStartedAt = 0;
  let timerEverStarted = false;

  // Web Audio API による無音フォールバック用
  let audioCtx = null;
  let silentGain = null;
  let silentOsc = null;

  /**
   * ブラウザが Screen Wake Lock API に対応しているか判定
   */
  function isSupported() {
    return typeof navigator !== "undefined" && "wakeLock" in navigator;
  }

  /**
   * Web Audio API で完全無音（音量0）の再生を開始し、iOS等のスリープを抑制
   */
  function startSilentAudioFallback() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      if (!audioCtx) {
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      if (!silentOsc) {
        silentOsc = audioCtx.createOscillator();
        silentGain = audioCtx.createGain();
        silentGain.gain.value = 0.00001; // 完全に聞こえない極小値
        silentOsc.frequency.value = 20;
        silentOsc.connect(silentGain);
        silentGain.connect(audioCtx.destination);
        silentOsc.start();
      }
    } catch (_) {
      // 音声コンテキストが制限されている場合は無視
    }
  }

  /**
   * 無音フォールバックを停止
   */
  function stopSilentAudioFallback() {
    try {
      if (silentOsc) {
        silentOsc.stop();
        silentOsc.disconnect();
        silentOsc = null;
      }
      if (silentGain) {
        silentGain.disconnect();
        silentGain = null;
      }
      if (audioCtx && audioCtx.state !== "closed") {
        audioCtx.suspend().catch(() => {});
      }
    } catch (_) {}
  }

  /**
   * OS へ画面スリープ防止（screen）をリクエスト
   */
  async function requestWakeLock() {
    shouldKeepAwake = true;
    lockStartedAt = Date.now();
    timerEverStarted = false;

    // iOS PWA 等でのスリープ防止補助として無音オーディオも準備
    startSilentAudioFallback();

    if (!isSupported()) return;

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
   * 保持している画面スリープ防止を解放
   */
  async function releaseWakeLock() {
    shouldKeepAwake = false;
    timerEverStarted = false;
    stopSilentAudioFallback();

    if (wakeLockSentinel) {
      try {
        await wakeLockSentinel.release();
      } catch (_) {
      } finally {
        wakeLockSentinel = null;
      }
    }
  }

  /**
   * 現在タイマーが動作中（暗転画面表示中、またはカウント進行中）かどうかを判定
   */
  function isTimerActivelyRunning() {
    // 00:00:00 以外のタイマー表示になっているか確認
    const bodyText = document.body ? document.body.innerText : "";
    const timeMatch = bodyText.match(/\b(\d{2}):(\d{2}):(\d{2})\b/);
    if (timeMatch && timeMatch[0] !== "00:00:00") {
      return true;
    }

    // スタートボタンが非表示になっている（暗転ロック画面に切り替わっている）か確認
    const buttons = Array.from(document.querySelectorAll("button"));
    const startBtn = buttons.find(b => (b.textContent || "").trim() === "スタート");
    if (startBtn) {
      const style = getComputedStyle(startBtn);
      const isHidden = startBtn.offsetParent === null || style.display === "none" || style.visibility === "hidden";
      if (isHidden) {
        return true;
      }
    }

    return false;
  }

  /**
   * 監視ループ：タイマーが実際に開始された後、再び「スタート」待機状態に戻ったら解除する
   */
  setInterval(() => {
    if (!shouldKeepAwake) return;

    const running = isTimerActivelyRunning();
    if (running) {
      timerEverStarted = true;
      // もし何らかの理由で Wake Lock が外れていたら再取得を試みる
      if (isSupported() && (!wakeLockSentinel || wakeLockSentinel.released)) {
        navigator.wakeLock.request("screen").then(s => {
          wakeLockSentinel = s;
          s.addEventListener("release", () => { wakeLockSentinel = null; });
        }).catch(() => {});
      }
      return;
    }

    // 一度タイマーが動き出した後に停止状態へ戻った場合、またはスタート押下から10秒経っても開始されなかった（水平失敗キャンセル）場合
    const elapsedSinceClick = Date.now() - lockStartedAt;
    if (timerEverStarted || elapsedSinceClick > 10000) {
      releaseWakeLock();
    }
  }, 1000);

  // 1. スタートボタンが押された「瞬間（ユーザータップの同期タイミング）」に即座に Wake Lock を確保
  function handleUserAction(event) {
    const btn = event.target.closest("button");
    if (!btn) return;
    const label = (btn.textContent || "").trim();
    if (label.includes("スタート")) {
      requestWakeLock();
    } else if (
      label.includes("ストップ") ||
      label.includes("終了") ||
      label.includes("キャンセル") ||
      label.includes("リセット")
    ) {
      releaseWakeLock();
    }
  }

  document.addEventListener("pointerdown", handleUserAction, true);
  document.addEventListener("click", handleUserAction, true);

  // 2. 他のアプリやタブから戻ってきた際、まだタイマー計測中であれば自動で再取得
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && shouldKeepAwake) {
      startSilentAudioFallback();
      if (isSupported() && (!wakeLockSentinel || wakeLockSentinel.released)) {
        navigator.wakeLock.request("screen").then(s => {
          wakeLockSentinel = s;
          s.addEventListener("release", () => { wakeLockSentinel = null; });
        }).catch(() => {});
      }
    }
  });

  // 外部スクリプトからも直接呼び出せるように公開
  window.DetoxWakeLock = {
    enable: requestWakeLock,
    disable: releaseWakeLock
  };
})();
})();
