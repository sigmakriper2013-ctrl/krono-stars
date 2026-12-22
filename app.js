const API_BASE = 'https://krono-stars-api.onrender.com';
const BOT_USERNAME = 'KronoStarsBot';
const CHANNEL_USERNAME = 'krono_stars_channel';
const SUPPORT_USERNAME = 'Krono_Stars_support';
const CHANNEL_URL = `https://t.me/${CHANNEL_USERNAME}`;
const SUPPORT_URL = `https://t.me/${SUPPORT_USERNAME}`;
const CHANNEL_DISMISSED_KEY = 'krono_channel_dismissed_v1';
const ALLOWED_TIERS = [15, 25, 50, 100];
const NFT_MIN_TIER = 500;
const ADMIN_USERNAME = 'tretyi23';

function setText(id, value) { const el = document.getElementById(id); if (el) el.textContent = String(value ?? ''); }
function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = String(message ?? ''); el.classList.add('show');
  clearTimeout(showToast._timer); showToast._timer = setTimeout(() => el.classList.remove('show'), 2800);
}
window.addEventListener('error', (e) => showToast(`JS: ${e.message || 'ошибка скрипта'}`));
window.addEventListener('unhandledrejection', (e) => showToast(`Promise: ${e.reason?.message || e.reason || 'ошибка запроса'}`));

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) { try { tg.ready(); tg.expand(); tg.setHeaderColor?.('#0B0F17'); tg.setBackgroundColor?.('#0B0F17'); } catch (_) {} }
function normalizeUsername(v) { return String(v ?? '').trim().replace(/^@+/, '').toLowerCase(); }
function formatLeaderName(rawName) {
  const val = String(rawName ?? '').trim();
  if (!val) return 'Игрок';
  const stripped = val.replace(/^@+/, '');
  if (/^\d+$/.test(stripped)) return `Игрок #${stripped.slice(-4)}`;
  return `@${stripped}`;
}
const tgUser = tg?.initDataUnsafe?.user || null;
const tgUserId = tgUser?.id ? String(tgUser.id) : '';
const tgUsername = normalizeUsername(tgUser?.username);
const isTretyi23 = tgUsername === ADMIN_USERNAME;
const defaultRefLink = tgUserId ? `https://t.me/${BOT_USERNAME}?start=ref_${encodeURIComponent(tgUserId)}` : `https://t.me/${BOT_USERNAME}`;

function setWinterTheme(enabled) {
  const root = document.documentElement;
  const existing = document.getElementById('winter-snow');
  if (!enabled) {
    delete root.dataset.theme;
    existing?.remove();
    if (tg) { try { tg.setHeaderColor?.('#0B0F17'); tg.setBackgroundColor?.('#0B0F17'); } catch (_) {} }
    return;
  }
  root.dataset.theme = 'winter';
  if (tg) { try { tg.setHeaderColor?.('#09111E'); tg.setBackgroundColor?.('#09111E'); } catch (_) {} }
  if (existing) return;
  const layer = document.createElement('div');
  layer.id = 'winter-snow'; layer.className = 'snow-layer';
  const count = 18;
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('span');
    dot.className = 'snowflake';
    const size = 2 + (i % 3);
    dot.style.width = `${size}px`; dot.style.height = `${size}px`;
    dot.style.left = `${(i * 100) / count}%`;
    dot.style.opacity = String(0.35 + (i % 4) * 0.15);
    dot.style.animationDuration = `${11 + (i % 6) * 2.5}s`;
    dot.style.animationDelay = `-${(i % 7) * 1.8}s`;
    layer.appendChild(dot);
  }
  document.body.appendChild(layer);
}

const state = {
  tab: 'tasks', taskFilter: 'all', leaderPeriod: 'all', balance: 0, hold: 0, holdReleaseAt: null, goal: 3000, strikes: 0,
  isAdmin: false, selectedTier: null, giftTiers: ALLOWED_TIERS, refLink: defaultRefLink,
  tasks: [], referrals: [], referralsCount: 0, referralsBonus: 0, withdrawals: [], adminWithdrawals: [], leaders: { all: [], week: [] },
};
let _withdrawInFlight = false, _decideInFlight = false;

