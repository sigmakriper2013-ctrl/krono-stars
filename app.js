const API_BASE = window.KRONO_API_BASE || "https://krono-stars-api.onrender.com";
const GOAL_STARS = 3000;

const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
}

const state = {
  userId: tg?.initDataUnsafe?.user?.id || 10001,
  initData: tg?.initData || "",
  isAdmin: false,
  balance: 0,
  streak: 0,
  refCount: 0,
  refEarned: 0,
  tasks: [],
  history: [],
  leaderboard: [],
  myRank: null,
  adminStats: null,
  filter: "all",
  adminTarget: null,
  busy: new Set(),
};

const $ = (id) => document.getElementById(id);
const fmtStars = (n) => `${Number(n || 0).toLocaleString("ru-RU")} ★`;
const headers = () => ({
  "Content-Type": "application/json",
  "X-Telegram-Init-Data": state.initData,
  "X-User-Id": String(state.userId),
});

let toastTimer = null;
function showToast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
}

function setView(viewName) {
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  $(`view-${viewName}`)?.classList.remove("hidden");

  const titles = {
    friends: "Друзья",
    top: "Топ",
    profile: "Профиль",
    admin: "Админка",
  };
  $("brandHeader")?.classList.toggle("hidden", viewName !== "tasks");
  if ($("sectionTitle")) {
    $("sectionTitle").classList.toggle("hidden", viewName === "tasks");
    $("sectionTitle").textContent = titles[viewName] || "";
  }
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("nav-btn--active", btn.dataset.view === viewName);
  });
}

function renderBalance() {
  if ($("headerBalance")) $("headerBalance").textContent = fmtStars(state.balance);
  if ($("heroBalance")) $("heroBalance").textContent = fmtStars(state.balance);
  if ($("goalText")) {
    $("goalText").textContent = `${Number(state.balance).toLocaleString("ru-RU")} / ${GOAL_STARS.toLocaleString("ru-RU")} ★`;
  }
  if ($("goalFill")) {
    const pct = Math.min(100, Math.round((state.balance / GOAL_STARS) * 100));
    $("goalFill").style.width = `${pct}%`;
  }
  $("onboardingBox")?.classList.toggle("hidden", state.balance > 0);
}

function renderTasks() {
  const list = state.tasks;
  if ($("countAll")) $("countAll").textContent = list.length;
  if ($("countPending")) $("countPending").textContent = list.filter((t) => t.status === "pending").length;
  if ($("countDone")) $("countDone").textContent = list.filter((t) => t.status === "done").length;

  const filtered = list.filter((t) => state.filter === "all" || t.status === state.filter);
  const box = $("taskList");
  if (!box) return;
  if (!filtered.length) {
    box.innerHTML = `<div class="card empty-state"><div class="empty-state__text">В этом разделе пока нет заданий.</div></div>`;
    return;
  }

  box.innerHTML = filtered
    .map((t) => {
      const reward = Number(t.reward || 0);
      const isOwn = Boolean(t.is_own) || reward <= 0;
      const busy = state.busy.has(t.id);

      let statusText = isOwn ? "Канал" : "Доступно";
      let statusClass = isOwn ? "task-row__status--muted" : "";
      if (t.status === "done") {
        statusText = "Готово";
        statusClass = "task-row__status--done";
      } else if (t.status === "pending") {
        statusText = "На проверке";
        statusClass = "task-row__status--pending";
      }

      const rewardHtml = isOwn
        ? `<span class="task-card__reward task-card__reward--zero">Без награды</span>`
        : `<span class="task-card__reward num-tabular">+${reward.toLocaleString("ru-RU")} ★</span>`;

      let actionHtml = `<button class="btn ${isOwn ? "btn--secondary" : "btn--gold"}" data-act="do" data-id="${t.id}" ${busy ? "disabled" : ""}>${isOwn ? "Открыть" : "Выполнить"}</button>`;
      if (t.status === "pending") {
        actionHtml = `<button class="btn btn--gold" data-act="check" data-id="${t.id}" ${busy ? "disabled" : ""}>Проверить</button>`;
      } else if (t.status === "done") {
        actionHtml = `<button class="btn btn--secondary" disabled>Получено</button>`;
      }

      return `
        <div class="task-card">
          <div class="task-row">
            <div class="task-row__title">${t.title}</div>
            <span class="task-row__status ${statusClass}">${statusText}</span>
          </div>
          <div class="task-card__footer">${rewardHtml}${actionHtml}</div>
        </div>
      `;
    })
    .join("");
}

