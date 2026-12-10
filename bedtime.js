import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { auth, firestore, STORAGE_KEYS } from "./firebase-shared.js";

(() => {
  const DEFAULTS = { enabled: false, bedtime: "22:00", wakeTime: "06:00" };
  const settingsScreen = document.getElementById("settingsScreen");
  if (!settingsScreen) return;

  function valid(value) {
    return (
      value &&
      typeof value === "object" &&
      typeof value.enabled === "boolean" &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(value.bedtime) &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(value.wakeTime)
    );
  }

  function readLocal() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEYS.BEDTIME) || "null");
      return valid(value) ? value : { ...DEFAULTS };
    } catch (_) {
      return { ...DEFAULTS };
    }
  }

  let bedtime = readLocal();
  let user = null;

  const card = document.createElement("div");
  card.className = "settings-card";
  card.innerHTML = `
    <h3>就寝時間</h3>
    <p class="section-note">就寝時間から起床時間までを計測停止・履歴除外の時間帯にします。就寝時間を迎えると、実行中のタイマーはその時刻で停止します。</p>
    <label class="checkbox-row">
      <input id="bedtimeEnabled" type="checkbox">
      <span>就寝時間を有効にする</span>
    </label>
    <div class="goal-controls" style="margin-top:10px;">
      <label>就寝時刻
        <input id="bedtimeInput" type="time">
      </label>
      <label>起床時刻
        <input id="wakeTimeInput" type="time">
      </label>
      <button id="saveBedtime" type="button">就寝時間を保存</button>
    </div>
    <p id="bedtimeStatus" class="status-text" style="margin-top:8px;"></p>
  `;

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

  function setStatus(message) {
    status.textContent = message;
  }

  function saveLocal(value) {
    bedtime = value;
    localStorage.setItem(STORAGE_KEYS.BEDTIME, JSON.stringify(value));
    localStorage.setItem(STORAGE_KEYS.BEDTIME_PENDING, "1");
  }

  async function saveCloud() {
    if (!user || !firestore) return;
    await setDoc(
      doc(firestore, "users", user.uid, "profile", "settings"),
      { bedtimeSettings: bedtime, bedtimeSettingsUpdatedAt: Date.now() },
      { merge: true }
    );
    localStorage.removeItem(STORAGE_KEYS.BEDTIME_PENDING);
  }

  show(bedtime);
  setStatus("端末に保存されています。Googleログイン時にクラウドと同期します。");

  saveButton.addEventListener("click", async () => {
    const next = {
      enabled: enabledInput.checked,
      bedtime: bedtimeInput.value,
      wakeTime: wakeInput.value
    };
    if (!valid(next) || (next.enabled && next.bedtime === next.wakeTime)) {
      setStatus("有効にする場合、就寝時刻と起床時刻を異なる時刻にしてください。");
      return;
    }
    try {
      saveLocal(next);
      setStatus(user ? "端末に保存しました。クラウドへ同期しています…" : "端末に保存しました。Googleログイン時にクラウドへ同期します。");
      if (user && firestore) {
        await saveCloud();
        setStatus("就寝時間を端末とGoogleアカウントに保存しました。");
      }
    } catch (error) {
      console.warn("就寝時間をクラウドへ保存できませんでした。", error);
      setStatus("端末には保存しました。クラウド同期は次回再試行します。");
    }
  });

  onAuthStateChanged(auth, async nextUser => {
    user = nextUser;
    if (!user) {
      setStatus("端末に保存されています。Googleログイン時にクラウドと同期します。");
      return;
    }
    try {
      const ref = doc(firestore, "users", user.uid, "profile", "settings");
      if (localStorage.getItem(STORAGE_KEYS.BEDTIME_PENDING) === "1") {
        await saveCloud();
        setStatus("就寝時間をGoogleアカウントに同期しました。");
        return;
      }
      const snapshot = await getDoc(ref);
      const cloud = snapshot.exists() ? snapshot.data().bedtimeSettings : null;
      if (valid(cloud)) {
        bedtime = { enabled: cloud.enabled, bedtime: cloud.bedtime, wakeTime: cloud.wakeTime };
        localStorage.setItem(STORAGE_KEYS.BEDTIME, JSON.stringify(bedtime));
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
})();
