const API_BASE = 'https://krono-stars-api.onrender.com';
const CHANNEL_USERNAME = 'krono_stars_channel';
const SUPPORT_USERNAME = 'Krono_Stars_support';
const CHANNEL_URL = `https://t.me/${CHANNEL_USERNAME}`;
const SUPPORT_URL = `https://t.me/${SUPPORT_USERNAME}`;
const CHANNEL_DISMISSED_KEY = 'krono_channel_dismissed_v1';
const ALLOWED_TIERS = [15, 25, 50, 100];
const ADMIN_USERNAME = 'tretyi23';

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(value ?? '');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = String(message ?? '');
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 2800);
}

window.addEventListener('error', (event) => {
  showToast(`JS: ${event.message || 'ошибка скрипта'}`);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason?.message || event.reason || 'ошибка запроса';
  showToast(`Promise: ${reason}`);
});

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#0B0F17');
    tg.setBackgroundColor?.('#0B0F17');
  } catch (_) {}
}

function normalizeUsername(value) {
  return String(value ?? '').trim().replace(/^@+/, '').toLowerCase();
}

const tgUser = tg?.initDataUnsafe?.user || null;
const tgUserId = tgUser?.id ? String(tgUser.id) : '';
const tgUsername = normalizeUsername(tgUser?.username);
const isTretyi23 = tgUsername === ADMIN_USERNAME;
const defaultRefLink = tgUserId
  ? `https://t.me/krono_stars_bot?start=ref_${encodeURIComponent(tgUserId)}`
  : 'https://t.me/krono_stars_bot';

const state = {
  tab: 'tasks',
  taskFilter: 'all',
  leaderPeriod: 'all',
  balance: 0,
  hold: 0,
  goal: 3000,
  strikes: 0,
  isAdmin: false,
  selectedTier: null,
  giftTiers: ALLOWED_TIERS,
  refLink: defaultRefLink,
  tasks: [],
  referrals: [],
  referralsCount: 0,
  withdrawals: [],
  adminWithdrawals: [],
  leaders: { all: [], week: [] },
};

function openUrl(url) {
  const target = url || CHANNEL_URL;
  if (tg && typeof tg.openTelegramLink === 'function' && /^https?:\/\/t\.me\//i.test(target)) {
    try {
      tg.openTelegramLink(target);
      return;
    } catch (_) {}
  }
  try {
    window.open(target, '_blank', 'noopener,noreferrer');
  } catch (_) {
    window.location.href = target;
  }
}

function openTelegramTarget(username, fallbackUrl) {
  const tgScheme = `tg://resolve?domain=${encodeURIComponent(username)}`;
  if (tg && typeof tg.openTelegramLink === 'function') {
    try {
      tg.openTelegramLink(fallbackUrl);
      return;
    } catch (_) {}
  }
  try {
    window.location.href = tgScheme;
    setTimeout(() => {
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    }, 350);
  } catch (_) {
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
  }
}

function openChannel() {
  openTelegramTarget(CHANNEL_USERNAME, CHANNEL_URL);
}

function openTaskChannel(taskId) {
  const task = state.tasks.find((t) => Number(t.id) === Number(taskId));
  openUrl(task?.url || CHANNEL_URL);
}

function openSupport() {
  openTelegramTarget(SUPPORT_USERNAME, SUPPORT_URL);
}

function dismissChannelBanner() {
  const card = document.getElementById('channel-promo-card');
  if (card) card.style.display = 'none';
  try {
    localStorage.setItem(CHANNEL_DISMISSED_KEY, '1');
  } catch (_) {}
}

function syncChannelBannerVisibility() {
  const card = document.getElementById('channel-promo-card');
  if (!card) return;
  try {
    if (localStorage.getItem(CHANNEL_DISMISSED_KEY) === '1') {
      card.style.display = 'none';
    }
  } catch (_) {}
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody?.detail || errBody?.message) detail = errBody.detail || errBody.message;
    } catch (_) {}
    throw new Error(detail);
  }
  return response.json();
}