function renderTop() {
  const rankEl = $("topUserRank");
  const podium = document.querySelector(".top-podium");
  const topView = $("view-top");
  if (!topView) return;

  if (rankEl) {
    rankEl.textContent =
      state.balance > 0 && state.myRank
        ? `Ваше место: #${state.myRank} · ${fmtStars(state.balance)}`
        : "Ваше место появится после первого задания";
  }

  const slots = [
    { idx: 1, sel: ".podium-card:nth-child(2)" },
    { idx: 0, sel: ".podium-card:nth-child(1)" },
    { idx: 2, sel: ".podium-card:nth-child(3)" },
  ];
  for (const s of slots) {
    const card = podium?.querySelector(s.sel);
    const item = state.leaderboard[s.idx];
    if (!card) continue;
    const lock = card.querySelector(".podium-card__lock");
    const pts = card.querySelector(".podium-card__pts");
    if (item) {
      card.classList.remove("podium-card--locked");
      if (lock) lock.textContent = item.user_id === state.userId ? "★" : "👤";
      if (pts) pts.textContent = `#${item.user_id} · ${fmtStars(item.balance)}`;
    } else {
      card.classList.add("podium-card--locked");
      if (lock) lock.textContent = "🔒";
      if (pts) pts.textContent = "—";
    }
  }

  let listBox = $("topList");
  if (!listBox) {
    listBox = document.createElement("div");
    listBox.id = "topList";
    listBox.className = "history-list";
    topView.querySelector(".card")?.appendChild(listBox);
  }
  listBox.innerHTML = state.leaderboard.length
    ? state.leaderboard
        .map(
          (u) =>
            `<div class="audit-item num-tabular">#${u.rank} · ID ${u.user_id}${u.user_id === state.userId ? " (вы)" : ""} — ${fmtStars(u.balance)}</div>`
        )
        .join("")
    : "";
}

function renderProfile() {
  if ($("streakValue")) $("streakValue").textContent = state.streak;
  if ($("completedCount")) $("completedCount").textContent = state.history.length;

  const entry = $("adminEntryCard");
  if (entry) {
    entry.classList.remove("hidden");
    entry.innerHTML = state.isAdmin
      ? `<div class="card__title">Управление</div><button class="btn btn--secondary btn--full" id="openAdminBtn" type="button">Открыть админку</button>`
      : `<div class="card__title">Управление</div><div class="empty-state__text num-tabular">Ваш ID: ${state.userId}. Добавьте его в ADMIN_IDS на Render для доступа к админке.</div>`;
    $("openAdminBtn")?.addEventListener("click", () => {
      setView("admin");
      loadAudit();
    });
  }

  if ($("historyList")) {
    $("historyList").innerHTML = state.history.length
      ? state.history
          .map((h) => `<div class="audit-item num-tabular">${h.title} — ${h.is_own || !h.reward ? "без награды" : `+${h.reward} ★`}</div>`)
          .join("")
      : `<div class="empty-state__text">Завершённых заданий пока нет.</div>`;
  }

  if ($("friendsEmpty")) {
    $("friendsEmpty").innerHTML = state.refCount
      ? `<div class="empty-state"><div class="empty-state__title">Друзей: ${state.refCount}</div><div class="empty-state__text num-tabular">15% с дохода: ${fmtStars(state.refEarned)}</div></div>`
      : `<div class="empty-state"><div class="empty-state__icon">✦</div><div class="empty-state__title">Пока никого нет</div><div class="empty-state__text">Выдаём 15% с дохода приглашённого друга.</div></div>`;
  }
}

async function bootstrap() {
  if ($("inviteLinkInput")) {
    $("inviteLinkInput").value = `https://t.me/KronoStarsBot?start=ref_${state.userId}`;
  }
  try {
    const res = await fetch(`${API_BASE}/bootstrap`, { headers: headers() });
    if (!res.ok) throw new Error("bootstrap failed");
    const d = await res.json();
    state.isAdmin = Boolean(d.is_admin);
    state.balance = Number(d.balance || 0);
    state.streak = Number(d.streak || 0);
    state.refCount = Number(d.ref_count || 0);
    state.refEarned = Number(d.ref_earned || 0);
    state.tasks = d.tasks || [];
    state.history = d.history || [];
    state.leaderboard = d.leaderboard || [];
    state.myRank = d.my_rank ?? null;
    state.adminStats = d.admin_stats || null;
  } catch {
    state.tasks = [
      { id: 1, title: "Krono Stars Канал", reward: 0, url: "https://t.me/krono_stars_channel", is_own: 1, status: "available" },
    ];
    state.leaderboard = state.balance > 0 ? [{ rank: 1, user_id: state.userId, balance: state.balance }] : [];
    state.myRank = state.balance > 0 ? 1 : null;
  }
  renderBalance();
  renderTasks();
  renderTop();
  renderProfile();
}
$("taskList")?.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const act = btn.dataset.act;
  const task = state.tasks.find((x) => x.id === id);
  if (!task || state.busy.has(id)) return;

  state.busy.add(id);
  renderTasks();
  try {
    if (act === "do") {
      if (task.url) {
        tg?.openTelegramLink ? tg.openTelegramLink(task.url) : window.open(task.url, "_blank", "noopener,noreferrer");
      }
      await fetch(`${API_BASE}/tasks/start`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ task_id: id }),
      });
      task.status = "pending";
      showToast("Вернитесь и нажмите «Проверить»");
    } else {
      const res = await fetch(`${API_BASE}/tasks/check`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ task_id: id }),
      });
      const d = await res.json();
      if (res.ok && d.status === "done") {
        task.status = "done";
        state.balance = Number(d.balance ?? state.balance);
        state.history.unshift({ title: task.title, reward: task.reward, is_own: task.is_own });
        await bootstrap();
        showToast(d.message || "Готово");
      } else {
        showToast(d.message || "Подписка пока не подтверждена");
      }
    }
  } catch {
    showToast("Ошибка сети, попробуйте снова");
  } finally {
    state.busy.delete(id);
    renderTasks();
  }
});

