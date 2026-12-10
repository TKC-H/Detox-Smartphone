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
 * 日別デトックス時間の棒グラフ（HTML）を生成する
 * - 一律で同じ目標や高い目標を設定してもオレンジの目標ラインが上端で消えないよう上部に余白を確保
 */
export function renderDailyChartHTML(dailySeries, weeklyGoals) {
  const rawMax = Math.max(
    60,
    ...dailySeries.map(d => Math.max(d.minutes, Number(weeklyGoals?.[d.dayOfWeek] || 120)))
  );
  // 目標ラインや分数ラベルが天井(100%)に重なって消えないよう、最大値に1.35倍の余裕を持たせる
  const maxMinutes = Math.max(90, Math.ceil(rawMax * 1.35));

  const barsHtml = dailySeries
    .map(item => {
      const goal = Number(weeklyGoals?.[item.dayOfWeek] || 120);
      const heightPct = item.minutes > 0
        ? Math.min(88, Math.max(4, Math.round((item.minutes / maxMinutes) * 100)))
        : 0;
      // 目標ラインは必ず 8%〜82% の範囲内に収め、上下の枠線と重なって消えるのを防ぐ
      const goalPct = Math.min(82, Math.max(8, Math.round((goal / maxMinutes) * 100)));
      const achieved = item.minutes >= goal;
      const barColor = achieved ? "#16a34a" : "#3b82f6";

      return `
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:4px;">
          <div style="position:relative;width:100%;height:128px;background:rgba(148,163,184,0.12);border-radius:8px;display:flex;align-items:flex-end;justify-content:center;overflow:visible;">
            <div
              title="目標: ${goal}分"
              style="position:absolute;left:2px;right:2px;bottom:${goalPct}%;border-top:2px dashed #f59e0b;z-index:3;pointer-events:none;box-shadow:0 0 2px rgba(0,0,0,0.25);"
            ></div>
            <div
              style="width:68%;height:${heightPct}%;background:${barColor};border-radius:6px 6px 2px 2px;transition:height 0.25s ease;z-index:1;"
            ></div>
            <span style="position:absolute;top:4px;left:0;right:0;text-align:center;font-size:10px;font-weight:700;line-height:1.1;z-index:2;pointer-events:none;">
              ${item.minutes}分
            </span>
          </div>
          <span style="font-size:10px;opacity:0.85;white-space:nowrap;">${item.label}</span>
        </div>
      `;
    })
    .join("");

  return `
    <div style="margin:12px 0 16px;padding:12px;border-radius:12px;background:rgba(15,23,42,0.45);border:1px solid rgba(148,163,184,0.2);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <span style="font-size:12px;font-weight:700;">直近7日間のデトックス推移（1分以上の記録）</span>
        <span style="font-size:11px;color:#fbbf24;font-weight:600;">--- 破線: 目標時間</span>
      </div>
      <div style="display:flex;align-items:flex-end;gap:6px;">
        ${barsHtml}
      </div>
    </div>
  `;
}
}
