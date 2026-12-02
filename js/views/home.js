import * as store from '../store.js';
import { esc, toast, mascotHTML, bounce, sparkle, confirmDialog } from '../ui.js';
import { nowInfo, describe, fmtTime, nextSchoolDay, dayItems, breakRuns } from '../shared/ops.js';
import { now } from '../clock.js';
import { fmtDate, fmtClock } from '../display.js';

export default {
  render(root, { navigate, shell }) {
    function render() {
      const t = store.state.draft;
      const d = now();
      const h = d.getHours();
      const hello = h < 12 ? '🌞 Good morning' : h < 17 ? '🌈 Good afternoon' : '🌙 Good evening';
      const info = nowInfo(t, d);
      const lessons = t.blocks.filter((b) => b.type === 'lesson').length;
      const breaks = breakRuns(t).length * t.days.length;
      let list = info.blocks;
      let dayTitle = "Today's schedule";
      if (!list.length || info.state === 'after') {
        const nd = nextSchoolDay(t, d);
        if (nd) {
          dayTitle = `Next up: ${nd.day.name}`;
          list = dayItems(t, nd.day.id);
        }
      }
      const fmt = t.settings.timeFormat;

      root.innerHTML = `
        <section class="hero card">
          <button type="button" class="hero-mascot" aria-label="Pat the mascot">${mascotHTML(t.appearance.mascot, 'waving')}</button>
          <div class="hero-text">
            <h1>${hello}, ${esc(store.state.user.displayName)}!</h1>
            <p class="hero-cheer">${esc(fmtDate(d, t.settings.dateFormat))} · ${esc(fmtClock(d, t.settings.timeFormat).main)}${fmtClock(d, t.settings.timeFormat).ap ? ` ${fmtClock(d, t.settings.timeFormat).ap}` : ''}</p>
            <div class="hero-actions">
              <a class="btn btn-primary" href="#/builder">🧩 Open the builder</a>
              <button type="button" class="btn btn-ghost" data-open-display>📺 Open classroom screen</button>
            </div>
          </div>
        </section>

        <div class="stats">
          <div class="stat card"><span class="stat-icon">📖</span><b>${lessons}</b><small>lessons a week</small></div>
          <div class="stat card"><span class="stat-icon">📚</span><b>${t.subjects.length}</b><small>subjects</small></div>
          <div class="stat card"><span class="stat-icon">👩‍🏫</span><b>${t.teachers.length}</b><small>teachers</small></div>
          <div class="stat card"><span class="stat-icon">🍎</span><b>${breaks}</b><small>breaks a week</small></div>
        </div>

        <div class="home-grid">
          <section class="card section-card publish-card">
            <h2>🟢 Live on the classroom screen</h2>
            <p>Every change you make is saved and shown to the class straight away — no publishing needed.</p>
            <p class="muted">Made a mistake? Press <b>↶ Undo</b> (or Ctrl+Z) to go back.</p>
            <div class="row-btns">
              <a class="btn btn-ghost btn-sm" href="#/builder">🧩 Edit timetable</a>
              <button type="button" class="btn btn-primary btn-sm" data-open-display>📺 Open classroom screen</button>
            </div>
          </section>

          <section class="card section-card">
            <h2>🎒 ${esc(dayTitle)}</h2>
            ${list.length ? `<ol class="mini-day">${list.map((x) => {
              const ds = describe(t, x.b);
              const isNow = info.current?.b.id === x.b.id;
              return `<li class="${isNow ? 'now' : ''}" style="--c:${ds.color}"><span class="md-time">${fmtTime(x.r.start, fmt)}</span><span class="md-icon">${esc(ds.icon)}</span><span class="md-name">${esc(ds.name)}</span><small>${esc(ds.teacher)}</small>${isNow ? '<span class="tag">now</span>' : ''}</li>`;
            }).join('')}</ol>` : '<p class="muted">Nothing scheduled yet — open the builder to add lessons.</p>'}
          </section>

          <section class="card section-card">
            <h2>🏫 Your classes</h2>
            <ul class="class-list">${store.state.list.map((c) => `
              <li class="${c.id === store.state.currentId ? 'current' : ''}">
                <span class="cl-name">Class ${esc(c.id === store.state.currentId ? t.className : c.name)}</span>
                ${c.id === store.state.currentId ? '<span class="tag">editing</span>' : `<button type="button" class="btn btn-ghost btn-sm" data-open="${c.id}">Open</button>`}
              </li>`).join('')}</ul>
            <div class="row-btns"><button type="button" class="btn btn-ghost btn-sm" data-new>＋ New class timetable</button></div>
          </section>

          <section class="card section-card quick-links">
            <h2>✨ Quick links</h2>
            <div class="tiles">
              <a href="#/subjects" class="tile">📚<span>Subjects</span></a>
              <a href="#/teachers" class="tile">👩‍🏫<span>Teachers</span></a>
              <a href="#/themes" class="tile">🎨<span>Themes</span></a>
              <a href="#/breaks" class="tile">🍱<span>Breaks</span></a>
              <a href="#/settings" class="tile">⏰<span>Bell times</span></a>
              <a href="#/users" class="tile">👥<span>Accounts</span></a>
            </div>
          </section>
        </div>`;
    }
    root.addEventListener('click', async (e) => {
      const m = e.target.closest('.hero-mascot');
      if (m) { bounce(m.querySelector('.mascot')); sparkle(e.clientX, e.clientY, 10); return; }
      if (e.target.closest('[data-open-display]')) return shell.openDisplay();
      if (e.target.closest('[data-new]')) return shell.newTimetableDialog();
      const open = e.target.closest('[data-open]');
      if (open) {
        try { await store.loadTimetable(Number(open.dataset.open)); toast(`Now editing Class ${store.state.draft.className}`, 'success'); }
        catch (err) { toast(err.message, 'error'); }
      }
    });
    render();
    return { onChange: render };
  },
};
