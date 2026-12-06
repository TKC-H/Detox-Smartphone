<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#101827">
  <link rel="manifest" href="manifest.webmanifest">
  <title>デトックスマホ</title>
  <style>
    :root { color-scheme: dark; font-family: system-ui, -apple-system, sans-serif; background: #101827; color: #f8fafc; }
    body { margin: 0; min-height: 100vh; box-sizing: border-box; display: flex; flex-direction: column; background: #101827; }
    
    /* App Shell / Layout matching original structure */
    header, nav, main, footer { box-sizing: border-box; }
    .app-container { max-width: 600px; margin: 0 auto; width: 100%; padding: 16px; flex: 1; display: flex; flex-direction: column; padding-bottom: 90px; }
    .screen { display: none; }
    .screen.active { display: flex; flex-direction: column; gap: 16px; }
    
    /* Cards & Controls */
    .card, .settings-card { background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 20px; box-shadow: 0 4px 20px rgba(0,0,0,0.3); }
    button { background: #38bdf8; color: #082f49; border: 0; border-radius: 12px; padding: 12px 20px; font: inherit; font-weight: 700; cursor: pointer; transition: opacity 0.2s; }
    button:active { transform: scale(0.98); }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    
    /* Timer Screen Specifics */
    #timerScreen { text-align: center; align-items: center; justify-content: center; padding-top: 20px; }
    #timerDisplay { font-size: 3.8rem; font-weight: 800; color: #4ade80; margin: 16px 0; font-variant-numeric: tabular-nums; }
    #status { font-size: 0.95rem; color: #cbd5e1; line-height: 1.6; min-height: 2.5em; margin: 10px 0; }
    .streak-badge { display: inline-flex; align-items: center; gap: 6px; margin: 6px auto 12px; padding: 6px 14px; background: linear-gradient(135deg, #1e293b, #0f172a); border: 1px solid #f59e0b; border-radius: 20px; color: #f59e0b; font-weight: 700; font-size: 0.9rem; box-shadow: 0 4px 12px rgba(245,158,11,0.15); }

    /* Bottom Navigation Bar */
    .bottom-nav { position: fixed; bottom: 0; left: 0; right: 0; background: rgba(15, 23, 42, 0.95); backdrop-filter: blur(10px); border-top: 1px solid #334155; display: flex; justify-content: space-around; padding: 10px 0; z-index: 1000; }
    .nav-button { background: transparent; color: #94a3b8; border: 0; font-size: 0.8rem; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 12px; cursor: pointer; }
    .nav-button.active { color: #38bdf8; }

    /* Dim / Power-saving Mode during Detox Timer */
    body.detox-dim-mode { background: #000 !important; color: #333 !important; }
    body.detox-dim-mode *:not(#dimTimerDisplay):not(#dimTimerDisplay *):not(#dimStopButton):not(#dimStopButton *) { opacity: 0.02 !important; pointer-events: none; }
    #dimTimerDisplay { display: none; }
    body.detox-dim-mode #dimTimerDisplay { position: fixed; inset: 0; display: grid; place-content: center; font-size: 4rem; color: rgba(74, 222, 128, 0.45); background: #000; z-index: 99998; opacity: 1 !important; font-variant-numeric: tabular-nums; }
    #dimStopButton { display: none; }
    body.detox-dim-mode #dimStopButton { position: fixed; bottom: 35px; left: 50%; transform: translateX(-50%); z-index: 99999; opacity: 0.35 !important; pointer-events: auto !important; background: #334155; color: #94a3b8; border: 0; border-radius: 8px; padding: 6px 16px; font-size: 0.8rem; cursor: pointer; }
    body.detox-dim-mode #dimStopButton:hover { opacity: 0.8 !important; }

    /* Calendar & History Grid */
    .calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; text-align: center; margin-top: 12px; }
    .calendar-day { background: #1e293b; padding: 10px 4px; border-radius: 8px; font-size: 0.85rem; color: #cbd5e1; }
    .calendar-day.goal-achieved { background: #166534 !important; color: #f0fdf4 !important; }
    .calendar-day.goal-missed { background: #7f1d1d !important; color: #fef2f2 !important; }
    .calendar-day.goal-today-pending { box-shadow: inset 0 0 0 2px #f59e0b !important; }

    /* Modal for Friends Detail */
    #friendDetailModal { position: fixed; inset: 0; z-index: 99999; background: rgba(0,0,0,0.75); display: none; align-items: center; justify-content: center; padding: 16px; }
    #friendDetailContent { width: 100%; max-width: 520px; max-height: 88vh; overflow-y: auto; background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 14px; padding: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
    
    .install-guide { position: relative; padding: 18px; margin: 18px 0; border: 1px solid #334155; border-radius: 16px; background: #1e293b; text-align: left; }
  </style>
</head>
<body>
  <div class="app-container">
    
    <!-- Timer Screen -->
    <section id="timerScreen" class="screen active">
      <div id="streakBadge" class="streak-badge">🔥 <span id="streakCount">0</span> 日連続目標達成！</div>
      <div class="card" style="width: 100%;">
        <h2>デトックスタイマー</h2>
        <div id="timerDisplay">00:00:00</div>
        <p id="status" role="status" aria-live="polite">「スタート」を押して、スマホを平らなところに置いてください。</p>
        <button id="startButton" type="button">スタート</button>
      </div>
    </section>

    <!-- History Screen -->
    <section id="historyScreen" class="screen">
      <h2 id="historyHeading">計測履歴</h2>
      <p class="goal-legend">1分以上の計測履歴を表示し、目標時間の集計にも反映します。就寝時間帯は計測・記録から除外されます。</p>
      <div class="card">
        <h3>カレンダー確認</h3>
        <div id="calendarGrid" class="calendar-grid"></div>
      </div>
      <div class="card">
        <h3>履歴一覧</h3>
        <div id="historyList"></div>
      </div>
    </section>

    <!-- Settings Screen -->
    <section id="settingsScreen" class="screen">
      <h2 id="settingsHeading">設定</h2>
      <div class="settings-card goal-card">
        <h3>一日のデトックス目標</h3>
        <p>曜日ごとに目標時間を設定できます。Googleログインするとクラウドに同期されます。</p>
        <div class="goal-controls" style="display:grid; grid-template-columns:1fr auto; gap:10px; margin-top:12px;">
          <label>目標（分）<input id="dailyGoalMinutes" type="number" min="1" max="1440" inputmode="numeric" style="width:100%; padding:10px; border-radius:8px; background:#0f172a; color:#fff; border:1px solid #475569;"></label>
          <button id="saveDailyGoal" type="button">目標を保存</button>
        </div>
        <p id="goalStatus" role="status" aria-live="polite"></p>
      </div>
    </section>

    <!-- Friends Screen -->
    <section id="friendsScreen" class="screen">
      <h2>フレンド</h2>
      <div class="card">
        <p>フレンドを追加して、お互いのデトックス状況を確認しましょう。</p>
        <div id="friendsList"></div>
      </div>
    </section>

  </div>

  <!-- Bottom Navigation Bar -->
  <nav class="bottom-nav">
    <button class="nav-button active" data-target="timerScreen">⏱ タイマー</button>
    <button class="nav-button" data-target="historyScreen">📊 履歴</button>
    <button class="nav-button" data-target="settingsScreen">⚙ 設定</button>
    <button class="nav-button" data-target="friendsScreen">👥 フレンド</button>
  </nav>

  <!-- Friend Detail Modal Container -->
  <div id="friendDetailModal">
    <div id="friendDetailContent">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
        <h3 id="friendDetailTitle" style="margin:0; font-size:18px;">フレンド詳細</h3>
        <button type="button" id="closeFriendDetail" style="background:#334155; color:#f8fafc; border:0; border-radius:8px; padding:6px 12px; cursor:pointer;">閉じる</button>
      </div>
      <div id="friendDetailBody" style="font-size:14px; line-height:1.6;">読み込み中...</div>
    </div>
  </div>

  <!-- Load Original Module Scripts -->
  <script type="module" src="./firebase-shared.js"></script>
  <script type="module" src="./daily-goal.js"></script>
  <script type="module" src="./bedtime.js"></script>
  <script type="module" src="./friends-detail.js"></script>

  <!-- Core App Logic & Smart Detox Timer Integration -->
  <script type="module">
    import { STORAGE_KEYS, WEEKDAYS, localDateKey, isValidWeeklyGoals } from "./firebase-shared.js";

    // Navigation Tabs Switching
    document.querySelectorAll(".nav-button").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".nav-button").forEach(b => b.classList.remove("active"));
        document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
        btn.classList.add("active");
        const target = document.getElementById(btn.dataset.target);
        if (target) target.classList.add("active");
      });
    });

    function readWeeklyGoals() {
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.WEEKLY_GOAL) || "null");
        if (isValidWeeklyGoals(saved)) return Object.fromEntries(WEEKDAYS.map((_, day) => [day, Number(saved[day])]));
      } catch (_) {}
      return Object.fromEntries(WEEKDAYS.map((_, day) => [day, 120]));
    }

    function calculateStreak(history, weeklyGoals) {
      if (!history || !Array.isArray(history)) return 0;
      const dailyMinutes = {};
      history.forEach(session => {
        if (Number.isFinite(session?.finishedAt) && Number.isFinite(session?.elapsed) && session.elapsed >= 60000) {
          const dateKey = localDateKey(new Date(session.finishedAt));
          dailyMinutes[dateKey] = (dailyMinutes[dateKey] || 0) + session.elapsed;
        }
      });
      let streak = 0, d = new Date(), todayChecked = false;
      while (true) {
        const dateKey = localDateKey(d);
        const dayOfWeek = d.getDay();
        const goalMins = weeklyGoals ? Number(weeklyGoals[dayOfWeek] || 120) : 120;
        const totalMins = Math.floor((dailyMinutes[dateKey] || 0) / 60000);
        if (totalMins >= goalMins) {
          streak++; d.setDate(d.getDate() - 1); todayChecked = true;
        } else {
          if (!todayChecked && dateKey === localDateKey(new Date())) {
            d.setDate(d.getDate() - 1); todayChecked = true; continue;
          }
          break;
        }
      }
      return streak;
    }

    window.updateStreakUI = function() {
      const countEl = document.getElementById("streakCount");
      if (countEl) {
        try {
          const history = JSON.parse(localStorage.getItem(STORAGE_KEYS.HISTORY) || "[]");
          const goals = readWeeklyGoals();
          countEl.textContent = calculateStreak(history, goals);
        } catch (e) { countEl.textContent = "0"; }
      }
    };
    window.addEventListener("storage", updateStreakUI);
    setTimeout(updateStreakUI, 300);

    // Smart Detox Timer (5s Leveling Check + Dim Mode + Strict Interruption Check)
    window.session = { state: "idle", startAt: 0, elapsed: 0 };
    let levelingInterval = null;
    let activeOrientHandler = null;
    let levelingSecondsLeft = 5;
    let isLeveling = false;

    function formatTime(ms) {
      const totalSec = Math.floor(ms / 1000);
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      return [h, m, s].map(v => String(v).padStart(2, "0")).join(":");
    }

    function setupSmartDetoxTimer() {
      const startBtn = document.getElementById("startButton");
      const statusEl = document.getElementById("status");
      if (!startBtn || !statusEl) return;

      startBtn.addEventListener("click", async () => {
        if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
          try { await DeviceOrientationEvent.requestPermission(); } catch(e) {}
        }
        if (isLeveling) return;
        isLeveling = true;
        levelingSecondsLeft = 5;
        startBtn.disabled = true;
        statusEl.textContent = "📱 5秒間、スマホを平らなところに置いて動かさないでください (残り 5秒)";

        let baseBeta = null, baseGamma = null, stable = true;
        const cancelDuringLeveling = () => { stable = false; };
        window.addEventListener("pointerdown", cancelDuringLeveling, { capture: true, once: true });
        const visCancel = () => { if (document.visibilityState !== "visible") stable = false; };
        document.addEventListener("visibilitychange", visCancel);

        const orientHandler = (e) => {
          if (baseBeta === null) { baseBeta = e.beta; baseGamma = e.gamma; }
          else if (Math.abs(e.beta - baseBeta) > 4 || Math.abs(e.gamma - baseGamma) > 4) { stable = false; }
        };
        window.addEventListener("deviceorientation", orientHandler);

        levelingInterval = setInterval(() => {
          levelingSecondsLeft--;
          window.removeEventListener("pointerdown", cancelDuringLeveling, { capture: true });
          document.removeEventListener("visibilitychange", visCancel);

          if (!stable || levelingSecondsLeft <= 0) {
            clearInterval(levelingInterval);
            window.removeEventListener("deviceorientation", orientHandler);
            isLeveling = false;
            startBtn.disabled = false;
            if (!stable) {
              statusEl.textContent = "⚠️ スマホが動いたか、画面操作・移動があったためやり直しです。もう一度「スタート」を押してください。";
            } else {
              statusEl.textContent = "✨ 水平チェック完了！タイマーをスタートします。";
              startActualTimer();
            }
          } else {
            window.addEventListener("pointerdown", cancelDuringLeveling, { capture: true, once: true });
            document.addEventListener("visibilitychange", visCancel);
            statusEl.textContent = `📱 5秒間、スマホを平らなところに置いて動かさないでください (残り ${levelingSecondsLeft}秒)`;
          }
        }, 1000);
      });
    }

    let dimInterval = null;
    function startActualTimer() {
      window.session.state = "running";
      window.session.startAt = Date.now();
      renderTimer();

      document.body.classList.add("detox-dim-mode");

      let dimDisplay = document.getElementById("dimTimerDisplay");
      if (!dimDisplay) {
        dimDisplay = document.createElement("div");
        dimDisplay.id = "dimTimerDisplay";
        document.body.appendChild(dimDisplay);
      }

      let stopBtn = document.getElementById("dimStopButton");
      if (!stopBtn) {
        stopBtn = document.createElement("button");
        stopBtn.id = "dimStopButton";
        stopBtn.type = "button";
        stopBtn.textContent = "計測終了";
        stopBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          stopTimerAndSave();
        });
        document.body.appendChild(stopBtn);
      }
      stopBtn.hidden = false;

      dimInterval = setInterval(() => {
        const elapsed = Date.now() - window.session.startAt;
        dimDisplay.textContent = formatTime(elapsed);
      }, 500);
      dimDisplay.textContent = formatTime(0);

      const pointerHandler = (e) => {
        if (e.target.id === "dimStopButton") return;
        stopTimerAndSave();
      };
      window.addEventListener("pointerdown", pointerHandler, { capture: true });

      const visibilityHandler = () => {
        if (document.visibilityState !== "visible") stopTimerAndSave();
      };
      document.addEventListener("visibilitychange", visibilityHandler);

      let startBeta = null, startGamma = null;
      activeOrientHandler = (e) => {
        if (startBeta === null) { startBeta = e.beta; startGamma = e.gamma; }
        else if (Math.abs(e.beta - startBeta) > 6 || Math.abs(e.gamma - startGamma) > 6) {
          stopTimerAndSave();
        }
      };
      window.addEventListener("deviceorientation", activeOrientHandler);

      window._cleanupDetox = () => {
        clearInterval(dimInterval);
        window.removeEventListener("pointerdown", pointerHandler, { capture: true });
        document.removeEventListener("visibilitychange", visibilityHandler);
        window.removeEventListener("deviceorientation", activeOrientHandler);
        document.body.classList.remove("detox-dim-mode");
        if (stopBtn) stopBtn.hidden = true;
      };
    }

    window.renderTimer = function() {
      const display = document.getElementById("timerDisplay");
      if (!display) return;
      if (window.session.state === "running") {
        display.textContent = formatTime(Date.now() - window.session.startAt);
      } else if (window.session.state === "finished") {
        display.textContent = formatTime(window.session.elapsed);
      } else {
        display.textContent = "00:00:00";
      }
    };

    window.finishSession = function() {
      if (window.session.state !== "finished") {
        window.session.elapsed = Math.max(0, Date.now() - window.session.startAt);
        window.session.state = "finished";
        window.session.finishedAt = Date.now();
      }
      addFinishedSessionToHistory();
    };

    window.addFinishedSessionToHistory = function() {
      if (window.session.elapsed < 60000) return; // 1分以上のみ有効
      try {
        const history = JSON.parse(localStorage.getItem(STORAGE_KEYS.HISTORY) || "[]");
        history.unshift({ startAt: window.session.startAt, finishedAt: window.session.finishedAt || Date.now(), elapsed: window.session.elapsed });
        localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history));
      } catch (e) { console.warn("履歴保存エラー", e); }
    };

    function stopTimerAndSave() {
      if (window.session.state !== "running") return;
      const finalElapsed = Date.now() - window.session.startAt;
      if (window._cleanupDetox) window._cleanupDetox();

      window.session.state = "finished";
      window.session.elapsed = finalElapsed;
      window.session.finishedAt = Date.now();

      if (window.session.elapsed >= 60000) {
        addFinishedSessionToHistory();
      }

      renderTimer();
      updateStreakUI();

      const mins = Math.floor(finalElapsed / 60000);
      const secs = Math.floor((finalElapsed % 60000) / 1000);
      const statusEl = document.getElementById("status");
      if (statusEl) {
        statusEl.textContent = `✅ 計測終了！ 【${mins}分${secs}秒】 計測できました（履歴・グラフに反映されました）`;
      }
    }

    setTimeout(setupSmartDetoxTimer, 500);
  </script>
</body>
</html>