function switchTab(tabName, btnEl) {
  state.tab = tabName;
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  document.getElementById(`tab-${tabName}`)?.classList.add('active');

  document.querySelectorAll('.nav-btn').forEach((el) => el.classList.remove('active'));
  if (btnEl) {
    btnEl.classList.add('active');
  } else {
    document.querySelector(`.nav-btn[onclick*="'${tabName}'"]`)?.classList.add('active');
  }

  if (tabName === 'leaders') loadLeaders(state.leaderPeriod);
  if (tabName === 'profile' && state.isAdmin && isTretyi23) loadAdminWithdrawals();
}

function setTaskFilter(filter, btnEl) {
  state.taskFilter = filter;
  document.querySelectorAll('#task-filters .filter-pill').forEach((el) => el.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderTasks();
}

function setLeaderPeriod(period, btnEl) {
  state.leaderPeriod = period;
  document.getElementById('tab-leaders')?.querySelectorAll('.filter-pill').forEach((el) => el.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  loadLeaders(period);
}

function statusLabel(status) {
  if (status === 'approved') return 'Одобрено';
  if (status === 'rejected') return 'Отклонено';
  return 'На проверке';
}

function renderWithdrawals() {
  const box = document.getElementById('withdrawals-list');
  if (!box) return;
  const rows = Array.isArray(state.withdrawals) ? state.withdrawals : [];
  if (!rows.length) {
    box.innerHTML = '<div class="card-subtle" style="text-align:center;color:var(--text-muted);">Заявок на вывод пока нет</div>';
    return;
  }
  box.innerHTML = rows
    .map(
      (w) => `
        <div class="card-subtle leader-row">
          <span>#${escapeHtml(w.id)} • <strong>${escapeHtml(w.amount)} ★</strong></span>
          <span>${escapeHtml(statusLabel(w.status))}</span>
        </div>
      `
    )
    .join('');
}

function renderAdminPanel() {
  const panel = document.getElementById('admin-panel');
  if (!panel) return;
  const allowed = Boolean(state.isAdmin) && isTretyi23;
  panel.style.display = allowed ? 'block' : 'none';
  if (!allowed) return;

  const list = document.getElementById('admin-withdrawals-list');
  if (!list) return;
  const pending = (state.adminWithdrawals || []).filter((w) => w.status === 'pending');
  if (!pending.length) {
    list.innerHTML = '<div class="card-subtle" style="color:var(--text-muted);font-size:12px;">Нет заявок на модерации</div>';
    return;
  }
  list.innerHTML = pending
    .map(
      (w) => `
        <div class="card-subtle" style="margin-top:8px;">
          <div style="font-size:13px;">#${escapeHtml(w.id)} • <strong>@${escapeHtml(w.username || w.user_id)}</strong> • <strong>${escapeHtml(w.amount)} ★</strong></div>
          <div class="actions-row" style="margin-top:8px;">
            <button class="btn btn-gold" type="button" onclick="decideWithdraw('${escapeHtml(w.id)}', 'approve')">Одобрить</button>
            <button class="btn btn-outline" type="button" onclick="decideWithdraw('${escapeHtml(w.id)}', 'reject')">Отклонить</button>
          </div>
        </div>
      `
    )
    .join('');
}

function renderReferrals() {
  const list = document.getElementById('ref-list');
  const rows = Array.isArray(state.referrals) ? state.referrals : [];
  setText('ref-count', state.referralsCount || rows.length || 0);
  setText('ref-count-label', `${state.referralsCount || rows.length || 0} друзей`);
  if (!list) return;
  if (!rows.length) {
    list.innerHTML = '<div class="card-subtle" style="text-align:center;color:var(--text-muted);">Приглашённых друзей пока нет</div>';
    return;
  }
  list.innerHTML = rows
    .map(
      (r) => `
        <div class="card-subtle leader-row">
          <span>@${escapeHtml(r.username || r.user_id || 'user')}</span>
          <span>${escapeHtml(r.bonus || 0)} ★</span>
        </div>
      `
    )
    .join('');
}

function renderBalanceAndProfile() {
  const balance = Number(state.balance || 0);
  const hold = Number(state.hold || 0);
  const total = balance + hold;
  const goal = Number(state.goal || 3000);
  const doneCount = state.tasks.filter((t) => t.status === 'done').length;

  setText('balance-val', balance);
  setText('hold-val', hold);
  setText('sheet-balance', `${balance} ★`);

  const name = tgUser?.first_name || tgUser?.username || 'User';
  setText('profile-name', name);
  setText('profile-initial', name.slice(0, 1).toUpperCase() || 'U');
  setText('profile-level', state.isAdmin && isTretyi23 ? '★ Администратор' : '★ Новичок');

  const pct = Math.min(100, Math.round((total / Math.max(1, goal)) * 100));
  setText('level-progress-text', `${total.toLocaleString('ru-RU')} / ${goal.toLocaleString('ru-RU')} ★`);
  const progressBar = document.getElementById('level-progress-bar');
  if (progressBar) progressBar.style.width = `${pct}%`;

  setText('profile-hold', `${hold} ★`);
  setText('profile-total', `${total} ★`);
  setText('profile-done', `${doneCount} заданий`);
  setText('profile-strikes', `${Number(state.strikes || 0)} / 3`);

  const refInput = document.getElementById('ref-link');
  if (refInput) refInput.value = state.refLink || defaultRefLink;

  renderReferrals();
  renderWithdrawals();
  renderAdminPanel();
}

function renderTasks() {
  const list = document.getElementById('tasks-list');
  const counter = document.getElementById('tasks-counter');
  if (!list) return;

  const filtered = state.tasks.filter((t) => state.taskFilter === 'all' || t.status === state.taskFilter);
  if (counter) counter.textContent = `${filtered.length} доступно`;

  if (!filtered.length) {
    list.innerHTML = '<div class="card-subtle" style="text-align:center;color:var(--text-muted);">В этом фильтре пока нет заданий</div>';
    return;
  }

  list.innerHTML = filtered
    .map((t) => {
      const rewardValue = Number(t.reward || 0);
      const rewardBadge = rewardValue > 0
        ? `<div class="reward-badge">+${escapeHtml(rewardValue)} ★</div>`
        : '<div class="reward-badge">Без награды</div>';
      const actionLabel = t.status === 'done' ? 'Открыто' : rewardValue > 0 ? 'Проверить' : 'Открыть канал';
      return `
        <div class="card task-card">
          <div class="task-top">
            <div class="task-icon">${escapeHtml(t.icon || '★')}</div>
            <div style="flex:1;min-width:0;">
              <div class="task-title">${escapeHtml(t.title)}</div>
              <div class="task-meta">${escapeHtml(t.meta || '')} • ${escapeHtml(t.time || '')}</div>
            </div>
            ${rewardBadge}
          </div>
          <div class="actions-row" style="margin-top:10px;">
            <button class="btn btn-outline" type="button" onclick="openTaskChannel(${Number(t.id)})">Канал</button>
            <button class="btn btn-gold" type="button" onclick="checkTask(${Number(t.id)})">${actionLabel}</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderLeaders() {
  const podium = document.getElementById('podium-box');
  const list = document.getElementById('leaders-list');
  if (!list) return;

  const rows = Array.isArray(state.leaders[state.leaderPeriod]) ? state.leaders[state.leaderPeriod] : [];
  if (podium) {
    if (rows.length >= 3) {
      podium.style.display = '';
      podium.innerHTML = rows.slice(0, 3).map((r) => `
        <div class="card-subtle podium-item">
          <div class="podium-rank">#${escapeHtml(r.rank)}</div>
          <div class="podium-name">${escapeHtml(r.name)}</div>
          <div class="podium-stars">${escapeHtml(r.stars)} ★</div>
        </div>
      `).join('');
    } else {
      podium.style.display = 'none';
      podium.innerHTML = '';
    }
  }

  if (!rows.length) {
    const emptyText = state.leaderPeriod === 'week' ? 'За неделю пока никто не набрал звёзд' : 'Рейтинг пока пуст';
    list.innerHTML = `<div class="card-subtle" style="text-align:center;color:var(--text-muted);">${escapeHtml(emptyText)}</div>`;
    return;
  }

  list.innerHTML = rows.map((r) => `
    <div class="card-subtle leader-row">
      <span>#${escapeHtml(r.rank)} <strong>${escapeHtml(r.name)}</strong></span>
      <span>${escapeHtml(r.stars)} ★</span>
    </div>
  `).join('');
}

async function checkTask(taskId) {
  const task = state.tasks.find((t) => Number(t.id) === Number(taskId));
  if (task?.url) openUrl(task.url);
  try {
    const data = await apiRequest('/tasks/check', {
      method: 'POST',
      body: JSON.stringify({ task_id: Number(taskId), init_data: tg?.initData || '', user_id: tgUserId || null }),
    });
    if (task) {
      task.status = data.status || task.status;
      task.progress = data.progress ?? task.progress;
      task.time = data.time || task.time;
    }
    if (typeof data.balance === 'number') state.balance = data.balance;
    if (typeof data.hold === 'number') state.hold = data.hold;
    renderTasks();
    renderBalanceAndProfile();
    showToast(data.message || 'Статус обновлён');
  } catch (err) {
    showToast(`Ошибка проверки: ${err.message}`);
  }
}

function getWithdrawTierButtons() {
  return document.querySelectorAll('#withdraw-tiers button[data-tier]');
}

function syncWithdrawTierSelection() {
  const selected = Number(state.selectedTier || 0);
  getWithdrawTierButtons().forEach((btn) => {
    const isSelected = Number(btn.dataset.tier) === selected;
    btn.classList.toggle('selected', isSelected);
    btn.style.background = '';
    btn.style.color = '';
    btn.style.fontWeight = '';
  });
}

function selectWithdrawTier(tier) {
  const value = Number(tier);
  if (!ALLOWED_TIERS.includes(value)) return;
  state.selectedTier = value;
  syncWithdrawTierSelection();
}

function wireWithdrawTierButtons() {
  getWithdrawTierButtons().forEach((btn) => {
    if (btn.dataset.wired === '1') return;
    btn.dataset.wired = '1';
    let lastFire = 0;
    btn.addEventListener('click', (event) => {
      const now = Date.now();
      if (now - lastFire < 150) return;
      lastFire = now;
      event.preventDefault();
      event.stopPropagation();
      selectWithdrawTier(btn.dataset.tier);
    });
  });
}

function openWithdrawSheet() {
  wireWithdrawTierButtons();
  state.selectedTier = null;
  syncWithdrawTierSelection();
  setText('sheet-balance', `${state.balance} ★`);
  document.getElementById('withdraw-backdrop')?.classList.add('open');
}

function closeWithdrawSheet(event) {
  if (event && event.target !== event.currentTarget) return;
  state.selectedTier = null;
  syncWithdrawTierSelection();
  document.getElementById('withdraw-backdrop')?.classList.remove('open');
}

async function submitWithdraw() {
  const amount = Number(state.selectedTier || 0);
  if (!ALLOWED_TIERS.includes(amount)) {
    showToast('Выбери пакет: 15, 25, 50 или 100 ★');
    return;
  }
  if (Number(state.balance || 0) < amount) {
    showToast(`Недостаточно звёзд для вывода ${amount} ★`);
    return;
  }
  try {
    const data = await apiRequest('/withdraw', {
      method: 'POST',
      body: JSON.stringify({
        amount,
        idempotency_key: `${tgUserId || 'anon'}-${amount}-${Date.now()}`,
        init_data: tg?.initData || '',
        user_id: tgUserId || null,
        username: tgUsername || null,
      }),
    });
    state.balance = Number(data.balance ?? state.balance);
    state.hold = Number(data.hold ?? state.hold);
    if (data.request) state.withdrawals = [data.request, ...(state.withdrawals || [])];
    renderBalanceAndProfile();
    closeWithdrawSheet();
    showToast(data.message || 'Заявка отправлена на проверку админу');
    if (state.isAdmin && isTretyi23) loadAdminWithdrawals();
  } catch (err) {
    showToast(`Ошибка вывода: ${err.message}`);
  }
}

async function adminSetBalance() {
  if (!state.isAdmin || !isTretyi23) return;
  const targetUser = (document.getElementById('admin-target-user')?.value || tgUserId || '').trim();
  const balance = Number(document.getElementById('admin-balance-value')?.value);
  if (!targetUser || !Number.isFinite(balance) || balance < 0) {
    showToast('Укажи ID/username и баланс ≥ 0');
    return;
  }
  try {
    const data = await apiRequest('/admin/set-balance', {
      method: 'POST',
      body: JSON.stringify({ target: targetUser, balance: Math.floor(balance), init_data: tg?.initData || '' }),
    });
    if (String(data.user_id) === String(tgUserId) || normalizeUsername(targetUser) === tgUsername) {
      state.balance = Number(data.balance ?? balance);
    }
    renderBalanceAndProfile();
    showToast(data.message || `Баланс обновлён: ${balance} ★`);
  } catch (err) {
    showToast(`Ошибка админ-баланса: ${err.message}`);
  }
}

async function loadAdminWithdrawals() {
  if (!state.isAdmin || !isTretyi23) return;
  try {
    const params = new URLSearchParams();
    if (tg?.initData) params.set('init_data', tg.initData);
    const data = await apiRequest(`/admin/withdrawals?${params.toString()}`);
    state.adminWithdrawals = Array.isArray(data.items) ? data.items : [];
    renderAdminPanel();
  } catch (_) {
    state.isAdmin = false;
    renderAdminPanel();
  }
}

async function decideWithdraw(requestId, action) {
  if (!state.isAdmin || !isTretyi23) return;
  try {
    const data = await apiRequest(`/admin/withdrawals/${encodeURIComponent(requestId)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ action, init_data: tg?.initData || '' }),
    });
    showToast(data.message || (action === 'approve' ? 'Заявка одобрена' : 'Заявка отклонена'));
    await Promise.all([loadAdminWithdrawals(), bootstrapApp()]);
  } catch (err) {
    showToast(`Ошибка модерации: ${err.message}`);
  }
}

