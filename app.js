const API_BASE = 'https://krono-stars-api.onrender.com';

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#0B0F17');
    tg.setBackgroundColor?.('#0B0F17');
    const user = tg.initDataUnsafe?.user;
    if (user) {
      const name = user.first_name || 'User';
      const handle = user.username ? `@${user.username}` : `id:${user.id}`;
      document.getElementById('profile-name').textContent = `${name} • ${handle}`;
      document.getElementById('profile-initial').textContent = name.charAt(0).toUpperCase();
      document.getElementById('ref-link').value = `https://t.me/krono_stars_bot?start=ref_${user.id}`;
    }
  } catch (_) {}
}

const state = {
  balance: 0,
  hold: 0,
  goal: 3000,
  filter: 'all',
  leaderPeriod: 'all',
  tasks: [],
  leaders: {
    all: [],
    week: []
  }
};

const fmt = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/\u00A0/g, ',');

function getInitData() {
  return tg && typeof tg.initData === 'string' ? tg.initData : '';
}

async function apiRequest(path, options = {}) {
  const initData = getInitData();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (initData) {
    headers['X-Telegram-Init-Data'] = initData;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }

  if (!response.ok) {
    const detail = data && (data.detail || data.message || data.error);
    throw new Error(detail || `HTTP ${response.status}`);
  }
  return data;
}

