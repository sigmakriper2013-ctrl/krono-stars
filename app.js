const API = window.KRONO_API_BASE || "https://krono-stars-api.onrender.com";
const GOAL = 3000;
const tg = window.Telegram?.WebApp;

if (tg) {
  tg.ready();
  tg.expand();
}

const tgUser = tg?.initDataUnsafe?.user || {};
const state = {
  userId: tgUser.id || 6919417178,
  firstName: tgUser.first_name || "Тимофей",
  initData: tg?.initData || "",
  isAdmin: false,
  adminHandle: "@Tretyi23",
  balance: 0,
  hold: 0,
  streak: 0,
  filter: "all",
  period: "all",
  tasks: [],
  referrals: [],
  refBonus: 0,
  withdrawals: [],
  leaderboard: [],
};

const $ = (id) => document.getElementById(id);
const fmt = (n) => `${Number(n || 0).toLocaleString("ru-RU")} ★`;
const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const hdr = () => ({
  "Content-Type": "application/json",
  "X-Telegram-Init-Data": state.initData,
  "X-User-Id": String(state.userId),
});

let toastTimer;
function toast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3000);
}

async function apiJson(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: { ...hdr(), ...(opts.headers || {}) },
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data };
}

function setView(view) {
  const target = $(`view-${view}`);
  if (!target) return;

  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  target.classList.remove("hidden");
  target.classList.add("view--entering");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => target.classList.remove("view--entering"));
  });

  document
    .querySelectorAll(".nav-item")
    .forEach((b) => b.classList.toggle("nav-item--active", b.dataset.view === view));

  if (view === "profile" && state.isAdmin) loadAdminStats();
  if (view === "top") loadLeaderboard();
}

function renderAll() {
  $("availableBalance").textContent = fmt(state.balance);
  $("holdBalanceInline").textContent = fmt(state.hold);
  $("statHold").textContent = fmt(state.hold);
  $("statTotal").textContent = fmt(state.balance + state.hold);

  const doneCount = state.tasks.filter((t) => t.status === "done").length;
  $("statDone").textContent = `${doneCount} заданий`;
  $("statStreak").textContent = `${state.streak} / 3`;

  const pct = Math.min(100, Math.round((state.balance / GOAL) * 100));
  $("levelProgressText").textContent = `${Number(state.balance).toLocaleString("ru-RU")} / 3 000 ★`;
  $("levelProgressFill").style.width = `${pct}%`;

  $("profileName").textContent = state.firstName;
  $("profileAvatar").textContent = (state.firstName || "U")[0].toUpperCase();
  $("adminRoleBadge").classList.toggle("hidden", !state.isAdmin);
  $("adminPanelCard").classList.toggle("hidden", !state.isAdmin);
  $("adminHandle").textContent = state.adminHandle;

  const avail = state.tasks.filter((t) => t.status !== "done").length;
  $("availableTasksCount").textContent = `${avail} доступно`;

  const filtered = state.tasks.filter((t) => {
    if (state.filter === "new") return t.status === "available";
    if (state.filter === "pending") return t.status === "pending";
    if (state.filter === "hold") return t.status === "hold";
    if (state.filter === "done") return t.status === "done";
    return true;
  });

  $("taskList").innerHTML = filtered.length
    ? filtered
        .map((t) => {
          const zero = Boolean(t.is_own) || Number(t.reward || 0) <= 0;
          const isDone = t.status === "done";
          const badge = zero
            ? `<span class="badge-zero">Без награды</span>`
            : `<span class="badge-zero">+${Number(t.reward)} ★</span>`;
          const checkBtn = `<button class="btn btn--dark" data-act="check" data-id="${t.id}" type="button" ${isDone ? "disabled" : ""}>${isDone ? "Проверено" : "Проверить"}</button>`;
          const rightText = isDone ? "Готово" : t.status === "pending" ? "Открыть канал" : "Выполнить";
          return `
            <div class="task-item">
              <div class="task-item__top">
                <div class="task-item__icon">★</div>
                <div class="task-item__title">${esc(t.title)}</div>
                ${badge}
              </div>
              <div class="task-item__actions">
                ${checkBtn}
                <button class="btn btn--gold" data-act="do" data-id="${t.id}" type="button" ${isDone ? "disabled" : ""}>${rightText}</button>
              </div>
            </div>`;
        })
        .join("")
    : `<div class="empty-box">Заданий нет</div>`;

  const refUrl = `https://t.me/KronoStarsBot?start=ref_${state.userId}`;
  $("refLinkText").textContent = refUrl;
  $("refFriendsCount").textContent = String(state.referrals.length);
  $("invitedCountLabel").textContent = `${state.referrals.length} друзей`;
  $("refBonusTotal").textContent = `+${Number(state.refBonus || 0)} ★`;
  $("invitedList").innerHTML = state.referrals.length
    ? state.referrals
        .map((r) => `<div class="empty-box num-tabular">ID ${esc(r.user_id)} — +${Number(r.earned || 0)} ★</div>`)
        .join("")
    : "Приглашённых друзей пока нет";

  $("withdrawalsBox").innerHTML = state.withdrawals.length
    ? state.withdrawals
        .map((w) => `<div class="empty-box num-tabular">#${esc(w.id)}: ${Number(w.amount)} ★ (${esc(w.status)})</div>`)
        .join("")
    : "Заявок на вывод пока нет";

  $("leaderboardBox").innerHTML = state.leaderboard.length
    ? state.leaderboard
        .map(
          (u, i) =>
            `<div class="empty-box num-tabular">#${i + 1} · ID ${esc(u.user_id)} — ${fmt(u.balance)}</div>`
        )
        .join("")
    : "Рейтинг пока пуст";
}

