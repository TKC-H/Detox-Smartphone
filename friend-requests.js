import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  query,
  where,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { auth, firestore } from "./firebase-shared.js";

(() => {
  let currentUser = null;
  let unsubscribeRequests = null;
  let unsubscribeFriends = null;
  let acceptedFriendUids = new Set();
  let listObserver = null;

  /**
   * フレンド画面のコンテナを探す（既存のUIを壊さず先頭に差し込む）
   */
  function getFriendsContainer() {
    const direct =
      document.getElementById("friendsScreen") ||
      document.getElementById("friendsList")?.parentElement ||
      document.querySelector('[data-screen="friends"]');
    if (direct) return direct;

    // 見出しテキスト（「フレンド」「フレンド検索」「フレンド一覧」）から親セクションを探す
    const headings = document.querySelectorAll("h1, h2, h3, h4, div");
    for (const el of headings) {
      const t = (el.textContent || "").trim();
      if (t === "フレンド検索・追加" || t === "フレンド一覧") {
        return el.closest("section, main, .card, .screen") || el.parentElement;
      }
    }
    return null;
  }

  /**
   * 申請パネル・フレンド一覧パネルを構築
   */
  function ensurePanels() {
    const container = getFriendsContainer();
    if (!container) return null;

    let wrapper = document.getElementById("friendRequestSystemWrapper");
    if (wrapper) return wrapper;

    wrapper = document.createElement("div");
    wrapper.id = "friendRequestSystemWrapper";
    wrapper.style.marginBottom = "16px";
    wrapper.innerHTML = `
      <!-- 届いたフレンド申請 -->
      <div id="incomingRequestsCard" style="display:block;margin-bottom:14px;padding:12px;border-radius:12px;background:rgba(30,41,59,0.9);border:1px solid rgba(251,191,36,0.45);">
        <div style="font-size:13px;font-weight:700;color:#fbbf24;margin-bottom:8px;">届いたフレンド申請</div>
        <div id="incomingRequestsList" style="display:flex;flex-direction:column;gap:8px;font-size:12px;opacity:0.85;">
          届いたフレンド申請はありません。
        </div>
      </div>
      <p id="friendRequestStatus" style="margin:6px 0 0;font-size:12px;opacity:0.85;"></p>
    `;

    container.prepend(wrapper);
    return wrapper;
  }

  function setStatus(msg) {
    const el = document.getElementById("friendRequestStatus");
    if (el) el.textContent = msg;
  }

  /**
   * 自分の表示名を取得する
   */
  async function getMyDisplayName(uid) {
    try {
      const profileSnap = await getDoc(doc(firestore, "profiles", uid));
      if (profileSnap.exists() && profileSnap.data().displayName) {
        return profileSnap.data().displayName;
      }
      const userSnap = await getDoc(doc(firestore, "users", uid, "profile", "settings"));
      if (userSnap.exists() && userSnap.data().displayName) {
        return userSnap.data().displayName;
      }
    } catch (_) {}
    return currentUser?.displayName || "ユーザー";
  }

  /**
   * フレンド申請を送信（既存の検索結果の「追加」ボタンから呼び出す）
   */
  async function sendFriendRequestToUid(targetUid, triggerButton = null) {
    if (!currentUser) {
      setStatus("フレンド申請を送るにはGoogleログインが必要です。");
      return;
    }
    if (!targetUid) {
      setStatus("相手のユーザーID（UID）を取得できませんでした。");
      return;
    }
    if (targetUid === currentUser.uid) {
      setStatus("自分自身には申請を送れません。");
      return;
    }

    try {
      setStatus("申請を送信しています…");
      // すでにpendingの申請があるか確認
      const existingQ = query(
        collection(firestore, "friendRequests"),
        where("fromUid", "==", currentUser.uid),
        where("toUid", "==", targetUid),
        where("status", "==", "pending")
      );
      const existingSnap = await getDocs(existingQ);
      if (!existingSnap.empty) {
        setStatus("すでにこの相手へフレンド申請を送信済みです。");
        if (triggerButton) {
          triggerButton.textContent = "申請済み";
          triggerButton.disabled = true;
        }
        return;
      }

      const fromName = await getMyDisplayName(currentUser.uid);
      await addDoc(collection(firestore, "friendRequests"), {
        fromUid: currentUser.uid,
        fromName,
        toUid: targetUid,
        status: "pending",
        createdAt: Date.now()
      });

      if (triggerButton) {
        triggerButton.textContent = "申請済み";
        triggerButton.disabled = true;
      }
      setStatus("フレンド申請を送りました！相手の承認をお待ちください。");
    } catch (err) {
      console.warn("フレンド申請エラー:", err);
      setStatus("申請の送信に失敗しました。Firestoreルールを確認してください。");
    }
  }

  /**
   * 既存の「フレンド検索・追加」の結果にある「追加」ボタンのクリックを横取りし、
   * 直接追加ではなく「フレンド申請」として送信する
   */
  document.addEventListener(
    "click",
    event => {
      const btn = event.target.closest("button");
      if (!btn) return;

      const text = (btn.textContent || "").trim();
      if (!text.includes("追加") && !text.includes("申請")) return;
      if (btn.id === "sendFriendRequestBtn" || btn.closest("#incomingRequestsCard")) return;

      // ボタンや親要素から相手のUIDを取得
      const targetUid =
        btn.dataset.uid ||
        btn.dataset.friendUid ||
        btn.getAttribute("data-uid") ||
        btn.getAttribute("data-friend-uid") ||
        btn.closest("[data-uid], [data-friend-uid]")?.getAttribute("data-uid") ||
        btn.closest("[data-uid], [data-friend-uid]")?.getAttribute("data-friend-uid");

      if (!targetUid) return;

      // 既存の直接追加処理を止めて、申請送信に置き換える
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      sendFriendRequestToUid(targetUid, btn);
    },
    true
  );

  /**
   * 届いた申請をリアルタイム監視して描画
   */
  function startListeningRequests(uid) {
    if (unsubscribeRequests) unsubscribeRequests();
    const q = query(
      collection(firestore, "friendRequests"),
      where("toUid", "==", uid),
      where("status", "==", "pending")
    );

    unsubscribeRequests = onSnapshot(
      q,
      snapshot => {
        ensurePanels();
        const card = document.getElementById("incomingRequestsCard");
        const list = document.getElementById("incomingRequestsList");
        if (!card || !list) return;

        if (snapshot.empty) {
          card.style.display = "block";
          list.innerHTML = `<div style="font-size:12px;opacity:0.8;">届いたフレンド申請はありません。</div>`;
          return;
        }

        card.style.display = "block";
        list.innerHTML = "";

        snapshot.forEach(reqDoc => {
          const data = reqDoc.data();
          const row = document.createElement("div");
          row.style.cssText =
            "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;background:rgba(15,23,42,0.7);flex-wrap:wrap;";

          const label = document.createElement("div");
          label.style.cssText = "font-size:13px;font-weight:600;";
          label.textContent = `${data.fromName || "ユーザー"} さんからフレンド申請`;

          const actions = document.createElement("div");
          actions.style.cssText = "display:flex;gap:6px;";

          const approveBtn = document.createElement("button");
          approveBtn.type = "button";
          approveBtn.textContent = "承認する";
          approveBtn.style.cssText =
            "padding:6px 12px;border-radius:6px;border:none;background:#16a34a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;";
          approveBtn.addEventListener("click", () => approveRequest(reqDoc.id, data));

          const rejectBtn = document.createElement("button");
          rejectBtn.type = "button";
          rejectBtn.textContent = "拒否";
          rejectBtn.style.cssText =
            "padding:6px 12px;border-radius:6px;border:1px solid rgba(148,163,184,0.4);background:#334155;color:#f8fafc;font-size:12px;cursor:pointer;";
          rejectBtn.addEventListener("click", () => rejectRequest(reqDoc.id));

          actions.append(approveBtn, rejectBtn);
          row.append(label, actions);
          list.append(row);
        });
      },
      err => {
        console.warn("申請一覧の監視エラー:", err);
      }
    );
  }

  /**
   * 申請を承認 → お互いの friends サブコレクションに追加
   */
  async function approveRequest(requestId, data) {
    if (!currentUser) return;
    try {
      const myName = await getMyDisplayName(currentUser.uid);
      const fromUid = data.fromUid;
      const fromName = data.fromName || "フレンド";
      const now = Date.now();

      // 1. 自分のフレンド一覧に追加
      await setDoc(doc(firestore, "users", currentUser.uid, "friends", fromUid), {
        uid: fromUid,
        displayName: fromName,
        addedAt: now
      });

      // 2. 相手のフレンド一覧にも自分を追加
      await setDoc(doc(firestore, "users", fromUid, "friends", currentUser.uid), {
        uid: currentUser.uid,
        displayName: myName,
        addedAt: now
      });

      // 3. 申請ドキュメントを承認済みに更新
      await updateDoc(doc(firestore, "friendRequests", requestId), {
        status: "accepted",
        respondedAt: now
      });

      setStatus(`${fromName} さんとフレンドになりました！`);
    } catch (err) {
      console.warn("承認エラー:", err);
      setStatus("承認に失敗しました。Firestoreのルールを確認してください。");
    }
  }

  /**
   * 申請を拒否
   */
  async function rejectRequest(requestId) {
    try {
      await deleteDoc(doc(firestore, "friendRequests", requestId));
      setStatus("フレンド申請を拒否しました。");
    } catch (err) {
      console.warn("拒否エラー:", err);
      setStatus("拒否の処理に失敗しました。");
    }
  }

  /**
   * 承認済みフレンド以外の「詳細を見る」ボタンを非表示にする
   */
  function updateDetailButtonsVisibility() {
    const buttons = document.querySelectorAll("button");
    buttons.forEach(btn => {
      const text = (btn.textContent || "").trim();
      if (!text.includes("詳細を見る")) return;

      const card =
        btn.closest("[data-friend-uid], [data-uid], .friend-item, li") ||
        btn.parentElement?.parentElement ||
        btn.parentElement;

      const uid =
        btn.dataset.friendUid ||
        btn.dataset.uid ||
        btn.getAttribute("data-friend-uid") ||
        btn.getAttribute("data-uid") ||
        card?.getAttribute("data-friend-uid") ||
        card?.getAttribute("data-uid") ||
        card?.querySelector("[data-friend-uid]")?.getAttribute("data-friend-uid") ||
        card?.querySelector("[data-uid]")?.getAttribute("data-uid");

      // 正式なフレンド（acceptedFriendUidsに含まれる）のみ表示、それ以外・未承認・読み込み中は非表示
      if (uid && acceptedFriendUids.has(uid)) {
        btn.style.display = "";
        btn.disabled = false;
      } else {
        btn.style.display = "none";
        btn.disabled = true;
      }
    });
  }

  /**
   * 正式に承認されたフレンド一覧をリアルタイム監視
   */
  function startListeningFriends(uid) {
    if (unsubscribeFriends) unsubscribeFriends();
    unsubscribeFriends = onSnapshot(
      collection(firestore, "users", uid, "friends"),
      snapshot => {
        const nextSet = new Set();
        snapshot.forEach(d => nextSet.add(d.id));
        acceptedFriendUids = nextSet;
        updateDetailButtonsVisibility();
      },
      err => {
        console.warn("フレンド一覧の監視エラー:", err);
      }
    );

    if (!listObserver) {
      listObserver = new MutationObserver(() => {
        updateDetailButtonsVisibility();
      });
      listObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  onAuthStateChanged(auth, user => {
    currentUser = user;
    if (unsubscribeRequests) {
      unsubscribeRequests();
      unsubscribeRequests = null;
    }
    if (unsubscribeFriends) {
      unsubscribeFriends();
      unsubscribeFriends = null;
    }
    acceptedFriendUids = new Set();
    if (user) {
      ensurePanels();
      startListeningRequests(user.uid);
      startListeningFriends(user.uid);
    } else {
      updateDetailButtonsVisibility();
    }
  });

  // フレンドタブが開かれた時にもパネルを確実に描画・更新
  document.getElementById("friendsTab")?.addEventListener("click", () => {
    setTimeout(() => {
      ensurePanels();
      updateDetailButtonsVisibility();
    }, 50);
  });
})();
})();