function openTaskUrl(url) {
  if (!url) return;
  const isTg = /^https?:\/\/(t\.me|telegram\.me|telegram\.dog)\//i.test(url);
  if (tg && isTg && typeof tg.openTelegramLink === 'function') {
    tg.openTelegramLink(url);
  } else if (tg && typeof tg.openLink === 'function') {
    tg.openLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function syncBalances() {
  document.getElementById('balance-val').textContent = fmt(state.balance);
  document.getElementById('hold-val').textContent = fmt(state.hold);
  document.getElementById('profile-hold').textContent = `${fmt(state.hold)} ★`;
  document.getElementById('sheet-balance').textContent = `${fmt(state.balance)} ★`;
  const goal = state.goal || 3000;
  const pct = Math.min(100, Math.round((state.balance / goal) * 100));
  document.getElementById('level-progress-text').textContent = `${fmt(state.balance)} / ${fmt(goal)} ★`;
  document.getElementById('level-progress-bar').style.width = `${pct}%`;
}

function renderTasks() {
  const list = document.getElementById('tasks-list');
  const items = state.filter === 'all' ? state.tasks : state.tasks.filter(t => t.status === state.filter);
  const activeCount = state.tasks.filter(t => t.status !== 'done').length;
  document.getElementById('tasks-counter').textContent = `${activeCount} доступно`;

  if (!items.length) {
    list.innerHTML = `<div class="card-subtle" style="text-align:center;color:var(--text-muted);">В этом фильтре пока нет заданий</div>`;
    return;
  }

  list.innerHTML = items.map(t => {
    const actionBtn =
      t.status === 'check' ? `<button class="btn btn-green" onclick="onTaskAction(${t.id})">Проверить</button>` :
      t.status === 'todo' ? `<button class="btn btn-outline" onclick="onTaskAction(${t.id})">Выполнить</button>` :
      t.status === 'hold' ? `<button class="btn btn-outline" disabled>В холде</button>` :
      `<button class="btn btn-outline" disabled>Готово</button>`;

    return `
      <div class="card-subtle">
        <div class="task-top">
          <div class="task-left">
            <div class="task-icon">${t.icon || '★'}</div>
            <div style="min-width:0;">
              <div class="task-title">${t.title}</div>
              <div class="task-meta">${t.meta || ''}</div>
            </div>
          </div>
          <div class="reward-badge">+${t.reward} ★</div>
        </div>
        <div class="task-bottom">
          <div class="progress-wrap">
            <div class="progress-meta"><span>${t.time || ''}</span><span>${t.progress || 0}%</span></div>
            <div class="progress-track"><div class="progress-fill ${t.status === 'done' ? 'done' : ''}" style="width:${t.progress || 0}%;"></div></div>
          </div>
          ${actionBtn}
        </div>
      </div>`;
  }).join('');
}

async function onTaskAction(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;

  if (t.status === 'todo') {
    openTaskUrl(t.url);
    t.status = 'check';
    t.progress = 100;
    t.time = 'Готово к проверке';
    notify(`Открыто «${t.title}»`);
    tg?.HapticFeedback?.impactOccurred?.('light');
    renderTasks();
    return;
  }

  if (t.status === 'check') {
    try {
      const res = await apiRequest('/tasks/check', {
        method: 'POST',
        body: JSON.stringify({ task_id: id, init_data: getInitData() })
      });
      if (typeof res?.balance === 'number') state.balance = res.balance;
      if (typeof res?.hold === 'number') state.hold = res.hold;
      if (Array.isArray(res?.tasks)) state.tasks = res.tasks;
      else {
        t.status = res?.status || 'hold';
        t.progress = res?.progress ?? 50;
        t.time = res?.time || 'Холд 48ч • Антифрод';
      }
      notify(res?.message || `+${t.reward} ★ отправлено в холд`);
      tg?.HapticFeedback?.impactOccurred?.('light');
      syncBalances();
      renderTasks();
    } catch (err) {
      notify(`Ошибка проверки: ${err.message}`);
    }
  }
}

function setTaskFilter(filter, btn) {
  state.filter = filter;
  document.querySelectorAll('#task-filters .filter-pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  renderTasks();
}

function renderLeaders() {
  const rows = state.leaders[state.leaderPeriod] || [];
  const podium = document.getElementById('podium-box');
  const list = document.getElementById('leaders-list');

  if (!rows.length) {
    podium.innerHTML = '';
    list.innerHTML = `<div class="card-subtle" style="text-align:center;color:var(--text-muted);">Рейтинг пока пуст</div>`;
    return;
  }

  const top3 = [rows[1], rows[0], rows[2]].filter(Boolean);
  podium.innerHTML = top3.map(u => {
    const isFirst = u.rank === 1;
    const initial = String(u.name || '?').replace('@', '').charAt(0).toUpperCase();
    return `
      <div class="podium-card ${isFirst ? 'first' : ''}">
        <div class="avatar">${initial}</div>
        <div class="row-name" style="font-size:12px;">${u.name}</div>
        <div class="row-stars" style="font-size:12px;">${fmt(u.stars)} ★</div>
        <div style="font-size:11px;color:${isFirst ? 'var(--gold)' : 'var(--text-muted)'};margin-top:3px;">${isFirst ? '👑 1 место' : `${u.rank} место`}</div>
      </div>`;
  }).join('');

  list.innerHTML = rows.slice(3).map(u => {
    const initial = String(u.name || '?').replace('@', '').charAt(0).toUpperCase();
    return `
      <div class="card-subtle row-item">
        <div class="row-left">
          <span style="width:18px;color:var(--text-muted);font-size:13px;">${u.rank}</span>
          <div class="avatar">${initial}</div>
          <div><div class="row-name">${u.name}</div><div class="row-sub">${u.sub || ''}</div></div>
        </div>
        <div class="row-stars">${fmt(u.stars)} ★</div>
      </div>`;
  }).join('');
}

async function setLeaderPeriod(period, btn) {
  state.leaderPeriod = period;
  btn.parentElement.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  renderLeaders();
  try {
    const data = await apiRequest(`/leaders?period=${encodeURIComponent(period)}`);
    if (Array.isArray(data?.rows)) {
      state.leaders[period] = data.rows;
      renderLeaders();
    }
  } catch (_) {}
}

function switchTab(tab, btn) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`tab-${tab}`).classList.add('active');
  btn.classList.add('active');
  tg?.HapticFeedback?.selectionChanged?.();
}

function openWithdrawSheet() { document.getElementById('withdraw-backdrop').classList.add('open'); }
function closeWithdrawSheet(e) {
  if (!e || e.target.id === 'withdraw-backdrop') document.getElementById('withdraw-backdrop').classList.remove('open');
}

async function submitWithdraw() {
  const amount = Number(document.getElementById('withdraw-amount').value);
  if (!amount || amount < 100) return notify('Минимальная сумма вывода — 100 ★');
  if (amount > state.balance) return notify('Недостаточно доступных звёзд');

  try {
    const res = await apiRequest('/withdraw', {
      method: 'POST',
      body: JSON.stringify({ amount, init_data: getInitData() })
    });
    if (typeof res?.balance === 'number') state.balance = res.balance;
    else state.balance -= amount;
    if (typeof res?.hold === 'number') state.hold = res.hold;
    syncBalances();
    document.getElementById('withdraw-backdrop').classList.remove('open');
    notify(res?.message || `Заявка на вывод ${fmt(amount)} ★ создана`);
  } catch (err) {
    notify(`Ошибка вывода: ${err.message}`);
  }
}

function copyReferralLink() {
  const input = document.getElementById('ref-link');
  navigator.clipboard?.writeText?.(input.value).catch(() => {});
  notify('Реферальная ссылка скопирована');
}

let toastTimer;
function notify(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

async function loadBootstrap() {
  syncBalances();
  renderTasks();
  renderLeaders();

  try {
    const data = await apiRequest('/bootstrap');
    if (typeof data?.balance === 'number') state.balance = data.balance;
    if (typeof data?.hold === 'number') state.hold = data.hold;
    if (typeof data?.goal === 'number' && data.goal > 0) state.goal = data.goal;
    if (Array.isArray(data?.tasks)) state.tasks = data.tasks;
    if (data?.leaders) {
      if (Array.isArray(data.leaders.all)) state.leaders.all = data.leaders.all;
      if (Array.isArray(data.leaders.week)) state.leaders.week = data.leaders.week;
    }
    if (data?.user?.ref_link) {
      document.getElementById('ref-link').value = data.user.ref_link;
    }
    syncBalances();
    renderTasks();
    renderLeaders();
  } catch (err) {
    notify(getInitData() ? `API не ответил: ${err.message}` : 'Открой мини-приложение в Telegram');
  }
}

loadBootstrap();