async function bootstrap() {
  try {
    const { ok, data } = await apiJson("/bootstrap");
    if (!ok) throw new Error("bootstrap failed");
    state.isAdmin = Boolean(data.is_admin);
    state.adminHandle = data.admin_handle || "@Tretyi23";
    state.balance = Number(data.balance || 0);
    state.hold = Number(data.hold || 0);
    state.streak = Number(data.streak || 0);
    state.tasks = Array.isArray(data.tasks) ? data.tasks : [];
    state.referrals = Array.isArray(data.referrals) ? data.referrals : [];
    state.refBonus = Number(data.ref_bonus || 0);
    state.withdrawals = Array.isArray(data.withdrawals) ? data.withdrawals : [];
    state.leaderboard = Array.isArray(data.leaderboard) ? data.leaderboard : [];
  } catch {
    state.tasks = [
      {
        id: 1,
        title: "Подписка на Krono Stars Канал",
        reward: 0,
        url: "https://t.me/krono_stars_channel",
        is_own: 1,
        status: "available",
      },
    ];
  }
  renderAll();
}

async function loadLeaderboard() {
  try {
    const { ok, data } = await apiJson(`/leaderboard?period=${encodeURIComponent(state.period)}`);
    if (!ok) return;
    state.leaderboard = Array.isArray(data.items) ? data.items : [];
    renderAll();
  } catch {}
}

async function loadAdminStats() {
  try {
    const { ok, data } = await apiJson("/admin/stats");
    if (!ok) return;
    $("adminOnline").textContent = String(data.online_5m ?? 0);
    $("adminTotalUsers").textContent = String(data.total_users ?? 0);
    $("adminPendingBox").textContent = data.pending?.length
      ? data.pending.map((p) => `#${p.id} · user ${p.user_id} · ${p.amount} ★`).join(" | ")
      : "Нет заявок на модерации";
  } catch {}
}

$("taskList").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const id = Number(btn.dataset.id);
  const act = btn.dataset.act;
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return;

  if (act === "do" || act === "open") {
    if (task.url) {
      tg?.openTelegramLink
        ? tg.openTelegramLink(task.url)
        : window.open(task.url, "_blank", "noopener,noreferrer");
    }
    await apiJson("/tasks/start", { method: "POST", body: JSON.stringify({ task_id: id }) });
    if (task.status !== "done") task.status = "pending";
    renderAll();
    toast("После подписки нажмите «Проверить»");
    return;
  }

  if (act === "check") {
    const { data } = await apiJson("/tasks/check", {
      method: "POST",
      body: JSON.stringify({ task_id: id }),
    });
    toast(data.message || (data.status === "done" ? "Готово" : "Подписка не найдена"));
    await bootstrap();
  }
});

$("withdrawBtn").addEventListener("click", async () => {
  const { data } = await apiJson("/withdrawals", {
    method: "POST",
    body: JSON.stringify({ amount: state.balance }),
  });
  toast(data.message || data.detail || "Запрос отправлен");
  await bootstrap();
});