document.addEventListener('click', (event) => {
  const backdrop = document.getElementById('withdraw-backdrop');
  if (backdrop && backdrop.classList.contains('open') && event.target === backdrop) {
    closeWithdrawSheet(event);
  }
});

function fallbackCopyText(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
  document.body.removeChild(area);
  return ok;
}

function copyReferralLink() {
  const text = state.refLink || defaultRefLink;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => showToast('Ссылка скопирована'),
      () => showToast(fallbackCopyText(text) ? 'Ссылка скопирована' : 'Не удалось скопировать')
    );
    return;
  }
  showToast(fallbackCopyText(text) ? 'Ссылка скопирована' : 'Не удалось скопировать');
}

function shareReferralLink() {
  const link = state.refLink || defaultRefLink;
  const text = `Залетай в Krono Stars:\n${link}`;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Залетай в Krono Stars')}`);
    return;
  }
  if (navigator.share) {
    navigator.share({ title: 'Krono Stars', text, url: link }).catch(() => {});
    return;
  }
  copyReferralLink();
}

async function loadLeaders(period = 'all') {
  try {
    const data = await apiRequest(`/leaders?period=${encodeURIComponent(period)}`);
    state.leaders[period] = Array.isArray(data.rows) ? data.rows : [];
  } catch (_) {
    state.leaders[period] = [];
  }
  renderLeaders();
}

async function bootstrapApp() {
  syncChannelBannerVisibility();
  wireWithdrawT