document.querySelectorAll(".filter-bar .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    state.filter = chip.dataset.filter;
    document.querySelectorAll(".filter-bar .chip").forEach((c) => c.classList.remove("chip--active"));
    chip.classList.add("chip--active");
    renderTasks();
  });
});

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => setView(btn.dataset.view));
});

$("copyInviteBtn")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("inviteLinkInput").value);
    showToast("Ссылка скопирована");
  } catch {
    showToast("Не удалось скопировать");
  }
});

$("shareInviteBtn")?.addEventListener("click", () => {
  const text = encodeURIComponent("Krono Stars — 15% с дохода друзей:");
  const url = encodeURIComponent($("inviteLinkInput")?.value || "");
  const shareUrl = `https://t.me/share/url?url=${url}&text=${text}`;
  tg?.openTelegramLink ? tg.openTelegramLink(shareUrl) : window.open(shareUrl, "_blank", "noopener,noreferrer");
});

$("backFromAdminBtn")?.addEventListener("click", () => setView("profile"));

$("adminSearchForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const targetId = Number($("adminUserIdInput")?.value);
  if (!targetId) return;
  const res = await fetch(`${API_BASE}/admin/users/${targetId}`, { headers: headers() });
  const d = await res.json();
  if (!res.ok) return showToast(d.detail || "Пользователь не найден");
  state.adminTarget = d;
  $("adminTargetId").textContent = d.user_id;
  $("adminTargetBalance").textContent = fmtStars(d.balance);
  $("adminTargetDone").textContent = d.completed_count;
  $("adminUserCard")?.classList.remove("hidden");
});

$("adminPrepareGrantBtn")?.addEventListener("click", () => {
  if (!state.adminTarget) return;
  const delta = Number($("adminDeltaInput")?.value || 0);
  if (!delta) return showToast("Укажите ненулевое значение");
  $("modalUserId").textContent = state.adminTarget.user_id;
  $("modalCurrentBalance").textContent = fmtStars(state.adminTarget.balance);
  $("modalDelta").textContent = `${delta > 0 ? "+" : ""}${delta} ★`;
  $("modalNextBalance").textContent = fmtStars(Math.max(0, state.adminTarget.balance + delta));
  $("confirmModal")?.classList.remove("hidden");
});

$("modalCancelBtn")?.addEventListener("click", () => $("confirmModal")?.classList.add("hidden"));

$("modalConfirmBtn")?.addEventListener("click", async () => {
  if (!state.adminTarget) return;
  const delta = Number($("adminDeltaInput")?.value || 0);
  const res = await fetch(`${API_BASE}/admin/balance`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ user_id: state.adminTarget.user_id, delta }),
  });
  const d = await res.json();
  if (!res.ok) return showToast(d.detail || "Ошибка начисления");
  state.adminTarget.balance = Number(d.balance);
  $("adminTargetBalance").textContent = fmtStars(state.adminTarget.balance);
  if (state.adminTarget.user_id === state.userId) {
    state.balance = state.adminTarget.balance;
  }
  $("confirmModal")?.classList.add("hidden");
  showToast("Баланс обновлён");
  await bootstrap();
  await loadAudit();
});

async function loadAudit() {
  const res = await fetch(`${API_BASE}/admin/audit`, { headers: headers() });
  if (!res.ok) return;
  const rows = await res.json();
  const statsLine = state.adminStats
    ? `<div class="audit-item num-tabular">Пользователей: ${state.adminStats.users} · Выполнено: ${state.adminStats.done}</div>`
    : "";
  const listHtml = rows.length
    ? rows.map((r) => `<div class="audit-item num-tabular">#${r.user_id}: ${r.delta > 0 ? "+" : ""}${r.delta} ★ → ${r.balance_after} ★</div>`).join("")
    : `<div class="empty-state__text">Записей пока нет.</div>`;
  if ($("auditList")) $("auditList").innerHTML = statsLine + listHtml;
}

$("refreshStatsBtn")?.addEventListener("click", async () => {
  await bootstrap();
  await loadAudit();
  showToast("Статистика обновлена");
});

bootstrap();
