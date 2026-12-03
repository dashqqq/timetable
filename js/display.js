// Classroom display / presentation mode (weekly view + the day view). Cards can be dragged here too.
import { esc, mascotHTML, confetti, bounce, sparkle, animationsOn, flip } from './ui.js';
import { gridHTML, blockInner } from './grid.js';
import * as sound from './sound.js';
import { attachDisplayDnd } from './griddnd.js';
import { nowInfo, describe, fmtTime, nextSchoolDay, dayItems } from './shared/ops.js';

export { now } from './clock.js';
import { now } from './clock.js';

export function fmtDate(date, f = 'long') {
  switch (f) {
    case 'short': return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    case 'us': return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    case 'dmy': return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
    case 'iso': return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    default: return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
}

export function fmtClock(date, f) {
  const h = date.getHours(), m = String(date.getMinutes()).padStart(2, '0'), s = String(date.getSeconds()).padStart(2, '0');
  if (f === '24') return { main: `${String(h).padStart(2, '0')}:${m}`, sec: s, ap: '' };
  return { main: `${h % 12 || 12}:${m}`, sec: s, ap: h >= 12 ? 'PM' : 'AM' };
}

const countdown = (secs) => {
  secs = Math.max(0, Math.round(secs));
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s).padStart(2, '0')}`;
};


/**
 * Mounts the display into `el`.
 * opts: { getTT, mode: 'week'|'today', embedded, extraControls (html), onAction(name) }
 */
export function mountDisplay(el, opts) {
  let mode = opts.mode || 'week';
  let timer = null, idleTimer = null;
  let lastKey = null, lastMinute = -1, lastCurrent;
  let bubbleUntil = 0;
  let lastSig = '';
  const sigOf = (tt) => `${tt.className}|${tt.logo.length}|${tt.logo.slice(0, 40)}|${tt.appearance.mascot}`;
  const celebrateKey = () => `tt-celebrated-${now().toDateString()}`;

  function render() {
    const tt = opts.getTT();
    if (!tt) { el.innerHTML = '<div class="empty-state">Loading the timetable… 💃</div>'; return; }
    const logo = tt.logo.startsWith('data:') ? `<img src="${tt.logo}" alt="">` : esc(tt.logo);
    lastSig = sigOf(tt);
    el.innerHTML = `
      <div class="display mode-${mode} ${opts.embedded ? 'embedded' : ''}">
        <header class="dsp-head">
          <div class="dsp-title">
            <div class="dsp-logo">${logo}</div>
            <div class="dsp-title-text">
              <h1 class="dsp-class">Class ${esc(tt.className)} <span class="wiggle">✨</span></h1>
            </div>
          </div>
          <div class="dsp-now" data-now aria-live="polite"></div>
          <div class="dsp-clock"><div class="dsp-time" data-time></div><div class="dsp-date" data-date></div></div>
        </header>
        <div class="dsp-progress" data-progress></div>
        <main class="dsp-body" data-body></main>
        <footer class="dsp-foot">
        <div class="dsp-controls" role="toolbar" aria-label="Display controls">
          <div class="seg" role="group" aria-label="Layout">
            <button type="button" class="seg-btn ${mode === 'week' ? 'on' : ''}" data-mode="week" aria-pressed="${mode === 'week'}">📅 Weekly</button>
            <button type="button" class="seg-btn ${mode === 'today' ? 'on' : ''}" data-mode="today" aria-pressed="${mode === 'today'}">🎒 Day view</button>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-fs>⛶ <span>${document.fullscreenElement ? 'Exit full screen' : 'Full screen'}</span></button>
          ${opts.extraControls || ''}
        </div></footer>
        <div class="dsp-celebrate" data-celebrate hidden>
          <div class="celebrate-card">${mascotHTML(tt.appearance.mascot, 'big')}<h2>Great job, little superstars!</h2><p>School is done for today. See you next time! 🌈</p></div>
        </div>
      </div>`;
    lastKey = null; lastMinute = -1;
    el.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => setMode(b.dataset.mode));
    el.querySelector('[data-fs]').onclick = () => (opts.onAction ? opts.onAction('fullscreen') : toggleFullscreen());
    el.querySelectorAll('[data-action]').forEach((b) => b.onclick = () => opts.onAction?.(b.dataset.action, b));
    el.querySelector('[data-celebrate]').onclick = (e) => { e.currentTarget.hidden = true; };
    tick(true);
  }

  /** A change arrived (our own drag, another device, undo…): update in place and glide cards to their new spots. */
  function refresh() {
    const tt = opts.getTT();
    if (!tt || !el.querySelector('.display') || sigOf(tt) !== lastSig) return render();
    flip(el, '.tt-block[data-block], .today-card[data-block]', 'data-block', () => { lastKey = null; tick(true); });
  }

  function setMode(m) {
    mode = m;
    try { localStorage.setItem('tt-display-mode', m); } catch { /* ignore */ }
    opts.onModeChange?.(m);
    render();
  }

  function tick(force = false) {
    const tt = opts.getTT();
    if (!tt || !el.querySelector('.display')) return;
    const d = now();
    const info = nowInfo(tt, d);
    const clock = fmtClock(d, tt.settings.timeFormat);
    el.querySelector('[data-time]').innerHTML = `${clock.main}<small>:${clock.sec}</small>${clock.ap ? `<em>${clock.ap}</em>` : ''}`;
    el.querySelector('[data-date]').textContent = fmtDate(d, tt.settings.dateFormat);

    const key = `${info.state}|${info.current?.b.id || ''}|${info.next?.b.id || ''}|${mode}`;
    const minute = d.getHours() * 60 + d.getMinutes();
    if (force || key !== lastKey) {
      renderNow(tt, info, d);
      // Contextual bubble when the lesson changes (not on first paint).
      const cur = info.current?.b.id || null;
      if (lastCurrent !== undefined && cur !== lastCurrent) announce(tt, info);
      if (lastCurrent !== undefined && info.state === 'after' && lastKey && !lastKey.startsWith('after')) celebrate(true);
      lastCurrent = cur;
    }
    const dragging = document.body.classList.contains('is-dragging');
    if (!dragging && (force || key !== lastKey || minute !== lastMinute)) {
      renderBody(tt, info, d);
      renderProgress(tt, info);
      lastMinute = minute;
    }
    lastKey = key;
    updateCountdowns(info, d);
    if (bubbleUntil && Date.now() > bubbleUntil) {
      bubbleUntil = 0;
      el.querySelector('.dsp-now .bubble-extra')?.remove();
    }
  }

  // Countdown to the first lesson of the next school day, counted from "now" (so it starts the moment school ends).
  function untilNext(tt, d, nd) {
    const first = dayItems(tt, nd.day.id)[0];
    const start = new Date(nd.date.getFullYear(), nd.date.getMonth(), nd.date.getDate());
    const today = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const days = Math.round((start - today) / 86400000);
    return `<b data-cd="${days * 1440 + (first ? first.r.startMin : 0)}"></b>`;
  }

  function renderNow(tt, info, d) {
    const box = el.querySelector('[data-now]');
    const mascot = mascotHTML(tt.appearance.mascot, 'small');
    const fmt = tt.settings.timeFormat;
    const line = (x) => { const ds = describe(tt, x.b); return `<span class="pill" style="--c:${ds.color}">${esc(ds.icon)} ${esc(ds.name)}</span>${ds.teacher ? ` <small>with ${esc(ds.teacher)}</small>` : ''}`; };
    let main = '', sub = '';
    if (info.state === 'off') {
      const nd = nextSchoolDay(tt, d);
      main = `<b>It's a rest day! 🌈</b>`;
      sub = nd ? `See you on ${esc(nd.day.name)} · starts in ${untilNext(tt, d, nd)}` : 'Enjoy your break!';
    } else if (info.state === 'before') {
      main = `<b>Good morning! ☀️</b> First up: ${line(info.blocks[0])}`;
      sub = `School starts in <b data-cd="${info.blocks[0].r.startMin}"></b>`;
    } else if (info.state === 'after') {
      const nd = nextSchoolDay(tt, d);
      main = '<b>Great job, little superstars! 🎉</b>';
      sub = nd ? `Next adventure: ${esc(nd.day.name)} · starts in ${untilNext(tt, d, nd)}` : 'School is done for today!';
    } else if (info.current) {
      main = `<span class="now-tag">Now</span> ${line(info.current)}`;
      sub = `Ends in <b data-cd="${info.current.r.endMin}"></b>`
        + (info.next ? ` · Next: ${esc(describe(tt, info.next.b).icon)} ${esc(describe(tt, info.next.b).name)} at ${fmtTime(info.next.r.start, fmt)}` : ' · Last one today!');
    } else if (info.next) {
      main = `<b>Get ready!</b> Next: ${line(info.next)}`;
      sub = `Starts in <b data-cd="${info.next.r.startMin}"></b>`;
    }
    box.innerHTML = `${mascot}<div class="bubble"><div class="bubble-main">${main}</div><div class="bubble-sub">${sub}</div></div>`;
  }

  function announce(tt, info) {
    let msg;
    if (info.current) {
      const ds = describe(tt, info.current.b);
      msg = ds.message || (ds.kind === 'break' ? 'Break time! 🎈' : `${ds.name} time!`);
    } else if (info.state === 'during' && info.next) msg = 'Tidy up and get ready for the next adventure! 🧹';
    if (!msg) return;
    const bubble = el.querySelector('.dsp-now .bubble');
    if (bubble) {
      bubble.insertAdjacentHTML('beforeend', `<div class="bubble-extra">💬 ${esc(msg)}</div>`);
      bubbleUntil = Date.now() + 30000;
    }
    bounce(el.querySelector('.dsp-now .mascot'));
    sound.play('chime');
    const r = el.querySelector('.dsp-now')?.getBoundingClientRect();
    if (r && animationsOn()) sparkle(r.left + 40, r.top + r.height / 2, 10);
  }

  function celebrate(fromTransition) {
    try { if (sessionStorage.getItem(celebrateKey())) return; sessionStorage.setItem(celebrateKey(), '1'); } catch { /* ignore */ }
    if (!fromTransition) return;
    const c = el.querySelector('[data-celebrate]');
    if (c) { c.hidden = false; setTimeout(() => { c.hidden = true; }, 10000); }
    confetti({ count: 220, duration: 3500 });
    sound.play('celebrate');
  }

  function renderProgress(tt, info) {
    const box = el.querySelector('[data-progress]');
    if (info.state === 'off' || !info.blocks.length) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    const pct = Math.round(info.progress * 100);
    const span = info.dayEnd - info.dayStart;
    const markers = info.blocks.map((x) => {
      const ds = describe(tt, x.b);
      const left = ((x.r.startMin - info.dayStart) / span) * 100;
      const done = info.mins >= x.r.endMin;
      return `<span class="pm ${done ? 'done' : ''}" style="left:${left}%" title="${esc(ds.name)}">${esc(ds.icon)}</span>`;
    }).join('');
    const label = info.state === 'before' ? 'Our adventure is about to begin!'
      : info.state === 'after' ? '100% — what a day! 🏆' : `${pct}% of today's adventure done!`;
    box.innerHTML = `
      <div class="pg-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="School day progress">
        <div class="pg-fill" style="width:${pct}%"></div>
        ${markers}
        <span class="pg-walker" style="left:${pct}%">${tt.appearance.mascot === 'buddy' ? '💃' : esc(tt.appearance.mascot)}</span>
        <span class="pg-flag">🏁</span>
      </div>
      <div class="pg-label">${label}</div>`;
  }

  function renderBody(tt, info, d) {
    const body = el.querySelector('[data-body]');
    const settled = body.dataset.shown === mode; // only the first paint plays the pop-in
    body.dataset.shown = mode;
    if (mode === 'week') {
      body.innerHTML = gridHTML(tt, { now: d, info, cls: 'display-grid' });
      return;
    }
    let list = info.blocks;
    const todayDay = tt.days.find((x) => x.id === info.dayId);
    let heading = todayDay?.name || d.toLocaleDateString('en-GB', { weekday: 'long' });
    let viewInfo = info;
    if (info.state === 'off' || info.state === 'after') {
      const nd = nextSchoolDay(tt, d);
      if (nd) {
        list = dayItems(tt, nd.day.id);
        heading = nd.day.name;
        viewInfo = { mins: -1 };
      }
    }
    const fmt = tt.settings.timeFormat;
    const n = Math.max(1, list.length);
    const cols = n <= 6 ? n : n <= 14 ? Math.ceil(n / 2) : Math.ceil(n / 3);
    const rows = Math.ceil(n / cols);
    body.innerHTML = `<h2 class="today-heading">${esc(heading)}</h2>
      <ol class="today-path" style="--n:${list.length};--cols:${cols};--rows:${rows}">${list.map((x, i) => {
        const ds = describe(tt, x.b);
        const isNow = viewInfo.current?.b.id === x.b.id;
        const done = viewInfo.mins >= x.r.endMin;
        const isNext = !isNow && viewInfo.next?.b.id === x.b.id;
        const st = isNow ? 'now' : done ? 'done' : isNext ? 'next' : 'later';
        const pct = isNow ? Math.round(((viewInfo.mins - x.r.startMin) / (x.r.endMin - x.r.startMin)) * 100) : 0;
        const dragId = x.b.type === 'lesson' && !x.b.id.startsWith('brk_') ? ` data-block="${x.b.id}" data-span="1"` : '';
        return `<li class="today-card st-${st} k-${ds.kind}"${dragId} style="--c:${ds.color};--i:${i}">
          <div class="tc-time">${fmtTime(x.r.start, fmt)} – ${fmtTime(x.r.end, fmt)}</div>
          ${ds.kind === 'groups' ? `<div class="tc-groups">${blockInner(tt, x.b, ds, { full: true })}</div>` : `
            <div class="tc-icon">${esc(ds.icon)}</div>
            <div class="tc-name">${esc(ds.name)}</div>
            ${ds.teacher ? `<div class="tc-teacher">${esc(ds.teacher)}</div>` : ''}`}
          ${isNow ? `<span class="tc-badge">Now!</span><div class="tc-bar"><i style="width:${pct}%"></i></div>` : ''}
          ${isNext ? '<span class="tc-badge next">Up next</span>' : ''}
          ${done ? '<span class="tc-done" title="Done!">⭐</span>' : ''}
        </li>`;
      }).join('')}</ol>`;
    if (settled) body.querySelector('.today-path')?.classList.add('settled');
  }

  function updateCountdowns(info, d) {
    const secsNow = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
    el.querySelectorAll('[data-cd]').forEach((s) => { s.textContent = countdown(Number(s.dataset.cd) * 60 - secsNow); });
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
  const onFs = () => { const s = el.querySelector('[data-fs] span'); if (s) s.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; };
  const onMove = () => {
    const disp = el.querySelector('.display');
    if (!disp || opts.embedded) return;
    disp.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => disp.classList.add('idle'), 3500);
  };
  const onKey = (e) => {
    if (e.target.closest?.('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (opts.embedded) return;
    if (e.key === 'w') setMode('week');
    else if (e.key === 't') setMode('today');
    else if (e.key === 'f') toggleFullscreen();
  };

  const dnd = opts.draggable ? attachDisplayDnd(el) : null;
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('keydown', onKey);
  render();
  onMove();
  timer = setInterval(() => tick(false), 1000);
  // If the page opens after school, don't replay the celebration on every refresh.
  { const tt = opts.getTT(); if (tt && nowInfo(tt, now()).state === 'after') celebrate(false); }

  return {
    refresh,
    setMode,
    destroy() {
      clearInterval(timer); clearTimeout(idleTimer);
      dnd?.destroy();
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('keydown', onKey);
    },
  };
}
