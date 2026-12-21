const API_BASE = 'https://krono-stars-api.onrender.com';
const CHANNEL_USERNAME = 'krono_stars_channel';
const SUPPORT_USERNAME = 'Krono_Stars_support';
const CHANNEL_URL = `https://t.me/${CHANNEL_USERNAME}`;
const SUPPORT_URL = `https://t.me/${SUPPORT_USERNAME}`;
const CHANNEL_DISMISSED_KEY = 'krono_channel_dismissed_v1';
const ALLOWED_TIERS = [15, 25, 50, 100];

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#0B0F17');
    tg.setBackgroundColor?.('#0B0F17');
  } catch (_) {}
}

const tgUserId = tg?.initDataUnsafe?.user?.id ? String(tg.initDataUnsafe.user.id) : '';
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
  selectedTier: null,
  giftTiers: ALLOWED_TIERS,
  refLink: defaultRefLink,
  tasks: [],
  referrals: [],
  referralsCount: 0,
  leaders: { all: [], week: [] },
};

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
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('show'), 2400);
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
  const url = `${API_BASE}${path}`;
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

function switchTab(tabName, btnEl) {
  state.tab = tabName;
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  const target = document.getElementById(`tab-${tabName}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-btn').forEach((el) => el.classList.remove('active'));
  if (btnEl) {
    btnEl.classList.add('active');
  } else {
    const fallbackBtn = document.querySelector(`.nav-btn[onclick*="'${tabName}'"]`);
    if (fallbackBtn) fallbackBtn.classList.add('active');
  }

  if (tabName === 'leaders') {
    loadLeaders(state.leaderPeriod);
  }
}

function setTaskFilter(filter, btnEl) {
  state.taskFilter = filter;
  document.querySelectorAll('#task-filters .filter-pill').forEach((el) => el.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderTasks();
}

function setLeaderPeriod(period, btnEl) {
  state.leaderPeriod = period;
  const container = document.getElementById('tab-leaders');
  container?.querySelectorAll('.filter-pill').forEach((el) => el.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  loadLeaders(period);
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

  const user = tg?.initDataUnsafe?.user;
  const name = user?.first_name || user?.username || 'User';
  setText('profile-name', name);
  setText('profile-initial', name.slice(0, 1).toUpperCase() || 'U');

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
  setText('ref-count', state.referralsCount || 0);
  setText('ref-count-label', `${state.referralsCount || 0} друзей`);
}

function renderTasks() {
  const list = document.getElementById('tasks-list');
  const counter = document.getElementById('tasks-counter');
  if (!list) return;

  const filtered = state.tasks.filter((t) => {
    if (state.taskFilter === 'all') return true;
    return t.status === state.taskFilter;
  });

  if (counter) counter.textContent = `${filtered.length} доступно`;

  if (!filtered.length) {
    list.innerHTML = '<div class="card-subtle" style="text-align:center;color:var(--text-muted);">В этом фильтре пока нет заданий</div>';
    return;
  }

  list.innerHTML = filtered
    .map((t) => {
      const rewardValue = Number(t.reward || 0);
      const rewardBadge =
        rewardValue > 0
          ? `<div class="reward-badge">+${escapeHtml(rewardValue)} ★</div>`
          : '<div class="reward-badge">Без награды</div>';
      const actionLabel =
        t.status === 'done'
          ? 'Открыто'
          : rewardValue > 0
            ? 'Проверить'
            : 'Открыть канал';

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
            <button class="btn btn-outline" type="button" onclick="openChannel()">Канал</button>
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
      podium.innerHTML = rows
        .slice(0, 3)
        .map(
          (r) => `
            <div class="card-subtle podium-item">
              <div class="podium-rank">#${escapeHtml(r.rank)}</div>
              <div class="podium-name">${escapeHtml(r.name)}</div>
              <div class="podium-stars">${escapeHtml(r.stars)} ★</div>
            </div>
          `
        )
        .join('');
    } else {
      podium.style.display = 'none';
      podium.innerHTML = '';
    }
  }

  if (!rows.length) {
    const emptyText =
      state.leaderPeriod === 'week'
        ? 'За неделю пока никто не набрал звёзд'
        : 'Рейтинг пока пуст';
    list.innerHTML = `<div class="card-subtle" style="text-align:center;color:var(--text-muted);">${escapeHtml(emptyText)}</div>`;
    return;
  }

  list.innerHTML = rows
    .map(
      (r) => `
        <div class="card-subtle leader-row">
          <span>#${escapeHtml(r.rank)} <strong>${escapeHtml(r.name)}</strong></span>
          <span>${escapeHtml(r.stars)} ★</span>
        </div>
      `
    )
    .join('');
}

async function checkTask(taskId) {
  const task = state.tasks.find((t) => Number(t.id) === Number(taskId));
  if (task?.url) {
    openChannel();
  }
  try {
    const data = await apiRequest('/tasks/check', {
      method: 'POST',
      body: JSON.stringify({
        task_id: Number(taskId),
        init_data: tg?.initData || '',
        user_id: tgUserId || null,
      }),
    });
    if (task) {
      task.status = data.status || task.status;
      task.progress = data.progress ?? task.progress;
      task.time = data.time || task.time;
    }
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
  const validTiers = Array.isArray(state.giftTiers) && state.giftTiers.length
    ? state.giftTiers
    : ALLOWED_TIERS;
  if (!validTiers.includes(value) && !ALLOWED_TIERS.includes(value)) return;
  state.selectedTier = value;
  syncWithdrawTierSelection();
}

function wireWithdrawTierButtons() {
  getWithdrawTierButtons().forEach((btn) => {
    if (btn.dataset.wired === '1') return;
    btn.dataset.wired = '1';

    let lastFire = 0;
    const handleSelect = (event) => {
      const now = Date.now();
      if (now - lastFire < 150) return;
      lastFire = now;
      event.preventDefault();
      event.stopPropagation();
      selectWithdrawTier(btn.dataset.tier);
    };

    btn.addEventListener('click', handleSelect);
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
        init_data: tg?.initData || '',
        user_id: tgUserId || null,
      }),
    });
    state.balance = Number(data.balance ?? state.balance);
    state.hold = Number(data.hold ?? state.hold);
    renderBalanceAndProfile();
    if (data.ok !== false) {
      closeWithdrawSheet();
    }
    showToast(data.message || 'Заявка отправлена');
  } catch (err) {
    showToast(`Ошибка вывода: ${err.message}`);
  }
}

document.addEventListener('click', (event) => {
  const backdrop = document.getElementById('withdraw-backdrop');
  if (!backdrop || !backdrop.classList.contains('open')) return;

  if (event.target === backdrop) {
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
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    ok = false;
  }
  document.body.removeChild(area);
  return ok;
}

function copyReferralLink() {
  const text = state.refLink || defaultRefLink;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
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
  if (tg && typeof tg.openTelegramLink === 'function') {
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Залетай в Krono Stars')}`;
    tg.openTelegramLink(shareUrl);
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
  wireWithdrawTierButtons();
  syncWithdrawTierSelection();
  renderTasks();
  renderLeaders();
  renderBalanceAndProfile();

  try {
    const params = new URLSearchParams();
    if (tgUserId) params.set('user_id', tgUserId);
    if (tg?.initData) params.set('init_data', tg.initData);
    const query = params.toString() ? `?${params.toString()}` : '';

    const data = await apiRequest(`/bootstrap${query}`);
    state.balance = Number(data.balance || 0);
    state.hold = Number(data.hold || 0);
    state.goal = Number(data.goal || 3000);
    state.strikes = Number(data.user?.strikes || 0);
    if (Array.isArray(data.gift_tiers) && data.gift_tiers.length) {
      state.giftTiers = data.gift_tiers.map(Number).filter((n) => n > 0);
    }
    state.refLink = data.user?.ref_link || state.refLink;
    state.tasks = Array.isArray(data.tasks) ? data.tasks : [];
    state.referrals = Array.isArray(data.referrals) ? data.referrals : [];
    state.referralsCount = Number(data.referrals_count ?? state.referrals.length ?? 0);
    state.leaders = {
      all: Array.isArray(data.leaders?.all) ? data.leaders.all : [],
      week: Array.isArray(data.leaders?.week) ? data.leaders.week : [],
    };
  } catch (err) {
    showToast(`API не ответил: ${err.message}`);
  }

  renderBalanceAndProfile();
  renderTasks();
  renderLeaders();
}

bootstrapApp();
