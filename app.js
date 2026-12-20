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
  balance: 2450,
  hold: 820,
  filter: 'all',
  leaderPeriod: 'all',
  tasks: [
    { id: 1, icon: '✈', title: 'Канал @CryptoPulse', meta: 'Подписка • Холд 48ч', reward: 150, status: 'todo', progress: 0, time: 'Не начато', url: 'https://t.me/CryptoPulse' },
    { id: 2, icon: '💬', title: 'Пост & Реакция • @GamerHub', meta: 'Реакция • Холд 24ч', reward: 50, status: 'check', progress: 100, time: 'Готово к проверке', url: 'https://t.me/GamerHub' },
    { id: 3, icon: '⏳', title: 'Канал @AlphaDrops', meta: 'Подписка • Холд 48ч', reward: 200, status: 'hold', progress: 45, time: 'Осталось 31ч 14м', url: 'https://t.me/AlphaDrops' }
  ],
  leaders: {
    all: [
      { rank: 1, name: '@star_king', sub: '112 заданий', stars: 12850 },
      { rank: 2, name: '@crypto_max', sub: '96 заданий', stars: 9420 },
      { rank: 3, name: '@anna_krono', sub: '89 заданий', stars: 8110 },
      { rank: 4, name: '@vlad_trade', sub: '84 задания', stars: 7640 },
      { rank: 5, name: '@liza_star', sub: '71 задание', stars: 7210 },
      { rank: 6, name: '@artem_tg', sub: '68 заданий', stars: 6890 }
    ],
    week: [
      { rank: 1, name: '@anna_krono', sub: '24 за неделю', stars: 2640 },
      { rank: 2, name: '@star_king', sub: '21 за неделю', stars: 2390 },
      { rank: 3, name: '@liza_star', sub: '19 за неделю', stars: 2010 },
      { rank: 4, name: '@crypto_max', sub: '17 за неделю', stars: 1850 },
      { rank: 5, name: '@vlad_trade', sub: '15 за неделю', stars: 1620 },
      { rank: 6, name: '@artem_tg', sub: '12 за неделю', stars: 1390 }
    ]
  }
};

const fmt = (n) => Number(n).toLocaleString('ru-RU').replace(/\u00A0/g, ',');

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
  const pct = Math.min(100, Math.round((state.balance / 3000) * 100));
  document.getElementById('level-progress-text').textContent = `${fmt(state.balance)} / 3,000 ★`;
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
            <div class="task-icon">${t.icon}</div>
            <div style="min-width:0;">
              <div class="task-title">${t.title}</div>
              <div class="task-meta">${t.meta}</div>
            </div>
          </div>
          <div class="reward-badge">+${t.reward} ★</div>
        </div>
        <div class="task-bottom">
          <div class="progress-wrap">
            <div class="progress-meta"><span>${t.time}</span><span>${t.progress}%</span></div>
            <div class="progress-track"><div class="progress-fill ${t.status === 'done' ? 'done' : ''}" style="width:${t.progress}%;"></div></div>
          </div>
          ${actionBtn}
        </div>
      </div>`;
  }).join('');
}

function onTaskAction(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  if (t.status === 'todo') {
    openTaskUrl(t.url);
    t.status = 'check';
    t.progress = 100;
    t.time = 'Готово к проверке';
    notify(`Открыто «${t.title}»`);
  } else if (t.status === 'check') {
    t.status = 'hold';
    t.progress = 50;
    state.hold += t.reward;
    t.time = 'Холд 48ч • Антифрод';
    notify(`+${t.reward} ★ отправлено в холд`);
  }
  tg?.HapticFeedback?.impactOccurred?.('light');
  syncBalances();
  renderTasks();
}

function setTaskFilter(filter, btn) {
  state.filter = filter;
  document.querySelectorAll('#task-filters .filter-pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  renderTasks();
}

function renderLeaders() {
  const rows = state.leaders[state.leaderPeriod];
  const top3 = [rows[1], rows[0], rows[2]].filter(Boolean);
  document.getElementById('podium-box').innerHTML = top3.map(u => {
    const isFirst = u.rank === 1;
    const initial = u.name.replace('@', '').charAt(0).toUpperCase();
    return `
      <div class="podium-card ${isFirst ? 'first' : ''}">
        <div class="avatar">${initial}</div>
        <div class="row-name" style="font-size:12px;">${u.name}</div>
        <div class="row-stars" style="font-size:12px;">${fmt(u.stars)} ★</div>
        <div style="font-size:11px;color:${isFirst ? 'var(--gold)' : 'var(--text-muted)'};margin-top:3px;">${isFirst ? '👑 1 место' : `${u.rank} место`}</div>
      </div>`;
  }).join('');

  document.getElementById('leaders-list').innerHTML = rows.slice(3).map(u => {
    const initial = u.name.replace('@', '').charAt(0).toUpperCase();
    return `
      <div class="card-subtle row-item">
        <div class="row-left">
          <span style="width:18px;color:var(--text-muted);font-size:13px;">${u.rank}</span>
          <div class="avatar">${initial}</div>
          <div><div class="row-name">${u.name}</div><div class="row-sub">${u.sub}</div></div>
        </div>
        <div class="row-stars">${fmt(u.stars)} ★</div>
      </div>`;
  }).join('');
}

function setLeaderPeriod(period, btn) {
  state.leaderPeriod = period;
  btn.parentElement.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  renderLeaders();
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
function submitWithdraw() {
  const amount = Number(document.getElementById('withdraw-amount').value);
  if (!amount || amount < 100) return notify('Минимальная сумма вывода — 100 ★');
  if (amount > state.balance) return notify('Недостаточно доступных звёзд');
  state.balance -= amount;
  syncBalances();
  document.getElementById('withdraw-backdrop').classList.remove('open');
  notify(`Заявка на вывод ${fmt(amount)} ★ создана (демо)`);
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

syncBalances();
renderTasks();
renderLeaders();
