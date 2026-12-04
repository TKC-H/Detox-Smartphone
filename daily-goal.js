import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

(() => {
  const FIRESTORE_DATABASE_ID = "detox-smartphone-date2";
  const GOAL_KEY = "detox-smartphone-daily-goal-minutes-v1";
  const WEEKLY_GOAL_KEY = "detox-smartphone-weekly-goal-minutes-v1";
  const PENDING_KEY = "detox-smartphone-daily-goal-pending-v1";
  const HISTORY_KEY = "detox-phone-off-history-v1";
  const MIN_HISTORY_ELAPSED_MS = 60_000;
  const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
  const input = document.getElementById("dailyGoalMinutes");
  const saveButton = document.getElementById("saveDailyGoal");
  const status = document.getElementById("goalStatus");
  if (!input || !saveButton || !status) return;

  let user = null;
  let firestore = null;
  let paintQueued = false;
  let selectedDay = new Date().getDay();
  let weeklyGoals = readWeeklyGoals();

  // Keep the existing app's shareHistory data contract, while presenting the
  // checkbox as an opt-out: checked means "do not share my history".
  const privacyCheckbox = document.getElementById("shareHistoryInput");
  if (privacyCheckbox) {
    const checkedDescriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked");
    if (checkedDescriptor?.get && checkedDescriptor?.set) {
      Object.defineProperty(privacyCheckbox, "checked", {
        configurable: true,
        get() { return !checkedDescriptor.get.call(this); },
        set(value) { checkedDescriptor.set.call(this, !Boolean(value)); }
      });
    }
    const labelText = privacyCheckbox.closest("label")?.querySelector("span");
    if (labelText) labelText.textContent = "フレンドに自分の計測履歴を見せない";
    privacyCheckbox.setAttribute("aria-label", "フレンドに自分の計測履歴を見せない");
  }

  // Show the same seven weekday values that are stored and shared through Firestore.
  const goalControls = input.closest(".goal-controls");
  let weekdaySelect = null;
  if (goalControls) {
    const inputLabel = input.closest("label");
    if (inputLabel) inputLabel.firstChild.textContent = "目標（分）";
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

  // Friend goals live in a separate document so Firestore can grant access to
  // friends without exposing the rest of a user's private profile settings.
  const friendsScreen = document.getElementById("friendsScreen");
  let friendGoalList = null;
  let friendGoalStatus = null;
  if (friendsScreen) {
    const card = document.createElement("div");
    card.className = "panel";
    const heading = document.createElement("h3");
    heading.textContent = "フレンドの曜日ごとの目標";
    friendGoalStatus = document.createElement("p");
    friendGoalStatus.className = "account-status";
    friendGoalStatus.setAttribute("role", "status");
    friendGoalStatus.setAttribute("aria-live", "polite");
    friendGoalStatus.textContent = "Googleログイン後に表示されます。";
    friendGoalList = document.createElement("ul");
    friendGoalList.className = "user-list";
    card.append(heading, friendGoalStatus, friendGoalList);
    friendsScreen.append(card);
  }

  function readGoal() {
    const value = Number(localStorage.getItem(GOAL_KEY));
    return Number.isInteger(value) && value >= 1 && value <= 1440 ? value : 120;
  }
  function isValidWeeklyGoals(value) {
    return value && typeof value === "object" && !Array.isArray(value)
      && WEEKDAYS.every((_, day) => Number.isInteger(Number(value[day])) && Number(value[day]) >= 1 && Number(value[day]) <= 1440);
  }
  function readWeeklyGoals() {
    const fallback = readGoal();
    try {
      const saved = JSON.parse(localStorage.getItem(WEEKLY_GOAL_KEY) || "null");
      if (isValidWeeklyGoals(saved)) return Object.fromEntries(WEEKDAYS.map((_, day) => [day, Number(saved[day])]));
    } catch (_) {}
    return Object.fromEntries(WEEKDAYS.map((_, day) => [day, fallback]));
  }
  function localDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  function setLocalGoals(goals) {
    weeklyGoals = Object.fromEntries(WEEKDAYS.map((_, day) => [day, Number(goals[day])]));
    localStorage.setItem(WEEKLY_GOAL_KEY, JSON.stringify(weeklyGoals));
    localStorage.setItem(GOAL_KEY, String(weeklyGoals[new Date().getDay()]));
    input.value = String(weeklyGoals[selectedDay]);
  }
  function statusText(text) { status.textContent = text; }

  if (weekdaySelect) weekdaySelect.value = String(selectedDay);
  input.value = String(weeklyGoals[selectedDay]);
  statusText(`現在の目標：${WEEKDAYS[selectedDay]}曜日 ${weeklyGoals[selectedDay]} 分。曜日を選んで設定できます。`);

  async function syncGoal() {
    if (!user || !firestore) return;
    const profileRef = doc(firestore, "users", user.uid, "profile", "settings");
    const goalRef = doc(firestore, "users", user.uid, "goals", "daily");
    if (localStorage.getItem(PENDING_KEY) === "1") {
      await writeCloudGoals(profileRef, goalRef);
      localStorage.removeItem(PENDING_KEY);
      statusText("曜日ごとの目標を端末とGoogleアカウントに保存しました。");
      return;
    }

    const [profileSnapshot, goalSnapshot] = await Promise.all([getDoc(profileRef), getDoc(goalRef)]);
    const profileData = profileSnapshot.exists() ? profileSnapshot.data() : {};
    const goalData = goalSnapshot.exists() ? goalSnapshot.data() : {};
    const cloudWeekly = isValidWeeklyGoals(goalData.weeklyDetoxGoalMinutes)
      ? goalData.weeklyDetoxGoalMinutes
      : profileData.weeklyDetoxGoalMinutes;
    if (isValidWeeklyGoals(cloudWeekly)) {
      setLocalGoals(cloudWeekly);
      statusText("曜日ごとの目標をGoogleアカウントから同期しました。");
    } else {
      // Migrate existing one-goal-per-day accounts by using the old value for all weekdays.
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

  async function refreshFriendGoals() {
    if (!friendGoalList || !friendGoalStatus) return;
    friendGoalList.replaceChildren();
    if (!user || !firestore) {
      friendGoalStatus.textContent = "フレンドの目標を見るにはGoogleログインしてください。";
      return;
    }
    friendGoalStatus.textContent = "フレンドの目標を読み込んでいます…";
    try {
      const friends = await getDocs(collection(firestore, "users", user.uid, "friends"));
      if (friends.empty) {
        friendGoalStatus.textContent = "フレンドがまだいません。";
        return;
      }
      const rows = await Promise.all(friends.docs.map(async friend => {
        const [profileSnapshot, goalSnapshot] = await Promise.all([
          getDoc(doc(firestore, "profiles", friend.id)),
          getDoc(doc(firestore, "users", friend.id, "goals", "daily"))
        ]);
        const profile = profileSnapshot.exists() ? profileSnapshot.data() : {};
        const goalData = goalSnapshot.exists() ? goalSnapshot.data() : {};
        const cloudWeekly = goalData.weeklyDetoxGoalMinutes;
        const row = document.createElement("li");
        row.className = "user-card";
        const name = document.createElement("strong");
        name.textContent = profile.name || "フレンド";
        const value = document.createElement("span");
        if (isValidWeeklyGoals(cloudWeekly)) {
          value.textContent = WEEKDAYS.map((day, index) => `${day} ${Number(cloudWeekly[index])}分`).join(" ・ ");
        } else {
          const oldGoal = Number(goalData.dailyDetoxGoalMinutes);
          value.textContent = Number.isInteger(oldGoal) && oldGoal >= 1 && oldGoal <= 1440
            ? `毎日 ${oldGoal} 分` : "目標未設定";
        }
        row.append(name, value);
        return row;
      }));
      friendGoalList.replaceChildren(...rows);
      friendGoalStatus.textContent = "フレンドの曜日ごとの目標時間です。";
    } catch (error) {
      console.warn("フレンドの目標時間を読み込めませんでした。", error);
      friendGoalStatus.textContent = "目標時間を読み込めませんでした。Firestoreルールを確認してください。";
    }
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
      localStorage.setItem(PENDING_KEY, "1");
      statusText(`${WEEKDAYS[selectedDay]}曜日の目標を${value}分に保存しました。Google連携時に同期されます。`);
      if (user && firestore) {
        await syncGoal();
        await refreshFriendGoals();
      }
      scheduleCalendarPaint();
    } catch (error) {
      console.warn("デトックス目標を保存できませんでした。", error);
      statusText("保存できませんでした。通信状態とFirestoreルールを確認してください。");
    }
  });

  try {
    const config = {
      apiKey: "AIzaSyDAh9DFiePnMkALh94eVrYCWFjoKbcScWs",
      authDomain: "detox-smartphone.firebaseapp.com",
      projectId: "detox-smartphone",
      storageBucket: "detox-smartphone.firebasestorage.app",
      messagingSenderId: "816989733182",
      appId: "1:816989733182:web:b47e944a64abb08d10ec6f",
      measurementId: "G-N9RDMRT29H"
    };
    const app = getApps().length ? getApps()[0] : initializeApp(config);
    const auth = getAuth(app);
    firestore = getFirestore(app, FIRESTORE_DATABASE_ID);
    onAuthStateChanged(auth, nextUser => {
      user = nextUser;
      if (!user) {
        statusText(`現在の目標：${WEEKDAYS[selectedDay]}曜日 ${weeklyGoals[selectedDay]} 分。Google連携時に同期されます。`);
        void refreshFriendGoals();
        return;
      }
      syncGoal().then(refreshFriendGoals).catch(error => {
        console.warn("デトックス目標を同期できませんでした。", error);
        statusText("目標は端末に保存されています。Google同期は次回再試行します。");
      });
    });
    document.getElementById("friendsTab")?.addEventListener("click", () => { void refreshFriendGoals(); });
  } catch (error) {
    console.warn("目標のクラウド同期を初期化できませんでした。", error);
  }

  function scheduleCalendarPaint() {
    if (paintQueued) return;
    paintQueued = true;
    requestAnimationFrame(() => {
      paintQueued = false;
      paintCalendar();
    });
  }

  function paintCalendar() {
    const grid = document.getElementById("calendarGrid");
    if (!grid) return;
    let entries = [];
    try {
      const stored = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (Array.isArray(stored)) entries = stored;
    } catch (_) {}

    const totals = new Map();
    for (const entry of entries) {
      // Match the history list: only sessions lasting at least one minute count toward goals.
      if (!Number.isFinite(entry.finishedAt) || !Number.isFinite(entry.elapsed) || entry.elapsed < MIN_HISTORY_ELAPSED_MS) continue;
      const key = localDateKey(new Date(entry.finishedAt));
      totals.set(key, (totals.get(key) || 0) + entry.elapsed);
    }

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
      const total = totals.get(key) || 0;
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

  const grid = document.getElementById("calendarGrid");
  if (grid) new MutationObserver(scheduleCalendarPaint).observe(grid, { childList: true });
  document.getElementById("historyTab")?.addEventListener("click", scheduleCalendarPaint);
  window.addEventListener("storage", event => {
    if (event.key === HISTORY_KEY || event.key === GOAL_KEY || event.key === WEEKLY_GOAL_KEY) scheduleCalendarPaint();
  });
  scheduleCalendarPaint();
})();
