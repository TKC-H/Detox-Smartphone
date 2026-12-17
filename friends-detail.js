import { doc, getDoc, collection, getDocs } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firestore, WEEKDAYS, isValidWeeklyGoals, aggregateDailyMinutes } from "./firebase-shared.js";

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
      <div style="width:100%;max-width:460px;max-height:88vh;overflow-y:auto;background:#1e293b;color:#f8fafc;border-radius:16px;padding:18px;border:1px solid rgba(148,163,184,0.25);box-shadow:0 20px 40px rgba(0,0,0,0.45);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;">
          <h3 id="friendDetailTitle" style="margin:0;font-size:17px;">フレンド詳細</h3>
          <button id="closeFriendDetail" type="button" style="padding:6px 12px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:#334155;color:#f8fafc;cursor:pointer;">閉じる</button>
        </div>
        <div id="friendDetailBody">読み込み中...</div>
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

  window.openFriendDetail = async function (friendUid, friendName = "フレンド") {
    if (!friendUid) return;
    const modal = getOrCreateModal();
    const titleEl = modal.querySelector("#friendDetailTitle");
    const bodyEl = modal.querySelector("#friendDetailBody");
    titleEl.textContent = `${friendName} の詳細`;
    bodyEl.innerHTML = `<p style="opacity:0.85;">データを読み込んでいます...</p>`;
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
      <div style="margin-bottom:14px;padding:12px;border-radius:12px;background:rgba(15,23,42,0.55);border:1px solid rgba(148,163,184,0.2);">
        <div style="font-size:12px;font-weight:700;margin-bottom:8px;">曜日ごとの目標時間</div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;">
          ${WEEKDAYS.map(
            (day, idx) => `
              <div style="padding:6px 2px;border-radius:8px;background:rgba(51,65,85,0.6);">
                <div style="font-size:11px;opacity:0.8;">${day}</div>
                <div style="font-size:11px;font-weight:700;margin-top:2px;">${weeklyGoals[idx]}分</div>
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
      } catch (_) {}

      if (!isPrivate) {
        try {
          const userSettingSnap = await getDoc(doc(firestore, "users", friendUid, "profile", "settings"));
          if (userSettingSnap.exists()) {
            const uData = userSettingSnap.data();
            if (uData.shareHistory === false || uData.isHistoryPublic === false) isPrivate = true;
          }
        } catch (_) {}
      }

      if (isPrivate) {
        bodyEl.innerHTML = `
          ${goalsHtml}
          <p style="padding:12px;border-radius:10px;background:rgba(51,65,85,0.45);font-size:13px;line-height:1.6;">
            このユーザーはアカウント設定で履歴を公開していません。<br>（目標時間のみ表示しています）
          </p>
        `;
        return;
      }

      const historySnap = await getDocs(collection(firestore, "users", friendUid, "history"));
      const rawEntries = historySnap.docs.map(d => d.data());
      rawEntries.sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));

      const { dailySeries } = aggregateDailyMinutes(rawEntries, 7);
      const rawMax = Math.max(
        60,
        ...dailySeries.map(d => Math.max(d.minutes, Number(weeklyGoals?.[d.dayOfWeek] || 120)))
      );
      const maxMinutes = Math.max(90, Math.ceil(rawMax * 1.35));

      const friendBarsHtml = dailySeries
        .map(item => {
          const goal = Number(weeklyGoals?.[item.dayOfWeek] || 120);
          const heightPct = item.minutes > 0
            ? Math.min(88, Math.max(4, Math.round((item.minutes / maxMinutes) * 100)))
            : 0;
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
                  style="width:68%;height:${heightPct}%;background:${barColor};border-radius:6px 6px 2px 2px;z-index:1;"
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

      const chartHtml = `
        <div style="padding:12px;border-radius:12px;background:rgba(15,23,42,0.55);border:1px solid rgba(148,163,184,0.2);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
            <span style="font-size:12px;font-weight:700;">直近7日間のデトックス推移</span>
            <span style="font-size:11px;color:#fbbf24;font-weight:600;">--- 破線: 目標</span>
          </div>
          <div style="display:flex;align-items:flex-end;gap:6px;">
            ${friendBarsHtml}
          </div>
        </div>
      `;

      bodyEl.innerHTML = `${goalsHtml}${chartHtml}`;
    } catch (error) {
      console.error("フレンド詳細の取得エラー:", error);
      bodyEl.innerHTML = `
        ${goalsHtml}
        <p style="padding:12px;border-radius:10px;background:rgba(51,65,85,0.45);font-size:13px;line-height:1.6;">
          このユーザーはアカウント設定で履歴を公開していません。<br>（目標時間のみ表示しています）
        </p>
      `;
    }
  };

  // 確実にクリックイベントを捕捉するデリゲーション
  if (!window._friendDetailListenerAdded) {
    window._friendDetailListenerAdded = true;
    document.addEventListener(
      "click",
      event => {
        const btn = event.target.closest("button, [data-friend-uid], [data-uid]");
        if (!btn) return;
        const text = btn.textContent ? btn.textContent.trim() : "";
        let uid =
          btn.dataset.friendUid ||
          btn.dataset.uid ||
          btn.getAttribute("data-friend-uid") ||
          btn.getAttribute("data-uid");
        let name =
          btn.dataset.friendName ||
          btn.dataset.name ||
          btn.getAttribute("data-friend-name") ||
          "フレンド";

        if (uid || text.includes("詳細を見る") || text.includes("詳細")) {
          if (!uid) {
            const card =
              btn.closest("[data-friend-uid], [data-uid], .friend-item, li") ||
              btn.parentElement?.parentElement ||
              btn.parentElement;
            if (card) {
              uid =
                card.getAttribute("data-friend-uid") ||
                card.getAttribute("data-uid") ||
                card.querySelector("[data-friend-uid]")?.getAttribute("data-friend-uid") ||
                card.querySelector("[data-uid]")?.getAttribute("data-uid");
              const nameEl = card.querySelector("span, strong, .friend-name, p");
              if (nameEl && name === "フレンド") {
                const candidate = nameEl.textContent.trim();
                if (candidate && candidate !== "詳細を見る") name = candidate;
              }
            }
          }
          if (uid) {
            event.preventDefault();
            event.stopPropagation();
            window.openFriendDetail(uid, name);
          }
        }
      },
      true
    );
  }
})();
})();
