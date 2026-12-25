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
  history: [],
  tasks: [],
  filter: "all",
  activeView: "tasks",
  adminTarget: null,
  busyKeys: new Set(),
};

const el = {
  brandHeader: document.getElementById("brandHeader"),
  sectionTitle: document.getElementById("sectionTitle"),
  headerBalance: document.getElementById("headerBalance"),
  heroBalance: document.getElementById("heroBalance"),
  goalText: document.getElementById("goalText"),
  goalFill: document.getElementById("goalFill"),
  onboardingBox: document.getElementById("onboardingBox"),
  taskList: document.getElementById("taskList"),
  countAll: document.getElementById("countAll"),
  countPending: document.getElementById("countPending"),
  countDone: document.getElementById("countDone"),
  inviteLinkInput: document.getElementById("inviteLinkInput"),
  copyInviteBtn: document.getElementById("copyInviteBtn"),
  shareInviteBtn: document.getElementById("shareInviteBtn"),
  streakValue: document.getElementById("streakValue"),
  completedCount: document.getElementById("completedCount"),
  historyList: document.getElementById("historyList"),
  adminEntryCard: document.getElementById("adminEntryCard"),
  openAdminBtn: document.getElementById("openAdminBtn"),
  backFromAdminBtn: document.getElementById("backFromAdminBtn"),
  adminSearchForm: document.getElementById("adminSearchForm"),
  adminUserIdInput: document.getElementById("adminUserIdInput"),
  adminSearchBtn: document.getElementById("adminSearchBtn"),
  adminUserCard: document.getElementById("adminUserCard"),
  adminTargetId: document.getElementById("adminTargetId"),
  adminTargetBalance: document.getElementById("adminTargetBalance"),
  adminTargetDone: document.getElementById("adminTargetDone"),
  adminDeltaInput: document.getElementById("adminDeltaInput"),
  adminPrepareGrantBtn: document.getElementById("adminPrepareGrantBtn"),
  refreshStatsBtn: document.getElementById("refreshStatsBtn"),
  auditList: document.getElementById("auditList"),
  confirmModal: document.getElementById("confirmModal"),
  modalUserId: document.getElementById("modalUserId"),
  modalCurrentBalance: document.getElementById("modalCurrentBalance"),
  modalDelta: document.getElementById("modalDelta"),
  modalNextBalance: document.getElementById("modalNextBalance"),
  modalCancelBtn: document.getElementById("modalCancelBtn"),
  modalConfirmBtn: document.getElementById("modalConfirmBtn"),
  toast: document.getElementById("toast"),
};

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 3600);
}

function formatStars(n) {
  return `${Number(n || 0).toLocaleString("ru-RU")} ★`;
}

function apiHeaders() {
  return {
    "Content-Type": "application/json",
    "X-Telegram-Init-Data": state.initData,
    "X-User-Id": String(state.userId),
  };
}

function setView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  document.getElementById(`view-${viewName}`)?.classList.remove("hidden");

  const titles = {
    friends: "Друзья",
    top: "Топ",
    profile: "Профиль",
    admin: "Админка",
  };
  const showBrand = viewName === "tasks";
  el.brandHeader.classList.toggle("hidden", !showBrand);
  el.sectionTitle.classList.toggle("hidden", showBrand);
  el.sectionTitle.textContent = titles[viewName] || "";

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("nav-btn--active", btn.dataset.view === viewName);
  });
}

function renderBalance() {
  el.headerBalance.textContent = formatStars(state.balance);
  el.heroBalance.textContent = formatStars(state.balance);
  el.goalText.textContent = `${Number(state.balance).toLocaleString("ru-RU")} / ${GOAL_STARS.toLocaleString("ru-RU")} ★`;
  const pct = Math.min(100, Math.round((state.balance / GOAL_STARS) * 100));
  el.goalFill.style.width = `${pct}%`;
  el.onboardingBox.classList.toggle("hidden", state.balance > 0);
}

