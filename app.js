const API_BASE = 'https://krono-stars-api.onrender.com';
const CHANNEL_URL = 'https://t.me/krono_stars_channel';
const SUPPORT_URL = 'https://t.me/Krono_Stars_support';
const CHANNEL_DISMISSED_KEY = 'krono_channel_dismissed_v1';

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
      const nameEl = document.getElementById('profile-name');
      const initialEl = document.getElementById('profile-initial');
      const refLinkEl = document.getElementById('ref-link');
      if (nameEl) nameEl.textContent = `${name} • ${handle}`;
      if (initialEl) initialEl.textContent = name.charAt(0).toUpperCase();
      if (refLinkEl) refLinkEl.value = `https://t.me/krono_stars_bot?start=ref_${user.id}`;
    }
  } catch (_) {}
}

const state = {
  balance: 0,
  hold: 0,
  strikes: 0,
  goal: 3000,
  level: 'Новичок',
  filter: 'all',
  leaderPeriod: 'all',
  tasks: [],
  referrals: [],
  referralsCount: 0,
  leaders: {
    all: [],
    week: []
  }
};

const fmt = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/\u00A0/g, ',');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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

function openTelegramTarget(username, fallbackUrl) {
  const clean = String(username || '').replace(/^@/, '');
  const tgScheme = `tg://resolve?domain=${encodeURIComponent(clean)}`;

  if (tg && typeof tg.openTelegramLink === 'function' && fallbackUrl) {
    try {
      tg.openTelegramLink(fallbackUrl);
      return;
    } catch (_) {}
  }
  try {
    window.location.href = tgScheme;
    return;
  } catch (_) {}
  if (fallbackUrl) {
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
  }
}