$("inviteFromTasksBtn").addEventListener("click", () => setView("friends"));

$("copyRefBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard?.writeText($("refLinkText").textContent);
    toast("Ссылка скопирована");
  } catch {
    toast("Не удалось скопировать");
  }
});

$("shareRefBtn").addEventListener("click", () => {
  const url = `https://t.me/share/url?url=${encodeURIComponent($("refLinkText").textContent)}`;
  tg?.openTelegramLink ? tg.openTelegramLink(url) : window.open(url, "_blank", "noopener,noreferrer");
});

document.querySelectorAll("#taskFilters .chip").forEach((c) =>
  c.addEventListener("click", () => {
    document.querySelectorAll("#taskFilters .chip").forEach((x) => x.classList.remove("chip--active"));
    c.classList.add("chip--active");
    state.filter = c.dataset.filter;
    renderAll();
  })
);

document.querySelectorAll("#topPeriodFilters .chip").forEach((c) =>
  c.addEventListener("click", () => {
    document.querySelectorAll("#topPeriodFilters .chip").forEach((x) => x.classList.remove("chip--active"));
    c.classList.add("chip--active");
    state.period = c.dataset.period;
    loadLeaderboard();
  })
);

document.querySelectorAll(".nav-item").forEach((b) =>
  b.addEventListener("click", () => setView(b.dataset.view))
);

$("adminRefreshBtn").addEventListener("click", async () => {
  await bootstrap();
  await loadAdminStats();
  toast("Статистика обновлена");
});

$("adminFindBtn").addEventListener("click", async () => {
  const q = $("adminLookupInput").value.trim().replace(/^@/, "");
  if (!q) return;
  const { ok, data } = await apiJson(`/admin/users/${encodeURIComponent(q)}`);
  $("adminOutputBox").innerHTML = ok
    ? `<div class="info-box num-tabular">ID: ${esc(data.user_id)} · Баланс: ${Number(data.balance)} ★ · Выполнено: ${Number(data.completed_count)}</div>`
    : `<div class="empty-box">${esc(data.detail || "Не найдено")}</div>`;
});

$("adminCompletionsBtn").addEventListener("click", async () => {
  const tid = Number($("adminTaskIdInput").value || 1);
  const { data } = await apiJson(`/admin/completions?task_id=${tid}`);
  $("adminOutputBox").innerHTML = `<div class="info-box num-tabular">Задание #${tid}: выполнений ${Number(data.count ?? 0)}</div>`;
});

$("adminGrantBtn").addEventListener("click", async () => {
  const raw = $("adminGrantUserInput").value.trim().replace(/^@/, "");
  const targetId = raw ? Number(raw) : state.userId;
  const balance = Number($("adminGrantBalanceInput").value);
  if (!Number.isFinite(targetId) || !Number.isFinite(balance)) return toast("Проверьте поля");
  const { ok, data } = await apiJson("/admin/set-balance", {
    method: "POST",
    body: JSON.stringify({ user_id: targetId, balance }),
  });
  toast(ok ? `Баланс #${targetId}: ${data.balance} ★` : data.detail || "Ошибка");
  await bootstrap();
  await loadAdminStats();
});

$("faqBtn").addEventListener("click", () => toast("Рефералка: 15% с дохода. Свой канал — 0 ★."));

(function startSnow() {
  const canvas = $("snowCanvas");
  if (!canvas || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  let w = 0;
  let h = 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const flakes = Array.from({ length: 64 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.8 + Math.random() * 2.8,
    v: 0.35 + Math.random() * 0.75,
    drift: (Math.random() - 0.5) * 0.45,
    a: 0.45 + Math.random() * 0.45,
  }));

  function resize() {
    w = window.innerWidth || 390;
    h = window.innerHeight || 844;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  window.addEventListener("resize", resize);

  function frame() {
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes) {
      f.y += f.v / Math.max(h, 1);
      f.x += f.drift / Math.max(w, 1);
      if (f.y > 1.03) {
        f.y = -0.03;
        f.x = Math.random();
      }
      if (f.x > 1.03) f.x = -0.03;
      if (f.x < -0.03) f.x = 1.03;
      ctx.beginPath();
      ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(240, 249, 255, ${f.a})`;
      ctx.fill();
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();

bootstrap();
