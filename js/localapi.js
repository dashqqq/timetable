// Backend for the GitHub Pages version (no server).
// The timetable lives in ONE file — data.json in a private GitHub repository — so every device
// (pad, school PC, smartboard) sees the same timetable and the same login.
//
// Each device is connected once with a "connection link" that carries the repository name and a
// fine-grained GitHub access key (allowed to read/write only that private repository).
// Other devices' changes are picked up by checking the file every few seconds; windows in the same
// browser also tell each other instantly with a BroadcastChannel. The last copy is kept in this
// browser so the classroom screen still shows the timetable during an internet blip.
import { defaultTimetable, blankTimetable } from './shared/defaults.js';
import { validateTimetable } from './shared/validate.js';
import { migrate } from './shared/migrate.js';

const CONN = 'tt-connection';      // { repo, token, path, api } for this device
const CACHE = 'tt-cache-v1';       // last known data.json (offline fallback)
const SESSION = 'tt-local-session';
const FAILS = 'tt-local-fails';
const SESSION_MS = 400 * 24 * 60 * 60 * 1000;
const POLL_MS = 10000;
const DEFAULT_APP_NAME = 'Little Stars Timetable';
const PIN = /^\d{4,8}$/;
const USERNAME = /^[a-z0-9._-]{3,32}$/i;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('tt-events') : null;
const nowIso = () => new Date().toISOString();
const httpError = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });

try { navigator.storage?.persist?.(); } catch { /* not supported */ }

// ---- Connection (per device) ------------------------------------------------
const b64url = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function getConnection() {
  try {
    const c = JSON.parse(localStorage.getItem(CONN));
    if (c && REPO.test(c.repo) && c.token) return c;
  } catch { /* ignore */ }
  return null;
}
export function makeConnectionKey({ repo, token, path = 'data.json', api }) {
  return b64url(JSON.stringify({ r: repo.trim(), t: token.trim(), p: path, ...(api ? { a: api } : {}) }));
}
/** Accepts a whole connection link or just the key part. */
export function parseConnectionKey(input) {
  const raw = String(input || '').trim();
  const key = raw.includes('#connect=') ? raw.split('#connect=')[1] : raw;
  try {
    const o = JSON.parse(unb64url(key));
    if (REPO.test(o.r) && typeof o.t === 'string' && o.t.length > 10) {
      return { repo: o.r, token: o.t, path: typeof o.p === 'string' && /^[\w./-]+\.json$/.test(o.p) ? o.p : 'data.json', api: typeof o.a === 'string' ? o.a : 'https://api.github.com' };
    }
  } catch { /* fall through */ }
  return null;
}
export function connectionLink() {
  const c = getConnection();
  if (!c) return '';
  return `${location.origin}${location.pathname}#connect=${makeConnectionKey({ repo: c.repo, token: c.token, path: c.path, api: c.api === 'https://api.github.com' ? undefined : c.api })}`;
}

// ---- data.json on GitHub ----------------------------------------------------
let data = null;      // in-memory copy of data.json
let sha = null;       // GitHub's version id for the file (needed to update it)
let etag = null;
let lastPull = 0;
let pulling = null;
let etagBlocked = false; // set if the browser refuses the If-None-Match header

const utf8ToB64 = (s) => btoa(unescape(encodeURIComponent(s)));
const b64ToUtf8 = (s) => decodeURIComponent(escape(atob(s.replace(/\s/g, ''))));
const newData = () => ({ version: 1, owner: null, appName: DEFAULT_APP_NAME, nextId: 2, timetables: [{ id: 1, timetable: defaultTimetable(), updatedAt: nowIso() }] });
/** The class's starting timetable: the copy saved in data.json if there is one, otherwise the built-in sample. */
const template = (d) => (d?.template ? migrate(structuredClone(d.template)) : defaultTimetable());

function readCache() {
  try { const c = JSON.parse(localStorage.getItem(CACHE)); if (c?.data?.timetables) return c; } catch { /* ignore */ }
  return null;
}
function writeCache() { try { localStorage.setItem(CACHE, JSON.stringify({ data, sha })); } catch { /* storage full: not fatal */ } }

