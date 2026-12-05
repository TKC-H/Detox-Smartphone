import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {
  auth,
  firestore,
  STORAGE_KEYS,
  MIN_HISTORY_ELAPSED_MS,
  WEEKDAYS,
  localDateKey,
  isValidWeeklyGoals,
  aggregateDailyMinutes,
  renderDailyChartHTML
} from "./firebase-shared.js";

(() => {
  const input = document.getElementById("dailyGoalMinutes");
  const saveButton = document.getElementById("saveDailyGoal");
  const status = document.getElementById("goalStatus");
  if (!input || !saveButton || !status) return;

  let user = null;
  let paintQueued = false;
  let selectedDay = new Date().getDay();
  let weeklyGoals = readWeeklyGoals();

  // 初期状態は「履歴を公開しない」にチェックがついていない状態（＝公開状態 shareHistory: true）にする
  const privacyCheckbox = document.getElementById("shareHistoryInput");
  if (privacyCheckbox) {
    const checkedDescriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked");
    if (checkedDescriptor?.get && checkedDescriptor?.set) {
      // 初期DOM状態が未設定の場合は公開(true)として初期化
      if (!privacyCheckbox.dataset.initialized) {
        checkedDescriptor.set.call(privacyCheckbox, true);
        privacyCheckbox.dataset.initialized = "1";
      }
      Object.defineProperty(privacyCheckbox, "checked", {
        configurable: true,
        get() {
          return !checkedDescriptor.get.call(this);
        },
        set(value) {
          checkedDescriptor.set.call(this, !Boolean(value));
        }
      });
    }
    const labelText = privacyCheckbox.closest("label")?.querySelector("span");
    if (labelText) labelText.textContent = "フレンドに自分の計測履歴を見せない";
    privacyCheckbox.setAttribute("aria-label", "フレンドに自分の計測履歴を見せない");
  }

  // 曜日選択UIの構築
  const goalControls = input.closest(".goal-controls");
  let weekdaySelect = null;
  if (goalControls) {
    const inputLabel = input.closest("label");
    if (inputLabel && inputLabel.firstChild) inputLabel.firstChild.textContent = "目標（分）";
    const dayLabel = document.createElement("label");
    dayLabel.append(document.createTextNode("曜日"));
    weekdaySelect = document.createElement("select");
    weekdaySelect.id = "dailyGoalWeekday";
    weekdaySelect.setAttribute("aria-label", "目標を設定する曜日");
    WEEKDAYS.forEach((day, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `${day}曜日`;
      weekdaySelect.append(option);
    });
    dayLabel.append(weekdaySelect);
    goalControls.prepend(dayLabel);
    weekdaySelect.value = String(selectedDay);
    weekdaySelect.addEventListener("change", () => {
      selectedDay = Number(weekdaySelect.value);
      input.value = String(weeklyGoals[selectedDay]);
      statusText(`${WEEKDAYS[selectedDay]}曜日の目標は ${weeklyGoals[selectedDay]} 分です。`);
    });
  }

  function readGoal() {
    const value = Number(localStorage.getItem(STORAGE_KEYS.GOAL));
    return Number.isInteger(value) && value >= 1 && value <= 1440 ? value : 120;
  }

  function readWeeklyGoals() {
    const fallback = readGoal();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.WEEKLY_GOAL) || "null");
      if (isValidWeeklyGoals(saved)) {
        return Object.fromEntries(WEEKDAYS.map((_, day) => [day, Number(saved[day])]));
      }
    } catch (_) {}
    return Object.fromEntries(WEEKDAYS.map((_, day) => [day, fallback]));
  }

  function setLocalGoals(goals) {
    weeklyGoals = Object.fromEntries(WEEKDAYS.map((_, day) => [day, Number(goals[day])]));
    localStorage.setItem(STORAGE_KEYS.WEEKLY_GOAL, JSON.stringify(weeklyGoals));
    localStorage.setItem(STORAGE_KEYS.GOAL, String(weeklyGoals[new Date().getDay()]));
    input.value = String(weeklyGoals[selectedDay]);
  }

  function statusText(text) {
    status.textContent = text;
  }

  if (weekdaySelect) weekdaySelect.value = String(selectedDay);
  input.value = String(weeklyGoals[selectedDay]);
  statusText(`現在の目標：${WEEKDAYS[selectedDay]}曜日 ${weeklyGoals[selectedDay]} 分。曜日を選んで設定できます。`);

  async function syncGoal() {
    if (!user || !firestore) return;
    const profileRef = doc(firestore, "users", user.uid, "profile", "settings");
    const goalRef = doc(firestore, "users", user.uid, "goals", "daily");
    const publicProfileRef = doc(firestore, "profiles", user.uid);

    if (localStorage.getItem(STORAGE_KEYS.GOAL_PENDING) === "1") {
      await writeCloudGoals(profileRef, goalRef);
      localStorage.removeItem(STORAGE_KEYS.GOAL_PENDING);
      statusText("曜日ごとの目標を端末とGoogleアカウントに保存しました。");
      return;
    }

    const [profileSnapshot, goalSnapshot, publicSnapshot] = await Promise.all([
      getDoc(profileRef),
      getDoc(goalRef),
      getDoc(publicProfileRef)
    ]);

    // 公開設定が未保存のアカウントは自動的に公開(shareHistory: true)で初期化
    if (publicSnapshot.exists() && publicSnapshot.data().shareHistory === undefined) {
      await setDoc(publicProfileRef, { shareHistory: true }, { merge: true });
    }

    const profileData = profileSnapshot.exists() ? profileSnapshot.data() : {};
    const goalData = goalSnapshot.exists() ? goalSnapshot.data() : {};
    const cloudWeekly = isValidWeeklyGoals(goalData.weeklyDetoxGoalMinutes)
      ? goalData.weeklyDetoxGoalMinutes
      : profileData.weeklyDetoxGoalMinutes;

    if (isValidWeeklyGoals(cloudWeekly)) {
      setLocalGoals(cloudWeekly);
      statusText("曜日ごとの目標をGoogleアカウントから同期しました。");
    } else {
      const oldGoal = Number(goalData.dailyDetoxGoalMinutes ?? profileData.dailyDetoxGoalMinutes);
      const migratedGoal = Number.isInteger(oldGoal) && oldGoal >= 1 && oldGoal <= 1440 ? oldGoal : readGoal();
      setLocalGoals(Object.fromEntries(WEEKDAYS.map((_, day) => [day, migratedGoal])));
      await writeCloudGoals(profileRef, goalRef);
      statusText("これまでの目標を各曜日に引き継いでGoogleアカウントに保存しました。");
    }
    scheduleCalendarPaint();
  }

  async function writeCloudGoals(profileRef, goalRef) {
    const data = {
      dailyDetoxGoalMinutes: weeklyGoals[new Date().getDay()],
      weeklyDetoxGoalMinutes: weeklyGoals,
      dailyDetoxGoalUpdatedAt: Date.now(),
      updatedAt: Date.now()
    };
    await setDoc(profileRef, data, { merge: true });
    await setDoc(goalRef, data, { merge: true });
  }

  saveButton.addEventListener("click", async () => {
    const value = Number(input.value);
    if (!Number.isInteger(value) || value < 1 || value > 1440) {
      statusText("目標時間は1〜1440分で入力してください。");
      input.focus();
      return;
    }
    try {
      const updatedGoals = { ...weeklyGoals, [selectedDay]: value };
      setLocalGoals(updatedGoals);
      localStorage.setItem(STORAGE_KEYS.GOAL_PENDING, "1");
      statusText(`${WEEKDAYS[selectedDay]}曜日の目標を${value}分に保存しました。Google連携時に同期されます。`);
      if (user && firestore) {
        await syncGoal();
      }
      scheduleCalendarPaint();
    } catch (error) {
      console.warn("デトックス目標を保存できませんでした。", error);
      statusText("保存できませんでした。通信状態とFirestoreルールを確認してください。");
    }
  });

  onAuthStateChanged(auth, nextUser => {
    user = nextUser;
    if (!user) {
      statusText(`現在の目標：${WEEKDAYS[selectedDay]}曜日 ${weeklyGoals[selectedDay]} 分。Google連携時に同期されます。`);
      return;
    }
    syncGoal().catch(error => {
      console.warn("デトックス目標を同期できませんでした。", error);
      statusText("目標は端末に保存されています。Google同期は次回再試行します。");
    });
  });

  function scheduleCalendarPaint() {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(() => {
      paintQueued = false;
      paintCalendarAndChart();
    });
  }

  function paintCalendarAndChart() {
    const grid = document.getElementById("calendarGrid");
    let entries = [];
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.HISTORY) || "[]");
      if (Array.isArray(stored)) entries = stored;
    } catch (_) {}

    // 1分以上の有効な履歴のみを集計
    const { totalsMs, dailySeries } = aggregateDailyMinutes(entries, 7);

    // 1分未満の履歴リスト項目を非表示化（DOM上の履歴リストがある場合）
    const historyList = document.getElementById("historyList");
    if (historyList) {
      for (const item of historyList.querySelectorAll("[data-elapsed-ms]")) {
        const ms = Number(item.dataset.elapsedMs);
        if (Number.isFinite(ms) && ms < MIN_HISTORY_ELAPSED_MS) {
          item.style.display = "none";
        }
      }
    }

    // 日別グラフの挿入・更新
    if (grid) {
      let chartContainer = document.getElementById("myDailyChartContainer");
      if (!chartContainer) {
        chartContainer = document.createElement("div");
        chartContainer.id = "myDailyChartContainer";
        grid.parentElement?.insertBefore(chartContainer, grid);
      }
      chartContainer.innerHTML = renderDailyChartHTML(dailySeries, weeklyGoals);

      // カレンダー各日の色付け
      const today = localDateKey(new Date());
      for (const cell of grid.querySelectorAll(".calendar-day:not(.empty)")) {
        const label = cell.getAttribute("aria-label") || "";
        const match = label.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
        if (!match) continue;
        const year = Number(match[1]);
        const month = Number(match[2]);
        const day = Number(match[3]);
        const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const goal = weeklyGoals[new Date(year, month - 1, day).getDay()];
        const total = totalsMs.get(key) || 0;

        cell.classList.remove("goal-achieved", "goal-missed", "goal-today-pending");
        cell.style.removeProperty("background-color");
        cell.style.removeProperty("color");

        if (total >= goal * 60_000) {
          cell.classList.add("goal-achieved");
          cell.style.setProperty("background-color", "#166534", "important");
          cell.style.setProperty("color", "#f0fdf4", "important");
        } else if (key < today) {
          cell.classList.add("goal-missed");
          cell.style.setProperty("background-color", "#7f1d1d", "important");
          cell.style.setProperty("color", "#fef2f2", "important");
        } else if (key === today) {
          cell.classList.add("goal-today-pending");
          cell.style.setProperty("box-shadow", "inset 0 0 0 2px #f59e0b", "important");
        }
        cell.title = `${Math.floor(total / 60_000)} / ${goal} 分`;
      }
    }
  }

  const grid = document.getElementById("calendarGrid");
  if (grid) new MutationObserver(scheduleCalendarPaint).observe(grid, { childList: true });
  document.getElementById("historyTab")?.addEventListener("click", scheduleCalendarPaint);
  window.addEventListener("storage", event => {
    if (
      event.key === STORAGE_KEYS.HISTORY ||
      event.key === STORAGE_KEYS.GOAL ||
      event.key === STORAGE_KEYS.WEEKLY_GOAL
    ) {
      scheduleCalendarPaint();
    }
  });

  scheduleCalendarPaint();
})();