function openTaskUrl(url) {
  if (!url) return;
  const match = url.match(/^https?:\/\/(?:t\.me|telegram\.me|telegram\.dog)\/([A-Za-z0-9_]+)/i);
  if (match) {
    openTelegramTarget(match[1], url);
    return;
  }
  if (tg && typeof tg.openLink === 'function') {
    tg.openLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function syncChannelBanner() {
  const card = document.getElementById('channel-promo-card');
  if (!card) return;
  let hidden = false;
  try {
    hidden = localStorage.getItem(CHANNEL_DISMISSED_KEY) === '1';
  } catch (_) {}
  card.style.display = hidden ? 'none' : 'flex';
}

function dismissChannelBanner() {
  try {
    localStorage.setItem(CHANNEL_DISMISSED_KEY, '1');
  } catch (_) {}
  syncChannelBanner();
  notify('Карточка канала скрыта');
}

function openChannel() {
  try {
    localStorage.setItem(CHANNEL_DISMISSED_KEY, '1');
  } catch (_) {}
  syncChannelBanner();
  openTelegramTarget('krono_stars_channel', CHANNEL_URL);
}

function openSupport() {
  openTelegramTarget('Krono_Stars_support', SUPPORT_URL);
}

function getLevelByBalance(balance) {
  const b = Number(balance || 0);
  if (b >= 10000) return 'Легенда';
  if (b >= 3000) return 'Ветеран';
  if (b >= 1000) return 'Участник';
  return 'Новичок';
}

function syncBalances() {
  const balanceEl = document.getElementById('balance-val');
  const holdEl = document.getElementById('hold-val');
  const profileHoldEl = document.getElementById('profile-hold');
  const profileTotalEl = document.getElementById('profile-total');
  const profileDoneEl = document.getElementById('profile-done');
  const profileStrikesEl = document.getElementById('profile-strikes');
  const sheetBalanceEl = document.getElementById('sheet-balance');
  const progressTextEl = document.getElementById('level-progress-text');
  const progressBarEl = document.getElementById('level-progress-bar');

  if (balanceEl) balanceEl.textContent = fmt(state.balance);
  if (holdEl) holdEl.textContent = fmt(state.hold);
  if (profileHoldEl) profileHoldEl.textContent = `${fmt(state.hold)} ★`;
  if (profileTotalEl) profileTotalEl.textContent = `${fmt(state.balance + state.hold)} ★`;
  if (profileDoneEl) profileDoneEl.textContent = `${state.tasks.filter((t) => t.status === 'done').length} заданий`;
  if (profileStrikesEl) profileStrikesEl.textContent = `${state.strikes || 0} / 3`;
  if (sheetBalanceEl) sheetBalanceEl.textContent = `${fmt(state.balance)} ★`;

  const goal = state.goal || 3000;
  const pct = Math.min(100, Math.round((state.balance / goal) * 100));
  if (progressTextEl) progressTextEl.textContent = `${fmt(state.balance)} / ${fmt(goal)} ★`;
  if (progressBarEl) progressBarEl.style.width = `${pct}%`;
}

function renderReferrals(referrals = [], count = null) {
  const countEl = document.getElementById('ref-count');
  const countLabelEl = document.getElementById('ref-count-label');
  const earnedEl = document.getElementById('ref-earned');
  const listEl = document.getElementById('ref-list');
  const total = typeof count === 'number' ? count : referrals.length;

  if (countEl) countEl.textContent = String(total);
  if (countLabelEl) countLabelEl.textContent = `${total} друзей`;
  if (earnedEl) {
    const sum = referrals.reduce((acc, r) => acc + Number(r.bonus || r.reward || 0), 0);
    earnedEl.textContent = `+${fmt(sum)} ★`;
  }
  if (!listEl) return;

  if (!referrals.length) {
    listEl.innerHTML = `<div class="card-subtle" style="text-align:center;color:var(--text-muted);">Пока нет приглашённых друзей</div>`;
    return;
  }

  listEl.innerHTML = referrals.map((r) => {
    const name = r.username ? `@${r.username}` : (r.name || `id:${r.id}`);
    const bonus = Number(r.bonus || r.reward || 0);
    const initial = escapeHtml(String(name).replace('@', '').charAt(0).toUpperCase());
    return `
      <div class="card-subtle row-item">
        <div class="row-left">
          <div class="avatar">${initial}</div>
          <div><div class="row-name">${escapeHtml(name)}</div><div class="row-sub">${escapeHtml(r.status || 'Активен')}</div></div>
        </div>
        <div class="row-stars">+${fmt(bonus)} ★</div>
      </div>`;
  }).join('');
}

function syncLevelAndReferrals(data = {}) {
  const levelText = data.level || data.rank || getLevelByBalance(state.balance);
  state.level = levelText;

  const levelEl = document.getElementById('level-name') || document.getElementById('profile-level');
  if (levelEl) levelEl.textContent = `★ ${levelText}`;

  const refs = Array.isArray(data.referrals) ? data.referrals : state.referrals;
  const refCount = typeof data.referrals_count === 'number'
    ? data.referrals_count
    : (typeof data.ref_count === 'number' ? data.ref_count : refs.length);

  state.referrals = refs;
  state.referralsCount = refCount;
  renderReferrals(refs, refCount);
}

function renderTasks() {
  const list = document.getElementById('tasks-list');
  if (!list) return;
  const items = state.filter === 'all' ? state.tasks : state.tasks.filter((t) => t.status === state.filter);
  const activeCount = state.tasks.filter((t) => t.status !== 'done').length;
  const counterEl = document.getElementById('tasks-counter');
  if (counterEl) counterEl.textContent = `${activeCount} доступно`;

  if (!items.length) {
    list.innerHTML = `<div class="card-subtle" style="text-align:center;color:var(--text-muted);">В этом фильтре пока нет заданий</div>`;
    return;
  }

  list.innerHTML = items.map((t) => {
    const id = Number(t.id);
    const actionBtn =
      t.status === 'check' ? `<button class="btn btn-green" onclick="onTaskAction(${id})">Проверить</button>` :
      t.status === 'todo' ? `<button class="btn btn-outline" onclick="onTaskAction(${id})">Выполнить</button>` :
      t.status === 'hold' ? `<button class="btn btn-outline" disabled>В холде</button>` :
      `<button class="btn btn-outline" disabled>Готово</button>`;

    return `
      <div class="card-subtle">
        <div class="task-top">
          <div class="task-left">
            <div class="task-icon">${escapeHtml(t.icon || '★')}</div>
            <div style="min-width:0;">
              <div class="task-title">${escapeHtml(t.title)}</div>
              <div class="task-meta">${escapeHtml(t.meta || '')}</div>
            </div>
          </div>
          <div class="reward-badge">+${Number(t.reward || 0)} ★</div>
        </div>
        <div class="task-bottom">
          <div class="progress-wrap">
            <div class="progress-meta"><span>${escapeHtml(t.time || '')}</span><span>${Number(t.progress || 0)}%</span></div>
            <div class="progress-track"><div class="progress-fill ${t.status === 'done' ? 'done' : ''}" style="width:${Number(t.progress || 0)}%;"></div></div>
          </div>
          ${actionBtn}
        </div>
      </div>`;
  }).join('');
}

async function onTaskAction(id) {
  const t = state.tasks.find((x) => x.id === id);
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
      syncLevelAndReferrals(res || {});
      renderTasks();
    } catch (err) {
      notify(`Ошибка проверки: ${err.message}`);
    }
  }
}

function setTaskFilter(filter, btn) {
  state.filter = filter;
  document.querySelectorAll('#task-filters .filter-pill').forEach((p) => p.classList.remove('active'));
  btn.classList.add('active');
  renderTasks();
}