function renderTasks() {
  const pendingCount = state.tasks.filter((t) => t.status === "pending").length;
  const doneCount = state.tasks.filter((t) => t.status === "done").length;

  el.countAll.textContent = state.tasks.length;
  el.countPending.textContent = pendingCount;
  el.countDone.textContent = doneCount;

  const filtered = state.tasks.filter((t) => {
    if (state.filter === "pending") return t.status === "pending";
    if (state.filter === "done") return t.status === "done";
    return true;
  });

  if (!filtered.length) {
    el.taskList.innerHTML = `<div class="card empty-state"><div class="empty-state__text">В этом разделе пока нет заданий.</div></div>`;
    return;
  }

  el.taskList.innerHTML = "";
  for (const task of filtered) {
    const reward = Number(task.reward || 0);
    const isZeroReward = reward <= 0;
    const card = document.createElement("div");
    card.className = "task-card";

    let statusText = isZeroReward ? "Без награды" : "Доступно";
    let statusClass = isZeroReward ? "task-row__status--muted" : "";
    if (task.status === "done") {
      statusText = "Готово";
      statusClass = "task-row__status--done";
    } else if (task.status === "pending") {
      statusText = "На проверке";
      statusClass = "task-row__status--pending";
    }

    const busy = state.busyKeys.has(`task:${task.id}`);
    let actionHtml = `<button class="btn btn--gold" data-action="do" data-id="${task.id}" ${busy ? "disabled" : ""}>Выполнить</button>`;
    if (isZeroReward && task.status !== "done") {
      actionHtml = `<button class="btn btn--secondary" data-action="do" data-id="${task.id}" ${busy ? "disabled" : ""}>Открыть канал</button>`;
    } else if (task.status === "pending") {
      actionHtml = `<button class="btn btn--gold" data-action="check" data-id="${task.id}" ${busy ? "disabled" : ""}>Проверить</button>`;
    } else if (task.status === "done") {
      actionHtml = `<button class="btn btn--secondary" disabled>Получено</button>`;
    }

    const rewardHtml = isZeroReward
      ? `<span class="task-card__reward task-card__reward--zero">Награда не задана</span>`
      : `<span class="task-card__reward num-tabular">+${reward.toLocaleString("ru-RU")} ★</span>`;

    card.innerHTML = `
      <div class="task-row">
        <div class="task-row__title" title="${task.title}">${task.title}</div>
        <span class="task-row__status ${statusClass}">${statusText}</span>
      </div>
      <div class="task-card__footer">
        ${rewardHtml}
        ${actionHtml}
      </div>
    `;
    el.taskList.appendChild(card);
  }
}

function renderProfile() {
  el.streakValue.textContent = state.streak;
  el.completedCount.textContent = state.history.length;
  el.adminEntryCard.classList.toggle("hidden", !state.isAdmin);

  if (!state.history.length) {
    el.historyList.innerHTML = `<div class="empty-state__text">Завершённых заданий пока нет.</div>`;
    return;
  }
  el.historyList.innerHTML = state.history
    .map((item) => `<div class="audit-item num-tabular">${item.title} — +${item.reward} ★</div>`)
    .join("");
}

async function bootstrap() {
  el.inviteLinkInput.value = `https://t.me/KronoStarsBot?start=ref_${state.userId}`;
  try {
    const res = await fetch(`${API_BASE}/bootstrap`, { headers: apiHeaders() });
    if (!res.ok) throw new Error("bootstrap failed");
    const data = await res.json();
    state.isAdmin = Boolean(data.is_admin);
    state.balance = Number(data.balance || 0);
    state.streak = Number(data.streak || 0);
    state.tasks = data.tasks || [];
    state.history = data.history || [];
  } catch {
    state.tasks = [
      { id: 1, title: "Подписка на Krono Stars Канал", reward: 100, url: "https://t.me/krono_stars_channel", status: "available" },
      { id: 99, title: "Тестовое задание", reward: 0, url: "", status: "available" },
    ];
  }
  renderBalance();
  renderTasks();
  renderProfile();
}
async function handleTaskAction(taskId, action) {
  const key = `task:${taskId}`;
  if (state.busyKeys.has(key)) return;
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.status === "done") return;

  state.busyKeys.add(key);
  renderTasks();

  try {
    if (action === "do") {
      if (task.url && tg?.openTelegramLink) {
        tg.openTelegramLink(task.url);
      } else if (task.url) {
        window.open(task.url, "_blank", "noopener,noreferrer");
      }
      await fetch(`${API_BASE}/tasks/start`, {
        method: "POST",
        headers: apiHeaders(),
        body: JSON.stringify({ task_id: taskId }),
      });
      task.status = "pending";
      showToast("Перейдите в канал и нажмите «Проверить»");
    } else if (action === "check") {
      const res = await fetch(`${API_BASE}/tasks/check`, {
        method: "POST",
        headers: apiHeaders(),
        body: JSON.stringify({ task_id: taskId }),
      });
      const data = await res.json();
      if (res.ok && data.status === "done") {
        task.status = "done";
        const reward = Math.max(0, Number(task.reward || 0));
        state.balance = Number(data.balance ?? state.balance + reward);
        if (reward > 0) {
          state.history.unshift({ title: task.title, reward });
        }
        renderBalance();
        renderProfile();
        showToast(data.message || `Начислено +${reward} ★`);
      } else {
        showToast(data.message || "Подписка пока не подтверждена");
      }
    }
  } catch {
    showToast("Ошибка сети, попробуйте снова");
  } finally {
    state.busyKeys.delete(key);
    renderTasks();
  }
}