function formatHoldRemaining(releaseAt) {
  if (!releaseAt) return '';
  const diffSec = Math.max(0, Math.floor(Number(releaseAt) - Date.now() / 1000));
  if (diffSec <= 0) return 'скоро разблокируется';
  const hours = Math.floor(diffSec / 3600), mins = Math.floor((diffSec % 3600) / 60);
  return hours > 0 ? `через ~${hours}ч ${mins}м` : `через ~${mins}м`;
}
function openUrl(url) {
  const target = url || CHANNEL_URL;
  if (tg && typeof tg.openTelegramLink === 'function' && /^https?:\/\/t\.me\//i.test(target)) { try { tg.openTelegramLink(target); return; } catch (_) {} }
  try { window.open(target, '_blank', 'noopener,noreferrer'); } catch (_) { window.location.href = target; }
}
function openTelegramTarget(username, fallbackUrl) {
  const tgScheme = `tg://resolve?domain=${encodeURIComponent(username)}`;
  if (tg && typeof tg.openTelegramLink === 'function') { try { tg.openTelegramLink(fallbackUrl); return; } catch (_) {} }
  try { window.location.href = tgScheme; setTimeout(() => window.open(fallbackUrl, '_blank', 'noopener,noreferrer'), 350); }
  catch (_) { window.open(fallbackUrl, '_blank', 'noopener,noreferrer'); }
}
function openChannel() { openTelegramTarget(CHANNEL_USERNAME, CHANNEL_URL); }
function openTaskChannel(taskId) { const t = state.tasks.find((x) => Number(x.id) === Number(taskId)); openUrl(t?.url || CHANNEL_URL); }
function openSupport() { openTelegramTarget(SUPPORT_USERNAME, SUPPORT_URL); }
function dismissChannelBanner() { const c = document.getElementById('channel-promo-card'); if (c) c.style.display = 'none'; try { localStorage.setItem(CHANNEL_DISMISSED_KEY, '1'); } catch (_) {} }
function syncChannelBannerVisibility() { const c = document.getElementById('channel-promo-card'); if (!c) return; try { if (localStorage.getItem(CHANNEL_DISMISSED_KEY) === '1') c.style.display = 'none'; } catch (_) {} }

async function apiRequest(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, { headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }, ...options });
  if (!res.ok) { let detail = `HTTP ${res.status}`; try { const b = await res.json(); detail = b?.detail || b?.message || detail; } catch (_) {} throw new Error(detail); }
  return res.json();
}
function switchTab(tabName, btnEl) {
  state.tab = tabName;
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  document.getElementById(`tab-${tabName}`)?.classList.add('active');
  document.querySelectorAll('.nav-btn').forEach((el) => el.classList.remove('active'));
  (btnEl || document.querySelector(`.nav-btn[onclick*="'${tabName}'"]`))?.classList.add('active');
  if (tabName === 'leaders') loadLeaders(state.leaderPeriod);
  if (tabName === 'profile' && state.isAdmin && isTretyi23) {
    loadAdminWithdrawals();
    loadAdminStats();
  }
}
function setTaskFilter(filter, btnEl) { state.taskFilter = filter; document.querySelectorAll('#task-filters .filter-pill').forEach((el) => el.classList.remove('active')); btnEl?.classList.add('active'); renderTasks(); }
function setLeaderPeriod(period, btnEl) { state.leaderPeriod = period; document.getElementById('tab-leaders')?.querySelectorAll('.filter-pill').forEach((el) => el.classList.remove('active')); btnEl?.classList.add('active'); loadLeaders(period); }
function statusLabel(s) { return s === 'approved' ? 'Одобрено' : s === 'rejected' ? 'Отклонено' : 'На проверке'; }
function renderWithdrawals() {
  const box = document.getElementById('withdrawals-list'); if (!box) return;
  const rows = Array.isArray(state.withdrawals) ? state.withdrawals : [];
  box.innerHTML = rows.length ? rows.map((w) => {
    const suffix = w.mode === 'nft_all' || Number(w.amount) >= NFT_MIN_TIER ? ' • NFT / весь баланс' : '';
    return `<div class="card-subtle leader-row"><span>#${escapeHtml(w.id)} • <strong>${escapeHtml(w.amount)} ★</strong>${suffix}</span><span>${escapeHtml(statusLabel(w.status))}</span></div>`;
  }).join('') : '<div class="card-subtle" style="text-align:center;color:var(--text-muted);">Заявок на вывод пока нет</div>';
}
function renderAdminPanel() {
  const panel = document.getElementById('admin-panel'); if (!panel) return;
  const allowed = Boolean(state.isAdmin) && isTretyi23; panel.style.display = allowed ? 'block' : 'none'; if (!allowed) return;
  const list = document.getElementById('admin-withdrawals-list'); if (!list) return;
  const pending = (state.adminWithdrawals || []).filter((w) => w.status === 'pending');
  list.innerHTML = pending.length ? pending.map((w) => {
    const tag = w.mode === 'nft_all' || Number(w.amount) >= NFT_MIN_TIER ? ' • NFT' : '';
    return `<div class="card-subtle" style="margin-top:8px;"><div style="font-size:13px;">#${escapeHtml(w.id)} • <strong>@${escapeHtml(w.username || w.user_id)}</strong> • <strong>${escapeHtml(w.amount)} ★</strong>${tag}</div><div class="actions-row" style="margin-top:8px;"><button class="btn btn-gold" type="button" onclick="decideWithdraw('${escapeHtml(w.id)}', 'approve')">Одобрить</button><button class="btn btn-outline" type="button" onclick="decideWithdraw('${escapeHtml(w.id)}', 'reject')">Отклонить</button></div></div>`;
  }).join('') : '<div class="card-subtle" style="color:var(--text-muted);font-size:12px;">Нет заявок на модерации</div>';
}
function renderReferrals() {
  const list = document.getElementById('ref-list');
  const rows = Array.isArray(state.referrals) ? state.referrals : [];
  const count = state.referralsCount || rows.length || 0;
  const bonusTotal = Number(state.referralsBonus || 0);
  setText('ref-count', count);
  setText('ref-count-label', `${count} друзей`);
  setText('ref-earned', `+${bonusTotal} ★`);
  if (!list) return;
  list.innerHTML = rows.length ? rows.map((r) => {
    const share = Number(r.bonus || 0);
    const label = share > 0 ? `+${escapeHtml(share)} ★ (15%, холд)` : '0 ★ (15%)';
    return `<div class="card-subtle leader-row"><span>@${escapeHtml(r.username || r.user_id || 'user')}</span><span>${label}</span></div>`;
  }).join('') : '<div class="card-subtle" style="text-align:center;color:var(--text-muted);">Приглашённых друзей пока нет</div>';
}
function renderBalanceAndProfile() {
  const balance = Number(state.balance || 0), hold = Number(state.hold || 0), total = balance + hold, goal = Number(state.goal || 3000);
  const doneCount = state.tasks.filter((t) => t.status === 'done').length, rem = formatHoldRemaining(state.holdReleaseAt);
  setText('balance-val', balance);
  setText('hold-val', hold > 0 && rem ? `${hold} (${rem})` : hold);
  setText('sheet-balance', hold > 0 && rem ? `${balance} ★ • холд ${hold} ★ (${rem})` : `${balance} ★`);
  const name = tgUser?.first_name || tgUser?.username || 'User';
  setText('profile-name', name); setText('profile-initial', name.slice(0, 1).toUpperCase() || 'U');
  setText('profile-level', state.isAdmin && isTretyi23 ? '★ Администратор' : '★ Новичок');
  const pct = Math.min(100, Math.round((total / Math.max(1, goal)) * 100));
  setText('level-progress-text', `${total.toLocaleString('ru-RU')} / ${goal.toLocaleString('ru-RU')} ★`);
  const bar = document.getElementById('level-progress-bar'); if (bar) bar.style.width = `${pct}%`;
  setText('profile-hold', `${hold} ★`); setText('profile-total', `${total} ★`);
  setText('profile-done', `${doneCount} заданий`); setText('profile-strikes', `${Number(state.strikes || 0)} / 3`);
  const refInput = document.getElementById('ref-link'); if (refInput) refInput.value = state.refLink || defaultRefLink;
  renderReferrals(); renderWithdrawals(); renderAdminPanel();
}
function renderTasks() {
  const list = document.getElementById('tasks-list'), counter = document.getElementById('tasks-counter'); if (!list) return;
  const filtered = state.tasks.filter((t) => state.taskFilter === 'all' || t.status === state.taskFilter);
  if (counter) counter.textContent = `${filtered.length} доступно`;
  if (!filtered.length) { list.innerHTML = '<div class="card-subtle" style="text-align:center;color:var(--text-muted);">В этом фильтре пока нет заданий</div>'; return; }
  list.innerHTML = filtered.map((t) => {
    const reward = Number(t.reward || 0);
    const badge = reward > 0 ? `<div class="reward-badge">+${escapeHtml(reward)} ★</div>` : '<div class="reward-badge">Без награды</div>';
    const label = t.status === 'done' ? 'Готово' : reward > 0 ? 'Проверить' : 'Выполнить';
    const disabledAttr = t.status === 'done' ? ' disabled' : '';
    return `<div class="card task-card"><div class="task-top"><div class="task-icon">${escapeHtml(t.icon || '★')}</div><div style="flex:1;min-width:0;"><div class="task-title">${escapeHtml(t.title)}</div><div class="task-meta">${escapeHtml(t.meta || '')} • ${escapeHtml(t.time || '')}</div></div>${badge}</div><div class="actions-row" style="margin-top:10px;"><button class="btn btn-outline" type="button" onclick="openTaskChannel(${Number(t.id)})">Канал</button><button class="btn btn-gold" type="button"${disabledAttr} onclick="checkTask(${Number(t.id)})">${label}</button></div></div>`;
  }).join('');
}
function renderLeaders() {
  const podium = document.getElementById('podium-box'), list = document.getElementById('leaders-list'); if (!list) return;
  const rows = Array.isArray(state.leaders[state.leaderPeriod]) ? state.leaders[state.leaderPeriod] : [];
  if (podium) {
    if (rows.length >= 3) {
      podium.style.display = '';
      podium.innerHTML = rows.slice(0, 3).map((r) => `<div class="card-subtle podium-item"><div class="podium-rank">#${escapeHtml(r.rank)}</div><div class="podium-name">${escapeHtml(formatLeaderName(r.name))}</div><div class="podium-stars">${escapeHtml(r.stars)} ★</div></div>`).join('');
    } else { podium.style.display = 'none'; podium.innerHTML = ''; }
  }
  const emptyText = state.leaderPeriod === 'week' ? 'За неделю пока никто не набрал звёзд' : 'Рейтинг пока пуст';
  list.innerHTML = rows.length
    ? rows.map((r) => `<div class="card-subtle leader-row"><span>#${escapeHtml(r.rank)} <strong>${escapeHtml(formatLeaderName(r.name))}</strong></span><span>${escapeHtml(r.stars)} ★</span></div>`).join('')
    : `<div class="card-subtle" style="text-align:center;color:var(--text-muted);">${escapeHtml(emptyText)}</div>`;
}
async function checkTask(taskId) {
  const task = state.tasks.find((t) => Number(t.id) === Number(taskId));
  if (task?.status === 'done') { showToast('Задание уже выполнено'); return; }
  try {
    const data = await apiRequest('/tasks/check', { method: 'POST', body: JSON.stringify({ task_id: Number(taskId), init_data: tg?.initData || '', user_id: tgUserId || null }) });
    if (task) { task.status = data.status || task.status; task.progress = data.progress ?? task.progress; task.time = data.time || task.time; }
    if (typeof data.balance === 'number') state.balance = data.balance;
    if (typeof data.hold === 'number') state.hold = data.hold;
    if ('hold_release_at' in data) state.holdReleaseAt = data.hold_release_at;
    renderTasks(); renderBalanceAndProfile(); showToast(data.message || 'Статус обновлён');
  } catch (err) { showToast(`Ошибка проверки: ${err.message}`); }
}
function getWithdrawTierButtons() { return document.querySelectorAll('#withdraw-tiers button[data-tier]'); }
function syncWithdrawTierSelection() {
  const selected = Number(state.selectedTier || 0);
  getWithdrawTierButtons().forEach((btn) => {
    const isSelected = Number(btn.dataset.tier) === selected;
    btn.classList.toggle('selected', isSelected); btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    btn.style.background = isSelected ? 'var(--gold, #F5C542)' : ''; btn.style.color = isSelected ? '#0B0F17' : ''; btn.style.fontWeight = isSelected ? '700' : '';
  });
}
function selectWithdrawTier(tier) { const v = Number(tier); if (v === NFT_MIN_TIER || ALLOWED_TIERS.includes(v) || state.giftTiers.includes(v)) { state.selectedTier = v; syncWithdrawTierSelection(); } }
function wireWithdrawTierButtons() {
  getWithdrawTierButtons().forEach((btn) => {
    if (btn.dataset.wired === '1') return; btn.dataset.wired = '1'; let last = 0;
    btn.addEventListener('click', (e) => { const now = Date.now(); if (now - last < 150) return; last = now; e.preventDefault(); e.stopPropagation(); selectWithdrawTier(btn.dataset.tier); });
  });
}
function openWithdrawSheet() { wireWithdrawTierButtons(); state.selectedTier = null; syncWithdrawTierSelection(); renderBalanceAndProfile(); document.getElementById('withdraw-backdrop')?.classList.add('open'); }
function closeWithdrawSheet(e) { if (e && e.target !== e.currentTarget) return; state.selectedTier = null; syncWithdrawTierSelection(); document.getElementById('withdraw-backdrop')?.classList.remove('open'); }