async function gh(method, body, headers = {}) {
  const c = getConnection();
  if (!c) throw httpError(428, 'This device is not connected yet.', { needsConnect: true });
  const url = `${c.api.replace(/\/$/, '')}/repos/${c.repo}/contents/${c.path}`;
  let res;
  try {
    res = await fetch(url, {
      method,
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${c.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw httpError(0, "Can't reach GitHub — check the internet connection.", { offline: true });
  }
  if (res.status === 401 || res.status === 403) {
    throw httpError(401, "This device's access key isn't working any more (it may have expired). Open a new connection link.", { needsConnect: true });
  }
  return res;
}

/** Fetches the latest data.json (cheaply: GitHub answers "not modified" when nothing changed). Returns true if it changed. */
async function pull({ force = false } = {}) {
  if (!force && data && Date.now() - lastPull < 3000) return false;
  if (pulling) return pulling;
  pulling = (async () => {
    try {
      let res;
      const useEtag = etag && data && !etagBlocked;
      try { res = await gh('GET', null, useEtag ? { 'If-None-Match': etag } : {}); }
      catch (e) {
        if (!(e.offline && useEtag)) throw e;
        etagBlocked = true; // retry once with a plain request
        res = await gh('GET');
      }
      lastPull = Date.now();
      if (res.status === 304) return false;
      if (res.status === 404) {
        // First use with an empty repository: create data.json with the sample timetable.
        data = newData();
        sha = null;
        await push(`Create timetable data`);
        return true;
      }
      if (!res.ok) throw httpError(res.status, `GitHub said "${res.status}". Please try again in a moment.`);
      const file = await res.json();
      const next = JSON.parse(b64ToUtf8(file.content));
      if (!next || !Array.isArray(next.timetables)) throw httpError(500, 'data.json in the storage repository is not a timetable file.');
      const changed = JSON.stringify(next) !== JSON.stringify(data);
      data = next;
      sha = file.sha;
      etag = res.headers.get('ETag');
      writeCache();
      return changed;
    } catch (e) {
      if (e.offline && !data) {
        const cached = readCache();
        if (cached) { data = cached.data; sha = cached.sha; return false; }
      }
      if (e.offline && data) return false; // keep showing the last copy
      throw e;
    } finally {
      pulling = null;
    }
  })();
  return pulling;
}

/** Saves data.json. If another device saved first, reloads its version and asks to redo the change. */
async function push(message) {
  const res = await gh('PUT', { message, content: utf8ToB64(JSON.stringify(data, null, 1)), ...(sha ? { sha } : {}) });
  if (res.status === 409 || res.status === 422) {
    await pull({ force: true }).catch(() => {});
    throw httpError(409, 'Your timetable was just changed on another device. It has been reloaded — please make your change again.', { reload: true });
  }
  if (!res.ok) throw httpError(res.status, `Couldn't save to GitHub ("${res.status}"). Please try again.`);
  const out = await res.json();
  sha = out.content?.sha || sha;
  etag = null;
  lastPull = Date.now();
  writeCache();
}

async function getData() { await pull(); if (!data) throw httpError(503, 'Loading the timetable…'); return data; }
async function save(message, mutateFn) {
  await pull();
  const before = JSON.stringify(data);
  try {
    mutateFn(data);
    await push(message);
  } catch (e) {
    if (!e.reload) data = JSON.parse(before); // undo the in-memory change if it didn't save
    throw e;
  }
}

function emit(event, payload) {
  try { channel?.postMessage({ event, data: payload }); } catch { /* ignore */ }
}

// ---- PIN hashing (PBKDF2 via Web Crypto) ------------------------------------
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function hashPin(pin, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 150000 }, key, 256);
  return { salt: b64(salt), hash: b64(bits) };
}
async function pinMatches(pin, owner) {
  const { hash } = await hashPin(pin, owner.salt);
  return hash.length === owner.hash.length && [...hash].every((c, i) => c === owner.hash[i]);
}

// ---- "Stay logged in" on this device ----------------------------------------
function loggedIn() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION));
    if (s && s.expires > Date.now()) {
      if (s.expires - Date.now() < SESSION_MS - 30 * 864e5) localStorage.setItem(SESSION, JSON.stringify({ expires: Date.now() + SESSION_MS }));
      return true;
    }
  } catch { /* ignore */ }
  return false;
}
const startSession = () => localStorage.setItem(SESSION, JSON.stringify({ expires: Date.now() + SESSION_MS }));
const publicUser = (o) => ({ username: o.username, displayName: o.displayName });

