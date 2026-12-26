const API = window.KRONO_API_BASE || "https://krono-stars-api.onrender.com";
const GOAL = 3000;
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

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
  adminStats: { online_5m: 0, total_users: 0, pending: [] },
};

const $ = (id) => document.getElementById(id);
const fmt = (n) => `${Number(n || 0).toLocaleString("ru-RU")} ★`;
const hdr = () => ({
  "Content-Type": "application/json",
  "X-Telegram-Init-Data": state.initData,
  "X-User-Id": String(state.userId),
});

let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3000);
}

function setView(view) {
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  $(`view-${view}`)?.classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("nav-item--active", b.dataset.view === view));
  if (view === "profile" && state.isAdmin) loadAdminStats();
}

function renderAll() {
  $("availableBalance").textContent = fmt(state.balance);
  $("holdBalanceInline").textContent = fmt(state.hold);
  $("statHold").textContent = fmt(state.hold);
  $("statTotal").textContent = fmt(state.balance + state.hold);
  const doneCount = state.tasks.filter((t) => t.status === "done").length;
  $("statDone").textContent = `${doneCount} заданий`;
  $("statStreak").textContent = `${state.streak} / 3`;
  $("levelProgressText").textContent = `${Number(state.balance).toLocaleString("ru-RU")} / 3 000 ★`;
  $("levelProgressFill").style.width = `${Math.min(100, Math.round((state.balance / GOAL) * 100))}%`;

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
    ? filtered.map((t) => {
        const zero = Boolean(t.is_own) || Number(t.reward || 0) <= 0;
        const badge = zero ? `<span class="badge-zero">Без награды</span>` : `<span class="badge-zero">+${t.reward} ★</span>`;
        const leftBtn = zero
          ? `<button class="btn btn--dark" data-act="open" data-id="${t.id}">Канал</button>`
          : `<button class="btn btn--dark" data-act="check" data-id="${t.id}">Проверить</button>`;
        const rightText = t.status === "done" ? "Готово" : t.status === "pending" ? "На проверке" : "Выполнить";
        return `
          <div class="task-item">
            <div class="task-item__top">
              <div class="task-item__icon">★</div>
              <div class="task-item__title">${t.title}</div>
              ${badge}
            </div>
            <div class="task-item__actions">
              ${leftBtn}
              <button class="btn btn--gold" data-act="do" data-id="${t.id}" ${t.status === "done" ? "disabled" : ""}>${rightText}</button>
            </div>
          </div>`;
      }).join("")
    : `<div class="empty-box">Заданий нет</div>`;

  const refUrl = `https://t.me/KronoStarsBot?start=ref_${state.userId}`;
  $("refLinkText").textContent = refUrl;
  $("refFriendsCount").textContent = String(state.referrals.length);
  $("invitedCountLabel").textContent = `${state.referrals.length} друзей`;
  $("refBonusTotal").textContent = `+${Number(state.refBonus || 0)} ★`;
  $("invitedList").innerHTML = state.referrals.length
    ? state.referrals.map((r) => `<div class="empty-box">ID ${r.user_id} — +${r.earned || 0} ★</div>`).join("")
    : "Приглашённых друзей пока нет";

  $("withdrawalsBox").innerHTML = state.withdrawals.length
    ? state.withdrawals.map((w) => `<div class="empty-box">#${w.id}: ${w.amount} ★ (${w.status})</div>`).join("")
    : "Заявок на вывод пока нет";

  $("leaderboardBox").innerHTML = state.leaderboard.length
    ? state.leaderboard.map((u, i) => `<div class="empty-box num-tabular">#${i + 1} · ID ${u.user_id} — ${fmt(u.balance)}</div>`).join("")
    : "Рейтинг пока пуст";
}
async function bootstrap() {
  try {
    const res = await fetch(`${API}/bootstrap`, { headers: hdr() });
    if (!res.ok) throw new Error("bootstrap failed");
    const d = await res.json();
    state.isAdmin = Boolean(d.is_admin);
    state.adminHandle = d.admin_handle || "@Tretyi23";
    state.balance = Number(d.balance || 0);
    state.hold = Number(d.hold || 0);
    state.streak = Number(d.streak || 0);
    state.tasks = d.tasks || [];
    state.referrals = d.referrals || [];
    state.refBonus = Number(d.ref_bonus || 0);
    state.withdrawals = d.withdrawals || [];
    state.leaderboard = d.leaderboard || [];
  } catch {
    state.tasks = [
      { id: 1, title: "Подписка на Krono Stars Канал", reward: 0, url: "https://t.me/krono_stars_channel", is_own: 1, status: "available" },
    ];
  }
  renderAll();
}

async function loadLeaderboard() {
  try {
    const res = await fetch(`${API}/leaderboard?period=${state.period}`, { headers: hdr() });
    if (!res.ok) return;
    const d = await res.json();
    state.leaderboard = d.items || [];
    renderAll();
  } catch {}
}

