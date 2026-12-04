import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

(() => {
  const screen = document.getElementById("friendsScreen");
  if (!screen) return;
  const oldHeading = [...screen.querySelectorAll("h3")].find(el => el.textContent.includes("フレンドの曜日ごとの目標"));
  const oldGoalCard = oldHeading?.closest(".panel");
  if (oldGoalCard) oldGoalCard.hidden = true;

  const card = document.createElement("div");
  card.className = "panel";
  const heading = document.createElement("h3");
  heading.textContent = "フレンドの目標・詳細";
  const status = document.createElement("p");
  status.className = "account-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const list = document.createElement("ul");
  list.className = "user-list";
  card.append(heading, status, list);
  oldGoalCard ? oldGoalCard.after(card) : screen.append(card);

  let user = null;
  let firestore = null;
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const validGoals = value => value && typeof value === "object" && !Array.isArray(value)
    && weekdays.every((_, day) => Number.isInteger(Number(value[day])) && Number(value[day]) >= 1 && Number(value[day]) <= 1440);

  function entryLabel(entry) {
    const finished = Number(entry.finishedAt);
    const elapsed = Number(entry.elapsed);
    if (!Number.isFinite(finished) || !Number.isFinite(elapsed) || elapsed < 60_000) return null;
    return `${new Date(finished).toLocaleString("ja-JP")} — ${formatDuration(elapsed)}`;
  }
  function formatDuration(ms) {
    const total = Math.floor(ms / 1000);
    return `${Math.floor(total / 3600)}時間 ${Math.floor((total % 3600) / 60)}分`;
  }
  function goalText(data) {
    if (validGoals(data.weeklyDetoxGoalMinutes)) return weekdays.map((day, i) => `${day} ${Number(data.weeklyDetoxGoalMinutes[i])}分`).join(" ・ ");
    const value = Number(data.dailyDetoxGoalMinutes);
    return Number.isInteger(value) && value >= 1 && value <= 1440 ? `毎日 ${value}分` : "目標未設定";
  }

  async function showDetails(friend, profile, goal) {
    const detail = friend.querySelector(".friend-detail-content");
    const button = friend.querySelector(".friend-detail-button");
    if (!detail.hidden) { detail.hidden = true; button.setAttribute("aria-expanded", "false"); return; }
    detail.hidden = false;
    button.setAttribute("aria-expanded", "true");
    detail.replaceChildren();
    const goalHeading = document.createElement("h4"); goalHeading.textContent = "曜日ごとの目標";
    const goalValue = document.createElement("p"); goalValue.textContent = goalText(goal);
    detail.append(goalHeading, goalValue);
    const historyHeading = document.createElement("h4"); historyHeading.textContent = "計測履歴";
    detail.append(historyHeading);
    if (profile.shareHistory !== true) {
      const message = document.createElement("p"); message.textContent = "このフレンドは履歴を共有していません。"; detail.append(message); return;
    }
    const loading = document.createElement("p"); loading.textContent = "履歴を読み込んでいます…"; detail.append(loading);
    try {
      const snapshot = await getDocs(collection(firestore, "users", friend.dataset.uid, "history"));
      const entries = snapshot.docs.map(item => item.data()).map(entryLabel).filter(Boolean).slice(0, 100);
      if (!entries.length) { loading.textContent = "表示できる履歴がありません。"; return; }
      const history = document.createElement("ul"); history.className = "friend-detail-history";
      for (const text of entries) { const li = document.createElement("li"); li.textContent = text; history.append(li); }
      loading.remove(); detail.append(history);
    } catch (error) {
      console.warn("フレンドの履歴を取得できませんでした。", error);
      loading.textContent = "履歴を取得できませんでした。共有設定またはFirestoreルールを確認してください。";
    }
  }

  async function refresh() {
    list.replaceChildren();
    if (!user || !firestore) { status.textContent = "目標と詳細を見るにはGoogleログインしてください。"; return; }
    status.textContent = "フレンドを読み込んでいます…";
    try {
      const friends = await getDocs(collection(firestore, "users", user.uid, "friends"));
      if (friends.empty) { status.textContent = "フレンドがまだいません。"; return; }
      const rows = await Promise.all(friends.docs.map(async relation => {
        const [profileSnap, goalSnap] = await Promise.all([
          getDoc(doc(firestore, "profiles", relation.id)),
          getDoc(doc(firestore, "users", relation.id, "goals", "daily"))
        ]);
        const profile = profileSnap.exists() ? profileSnap.data() : {};
        const goal = goalSnap.exists() ? goalSnap.data() : {};
        const row = document.createElement("li"); row.className = "user-card friend-details-card"; row.dataset.uid = relation.id;
        const name = document.createElement("strong"); name.textContent = profile.name || "フレンド";
        const goalValue = document.createElement("span"); goalValue.textContent = goalText(goal);
        const button = document.createElement("button"); button.type = "button"; button.className = "friend-detail-button"; button.textContent = "詳細"; button.setAttribute("aria-expanded", "false");
        const detail = document.createElement("div"); detail.className = "friend-detail-content"; detail.hidden = true;
        button.addEventListener("click", () => void showDetails(row, profile, goal));
        row.append(name, goalValue, button, detail);
        return row;
      }));
      list.replaceChildren(...rows);
      status.textContent = "フレンドごとの目標です。「詳細」から共有中の履歴を確認できます。";
    } catch (error) {
      console.warn("フレンド情報を読み込めませんでした。", error);
      status.textContent = "フレンド情報を取得できませんでした。Firestoreルールを確認してください。";
    }
  }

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
    firestore = getFirestore(app, "detox-smartphone-date2");
    onAuthStateChanged(auth, nextUser => { user = nextUser; void refresh(); });
    document.getElementById("friendsTab")?.addEventListener("click", () => { void refresh(); });
  } catch (error) {
    console.warn("フレンド詳細を初期化できませんでした。", error);
    status.textContent = "フレンド詳細を初期化できませんでした。";
  }
})();
