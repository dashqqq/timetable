import * as api from './api.js';
import * as store from './store.js';
import * as sound from './sound.js';
import { toast, esc, sparkleScreen, confirmDialog } from './ui.js';
import { applyAppearance } from './theme.js';
import { renderLogin } from './views/login.js';
import { createShell } from './views/shell.js';
import { mountDisplay } from './display.js';
import { attachPullToRefresh } from './pullrefresh.js';

const app = document.getElementById('app');
let current = null; // { kind, destroy, shell? }
let events = null;

const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

function unmount() {
  current?.destroy?.();
  current = null;
}

async function logout() {
  const ok = await confirmDialog("Log out? You'll need your username and PIN to come back in.", { ok: 'Log out' });
  if (!ok) return;
  if (store.state.dirty) await store.save().catch(() => {});
  try { await api.post('/api/logout'); } catch { /* ignore */ }
  events?.();
  events = null;
  store.resetSession();
  unmount();
  toast('See you soon! 👋');
  go('#/login');
}

async function ensureData() {
  if (store.state.draft) return;
  await store.loadList();
  let id = null;
  try { id = Number(localStorage.getItem('tt-current')); } catch { /* ignore */ }
  if (!store.state.list.some((t) => t.id === id)) id = store.state.list[0]?.id;
  await store.loadTimetable(id);
}

/** Live updates: when the timetable changes in another window or device, show it here straight away. */
function connectEvents() {
  if (events) return;
  events = api.subscribe({
    timetable: async (data) => {
      try {
        const updated = await store.applyRemoteUpdate(data);
        if (updated && current?.kind === 'display') sparkleScreen(12);
      } catch { /* will retry on the next change */ }
    },
    list: () => store.loadList().then(() => store.emit({ type: 'status' })).catch(() => {}),
    app: ({ appName }) => {
      store.state.appName = appName;
      current?.shell?.setAppName(appName);
    },
  });
}

async function route() {
  const raw = location.hash.slice(1) || '/';
  const path = raw.split('?')[0];

  if (!store.state.user) {
    if (path !== '/login') return go('#/login');
    unmount();
    applyAppearance(null);
    document.title = `Welcome · ${store.state.appName}`;
    current = { kind: 'login' };
    return renderLogin(app, { onLoggedIn: (u) => { store.state.user = u; go('#/home'); } });
  }

  if (path === '/login' || path === '/') return go('#/home');
  try { await ensureData(); } catch (e) {
    app.innerHTML = `<div class="fatal">🙈 ${esc(e.message)}<br><button class="btn btn-primary" data-retry>Try again</button></div>`;
    app.querySelector('[data-retry]').onclick = () => location.reload();
    return;
  }
  connectEvents();
  applyAppearance(store.state.draft);

  if (path.startsWith('/display')) {
    unmount();
    let saved = null;
    try { saved = localStorage.getItem('tt-display-mode'); } catch { /* ignore */ }
    const mode = path === '/display/today' ? 'today' : (saved === 'today' ? 'today' : 'week');
    app.innerHTML = '<div class="display-host"></div>';
    document.title = `Class ${store.state.draft.className} · Classroom Display`;
    const disp = mountDisplay(app.firstElementChild, {
      getTT: () => store.state.draft,
      mode,
      draggable: true,
      extraControls: `<div class="hist" role="group" aria-label="Undo and redo">
          <button type="button" class="hist-btn" data-action="undo" aria-label="Undo"><span class="hi">↶</span> Undo</button>
          <button type="button" class="hist-btn" data-action="redo" aria-label="Redo">Redo <span class="hi">↷</span></button>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" data-action="back">✏️ Edit timetable</button>`,
      canUndo: store.canUndo,
      canRedo: store.canRedo,
      onRefresh: async () => { if (store.state.dirty) await store.save().catch(() => {}); },
      onAction: (name) => {
        if (name === 'back') go('#/builder');
        else if (name === 'undo') { if (store.undo()) sound.play('soft'); }
        else if (name === 'redo') { if (store.redo()) sound.play('soft'); }
      },
    });
    const unsub = store.on((evt) => {
      if (evt.type === 'status' || evt.type === 'saved') return;
      applyAppearance(store.state.draft);
      disp.refresh();
    });
    current = { kind: 'display', destroy: () => { disp.destroy(); unsub(); if (document.fullscreenElement) document.exitFullscreen?.(); } };
    return;
  }

  const section = path.slice(1) || 'home';
  if (current?.kind !== 'shell') {
    unmount();
    const shell = createShell(app, { onLogout: logout, navigate: go });
    current = { kind: 'shell', shell, destroy: () => shell.destroy() };
  }
  current.shell.setSection(section);
}

// Pull down to refresh on every page (the classroom screen has its own).
attachPullToRefresh({
  enabled: () => !document.querySelector('.display-host'),
  onRefresh: async () => { if (store.state.dirty) await store.save().catch(() => {}); },
});

window.addEventListener('hashchange', route);
window.addEventListener('auth-expired', () => {
  if (!store.state.user) return;
  events?.();
  events = null;
  store.resetSession();
  unmount();
  toast('Please log in again with your PIN.', 'warn');
  go('#/login');
});
window.addEventListener('beforeunload', (e) => {
  if (store.state.dirty) { store.save().catch(() => {}); e.preventDefault(); e.returnValue = ''; }
});

sound.install();

store.on((evt) => { if (evt.type === 'conflict') toast(evt.message, 'warn', 6000); });

(async function boot() {
  // A connection link (#connect=…) links this device to the timetable storage, once.
  if (api.LOCAL && location.hash.startsWith('#connect=')) {
    const key = location.hash.slice('#connect='.length);
    history.replaceState(null, '', `${location.pathname}${location.search}#/login`);
    try { await api.post('/api/connect', { key }); toast('This device is connected to your timetable 🔗', 'success'); }
    catch (e) { toast(e.message, 'error', 6000); }
  }
  try {
    const [{ user }, setup] = await Promise.all([api.get('/api/me'), api.get('/api/setup').catch(() => ({}))]);
    store.state.user = user || null;
    if (setup.appName) store.state.appName = setup.appName;
  } catch { store.state.user = null; }
  route();
})();