async function loadAdminStats() {
  try {
    const res = await fetch(`${API}/admin/stats`, { headers: hdr() });
    if (!res.ok) return;
    const d = await res.json();
    $("adminOnline").textContent = String(d.online_5m ?? 0);
    $("adminTotalUsers").textContent = String(d.total_users ?? 0);
    $("adminPendingBox").textContent = d.pending?.length
      ? d.pending.map((p) => `#${p.id} · user ${p.user_id} · ${p.amount} ★`).join(" | ")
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
    if (task.url) tg?.openTelegramLink ? tg.openTelegramLink(task.url) : window.open(task.url, "_blank");
    await fetch(`${API}/tasks/start`, { method: "POST", headers: hdr(), body: JSON.stringify({ task_id: id }) });
    task.status = "pending";
    renderAll();
    toast("После подписки нажмите «Проверить»");
    return;
  }

  const res = await fetch(`${API}/tasks/check`, { method: "POST", headers: hdr(), body: JSON.stringify({ task_id: id }) });
  const d = await res.json();
  toast(d.message || (d.status === "done" ? "Готово" : "Подписка не найдена"));
  await bootstrap();
});

$("withdrawBtn").addEventListener("click", async () => {
  const res = await fetch(`${API}/withdrawals`, { method: "POST", headers: hdr(), body: JSON.stringify({ amount: state.balance }) });
  const d = await res.json();
  toast(d.message || d.detail || "Запрос отправлен");
  await bootstrap();
});

$("inviteFromTasksBtn").addEventListener("click", () => setView("friends"));
$("copyRefBtn").addEventListener("click", async () => {
  await navigator.clipboard?.writeText($("refLinkText").textContent);
  toast("Ссылка скопирована");
});
$("shareRefBtn").addEventListener("click", () => {
  const url = `https://t.me/share/url?url=${encodeURIComponent($("refLinkText").textContent)}`;
  tg?.openTelegramLink ? tg.openTelegramLink(url) : window.open(url, "_blank");
});

document.querySelectorAll("#taskFilters .chip").forEach((c) => c.addEventListener("click", () => {
  document.querySelectorAll("#taskFilters .chip").forEach((x) => x.classList.remove("chip--active"));
  c.classList.add("chip--active");
  state.filter = c.dataset.filter;
  renderAll();
}));

document.querySelectorAll("#topPeriodFilters .chip").forEach((c) => c.addEventListener("click", () => {
  document.querySelectorAll("#topPeriodFilters .chip").forEach((x) => x.classList.remove("chip--active"));
  c.classList.add("chip--active");
  state.period = c.dataset.period;
  loadLeaderboard();
}));

document.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));

$("adminRefreshBtn").addEventListener("click", async () => {
  await bootstrap();
  await loadAdminStats();
  toast("Статистика обновлена");
});

$("adminFindBtn").addEventListener("click", async () => {
  const q = $("adminLookupInput").value.trim().replace(/^@/, "");
  if (!q) return;
  const res = await fetch(`${API}/admin/users/${encodeURIComponent(q)}`, { headers: hdr() });
  const d = await res.json();
  $("adminOutputBox").innerHTML = res.ok
    ? `<div class="info-box num-tabular">ID: ${d.user_id} · Баланс: ${d.balance} ★ · Выполнено: ${d.completed_count}</div>`
    : `<div class="empty-box">${d.detail || "Не найдено"}</div>`;
});

$("adminCompletionsBtn").addEventListener("click", async () => {
  const tid = Number($("adminTaskIdInput").value || 1);
  const res = await fetch(`${API}/admin/completions?task_id=${tid}`, { headers: hdr() });
  const d = await res.json();
  $("adminOutputBox").innerHTML = `<div class="info-box num-tabular">Задание #${tid}: выполнений ${d.count ?? 0}</div>`;
});

$("adminGrantBtn").addEventListener("click", async () => {
  const raw = $("adminGrantUserInput").value.trim().replace(/^@/, "");
  const targetId = raw ? Number(raw) : state.userId;
  const balance = Number($("adminGrantBalanceInput").value);
  if (Number.isNaN(targetId) || Number.isNaN(balance)) return toast("Проверьте поля");
  const res = await fetch(`${API}/admin/set-balance`, {
    method: "POST",
    headers: hdr(),
    body: JSON.stringify({ user_id: targetId, balance }),
  });
  const d = await res.json();
  toast(res.ok ? `Баланс #${targetId}: ${d.balance} ★` : (d.detail || "Ошибка"));
  await bootstrap();
  await loadAdminStats();
});

$("faqBtn").addEventListener("click", () => toast("Рефералка: 15% с дохода. Свой канал — 0 ★."));

bootstrap();
(function startSnow() {
  const canvas = document.getElementById("snowCanvas");
  if (!canvas || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  let w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const flakes = Array.from({ length: 42 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.2 + Math.random() * 2.4,
    v: 0.25 + Math.random() * 0.65,
    drift: (Math.random() - 0.5) * 0.35,
    a: 0.25 + Math.random() * 0.55,
  }));

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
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
      if (f.y > 1.03) { f.y = -0.03; f.x = Math.random(); }
      if (f.x > 1.03) f.x = -0.03;
      if (f.x < -0.03) f.x = 1.03;
      ctx.beginPath();
      ctx.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(224, 242, 254, ${f.a})`;
      ctx.fill();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
