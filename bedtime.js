import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

(() => {
  const KEY = "detox-smartphone-bedtime-v1";
  const PENDING_KEY = `${KEY}-pending`;
  const DEFAULTS = { enabled: false, bedtime: "22:00", wakeTime: "06:00" };
  const settingsScreen = document.getElementById("settingsScreen");
  if (!settingsScreen) return;

  function valid(value) {
    return value && typeof value === "object" && typeof value.enabled === "boolean"
      && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.bedtime)
      && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.wakeTime);
  }
  function readLocal() {
    try { const value = JSON.parse(localStorage.getItem(KEY) || "null"); return valid(value) ? value : { ...DEFAULTS }; }
    catch (_) { return { ...DEFAULTS }; }
  }
  let bedtime = readLocal();
  let user = null;
  let firestore = null;

  const card = document.createElement("div");
  card.className = "settings-card";
  card.innerHTML = `<h3>就寝時間</h3><p>就寝時間から起床時間までを計測停止・履歴除外の時間帯にします。就寝時間を迎えると、実行中のタイマーはその時刻で停止します。</p><div class="bedtime-controls"><label class="bedtime-enabled"><input id="bedtimeEnabled" type="checkbox"><span>就寝時間を有効にする</span></label><label for="bedtimeInput">就寝時刻<input id="bedtimeInput" type="time" required></label><label for="wakeTimeInput">起床時刻<input id="wakeTimeInput" type="time" required></label></div><button id="saveBedtime" type="button">就寝時間を保存</button><p id="bedtimeStatus" class="account-status" role="status" aria-live="polite"></p>`;
  const settingsHeading = document.getElementById("settingsHeading");
  settingsHeading?.after(card);
  const enabledInput = card.querySelector("#bedtimeEnabled");
  const bedtimeInput = card.querySelector("#bedtimeInput");
  const wakeInput = card.querySelector("#wakeTimeInput");
  const status = card.querySelector("#bedtimeStatus");
  const saveButton = card.querySelector("#saveBedtime");

  function show(value) {
    enabledInput.checked = value.enabled;
    bedtimeInput.value = value.bedtime;
    wakeInput.value = value.wakeTime;
  }
  function setStatus(message) { status.textContent = message; }
  function saveLocal(value) {
    bedtime = value;
    localStorage.setItem(KEY, JSON.stringify(value));
    localStorage.setItem(PENDING_KEY, "1");
  }
  async function saveCloud() {
    if (!user || !firestore) return;
    await setDoc(doc(firestore, "users", user.uid, "profile", "settings"), {
      bedtimeSettings: bedtime,
      bedtimeSettingsUpdatedAt: Date.now()
    }, { merge: true });
    localStorage.removeItem(PENDING_KEY);
  }
  show(bedtime);
  setStatus("端末に保存されています。Googleログイン時にクラウドと同期します。");
  saveButton.addEventListener("click", async () => {
    const next = { enabled: enabledInput.checked, bedtime: bedtimeInput.value, wakeTime: wakeInput.value };
    if (!valid(next) || (next.enabled && next.bedtime === next.wakeTime)) {
      setStatus("有効にする場合、就寝時刻と起床時刻を異なる時刻にしてください。");
      return;
    }
    try {
      saveLocal(next);
      setStatus(user ? "端末に保存しました。クラウドへ同期しています…" : "端末に保存しました。Googleログイン時にクラウドへ同期します。");
      if (user && firestore) { await saveCloud(); setStatus("就寝時間を端末とGoogleアカウントに保存しました。"); }
    } catch (error) {
      console.warn("就寝時間をクラウドへ保存できませんでした。", error);
      setStatus("端末には保存しました。クラウド同期は次回再試行します。");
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
    firestore = getFirestore(app, "detox-smartphone-date2");
    onAuthStateChanged(auth, async nextUser => {
      user = nextUser;
      if (!user) { setStatus("端末に保存されています。Googleログイン時にクラウドと同期します。"); return; }
      try {
        const ref = doc(firestore, "users", user.uid, "profile", "settings");
        if (localStorage.getItem(PENDING_KEY) === "1") {
          await saveCloud();
          setStatus("就寝時間をGoogleアカウントに同期しました。");
          return;
        }
        const snapshot = await getDoc(ref);
        const cloud = snapshot.exists() ? snapshot.data().bedtimeSettings : null;
        if (valid(cloud)) {
          bedtime = { enabled: cloud.enabled, bedtime: cloud.bedtime, wakeTime: cloud.wakeTime };
          localStorage.setItem(KEY, JSON.stringify(bedtime));
          show(bedtime);
          setStatus("就寝時間をGoogleアカウントから同期しました。");
        } else {
          await saveCloud();
          setStatus("端末の就寝時間をGoogleアカウントに同期しました。");
        }
      } catch (error) {
        console.warn("就寝時間を同期できませんでした。", error);
        setStatus("就寝時間は端末に保存されています。Google同期は次回再試行します。");
      }
    });
  } catch (error) {
    console.warn("就寝時間のクラウド同期を初期化できませんでした。", error);
    setStatus("就寝時間は端末に保存されています。クラウド同期を初期化できませんでした。");
  }
})();
