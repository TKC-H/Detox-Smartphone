import {
  doc,
  getDoc,
  collection,
  getDocs,
  query,
  orderBy,
  limit
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {
  firestore,
  WEEKDAYS,
  MIN_HISTORY_ELAPSED_MS,
  isValidWeeklyGoals,
  aggregateDailyMinutes,
  renderDailyChartHTML
} from "./firebase-shared.js";

(() => {
  // フレンド一覧内の「履歴を見る」ボタン文言を「詳細を見る」へ自動置換
  function relabelFriendButtons() {
    const buttons = document.querySelectorAll("button, a");
    for (const btn of buttons) {
      if (btn.textContent.trim() === "履歴を見る") {
        btn.textContent = "詳細を見る";
      }
    }
  }

  const observer = new MutationObserver(relabelFriendButtons);
  observer.observe(document.body, { childList: true, subtree: true });
  relabelFriendButtons();

  // モーダルUIの作成
  function getOrCreateModal() {
    let modal = document.getElementById("friendDetailModal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "friendDetailModal";
    Object.assign(modal.style, {
      position: "fixed",
      inset: "0",
      zIndex: "9999",
      background: "rgba(0, 0, 0, 0.72)",
      display: "none",
      alignItems: "center",
      justifyContent: "center",
      padding: "16px"
    });

    modal.innerHTML = `
      <div style="width:100%; max-width:520px; max-height:88vh; overflow-y:auto; background:#1e293b; color:#f8fafc; border:1px solid #334155; border-radius:14px; padding:20px; box-shadow:0 10px 30px rgba(0,0,0,0.5);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <h3 id="friendDetailTitle" style="margin:0; font-size:18px;">フレンド詳細</h3>
          <button type="button" id="closeFriendDetail" style="background:#334155; color:#f8fafc; border:0; border-radius:8px; padding:6px 12px; cursor:pointer;">閉じる</button>
        </div>
        <div id="friendDetailBody" style="font-size:14px; line-height:1.6;">読み込み中...</div>
      </div>
    `;

    document.body.appendChild(modal);
    modal.querySelector("#closeFriendDetail").addEventListener("click", () => {
      modal.style.display = "none";
    });
    modal.addEventListener("click", e => {
      if (e.target === modal) modal.style.display = "none";
    });
    return modal;
  }

  // フレンド詳細データの取得と描画
  window.openFriendDetail = async function (friendUid, friendName = "フレンド") {
    const modal = getOrCreateModal();
    const titleEl = modal.querySelector("#friendDetailTitle");
    const bodyEl = modal.querySelector("#friendDetailBody");
    titleEl.textContent = `${friendName} の詳細`;
    bodyEl.innerHTML = `<p style="color:#94a3b8;">データを読み込んでいます...</p>`;
    modal.style.display = "flex";

    try {
      // 1. 公開プロフィール（shareHistoryフラグ）と目標時間を並列取得
      const [profileSnap, goalSnap] = await Promise.all([
        getDoc(doc(firestore, "profiles", friendUid)),
        getDoc(doc(firestore, "users", friendUid, "goals", "daily"))
      ]);

      const profileData = profileSnap.exists() ? profileSnap.data() : {};
      // shareHistory が明示的に false の場合のみ非公開。未設定・true の場合は公開扱い
      const isHistoryPublic = profileData.shareHistory !== false;

      // 曜日別目標時間の組み立て
      let weeklyGoals = Object.fromEntries(WEEKDAYS.map((_, i) => [i, 120]));
      if (goalSnap.exists()) {
        const gData = goalSnap.data();
        if (isValidWeeklyGoals(gData.weeklyDetoxGoalMinutes)) {
          weeklyGoals = gData.weeklyDetoxGoalMinutes;
        } else if (Number.isInteger(gData.dailyDetoxGoalMinutes)) {
          weeklyGoals = Object.fromEntries(WEEKDAYS.map((_, i) => [i, gData.dailyDetoxGoalMinutes]));
        }
      }

      const goalsHtml = `
        <div style="margin-bottom:16px; padding:12px; background:#0f172a; border:1px solid #334155; border-radius:10px;">
          <div style="font-weight:600; margin-bottom:8px; color:#e2e8f0;">曜日ごとの目標時間</div>
          <div style="display:grid; grid-template-columns:repeat(7, 1fr); gap:4px; text-align:center;">
            ${WEEKDAYS.map(
              (day, idx) => `
              <div style="background:#1e293b; padding:6px 2px; border-radius:6px;">
                <div style="font-size:11px; color:#94a3b8;">${day}</div>
                <div style="font-size:12px; font-weight:600; color:#38bdf8;">${weeklyGoals[idx]}分</div>
              </div>
            `
            ).join("")}
          </div>
        </div>
      `;

      // 履歴が非公開設定の場合（目標時間のみ表示）
      if (!isHistoryPublic) {
        bodyEl.innerHTML = `
          ${goalsHtml}
          <div style="padding:16px; background:#0f172a; border:1px solid #334155; border-radius:10px; color:#94a3b8; text-align:center;">
            このユーザーはアカウント設定で「履歴を公開しない」に設定しているため、履歴およびグラフは表示されません。
          </div>
        `;
        return;
      }

      // 2. 履歴が公開されている場合、履歴を取得して1分以上のみ集計＆グラフ化
      const historyQuery = query(
        collection(firestore, "users", friendUid, "history"),
        orderBy("finishedAt", "desc"),
        limit(100)
      );
      const historySnap = await getDocs(historyQuery);
      const rawEntries = historySnap.docs.map(d => d.data());
      const { validEntries, dailySeries } = aggregateDailyMinutes(rawEntries, 7);

      const chartHtml = renderDailyChartHTML(dailySeries, weeklyGoals);

      const recentListHtml =
        validEntries.length === 0
          ? `<p style="color:#94a3b8; font-size:13px;">1分以上の計測履歴はまだありません。</p>`
          : `<div style="display:flex; flex-direction:column; gap:6px; margin-top:8px;">
              ${validEntries
                .slice(0, 15)
                .map(entry => {
                  const d = new Date(entry.finishedAt);
                  const mins = Math.floor(entry.elapsed / 60_000);
                  const dateStr = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
                  return `
                    <div style="display:flex; justify-content:space-between; padding:8px 10px; background:#0f172a; border-radius:8px; font-size:13px;">
                      <span style="color:#cbd5e1;">${dateStr}</span>
                      <strong style="color:#4ade80;">${mins} 分</strong>
                    </div>
                  `;
                })
                .join("")}
            </div>`;

      bodyEl.innerHTML = `
        ${goalsHtml}
        ${chartHtml}
        <div style="margin-top:14px;">
          <strong style="font-size:13px; color:#e2e8f0;">最近の記録（1分以上のみ表示）</strong>
          ${recentListHtml}
        </div>
      `;
    } catch (error) {
      console.error("フレンド詳細の取得エラー:", error);
      bodyEl.innerHTML = `
        <p style="color:#f87171;">データの取得に失敗しました。通信状況やFirestoreのセキュリティルール設定を確認してください。</p>
      `;
    }
  };

  // 既存のフレンド一覧ボタンのクリックをフック（「詳細を見る」ボタンに data-friend-uid がある場合に自動起動）
  document.addEventListener("click", event => {
    const btn = event.target.closest("button, a");
    if (!btn) return;
    if (btn.textContent.trim() === "詳細を見る" && btn.dataset.friendUid) {
      event.preventDefault();
      event.stopPropagation();
      window.openFriendDetail(btn.dataset.friendUid, btn.dataset.friendName || "フレンド");
    }
  });
})();