el.taskList.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  handleTaskAction(Number(btn.dataset.id), btn.dataset.action);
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

el.copyInviteBtn.addEventListener("click", async () => {
  el.copyInviteBtn.disabled = true;
  try {
    await navigator.clipboard.writeText(el.inviteLinkInput.value);
    showToast("Ссылка скопирована");
  } catch {
    showToast("Не удалось скопировать");
  } finally {
    el.copyInviteBtn.disabled = false;
  }
});

el.shareInviteBtn.addEventListener("click", () => {
  const text = encodeURIComponent("Зарабатывай звёзды в Krono Stars:");
  const url = encodeURIComponent(el.inviteLinkInput.value);
  const shareUrl = `https://t.me/share/url?url=${url}&text=${text}`;
  if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
  else window.open(shareUrl, "_blank", "noopener,noreferrer");
});

el.openAdminBtn.addEventListener("click", () => {
  setView("admin");
  loadAudit();
});
el.backFromAdminBtn.addEventListener("click", () => setView("profile"));

el.adminSearchForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const targetId = Number(el.adminUserIdInput.value);
  if (!targetId) return;
  el.adminSearchBtn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/admin/users/${targetId}`, { headers: apiHeaders() });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "Пользователь не найден");
      return;
    }
    state.adminTarget = data;
    el.adminTargetId.textContent = data.user_id;
    el.adminTargetBalance.textContent = formatStars(data.balance);
    el.adminTargetDone.textContent = data.completed_count;
    el.adminUserCard.classList.remove("hidden");
  } finally {
    el.adminSearchBtn.disabled = false;
  }
});

el.adminPrepareGrantBtn.addEventListener("click", () => {
  if (!state.adminTarget) return;
  const delta = Number(el.adminDeltaInput.value || 0);
  if (!delta) {
    showToast("Укажите ненулевое значение");
    return;
  }
  el.modalUserId.textContent = state.adminTarget.user_id;
  el.modalCurrentBalance.textContent = formatStars(state.adminTarget.balance);
  el.modalDelta.textContent = `${delta > 0 ? "+" : ""}${delta} ★`;
  el.modalNextBalance.textContent = formatStars(Math.max(0, state.adminTarget.balance + delta));
  el.confirmModal.classList.remove("hidden");
});

el.modalCancelBtn.addEventListener("click", () => el.confirmModal.classList.add("hidden"));

el.modalConfirmBtn.addEventListener("click", async () => {
  if (!state.adminTarget) return;
  const delta = Number(el.adminDeltaInput.value || 0);
  el.modalConfirmBtn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/admin/balance`, {
      method: "POST",
      headers: apiHeaders(),
      body: JSON.stringify({ user_id: state.adminTarget.user_id, delta }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.detail || "Ошибка начисления");
      return;
    }
    state.adminTarget.balance = Number(data.balance);
    el.adminTargetBalance.textContent = formatStars(state.adminTarget.balance);
    if (state.adminTarget.user_id === state.userId) {
      state.balance = state.adminTarget.balance;
      renderBalance();
    }
    el.confirmModal.classList.add("hidden");
    showToast("Баланс обновлён");
    await loadAudit();
  } finally {
    el.modalConfirmBtn.disabled = false;
  }
});

async function loadAudit() {
  try {
    const res = await fetch(`${API_BASE}/admin/audit`, { headers: apiHeaders() });
    if (!res.ok) return;
    const rows = await res.json();
    el.auditList.innerHTML = rows.length
      ? rows.map((r) => `<div class="audit-item num-tabular">#${r.user_id}: ${r.delta > 0 ? "+" : ""}${r.delta} ★ → ${r.balance_after} ★</div>`).join("")
      : `<div class="empty-state__text">Записей пока нет.</div>`;
  } catch {
    showToast("Не удалось обновить лог");
  }
}

el.refreshStatsBtn.addEventListener("click", async () => {
  el.refreshStatsBtn.disabled = true;
  try {
    await loadAudit();
    showToast("Статистика обновлена");
  } finally {
    el.refreshStatsBtn.disabled = false;
  }
});

bootstrap();
