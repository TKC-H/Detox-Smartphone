import {
  doc,
  getDoc,
  collection,
  getDocs
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {
  firestore,
  WEEKDAYS,
  isValidWeeklyGoals,
  aggregateDailyMinutes,
  renderDailyChartHTML
} from "./firebase-shared.js";

(() => {
  function getOrCreateModal() {
    let modal = document.getElementById("friendDetailModal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "friendDetailModal";
    Object.assign(modal.style, {
      position: "fixed",
      inset: "0",
      zIndex: "99999",
      background: "rgba(0, 0, 0, 0.75)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "16px"
    });

    modal.innerHTML = `
      <div id="friendDetailContent" style="width:100%; max-width:520px; max-height:88vh; overflow-y:auto; background:#1e293b; color:#f8fafc; border:1px solid #334155; border-radius:14px; padding:20px; box-shadow:0 10px 30px rgba(0,0,0,0.5);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <h3 id="friendDetailTitle" style="margin:0; font-size:18px;">フレンド詳細</h3>
          <button type="button" id="closeFriendDetail" style="width:auto; background:#334155; color:#f8fafc; border:0; border-radius:8px; padding:6px 12px; cursor:pointer;">閉じる</button>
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

  function fixChartGoalLines(container) {
    if (!container) return;
    container.querySelectorAll("div[style*='dashed']").forEach(line => {
      // 破線が見切れないよう、確実にコンテナの高さの内側に配置する
      const currentBottom = parseFloat(line.style.bottom) || 50;
      const safeBottom = Math.min(92, Math.max(5, currentBottom));
      line.style.bottom = `${safeBottom}%`;
    });
  }

  window.openFriendDetail = async function (friendUid, friendName = "フレンド") {
    if (!friendUid) return;
    const modal = getOrCreateModal();
    const titleEl = modal.querySelector("#friendDetailTitle");
    const bodyEl = modal.querySelector("#friendDetailBody");
    titleEl.textContent = `${friendName} の詳細`;
    bodyEl.innerHTML = `<p style="color:#94a3b8;">データを読み込んでいます...</p>`;
    modal.style.display = "flex";

    let weeklyGoals = Object.fromEntries(WEEKDAYS.map((_, i) => [i, 120]));

    try {
      const goalSnap = await getDoc(doc(firestore, "users", friendUid, "goals", "daily"));
      if (goalSnap.exists()) {
        const gData = goalSnap.data();
        if (isValidWeeklyGoals(gData.weeklyDetoxGoalMinutes)) {
          weeklyGoals = gData.weeklyDetoxGoalMinutes;
        } else if (Number.isInteger(gData.dailyDetoxGoalMinutes)) {
          weeklyGoals = Object.fromEntries(WEEKDAYS.map((_, i) => [i, gData.dailyDetoxGoalMinutes]));
        }
      }
    } catch (e) {
      console.warn("目標時間の取得に失敗しました", e);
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

    try {
      let isPrivate = false;
      try {
        const profileSnap = await getDoc(doc(firestore, "profiles", friendUid));
        if (profileSnap.exists()) {
          const pData = profileSnap.data();
          if (pData.shareHistory === false || pData.isHistoryPublic === false) isPrivate = true;
        }
      } catch(_) {}

      if (!isPrivate) {
        try {
          const userSettingSnap = await getDoc(doc(firestore, "users", friendUid, "profile", "settings"));
          if (userSettingSnap.exists()) {
            const uData = userSettingSnap.data();
            if (uData.shareHistory === false || uData.isHistoryPublic === false) isPrivate = true;
          }
        } catch(_) {}
      }

      if (isPrivate) {
        bodyEl.innerHTML = `
          ${goalsHtml}
          <div style="padding:16px; background:#0f172a; border:1px solid #334155; border-radius:10px; color:#cbd5e1; text-align:center; font-size:13px; line-height:1.6;">
            このユーザーはアカウント設定で履歴を公開していません。<br><span style="color:#94a3b8; font-size:12px;">（目標時間のみ表示しています）</span>
          </div>
        `;
        return;
      }

      const historySnap = await getDocs(collection(firestore, "users", friendUid, "history"));
      const rawEntries = historySnap.docs.map(d => d.data());
      rawEntries.sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));

      const { validEntries, dailySeries } = aggregateDailyMinutes(rawEntries, 7);
      
      // フレンド側のグラフ描画時にも最大値に安全マージンを適用して見切れを防ぐ
      const rawMax = Math.max(60, ...dailySeries.map(d => Math.max(d.minutes, Number(weeklyGoals?.[d.dayOfWeek] || 120))));
      const maxMinutes = Math.max(120, Math.ceil(rawMax * 1.5));

      // フレンド専用の安全なグラフHTML生成
      const friendBarsHtml = dailySeries.map(item => {
        const goal = Number(weeklyGoals?.[item.dayOfWeek] || 120);
        const heightPct = Math.min(100, Math.round((item.minutes / maxMinutes) * 100));
        const goalPct = Math.min(90, Math.max(5, Math.round((goal / maxMinutes) * 100)));
        const achieved = item.minutes >= goal;
        return `
          <div style="flex:1; display:flex; flex-direction:column; align-items:center; gap:4px; min-width:36px;">
            <span style="font-size:11px; font-weight:600; color:${achieved ? "#4ade80" : "#cbd5e1"};">${item.minutes}分</span>
            <div style="position:relative; width:100%; max-width:32px; height:120px; background:#1e293b; border-radius:6px; display:flex; align-items:flex-end; overflow:hidden;">
              <div style="position:absolute; left:0; right:0; bottom:${goalPct}%; border-top:2px dashed #f59e0b; z-index:5; pointer-events:none;"></div>
              <div style="width:100%; height:${heightPct}%; background:${achieved ? "#16a34a" : "#3b82f6"}; border-radius:4px 4px 0 0;"></div>
            </div>
            <span style="font-size:10px; color:#94a3b8; white-space:nowrap;">${item.label}</span>
          </div>
        `;
      }).join("");

      const chartHtml = `
        <div class="daily-chart-box" style="margin-top:14px; background:#0f172a; padding:12px; border-radius:10px; border:1px solid #334155;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; font-size:12px; color:#e2e8f0;">
            <strong>直近7日間のデトックス推移</strong>
            <span style="font-size:11px; color:#f59e0b;">--- 破線: 目標</span>
          </div>
          <div style="display:flex; align-items:flex-end; justify-content:space-between; gap:6px; padding-top:8px;">
            ${friendBarsHtml}
          </div>
        </div>
      `;

      const recentListHtml =
        validEntries.length === 0
          ? `<p style="color:#94a3b8; font-size:13px; margin-top:10px;">1分以上の計測履歴はまだありません。</p>`
          : `<div style="display:flex; flex-direction:column; gap:6px; margin-top:10px;">
              ${validEntries
                .slice(0, 15)
                .map(entry => {
                  const d = new Date(entry.finishedAt);
                  const mins = Math.floor(entry.elapsed / 60_000);
                  const dateStr = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
                  return `
                    <div style="display:flex; justify-content:space-between; padding:8px 10px; background:#0f172a; border-radius:8px; font-size:13px; border:1px solid #334155;">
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
        <div style="margin-top:16px;">
          <strong style="font-size:13px; color:#e2e8f0;">最近の記録（1分以上のみ表示）</strong>
          ${recentListHtml}
        </div>
      `;
      setTimeout(() => fixChartGoalLines(bodyEl), 50);
    } catch (error) {
      console.error("フレンド詳細の取得エラー:", error);
      bodyEl.innerHTML = `
        ${goalsHtml}
        <div style="padding:16px; background:#0f172a; border:1px solid #334155; border-radius:10px; color:#cbd5e1; text-align:center; font-size:13px; line-height:1.6;">
          このユーザーはアカウント設定で履歴を公開していません。<br><span style="color:#94a3b8; font-size:12px;">（目標時間のみ表示しています）</span>
        </div>
      `;
    }
  };

  // 確実にクリックイベントを捕捉してモーダルを開く（祖先要素をスキャン）
  document.addEventListener("click", event => {
    const trigger = event.target.closest("button, [data-friend-uid]");
    if (!trigger) return;

    const text = trigger.textContent ? trigger.textContent.trim() : "";
    let friendUid = trigger.dataset.friendUid || trigger.getAttribute("data-friend-uid");

    // 親カードや周辺要素からもuidを探す
    if (!friendUid) {
      const parentCard = trigger.closest(".friend-item, div");
      if (parentCard) {
        const uidEl = parentCard.querySelector("[data-friend-uid]");
        if (uidEl) friendUid = uidEl.dataset.friendUid || uidEl.getAttribute("data-friend-uid");
      }
    }

    if (friendUid || text.includes("詳細を見る") || text.includes("詳細")) {
      event.preventDefault();
      event.stopPropagation();

      let name = trigger.dataset.friendName || trigger.getAttribute("data-friend-name") || "フレンド";
      const card = trigger.closest(".friend-item, div, li") || trigger.parentElement;
      if (name === "フレンド" && card) {
        const nameEl = card.querySelector("span, strong, div, h4");
        if (nameEl) name = nameEl.textContent.trim();
      }

      if (friendUid) {
        window.openFriendDetail(friendUid, name);
      }
    }
  }, true);
})();
})();
