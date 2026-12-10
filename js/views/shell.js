// Dashboard layout: sidebar, top bar, and section switching. Every saved change is live.
import * as store from '../store.js';
import { esc, toast, formDialog, mascotHTML } from '../ui.js';
import { applyAppearance } from '../theme.js';
import * as sound from '../sound.js';
import home from './home.js';
import builder from './builder.js';
import subjects from './subjects.js';
import teachers from './teachers.js';
import themes from './themes.js';
import breaks from './breaks.js';
import settings from './settings.js';

export const SECTIONS = [
  { id: 'home', label: 'Home', icon: '🏠', mod: home },
  { id: 'builder', label: 'Timetable Builder', icon: '🧩', mod: builder },
  { id: 'subjects', label: 'Subjects', icon: '📚', mod: subjects },
  { id: 'teachers', label: 'Teachers', icon: '👩‍🏫', mod: teachers },
  { id: 'themes', label: 'Themes & Style', icon: '🎨', mod: themes },
  { id: 'breaks', label: 'Break Management', icon: '🍱', mod: breaks },
  { id: 'settings', label: 'Settings', icon: '⚙️', mod: settings },
];

export function createShell(root, { onLogout, navigate }) {
  let section = null;
  let instance = null;

  root.innerHTML = `
  <div class="shell">
    <aside class="sidebar" id="sidebar" aria-label="Main navigation">
      <div class="brand">${mascotHTML(store.state.draft.appearance.mascot, 'tiny')}<div class="brand-text"><b data-app-name>${esc(store.state.appName)}</b><small data-brand-class>Class ${esc(store.state.draft.className)}</small></div>
        <button type="button" class="collapse-btn" data-collapse aria-label="Hide menu" aria-expanded="true" title="Hide menu"><span>‹</span></button></div>
      <nav class="nav">${SECTIONS.map((s) => `<a href="#/${s.id}" class="nav-item" data-nav="${s.id}" title="${s.label}"><span class="nav-icon">${s.icon}</span><span class="nav-label">${s.label}</span></a>`).join('')}</nav>
      <div class="sidebar-foot">
        <button type="button" class="nav-item nav-display" data-open-display title="Open classroom screen"><span class="nav-icon">📺</span><span class="nav-label">Open classroom screen</span></button>
        <div class="me"><span class="me-avatar">👩‍🏫</span><span class="me-name">${esc(store.state.user.displayName)}</span>
          <button type="button" class="icon-btn" data-logout title="Log out" aria-label="Log out">🚪</button></div>
      </div>
    </aside>
    <div class="sidebar-scrim" data-scrim></div>
    <div class="main-col">
      <header class="topbar">
        <button type="button" class="icon-btn menu-btn" data-menu aria-label="Open menu" aria-controls="sidebar">☰</button>
        <div class="class-switch">
          <label class="sr-only" for="tt-switch">Class timetable</label>
          <select id="tt-switch" data-switch></select>
          <button type="button" class="icon-btn" data-new title="New class timetable" aria-label="New class timetable">＋</button>
        </div>
        <div class="status-pill" data-status role="status" aria-live="polite"></div>
        <div class="topbar-actions">
          <button type="button" class="icon-btn" data-undo title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
          <button type="button" class="icon-btn" data-redo title="Redo (Ctrl+Y)" aria-label="Redo">↷</button>
          <button type="button" class="btn btn-ghost btn-sm" data-save title="Save (Ctrl+S)">💾 <span class="hide-sm">Save</span></button>
          <button type="button" class="btn btn-primary btn-sm" data-open-display title="Open the classroom screen in a new window">📺 <span class="hide-sm">Classroom screen</span></button>
        </div>
      </header>
      <main class="view" id="view" tabindex="-1"></main>
    </div>
  </div>`;

  const $ = (s) => root.querySelector(s);
  let view = $('#view');
  const sidebar = $('#sidebar');
  const closeMenu = () => root.querySelector('.shell').classList.remove('menu-open');
  // The side menu can shrink to just its icons (and grow back) — remembered on this device.
  const shellEl = root.querySelector('.shell');
  const collapseBtn = $('[data-collapse]');
  let collapsed = false;
  try { collapsed = localStorage.getItem('tt-nav-collapsed') === '1'; } catch { /* ignore */ }
  const applyCollapsed = () => {
    shellEl.classList.toggle('collapsed', collapsed);
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    collapseBtn.setAttribute('aria-label', collapsed ? 'Show menu' : 'Hide menu');
    collapseBtn.title = collapsed ? 'Show menu' : 'Hide menu';
  };
  applyCollapsed();
  collapseBtn.onclick = () => {
    collapsed = !collapsed;
    try { localStorage.setItem('tt-nav-collapsed', collapsed ? '1' : '0'); } catch { /* ignore */ }
    applyCollapsed();
    sound.play('soft');
  };
  $('[data-menu]').onclick = () => root.querySelector('.shell').classList.toggle('menu-open');
  $('[data-scrim]').onclick = closeMenu;
  sidebar.addEventListener('click', (e) => { if (e.target.closest('a')) closeMenu(); });
  $('[data-logout]').onclick = onLogout;
  $('[data-undo]').onclick = () => store.undo() && toast('Undone ↶');
  $('[data-redo]').onclick = () => store.redo() && toast('Redone ↷');
  $('[data-save]').onclick = () => saveNow();
  root.querySelectorAll('[data-open-display]').forEach((b) => { b.onclick = openDisplay; });
  $('[data-switch]').onchange = async (e) => {
    try { await store.loadTimetable(Number(e.target.value)); toast(`Switched to Class ${store.state.draft.className}`, 'success'); }
    catch (ex) { toast(ex.message, 'error'); }
  };
  $('[data-new]').onclick = () => newTimetableDialog();

  async function saveNow() {
    try { await store.save(); toast('Saved! 💾', 'success'); }
    catch (e) { toast(e.message, 'error', 4000); }
  }
  /** The classroom screen opens in its own window, so it can sit on the smartboard while she edits here. */
  function openDisplay() {
    const w = window.open(`${location.pathname}${location.search}#/display`, 'classroom-screen');
    if (!w) navigate('#/display'); // pop-ups blocked: show it in this window instead
  }

  function renderSwitch() {
    const sel = $('[data-switch]');
    sel.innerHTML = store.state.list.map((t) => `<option value="${t.id}" ${t.id === store.state.currentId ? 'selected' : ''}>Class ${esc(t.id === store.state.currentId ? store.state.draft.className : t.name)}</option>`).join('');
  }

  function renderStatus() {
    const s = store.state;
    const el = $('[data-status]');
    const map = {
      saving: ['⏳', 'Saving…', 'saving'],
      saved: ['🟢', 'Saved · live on the classroom screen', 'ok'],
      unsaved: ['✏️', s.draft?.settings?.autosave === false ? 'Unsaved — press Save to show it' : 'Saving in a moment…', 'draft'],
      invalid: ['⚠️', s.lastError, 'bad'],
      error: ['🙈', `Couldn't save: ${s.lastError}`, 'bad'],
    };
    const [icon, text, cls] = map[s.status] || map.saved;
    el.className = `status-pill st-${cls}`;
    el.innerHTML = `<span>${icon}</span><span class="status-text">${esc(text)}</span>`;
    el.title = text;
    $('[data-undo]').disabled = !store.canUndo();
    $('[data-redo]').disabled = !store.canRedo();
  }

  function setSection(id) {
    const def = SECTIONS.find((s) => s.id === id) || SECTIONS[0];
    root.querySelectorAll('[data-nav]').forEach((a) => {
      const on = a.dataset.nav === def.id;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    instance?.destroy?.();
    section = def.id;
    // Fresh element per section so listeners from the previous section can't leak.
    const fresh = view.cloneNode(false);
    view.replaceWith(fresh);
    view = fresh;
    view.className = `view view-${def.id}`;
    instance = def.mod.render(view, { navigate, shell: api }) || {};
    document.title = `${def.label} · Class ${store.state.draft.className} · ${store.state.appName}`;
    view.scrollTop = 0;
    // Hand keyboard scrolling to the new page: a clicked menu link would otherwise keep the focus.
    const f = document.activeElement;
    if (!f || f === document.body || f.closest('.sidebar')) { view.tabIndex = -1; view.focus({ preventScroll: true }); }
  }

  const unsub = store.on((evt) => {
    if (evt.type === 'status' || evt.type === 'saved') { renderStatus(); renderSwitch(); return; }
    applyAppearance(store.state.draft);
    renderStatus();
    renderSwitch();
    const bc = root.querySelector('[data-brand-class]');
    if (bc) bc.textContent = `Class ${store.state.draft.className}`;
    const brand = root.querySelector('.brand .mascot');
    if (brand) brand.outerHTML = mascotHTML(store.state.draft.appearance.mascot, 'tiny');
    if (evt.type === 'loaded' || (evt.type === 'history' && !instance?.handlesHistory)) setSection(section);
    else instance?.onChange?.(evt);
  });

  const onKey = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const inField = e.target.closest?.('input,textarea,select,[contenteditable]');
    const k = e.key.toLowerCase();
    if (k === 's') { e.preventDefault(); saveNow(); return; }
    if (inField) return;
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); if (store.undo()) { sound.play('soft'); toast('Undone ↶'); } }
    else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); if (store.redo()) { sound.play('soft'); toast('Redone ↷'); } }
  };
  document.addEventListener('keydown', onKey);

  async function newTimetableDialog() {
    const v = await formDialog({
      title: '✨ New class timetable',
      fields: [
        { name: 'className', label: 'Class name', required: true, maxlength: 40, placeholder: 'e.g. 2 B' },
        { name: 'mode', label: 'Start from', type: 'select', value: 'blank', options: [
          { value: 'blank', label: '🌱 A blank timetable' },
          { value: 'template', label: '📋 The Class 3 C template' },
          { value: 'duplicate', label: `🪄 A copy of Class ${store.state.draft.className}` },
        ] },
      ],
      submit: 'Create',
      validate: (x) => (!x.className.trim() ? 'Please give the class a name.' : ''),
    });
    if (!v) return;
    try {
      await store.createTimetable(v.mode, v.className.trim(), store.state.currentId);
      toast(`Class ${v.className} is ready!`, 'success');
      navigate('#/builder');
    } catch (e) { toast(e.message, 'error'); }
  }

  function setAppName(name) {
    store.state.appName = name;
    const el = root.querySelector('[data-app-name]');
    if (el) el.textContent = name;
    const def = SECTIONS.find((s) => s.id === section);
    if (def) document.title = `${def.label} · Class ${store.state.draft.className} · ${name}`;
  }

  const api = { setSection, saveNow, openDisplay, newTimetableDialog, renderStatus, setAppName };
  renderSwitch();
  renderStatus();
  return {
    ...api,
    get section() { return section; },
    destroy() { unsub(); document.removeEventListener('keydown', onKey); instance?.destroy?.(); },
  };
}