function checkThrottle() {
  const f = JSON.parse(localStorage.getItem(FAILS) || '{}');
  if (f.lockedUntil > Date.now()) {
    const mins = Math.ceil((f.lockedUntil - Date.now()) / 60000);
    throw httpError(429, `Too many tries! Please wait ${mins} minute${mins > 1 ? 's' : ''} and try again.`);
  }
}
function recordFailure() {
  const f = JSON.parse(localStorage.getItem(FAILS) || '{"count":0,"locks":0}');
  f.count = (f.count || 0) + 1;
  if (f.count >= 5) { f.count = 0; f.lockedUntil = Date.now() + Math.min(60, 2 ** (f.locks || 0)) * 60000; f.locks = (f.locks || 0) + 1; }
  localStorage.setItem(FAILS, JSON.stringify(f));
}

function validateAccount({ displayName, username }) {
  if (!displayName || displayName.length > 40) throw httpError(400, 'Your name must be 1–40 characters.');
  if (!USERNAME.test(username)) throw httpError(400, 'Usernames need 3–32 letters, numbers, dots, dashes or underscores.');
}
function ensureValid(tt) {
  const v = validateTimetable(tt);
  if (!v.ok) throw httpError(400, v.errors[0], { details: v.errors });
  return tt;
}
function findTt(d, id) {
  const t = d.timetables.find((x) => x.id === Number(id));
  if (!t) throw httpError(404, 'Timetable not found.');
  return t;
}

// ---- Routes (same shapes as server.js) --------------------------------------
const routes = [];
const route = (method, pattern, auth, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, auth, handler });
};

route('GET', '/api/health', false, () => ({ ok: true }));

route('GET', '/api/setup', false, async () => {
  if (!getConnection()) return { appName: readCache()?.data?.appName || DEFAULT_APP_NAME, setupDone: false, local: true, needsConnect: true };
  let d;
  try { d = await getData(); }
  catch (e) {
    if (e.needsConnect) return { appName: readCache()?.data?.appName || DEFAULT_APP_NAME, setupDone: false, local: true, needsConnect: true, connectError: e.message };
    throw e;
  }
  return { appName: d.appName, setupDone: !!d.owner, setupCodeRequired: false, local: true };
});

route('POST', '/api/connect', false, async ({ body }) => {
  const conn = parseConnectionKey(body.key);
  if (!conn) throw httpError(400, "That doesn't look like a connection link. Please copy the whole link you were sent.");
  const old = localStorage.getItem(CONN);
  localStorage.setItem(CONN, JSON.stringify(conn));
  data = null; sha = null; etag = null; lastPull = 0;
  try { await pull({ force: true }); }
  catch (e) {
    if (old) localStorage.setItem(CONN, old); else localStorage.removeItem(CONN);
    data = null;
    if (e.needsConnect) throw httpError(400, "GitHub didn't accept that access key. Check the link, or make a new key.");
    throw e;
  }
  return { ok: true, appName: data.appName };
});

route('POST', '/api/disconnect', false, () => {
  for (const k of [CONN, CACHE, SESSION, FAILS]) localStorage.removeItem(k);
  data = null; sha = null; etag = null;
  return { ok: true };
});

route('POST', '/api/setup', false, async ({ body }) => {
  const displayName = String(body.displayName || '').trim();
  const username = String(body.username || '').trim();
  const pin = String(body.pin || '');
  validateAccount({ displayName, username });
  if (!PIN.test(pin)) throw httpError(400, 'Your PIN must be 4–8 numbers.');
  const pinHash = await hashPin(pin);
  let user;
  await save('Register account', (d) => {
    if (d.owner) throw httpError(409, 'This timetable already has an owner. Please log in with your PIN.');
    // She always starts with the timetable already in data.json (the Class 3 C timetable).
    if (!Array.isArray(d.timetables) || !d.timetables.length) { d.timetables = [{ id: 1, timetable: template(d), updatedAt: nowIso() }]; d.nextId = 2; }
    delete d.keepOnSetup;
    d.owner = { username, displayName, ...pinHash };
    user = publicUser(d.owner);
  });
  startSession();
  return { user };
});