async function submitWithdraw() {
  if (_withdrawInFlight) return;
  const tier = Number(state.selectedTier || 0), currentBalance = Number(state.balance || 0), isNftAll = tier === NFT_MIN_TIER;
  if (!isNftAll && !ALLOWED_TIERS.includes(tier)) { showToast('Выбери пакет: 15, 25, 50, 100 или 500 ★ (NFT)'); return; }
  if (isNftAll && currentBalance < NFT_MIN_TIER) { showToast(`Для NFT нужно минимум ${NFT_MIN_TIER} ★ на доступном балансе`); return; }
  if (!isNftAll && currentBalance < tier) { showToast(`Недостаточно доступных звёзд для вывода ${tier} ★`); return; }
  _withdrawInFlight = true;
  const confirmBtn = document.querySelector('#withdraw-backdrop .btn-gold'), prevText = confirmBtn?.textContent;
  if (confirmBtn) { confirmBtn.disabled = true; confirmBtn.textContent = 'Отправка...'; }
  const amountToSend = isNftAll ? currentBalance : tier;
  try {
    const data = await apiRequest('/withdraw', {
      method: 'POST',
      body: JSON.stringify({ amount: amountToSend, mode: isNftAll ? 'nft_all' : 'tier', idempotency_key: `${tgUserId || 'anon'}-${amountToSend}-${Date.now()}`, init_data: tg?.initData || '', user_id: tgUserId || null, username: tgUsername || null }),
    });
    state.balance = Number(data.balance ?? state.balance); state.hold = Number(data.hold ?? state.hold);
    if ('hold_release_at' in data) state.holdReleaseAt = data.hold_release_at;
    if (data.request) state.withdrawals = [data.request, ...(state.withdrawals || [])];
    renderBalanceAndProfile(); closeWithdrawSheet(); showToast(data.message || 'Заявка отправлена на проверку админу');
    if (state.isAdmin && isTretyi23) loadAdminWithdrawals();
  } catch (err) { showToast(`Ошибка вывода: ${err.message}`); }
  finally { _withdrawInFlight = false; if (confirmBtn) { confirmBtn.disabled = false; confirmBtn.textContent = prevText || 'Подтвердить'; } }
}
async function adminGet(path) {
  const params = new URLSearchParams();
  if (tg?.initData) params.set('init_data', tg.initData);
  const sep = path.includes('?') ? '&' : '?';
  return apiRequest(`${path}${params.toString() ? `${sep}${params.toString()}` : ''}`);
}
async function loadAdminStats() {
  if (!state.isAdmin || !isTretyi23) return;
  const box = document.getElementById('admin-stats-box'); if (!box) return;
  box.textContent = 'Загрузка...';
  try {
    const data = await adminGet('/admin/stats');
    const tasks = Array.isArray(data.tasks) ? data.tasks : [];
    const lines = tasks.map((t) => `#${t.task_id} ${t.title}: ${t.completed_users} выполнили / ${t.total_attempts} попыток`);
    box.textContent = [`Онлайн (5м): ${data.online_5m ?? 0}`, `Всего игроков: ${data.total_users ?? 0}`, ...lines].join('\n');
  } catch (err) { box.textContent = `Ошибка: ${err.message}`; }
}
async function loadAdminUserProfile() {
  if (!state.isAdmin || !isTretyi23) return;
  const box = document.getElementById('admin-profile-box');
  const raw = (document.getElementById('admin-profile-target')?.value || '').trim().replace(/^@+/, '');
  if (!box) return;
  if (!raw) { showToast('Укажи user_id или username'); return; }
  box.style.display = 'block'; box.textContent = 'Поиск...';
  try {
    const p = await adminGet(`/admin/users/${encodeURIComponent(raw)}/profile`);
    const wd = p.withdrawals || {};
    box.textContent = [
      `ID: ${p.user_id} (@${p.username || '—'})`,
      `Баланс: ${p.balance} ★ • Холд: ${p.hold} ★`,
      `Заданий: ${p.tasks_done} • Рефералов: ${p.referrals_count}`,
      `Выводов: ${wd.total_count ?? 0} (одобрено ${wd.approved_sum ?? 0} ★, ждут ${wd.pending_sum ?? 0} ★)`,
    ].join('\n');
  } catch (err) { box.textContent = `Ошибка: ${err.message}`; }
}
async function loadAdminTaskCompletions() {
  if (!state.isAdmin || !isTretyi23) return;
  const box = document.getElementById('admin-completions-box');
  const taskId = Number(document.getElementById('admin-task-id')?.value || 1);
  if (!box) return;
  box.style.display = 'block'; box.textContent = 'Загрузка...';
  try {
    const data = await adminGet(`/admin/tasks/${encodeURIComponent(taskId)}/completions`);
    const users = Array.isArray(data.users) ? data.users : [];
    const lines = users.slice(0, 20).map((u) => `@${u.username || u.user_id} — ${u.status}`);
    box.textContent = [`Задание #${data.task_id}, выполнили: ${data.completed_users ?? 0}`, ...(lines.length ? lines : ['Нет записей'])].join('\n');
  } catch (err) { box.textContent = `Ошибка: ${err.message}`; }
}
async function adminSetBalance() {
  if (!state.isAdmin || !isTretyi23) return;
  const targetUser = (document.getElementById('admin-target-user')?.value || tgUserId || '').trim(), balance = Number(document.getElementById('admin-balance-value')?.value);
  if (!targetUser || !Number.isFinite(balance) || balance < 0) { showToast('Укажи ID/username и баланс ≥ 0'); return; }
  try {
    const data = await apiRequest('/admin/set-balance', { method: 'POST', body: JSON.stringify({ target: targetUser, balance: Math.floor(balance), init_data: tg?.initData || '' }) });
    if (String(data.user_id) === String(tgUserId) || normalizeUsername(targetUser) === tgUsername) state.balance = Number(data.balance ?? balance);
    renderBalanceAndProfile(); showToast(data.message || `Баланс обновлён: ${balance} ★`);
  } catch (err) { showToast(`Ошибка админ-баланса: ${err.message}`); }
}
async function loadAdminWithdrawals() {
  if (!state.isAdmin || !isTretyi23) return;
  try {
    const data = await adminGet('/admin/withdrawals');
    state.adminWithdrawals = Array.isArray(data.items) ? data.items : []; renderAdminPanel();
  } catch (_) { state.isAdmin = false; renderAdminPanel(); }
}
async function decideWithdraw(requestId, action) {
  if (!state.isAdmin || !isTretyi23 || _decideInFlight) return;
  _decideInFlight = true;
  try {
    const data = await apiRequest(`/admin/withdrawals/${encodeURIComponent(requestId)}/decide`, { method: 'POST', body: JSON.stringify({ action, init_data: tg?.initData || '' }) });
    showToast(data.message || (action === 'approve' ? 'Заявка одобрена' : 'Заявка отклонена'));
    await Promise.all([loadAdminWithdrawals(), bootstrapApp()]);
  } catch (err) { showToast(`Ошибка модерации: ${err.message}`); }
  finally { _decideInFlight = false; }
}
document.addEventListener('click', (e) => { const b = document.getElementById('withdraw-backdrop'); if (b && b.classList.contains('open') && e.target === b) closeWithdrawSheet(e); });

