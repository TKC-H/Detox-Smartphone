import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

(() => {
  const FIRESTORE_DATABASE_ID = "detox-smartphone-date2";
  const GOAL_KEY = "detox-smartphone-daily-goal-minutes-v1";
  const PENDING_KEY = "detox-smartphone-daily-goal-pending-v1";
  const HISTORY_KEY = "detox-phone-off-history-v1";
  const MIN_HISTORY_ELAPSED_MS = 60_000;
  const input = document.getElementById("dailyGoalMinutes");
  const saveButton = document.getElementById("saveDailyGoal");
  const status = document.getElementById("goalStatus");
  if (!input || !saveButton || !status) return;

  let user = null;
  let firestore = null;
  let paintQueued = false;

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

  // Friend goals live in a separate document so Firestore can grant access to
  // friends without exposing the rest of a user's private profile settings.
  const friendsScreen = document.getElementById("friendsScreen");
  let friendGoalList = null;
  let friendGoalStatus = null;
  if (friendsScreen) {
    const card = document.createElement("div");
    card.className = "panel";
    const heading = document.createElement("h3");
    heading.textContent = "フレンドの一日の目標";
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
  function localDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  function setLocalGoal(value) {
    localStorage.setItem(GOAL_KEY, String(value));
    input.value = String(value);
  }
  function statusText(text) { status.textContent = text; }

  input.value = String(readGoal());
  statusText(`現在の目標は一日 ${readGoal()} 分です。この端末に保存されています。`);

  async function syncGoal() {
    if (!user || !firestore) return;
    const ref = doc(firestore, "users", user.uid, "profile", "settings");
    if (localStorage.getItem(PENDING_KEY) === "1") {
      await setDoc(ref, { dailyDetoxGoalMinutes: readGoal(), dailyDetoxGoalUpdatedAt: Date.now() }, { merge: true });
      await setDoc(doc(firestore, "users", user.uid, "goals", "daily"), { dailyDetoxGoalMinutes: readGoal(), updatedAt: Date.now() }, { merge: true });
      localStorage.removeItem(PENDING_KEY);
      statusText("目標を端末とGoogleアカウントに保存しました。");
      return;
    }
    const snapshot = await getDoc(ref);
    const cloudGoal = snapshot.exists() ? Number(snapshot.data().dailyDetoxGoalMinutes) : NaN;
    if (Number.isInteger(cloudGoal) && cloudGoal >= 1 && cloudGoal <= 1440) {
      setLocalGoal(cloudGoal);
      statusText(`Googleアカウントから目標を同期しました（一日 ${cloudGoal} 分）。`);
    } else {
      await setDoc(ref, { dailyDetoxGoalMinutes: readGoal(), dailyDetoxGoalUpdatedAt: Date.now() }, { merge: true });
      statusText("現在の目標をGoogleアカウントに保存しました。");
    }
    await setDoc(doc(firestore, "users", user.uid, "goals", "daily"), { dailyDetoxGoalMinutes: readGoal(), updatedAt: Date.now() }, { merge: true });
    scheduleCalendarPaint();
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
        const goal = goalSnapshot.exists() ? Number(goalSnapshot.data().dailyDetoxGoalMinutes) : NaN;
        const row = document.createElement("li");
        row.className = "user-card";
        const name = document.createElement("strong");
        name.textContent = profile.name || "フレンド";
        const value = document.createElement("span");
        value.textContent = Number.isInteger(goal) && goal >= 1 && goal <= 1440 ? `一日 ${goal} 分` : "目標未設定";
        row.append(name, value);
        return row;
      }));
      friendGoalList.replaceChildren(...rows);
      friendGoalStatus.textContent = "フレンドの目標時間です。";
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
      setLocalGoal(value);
      localStorage.setItem(PENDING_KEY, "1");
      statusText(`目標をこの端末に保存しました（${value}分）。Google連携時に同期されます。`);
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
        statusText(`現在の目標は一日 ${readGoal()} 分です。この端末に保存されています。Google連携時に同期されます。`);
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

    const goalMs = readGoal() * 60_000;
    const today = localDateKey(new Date());
    for (const cell of grid.querySelectorAll(".calendar-day:not(.empty)")) {
      const label = cell.getAttribute("aria-label") || "";
      const match = label.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
      if (!match) continue;
      const key = `${match[1]}-${String(Number(match[2])).padStart(2, "0")}-${String(Number(match[3])).padStart(2, "0")}`;
      const total = totals.get(key) || 0;
      cell.classList.remove("goal-achieved", "goal-missed", "goal-today-pending");
      cell.style.removeProperty("background-color");
      cell.style.removeProperty("color");
      if (total >= goalMs) {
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
      cell.title = `${Math.floor(total / 60_000)} / ${readGoal()} 分`;
    }
  }

  const grid = document.getElementById("calendarGrid");
  if (grid) new MutationObserver(scheduleCalendarPaint).observe(grid, { childList: true });
  document.getElementById("historyTab")?.addEventListener("click", scheduleCalendarPaint);
  window.addEventListener("storage", event => {
    if (event.key === HISTORY_KEY || event.key === GOAL_KEY) scheduleCalendarPaint();
  });
  scheduleCalendarPaint();
})();
