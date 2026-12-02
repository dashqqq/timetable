// Central app state. Every saved change is live on the classroom screen straight away.
import * as api from './api.js';
import { validateTimetable } from './shared/validate.js';
import { mergeAdjacent } from './shared/ops.js';

export const clientId = Math.random().toString(36).slice(2) + Date.now().toString(36);

export const state = {
  user: null,
  list: [],
  currentId: null,
  draft: null,          // the timetable being edited (and shown)
  updatedAt: null,
  status: 'saved',      // saved | unsaved | saving | invalid | error
  lastError: '',
  dirty: false,
  appName: 'Little Stars Timetable',
  setupDone: true,
};

const listeners = new Set();
const history = [];
const future = [];
let lastCoalesce = null;
let lastTime = 0;
let saveTimer = null;
let saveChain = Promise.resolve();

export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit(evt) { for (const fn of [...listeners]) fn(evt); }

export const canUndo = () => history.length > 0;
export const canRedo = () => future.length > 0;

/**
 * Change the timetable. `fn` mutates it in place.
 * opts.coalesce: consecutive edits with the same key within 1.5 s share one undo step.
 * opts.source: passed to listeners so views can skip re-rendering themselves.
 * Neighbouring identical lessons are joined automatically after every change.
 */
export function mutate(fn, opts = {}) {
  if (!state.draft) return;
  const now = Date.now();
  const coalesce = opts.coalesce && opts.coalesce === lastCoalesce && now - lastTime < 1500;
  const before = JSON.stringify(state.draft);
  const result = fn(state.draft);
  if (result !== false) mergeAdjacent(state.draft);
  if (result === false || JSON.stringify(state.draft) === before) return result;
  if (!coalesce) {
    history.push(before);
    if (history.length > 150) history.shift();
  }
  lastCoalesce = opts.coalesce || null;
  lastTime = now;
  future.length = 0;
  markDirty();
  emit({ type: 'change', source: opts.source || null });
  return result;
}

export function undo() {
  if (!history.length) return false;
  future.push(JSON.stringify(state.draft));
  state.draft = JSON.parse(history.pop());
  lastCoalesce = null;
  markDirty();
  emit({ type: 'history' });
  return true;
}
export function redo() {
  if (!future.length) return false;
  history.push(JSON.stringify(state.draft));
  state.draft = JSON.parse(future.pop());
  lastCoalesce = null;
  markDirty();
  emit({ type: 'history' });
  return true;
}

function markDirty() {
  state.dirty = true;
  state.status = 'unsaved';
  emit({ type: 'status' });
  clearTimeout(saveTimer);
  if (state.draft?.settings?.autosave !== false) saveTimer = setTimeout(() => save({ auto: true }).catch(() => {}), 700);
}

export function save({ auto = false } = {}) {
  clearTimeout(saveTimer);
  saveChain = saveChain.then(() => doSave(auto), () => doSave(auto));
  return saveChain;
}

async function doSave(auto) {
  if (!state.draft || !state.currentId) return false;
  if (!state.dirty && auto) return true;
  const v = validateTimetable(state.draft);
  if (!v.ok) {
    state.status = 'invalid';
    state.lastError = v.errors[0];
    emit({ type: 'status' });
    if (!auto) throw new Error(v.errors[0]);
    return false;
  }
  const snapshot = JSON.stringify(state.draft);
  state.status = 'saving';
  emit({ type: 'status' });
  try {
    const r = await api.put(`/api/timetables/${state.currentId}`, { timetable: state.draft, clientId });
    state.updatedAt = r.updatedAt;
    const entry = state.list.find((t) => t.id === state.currentId);
    if (entry) entry.name = state.draft.className;
    if (JSON.stringify(state.draft) === snapshot) { state.dirty = false; state.status = 'saved'; }
    else state.status = 'unsaved';
    emit({ type: 'status' });
    emit({ type: 'saved' });
    return true;
  } catch (e) {
    if (e.reload) {
      // Another device saved first: show its version (our last change is lost, and we say so).
      state.dirty = false;
      await loadTimetable(state.currentId, { keepHistory: true }).catch(() => {});
      emit({ type: 'conflict', message: e.message });
      return false;
    }
    state.status = 'error';
    state.lastError = e.message;
    emit({ type: 'status' });
    // No internet? Keep trying quietly until it's saved.
    if (e.offline || e.status === 0) { clearTimeout(saveTimer); saveTimer = setTimeout(() => save({ auto: true }).catch(() => {}), 15000); }
    if (!auto) throw e;
    return false;
  }
}

export async function loadList() {
  state.list = (await api.get('/api/timetables')).timetables;
  return state.list;
}

export async function loadTimetable(id, { keepHistory = false } = {}) {
  if (state.dirty) await save().catch(() => {});
  const r = await api.get(`/api/timetables/${id}`);
  state.currentId = r.id;
  state.draft = r.timetable;
  state.updatedAt = r.updatedAt;
  state.dirty = false;
  state.status = 'saved';
  if (!keepHistory) { history.length = 0; future.length = 0; }
  try { localStorage.setItem('tt-current', String(r.id)); } catch { /* storage unavailable */ }
  emit({ type: 'loaded' });
}

/** Another device saved a change: pull it in unless we have unsaved edits of our own. */
export async function applyRemoteUpdate(evt) {
  if (evt.clientId === clientId || evt.id !== state.currentId || evt.updatedAt === state.updatedAt) return false;
  if (state.dirty || state.status === 'saving') return false;
  await loadTimetable(state.currentId, { keepHistory: true });
  return true;
}

export async function createTimetable(mode, className, fromId) {
  if (state.dirty) await save();
  const r = await api.post('/api/timetables', { mode, className, fromId });
  await loadList();
  await loadTimetable(r.id);
  return r.id;
}

export async function deleteTimetable(id) {
  await api.del(`/api/timetables/${id}`);
  await loadList();
  if (id === state.currentId) {
    state.dirty = false;
    await loadTimetable(state.list[0].id);
  } else emit({ type: 'status' });
}

export async function resetToTemplate() {
  const r = await api.post(`/api/timetables/${state.currentId}/reset`);
  history.push(JSON.stringify(state.draft));
  future.length = 0;
  state.draft = r.timetable;
  state.updatedAt = r.updatedAt;
  state.dirty = false;
  state.status = 'saved';
  emit({ type: 'history' });
  emit({ type: 'status' });
}

/** Replace the whole timetable (e.g. JSON import). Undoable. */
export function replaceDraft(tt) {
  mutate((d) => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, tt); });
  emit({ type: 'history' });
}

export function resetSession() {
  clearTimeout(saveTimer);
  Object.assign(state, { user: null, list: [], currentId: null, draft: null, dirty: false, status: 'saved' });
  history.length = 0;
  future.length = 0;
}
