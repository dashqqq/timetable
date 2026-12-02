// Talks to the timetable backend: the Node server, or — in the GitHub Pages build
// (<html data-mode="local">) — the browser-only backend in localapi.js.
export const LOCAL = document.documentElement.dataset.mode === 'local';
const local = LOCAL ? await import('./localapi.js') : null;

export async function request(method, url, body) {
  if (local) {
    try { return await local.handle(method, url, body); }
    catch (err) {
      if (err.status === 401 && !url.endsWith('/login') && !url.endsWith('/me')) window.dispatchEvent(new CustomEvent('auth-expired'));
      throw err;
    }
  }
  let res;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'timetable' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error("Can't reach the timetable server. Is it running?"), { status: 0 });
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data?.details;
    if (res.status === 401 && !url.endsWith('/login') && !url.endsWith('/me')) window.dispatchEvent(new CustomEvent('auth-expired'));
    throw err;
  }
  return data;
}

export const get = (u) => request('GET', u);
export const post = (u, b = {}) => request('POST', u, b);
export const put = (u, b = {}) => request('PUT', u, b);
export const del = (u) => request('DELETE', u);

/**
 * Live updates. handlers: { timetable(data), list(data), app(data) }. Returns an unsubscribe function.
 * Server mode uses Server-Sent Events; the browser-only build uses a BroadcastChannel between windows.
 */
export function subscribe(handlers) {
  if (local) return local.subscribe(handlers);
  if (!window.EventSource) return () => {};
  const es = new EventSource('/api/events');
  for (const [name, fn] of Object.entries(handlers)) es.addEventListener(name, (e) => fn(JSON.parse(e.data)));
  return () => es.close();
}