function renderLeaders() {
  const rows = state.leaders[state.leaderPeriod] || [];
  const podium = document.getElementById('podium-box');
  const list = document.getElementById('leaders-list');
  if (!podium || !list) return;

  if (!rows.length) {
    podium.innerHTML = '';
    list.innerHTML = `<div class="card-subtle" style="text-align:center;color:var(--text-muted);">Рейтинг пока пуст</div>`;
    return;
  }

  const top3 = [rows[1], rows[0], rows[2]].filter(Boolean);
  podium.innerHTML = top3.map((u) => {
    const isFirst = u.rank === 1;
    const initial = escapeHtml(String(u.name || '?').replace('@', '').charAt(0).toUpperCase());
    return `
      <div class="podium-card ${isFirst ? 'first' : ''}">
        <div class="avatar">${initial}</div>
        <div class="row-name" style="font-size:12px;">${escapeHtml(u.name)}</div>
        <div class="row-stars" style="font-size:12px;">${fmt(u.stars)} ★</div>
        <div style="font-size:11px;color:${isFirst ? 'var(--gold)' : 'var(--text-muted)'};margin-top:3px;">${isFirst ? '👑 1 место' : `${Number(u.rank)} место`}</div>
      </div>`;
  }).join('');

  list.innerHTML = rows.slice(3).map((u) => {
    const initial = escapeHtml(String(u.name || '?').replace('@', '').charAt(0).toUpperCase());
    return `
      <div class="card-subtle row-item">
        <div class="row-left">
          <span style="width:18px;color:var(--text-muted);font-size:13px;">${Number(u.rank)}</span>
          <div class="avatar">${initial}</div>
          <div><div class="row-name">${escapeHtml(u.name)}</div><div class="row-sub">${escapeHtml(u.sub || '')}</div></div>
        </div>
        <div class="row-stars">${fmt(u.stars)} ★</div>
      </div>`;
  }).join('');
}

async function setLeaderPeriod(period, btn) {
  state.leaderPeriod = period;
  btn.parentElement.querySelectorAll('.filter-pill').forEach((p) => p.classList.remove('active'));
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
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
  const target = document.getElementById(`tab-${tab}`);
  if (target) target.classList.add('active');
  btn.classList.add('active');
  tg?.HapticFeedback?.selectionChanged?.();
}

function openWithdrawSheet() {
  document.getElementById('withdraw-backdrop')?.classList.add('open');
}

function closeWithdrawSheet(e) {
  if (!e || e.target.id === 'withdraw-backdrop') {
    document.getElementById('withdraw-backdrop')?.classList.remove('open');
  }
}

async function submitWithdraw() {
  const amount = Number(document.getElementById('withdraw-amount')?.value);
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
    syncLevelAndReferrals(res || {});
    document.getElementById('withdraw-backdrop')?.classList.remove('open');
    notify(res?.message || `Заявка на вывод ${fmt(amount)} ★ создана`);
  } catch (err) {
    notify(`Ошибка вывода: ${err.message}`);
  }
}

function shareReferralLink() {
  const input = document.getElementById('ref-link');
  const rawUrl = (input && input.value ? input.value : 'https://t.me/krono_stars_bot').trim();
  const text = [
    'Зарабатывай звёзды, выполняя задания в Krono Stars:',
    rawUrl,
    'Канал: @krono_stars_channel',
    'Поддержка: @Krono_Stars_support'
  ].join('\n');

  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent('')}&text=${encodeURIComponent(text)}`;

  if (tg && typeof tg.openTelegramLink === 'function') {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
  }
}

function copyReferralLink() {
  const input = document.getElementById('ref-link');
  if (!input) return;
  navigator.clipboard?.writeText?.(input.value).catch(() => {});
  notify('Реферальная ссылка скопирована');
}

let toastTimer;
function notify(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

let isBootstrapLoading = false;
async function loadBootstrap() {
  if (isBootstrapLoading) return;
  isBootstrapLoading = true;

  try {
    const data = await apiRequest('/bootstrap');
    if (typeof data?.balance === 'number') state.balance = data.balance;
    if (typeof data?.hold === 'number') state.hold = data.hold;
    if (typeof data?.user?.strikes === 'number') state.strikes = data.user.strikes;
    if (typeof data?.goal === 'number' && data.goal > 0) state.goal = data.goal;
    if (Array.isArray(data?.tasks)) state.tasks = data.tasks;
    if (data?.leaders) {
      if (Array.isArray(data.leaders.all)) state.leaders.all = data.leaders.all;
      if (Array.isArray(data.leaders.week)) state.leaders.week = data.leaders.week;
    }
    const refLinkEl = document.getElementById('ref-link');
    if (data?.user?.ref_link && refLinkEl) {
      refLinkEl.value = data.user.ref_link;
    }
    syncBalances();
    syncLevelAndReferrals(data || {});
    renderTasks();
    renderLeaders();
  } catch (err) {
    syncBalances();
    syncLevelAndReferrals({});
    renderTasks();
    renderLeaders();
    notify(getInitData() ? `API не ответил: ${err.message}` : 'Открой мини-приложение в Telegram');
  } finally {
    isBootstrapLoading = false;
  }
}

syncChannelBanner();
loadBootstrap();

setInterval(() => {
  if (document.visibilityState === 'visible') {
    loadBootstrap();
  }
}, 15000);