route('POST', '/api/login', false, async ({ body }) => {
  checkThrottle();
  const d = await getData();
  if (!d.owner) throw httpError(409, 'Nobody has registered yet.');
  const username = String(body.username || '').trim();
  const pin = String(body.pin || '');
  if (!username || !pin) throw httpError(400, 'Please enter your username and PIN.');
  if (username.toLowerCase() !== d.owner.username.toLowerCase() || !(await pinMatches(pin, d.owner))) {
    recordFailure();
    throw httpError(401, "Hmm, that username or PIN doesn't match. Try again!");
  }
  localStorage.removeItem(FAILS);
  startSession();
  return { user: publicUser(d.owner) };
});

route('POST', '/api/logout', false, () => { localStorage.removeItem(SESSION); return { ok: true }; });

/** Forgot PIN: removes the login (on every device) but keeps the timetables. */
route('POST', '/api/reset-login', false, async () => {
  await save('Reset login', (d) => { d.owner = null; });
  localStorage.removeItem(SESSION);
  localStorage.removeItem(FAILS);
  return { ok: true };
});

route('GET', '/api/me', false, async () => {
  if (!getConnection()) return { user: null };
  const d = await getData();
  return { user: d.owner && loggedIn() ? publicUser(d.owner) : null };
});

route('PUT', '/api/me', true, async ({ body }) => {
  const d = await getData();
  if (!(await pinMatches(String(body.currentPin || ''), d.owner))) throw httpError(400, 'Your current PIN is not correct.');
  const displayName = body.displayName !== undefined ? String(body.displayName).trim() : d.owner.displayName;
  const username = body.username !== undefined ? String(body.username).trim() : d.owner.username;
  validateAccount({ displayName, username });
  if (body.newPin && !PIN.test(String(body.newPin))) throw httpError(400, 'Your new PIN must be 4–8 numbers.');
  const newHash = body.newPin ? await hashPin(String(body.newPin)) : null;
  let user;
  await save('Update account', (x) => { Object.assign(x.owner, { displayName, username }, newHash || {}); user = publicUser(x.owner); });
  return { user };
});

route('PUT', '/api/app-settings', true, async ({ body }) => {
  const name = String(body.appName ?? '').trim();
  if (!name || name.length > 40) throw httpError(400, 'The app name must be 1–40 characters.');
  await save('Rename app', (d) => { d.appName = name; });
  emit('app', { appName: name });
  return { appName: name };
});

route('GET', '/api/timetables', true, async () => ({
  timetables: (await getData()).timetables.map((t) => ({ id: t.id, name: t.timetable.className, updatedAt: t.updatedAt })),
}));

route('GET', '/api/timetables/:id', true, async ({ params }) => {
  const t = findTt(await getData(), params.id);
  return { id: t.id, timetable: migrate(t.timetable), updatedAt: t.updatedAt };
});

route('PUT', '/api/timetables/:id', true, async ({ params, body }) => {
  const tt = ensureValid(body.timetable);
  let out;
  await save(`Update Class ${tt.className}`, (d) => {
    const t = findTt(d, params.id);
    t.timetable = tt;
    t.updatedAt = nowIso();
    out = { id: t.id, updatedAt: t.updatedAt };
  });
  emit('timetable', { ...out, clientId: String(body.clientId || '') });
  return { updatedAt: out.updatedAt };
});

