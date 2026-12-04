import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

(() => {
  const friendsList = document.getElementById("friendsList");
  if (!friendsList) return;

  // Goals are shown in each friend's inline detail panel, not in a separate list.
  const oldGoalHeading = [...document.querySelectorAll("h3")]
    .find(element => element.textContent.includes("フレンドの曜日ごとの目標"));
  oldGoalHeading?.closest(".panel")?.remove();

  let user = null;
  let firestore = null;
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const validGoals = value => value && typeof value === "object" && !Array.isArray(value)
    && weekdays.every((_, day) => Number.isInteger(Number(value[day])) && Number(value[day]) >= 1 && Number(value[day]) <= 1440);

  function formatDuration(ms) {
    const total = Math.floor(ms / 1000);
    return `${Math.floor(total / 3600)}時間 ${Math.floor((total % 3600) / 60)}分`;
  }
  function goalText(data) {
    if (validGoals(data.weeklyDetoxGoalMinutes)) {
      return weekdays.map((day, index) => `${day}曜日 ${Number(data.weeklyDetoxGoalMinutes[index])}分`).join(" ・ ");
    }
    const daily = Number(data.dailyDetoxGoalMinutes);
    return Number.isInteger(daily) && daily >= 1 && daily <= 1440 ? `毎日 ${daily}分` : "目標未設定";
  }
  function appendText(parent, tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  }

  async function toggleDetails(row, button) {
    let panel = row.querySelector(":scope > .friend-detail-content");
    if (panel && !panel.hidden) {
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
      button.textContent = "詳細";
      return;
    }
    if (!user || !firestore) return;
    if (!panel) {
      panel = document.createElement("div");
      panel.className = "friend-detail-content";
      row.append(panel);
    }
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    button.textContent = "閉じる";
    panel.replaceChildren();
    appendText(panel, "p", "目標と履歴を読み込んでいます…");
    try {
      const uid = row.dataset.uid;
      if (!uid) throw new Error("フレンドIDが見つかりません");
      const [profileSnapshot, goalSnapshot] = await Promise.all([
        getDoc(doc(firestore, "profiles", uid)),
        getDoc(doc(firestore, "users", uid, "goals", "daily"))
      ]);
      const profile = profileSnapshot.exists() ? profileSnapshot.data() : {};
      const goals = goalSnapshot.exists() ? goalSnapshot.data() : {};
      panel.replaceChildren();
      appendText(panel, "h4", "目標時間");
      appendText(panel, "p", goalText(goals));
      appendText(panel, "h4", "計測履歴");
      if (profile.shareHistory !== true) {
        appendText(panel, "p", "このフレンドは履歴を共有していません。");
        return;
      }
      const historySnapshot = await getDocs(collection(firestore, "users", uid, "history"));
      const entries = historySnapshot.docs.map(document => ({ id: document.id, ...document.data() }))
        .filter(entry => Number.isFinite(Number(entry.finishedAt)) && Number.isFinite(Number(entry.elapsed)) && Number(entry.elapsed) >= 60_000)
        .sort((a, b) => Number(b.finishedAt) - Number(a.finishedAt)).slice(0, 100);
      if (!entries.length) {
        appendText(panel, "p", "表示できる履歴がありません。");
        return;
      }
      const historyList = document.createElement("ul");
      historyList.className = "friend-detail-history";
      for (const entry of entries) {
        const item = document.createElement("li");
        item.textContent = `${new Date(Number(entry.finishedAt)).toLocaleString("ja-JP")} — ${formatDuration(Number(entry.elapsed))}`;
        historyList.append(item);
      }
      panel.append(historyList);
    } catch (error) {
      console.warn("フレンドの詳細を読み込めませんでした。", error);
      panel.replaceChildren();
      appendText(panel, "p", "詳細を読み込めませんでした。フレンド設定とFirestoreルールを確認してください。");
    }
  }

  // Capture the existing friend-row button so its old history-only action does
  // not open a separate panel; the detail is displayed directly under that row.
  friendsList.addEventListener("click", event => {
    const button = event.target.closest("button");
    const row = button?.closest("li.user-card");
    if (!button || !row || !friendsList.contains(row) || !row.dataset.uid) return;
    if (button.textContent.trim() !== "詳細" && button.textContent.trim() !== "閉じる") return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    void toggleDetails(row, button);
  }, true);

  try {
    const config = {
      apiKey: "AIzaSyDAh9DFiePnMkALh94eVnYxWq2QJ4wq9", 
      authDomain: "detox-smartphone.firebaseapp.com",
      projectId: "detox-smartphone",
      storageBucket: "detox-smartphone.firebasestorage.app",
      messagingSenderId: "816989733182",
      appId: "1:816989733182:web:b47e944a64abb08d10ec6f",
      measurementId: "G-N9RDMRT29H"
    };
    const app = getApps().length ? getApps()[0] : initializeApp(config);
    const auth = getAuth(app);
    firestore = getFirestore(app, "detox-smartphone-date2");
    onAuthStateChanged(auth, nextUser => { user = nextUser; });
  } catch (error) {
    console.warn("フレンド詳細を初期化できませんでした。", error);
  }
})();