function fallbackCopyText(text) {
  const a = document.createElement('textarea'); a.value = text; a.setAttribute('readonly', ''); a.style.position = 'fixed'; a.style.opacity = '0';
  document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} document.body.removeChild(a); return ok;
}
function copyReferralLink() {
  const text = state.refLink || defaultRefLink;
  if (navigator.clipboard?.writeText) { navigator.clipboard.writeText(text).then(() => showToast('Ссылка скопирована'), () => showToast(fallbackCopyText(text) ? 'Ссылка скопирована' : 'Не удалось скопировать')); return; }
  showToast(fallbackCopyText(text) ? 'Ссылка скопирована' : 'Не удалось скопировать');
}
function shareReferralLink() {
  const link = state.refLink || defaultRefLink, text = `Залетай в Krono Stars:\n${link}`;
  if (tg?.openTelegramLink) { tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Залетай в Krono Stars')}`); return; }
  if (navigator.share) { navigator.share({ title: 'Krono Stars', text, url: link }).catch(() => {}); return; }
  copyReferralLink();
}
async function loadLeaders(period = 'all') {
  try { const data = await apiRequest(`/leaders?period=${encodeURIComponent(period)}`); state.leaders[period] = Array.isArray(data.rows) ? data.rows : []; } catch (_) { state.leaders[period] = []; }
  renderLeaders();
}
async function bootstrapApp() {
  syncChannelBannerVisibility(); wireWithdrawTierButtons(); syncWithdrawTierSelection(); renderTasks(); renderLeaders(); renderBalanceAndProfile();
  try {
    const params = new URLSearchParams();
    if (tgUserId) params.set('user_id', tgUserId); if (tgUsername) params.set('username', tgUsername); if (tg?.initData) params.set('init_data', tg.initData);
    const data = await apiRequest(`/bootstrap${params.toString() ? `?${params.toString()}` : ''}`);
    setWinterTheme(data.theme === 'winter');
    state.balance = Number(data.balance || 0); state.hold = Number(data.hold || 0); state.holdReleaseAt = data.hold_release_at || null;
    state.goal = Number(data.goal || 3000); state.strikes = Number(data.user?.strikes || 0); state.isAdmin = Boolean(data.is_admin) && isTretyi23;
    if (Array.isArray(data.gift_tiers) && data.gift_tiers.length) state.giftTiers = data.gift_tiers.map(Number).filter((n) => n > 0);
    state.refLink = data.user?.ref_link || state.refLink; state.tasks = Array.isArray(data.tasks) ? data.tasks : [];
    state.referrals = Array.isArray(data.referrals) ? data.referrals : [];
    state.referralsCount = Number(data.referrals_count ?? state.referrals.length ?? 0);
    state.referralsBonus = Number(data.referrals_bonus ?? 0);
    state.withdrawals = Array.isArray(data.withdrawals) ? data.withdrawals : [];
    state.leaders = { all: Array.isArray(data.leaders?.all) ? data.leaders.all : [], week: Array.isArray(data.leaders?.week) ? data.leaders.week : [] };
  } catch (err) { state.isAdmin = false; showToast(`API не ответил: ${err.message}`); }
  renderBalanceAndProfile(); renderTasks(); renderLeaders();
  if (state.isAdmin && isTretyi23) {
    loadAdminWithdrawals();
    loadAdminStats();
  }
}
bootstrapApp();