route('POST', '/api/timetables', true, async ({ body }) => {
  let id;
  await save('Add class', (d) => {
    let tt;
    if (body.mode === 'duplicate') {
      tt = structuredClone(findTt(d, body.fromId).timetable);
      tt.className = (String(body.className || '').trim() || `${tt.className} copy`).slice(0, 40);
    } else if (body.mode === 'blank') {
      tt = blankTimetable(String(body.className || '').trim().slice(0, 40) || 'New Class');
    } else {
      tt = template(d);
      if (body.className) tt.className = String(body.className).trim().slice(0, 40) || tt.className;
    }
    ensureValid(tt);
    id = d.nextId++;
    d.timetables.push({ id, timetable: tt, updatedAt: nowIso() });
  });
  emit('list', {});
  return { id };
});

route('POST', '/api/timetables/:id/reset', true, async ({ params }) => {
  let out;
  await save('Reset to the starting timetable', (d) => {
    const t = findTt(d, params.id);
    t.timetable = template(d);
    t.updatedAt = nowIso();
    out = { timetable: t.timetable, updatedAt: t.updatedAt, id: t.id };
  });
  emit('timetable', { id: out.id, updatedAt: out.updatedAt, clientId: '' });
  return { timetable: out.timetable, updatedAt: out.updatedAt };
});

route('DELETE', '/api/timetables/:id', true, async ({ params }) => {
  await save('Delete class', (d) => {
    const t = findTt(d, params.id);
    if (d.timetables.length <= 1) throw httpError(400, 'You need at least one timetable.');
    d.timetables = d.timetables.filter((x) => x !== t);
  });
  emit('list', {});
  return { ok: true };
});

export async function handle(method, url, body) {
  const path = url.split('?')[0];
  const hit = routes.find((r) => r.method === method && r.re.test(path));
  if (!hit) throw httpError(404, 'Not found.');
  if (hit.auth) {
    const d = await getData();
    if (!(d.owner && loggedIn())) throw httpError(401, 'Please log in first.');
  }
  const m = hit.re.exec(path);
  const params = Object.fromEntries(hit.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
  return structuredClone(await hit.handler({ body: body ? structuredClone(body) : {}, params }));
}

// ---- Live updates -----------------------------------------------------------
const subscribers = new Set();
function notify(event, payload) { for (const h of subscribers) h[event]?.(payload); }

/** Check data.json every few seconds and tell the app about changes made on other devices. */
let pollTimer = null;
function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(async () => {
    if (!getConnection() || document.hidden && !document.fullscreenElement) return;
    const before = data ? JSON.stringify({ n: data.appName, t: data.timetables.map((t) => [t.id, t.updatedAt]) }) : '';
    try {
      const changed = await pull({ force: true });
      if (!changed || !data) return;
      const after = JSON.parse(JSON.stringify({ n: data.appName, t: data.timetables.map((t) => [t.id, t.updatedAt]) }));
      const prev = before ? JSON.parse(before) : { n: '', t: [] };
      if (after.n !== prev.n) notify('app', { appName: after.n });
      if (after.t.length !== prev.t.length || after.t.some(([id], i) => prev.t[i]?.[0] !== id)) notify('list', {});
      for (const [id, updatedAt] of after.t) {
        const old = prev.t.find(([pid]) => pid === id);
        if (!old || old[1] !== updatedAt) notify('timetable', { id, updatedAt, clientId: '' });
      }
    } catch { /* offline or key problem — try again next time */ }
  }, POLL_MS);
}

// Coming back to the page (e.g. waking the smartboard): check for changes straight away.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !getConnection() || !subscribers.size) return;
  const before = data ? JSON.stringify(data.timetables.map((t) => [t.id, t.updatedAt])) : '';
  pull({ force: true }).then((changed) => {
    if (!changed || !data) return;
    if (JSON.stringify(data.timetables.map((t) => [t.id, t.updatedAt])) !== before) for (const t of data.timetables) notify('timetable', { id: t.id, updatedAt: t.updatedAt, clientId: '' });
    notify('app', { appName: data.appName });
  }).catch(() => {});
});

export function subscribe(handlers) {
  subscribers.add(handlers);
  const listener = async (e) => {
    try { await pull({ force: true }); } catch { /* use what we have */ }
    handlers[e.data?.event]?.(e.data.data);
  };
  channel?.addEventListener('message', listener);
  startPolling();
  return () => { subscribers.delete(handlers); channel?.removeEventListener('message', listener); };
}
