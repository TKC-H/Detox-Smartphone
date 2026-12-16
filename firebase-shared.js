import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

export const FIRESTORE_DATABASE_ID = "detox-smartphone-date2";

export const STORAGE_KEYS = {
  GOAL: "detox-smartphone-daily-goal-minutes-v1",
  WEEKLY_GOAL: "detox-smartphone-weekly-goal-minutes-v1",
  GOAL_PENDING: "detox-smartphone-daily-goal-pending-v1",
  BEDTIME: "detox-smartphone-bedtime-v1",
  BEDTIME_PENDING: "detox-smartphone-bedtime-v1-pending",
  HISTORY: "detox-phone-off-history-v1"
};

export const MIN_HISTORY_ELAPSED_MS = 60_000; // 1分以上のみ有効
export const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

const firebaseConfig = {
  apiKey: "AIzaSyDAh9DFiePnMkALh94eVrYCWFjoKbcScWs",
  authDomain: "detox-smartphone.firebaseapp.com",
  projectId: "detox-smartphone",
  storageBucket: "detox-smartphone.firebasestorage.app",
  messagingSenderId: "816989733182",
  appId: "1:816989733182:web:b47e944a64abb08d10ec6f",
  measurementId: "G-N9RDMRT29H"
};

export const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const firestore = getFirestore(app, FIRESTORE_DATABASE_ID);

export function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function isValidWeeklyGoals(value) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    WEEKDAYS.every(
      (_, day) =>
        Number.isInteger(Number(value[day])) &&
        Number(value[day]) >= 1 &&
        Number(value[day]) <= 1440
    )
  );
}

/**
 * 1分以上の有効な履歴のみを抽出し、日別の合計分数マップを作成する
 */
export function aggregateDailyMinutes(entries, daysCount = 7) {
  const validEntries = (Array.isArray(entries) ? entries : []).filter(
    entry =>
      Number.isFinite(entry?.finishedAt) &&
      Number.isFinite(entry?.elapsed) &&
      entry.elapsed >= MIN_HISTORY_ELAPSED_MS
  );

  const totalsMs = new Map();
  for (const entry of validEntries) {
    const key = localDateKey(new Date(entry.finishedAt));
    totalsMs.set(key, (totalsMs.get(key) || 0) + entry.elapsed);
  }

  const dailySeries = [];
  const now = new Date();
  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = localDateKey(d);
    const minutes = Math.floor((totalsMs.get(key) || 0) / 60_000);
    dailySeries.push({
      dateKey: key,
      label: `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAYS[d.getDay()]})`,
      dayOfWeek: d.getDay(),
      minutes
    });
  }

  return { validEntries, totalsMs, dailySeries };
}

/**
 * 日別デトックス時間の棒グラフ（SVG/HTML）を生成する
 */
export function renderDailyChartHTML(dailySeries, weeklyGoals) {
  const maxMinutes = Math.max(
    60,
    ...dailySeries.map(d => Math.max(d.minutes, Number(weeklyGoals?.[d.dayOfWeek] || 120)))
  );

  const barsHtml = dailySeries
    .map(item => {
      const goal = Number(weeklyGoals?.[item.dayOfWeek] || 120);
      const heightPct = Math.min(100, Math.round((item.minutes / maxMinutes) * 100));
      const goalPct = Math.min(100, Math.round((goal / maxMinutes) * 100));
      const achieved = item.minutes >= goal;
      const barColor = achieved ? "#16a34a" : "#3b82f6";

      return `
        <div style="flex:1; display:flex; flex-direction:column; align-items:center; gap:4px; min-width:36px;">
          <span style="font-size:11px; font-weight:600; color:${achieved ? "#4ade80" : "#cbd5e1"};">
            ${item.minutes}分
          </span>
          <div style="position:relative; width:100%; max-width:32px; height:120px; background:#1e293b; border-radius:6px; display:flex; align-items:flex-end; overflow:hidden;">
            <div style="position:absolute; left:0; right:0; bottom:${goalPct}%; border-top:2px dashed #f59e0b; z-index:2; pointer-events:none;" title="目標: ${goal}分"></div>
            <div style="width:100%; height:${heightPct}%; background:${barColor}; border-radius:4px 4px 0 0; transition:height 0.3s ease;"></div>
          </div>
          <span style="font-size:10px; color:#94a3b8; white-space:nowrap;">${item.label}</span>
        </div>
      `;
    })
    .join("");

  return `
    <div class="daily-chart-box" style="margin:12px 0; padding:12px; background:#0f172a; border:1px solid #334155; border-radius:10px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; font-size:12px; color:#e2e8f0;">
        <strong>直近7日間のデトックス推移（1分以上の記録）</strong>
        <span style="font-size:11px; color:#f59e0b;">--- 破線: 目標時間</span>
      </div>
      <div style="display:flex; align-items:flex-end; justify-content:space-between; gap:6px; padding-top:8px;">
        ${barsHtml}
      </div>
    </div>
  `;
}
