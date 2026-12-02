// Break Management: break types + fixed break columns (one block covering every day).
import * as store from '../store.js';
import { esc, toast, pickEmoji, colorField, confirmDialog, bounce, sparkle } from '../ui.js';
import { uid } from '../shared/defaults.js';
import { LIMITS } from '../shared/validate.js';
import { breakUsage, wireColorFields } from './common.js';
import {
  fmtTime, duration, setPeriodDuration, toMin, fromMin, setBreakColumn, insertBreakPeriod, lessonsInColumn, removePeriod,
} from '../shared/ops.js';

export default {
  render(root) {
    const tt = () => store.state.draft;

    function render() {
      const t = tt();
      const fmt = t.settings.timeFormat;
      const pLabel = (p, i) => `Period ${esc(p.label || i + 1)} · ${fmtTime(p.start, fmt)}–${fmtTime(p.end, fmt)}`;
      const normal = t.periods.map((p, i) => [p, i]).filter(([p]) => !p.breakId);
      const breakCols = t.periods.map((p, i) => [p, i]).filter(([p]) => p.breakId);
      const typeOpts = (sel) => t.breakTypes.map((b) => `<option value="${b.id}" ${b.id === sel ? 'selected' : ''}>${esc(b.icon)} ${esc(b.name)}</option>`).join('');
      root.innerHTML = `
        <div class="page-head">
          <div><h1>🍱 Break Management</h1><p class="sub">Each break is one big block covering the whole week. It stays put — lessons can't be dropped on it.</p></div>
          <button type="button" class="btn btn-primary" data-add ${t.breakTypes.length >= LIMITS.breakTypes ? 'disabled' : ''}>＋ New break type</button>
        </div>

        <section class="card section-card">
          <h2>🕒 Break times</h2>
          ${breakCols.length ? `<div class="table-wrap"><table class="nice-table">
            <thead><tr><th>Break</th><th>Period</th><th>Starts</th><th>Ends</th><th>Minutes</th><th><span class="sr-only">Actions</span></th></tr></thead>
            <tbody>${breakCols.map(([p, i]) => `
              <tr data-period="${i}">
                <td><select data-col-type aria-label="Break type">${typeOpts(p.breakId)}</select></td>
                <td><b>${esc(p.label || '—')}</b></td>
                <td><input type="time" data-pt="start" value="${p.start}" aria-label="Start time"></td>
                <td><input type="time" data-pt="end" value="${p.end}" aria-label="End time"></td>
                <td><input type="number" min="1" max="240" data-dur value="${duration(p)}" class="short" aria-label="Minutes"></td>
                <td class="actions">
                  <button type="button" class="btn btn-ghost btn-sm" data-unbreak title="Make this a normal lesson period again">📖 Make lesson period</button>
                  <button type="button" class="icon-btn" data-delcol title="Delete this period completely" aria-label="Delete period">🗑️</button>
                </td>
              </tr>`).join('')}</tbody></table></div>
            <label class="check"><input type="checkbox" data-shift checked> Shift later periods when a time or duration changes</label>`
            : '<p class="muted">No breaks yet — add one below.</p>'}

          <div class="add-break">
            <h3>＋ Add a break</h3>
            <div class="add-break-row">
              <label class="field"><span>Break</span><select data-new-type>${typeOpts(t.breakTypes[0]?.id)}</select></label>
              ${normal.length ? `<label class="field"><span>Turn this period into the break</span><select data-new-period>${normal.map(([p, i]) => `<option value="${i}">${pLabel(p, i)}</option>`).join('')}</select></label>
              <button type="button" class="btn btn-ghost btn-sm" data-set-col ${t.breakTypes.length ? '' : 'disabled'}>✅ Use this period</button>` : ''}
            </div>
            <div class="add-break-row">
              <label class="field"><span>…or insert a new break after</span><select data-ins-after>
                <option value="-1">Before the first period</option>
                ${t.periods.map((p, i) => `<option value="${i}" ${i === t.periods.length - 1 ? 'selected' : ''}>${pLabel(p, i)}</option>`).join('')}</select></label>
              <label class="field mins"><span>Minutes</span><input type="number" min="5" max="120" value="15" data-ins-mins></label>
              <button type="button" class="btn btn-ghost btn-sm" data-insert ${t.breakTypes.length && t.periods.length < LIMITS.periods ? '' : 'disabled'}>⏱️ Insert break</button>
            </div>
          </div>
        </section>

        <h2 class="section-title">🎨 Break types</h2>
        <div class="cards-grid">${t.breakTypes.map((b) => {
          const n = breakUsage(t, b.id);
          return `<article class="item-card break-card" style="--c:${b.color}" data-id="${b.id}">
            <div class="break-illus" aria-hidden="true"><span>${esc(b.icon)}</span></div>
            <div class="item-top">
              <button type="button" class="emoji-btn" data-emoji aria-label="Change icon for ${esc(b.name)}">${esc(b.icon)}</button>
              <div class="item-fields"><label class="field"><span>Name</span><input data-f="name" value="${esc(b.name)}" maxlength="30" required></label></div>
            </div>
            <div class="field"><span>Colour</span>${colorField('color', b.color, `Colour for ${b.name}`)}</div>
            <label class="field"><span>Cheer when it starts</span><input data-f="message" value="${esc(b.message || '')}" maxlength="120"></label>
            <footer class="item-foot"><span class="muted">${n ? `In ${n} period${n > 1 ? 's' : ''}` : 'Not on the timetable'}</span>
              <button type="button" class="btn btn-ghost btn-sm danger-text" data-delete>🗑️ Delete</button></footer>
          </article>`;
        }).join('')}</div>`;
    }

    const idOf = (el) => el.closest('[data-id]')?.dataset.id;
    const shifting = () => root.querySelector('[data-shift]')?.checked ?? true;
    const warnInvalid = () => { if (store.state.status === 'invalid') toast(store.state.lastError, 'warn', 4500); };

    async function confirmLessons(idx) {
      const n = lessonsInColumn(tt(), idx);
      if (!n) return true;
      return confirmDialog(`Period ${esc(tt().periods[idx].label)} has ${n} lesson${n > 1 ? 's' : ''} in it. They'll be removed (double lessons just get shorter).`, { ok: 'Make it a break', danger: true });
    }

    root.addEventListener('input', (e) => {
      const f = e.target.dataset.f;
      if (!f) return;
      const id = idOf(e.target);
      if (f === 'name' && !e.target.value.trim()) { e.target.setCustomValidity('Required'); e.target.reportValidity(); return; }
      e.target.setCustomValidity('');
      store.mutate((d) => { d.breakTypes.find((b) => b.id === id)[f] = e.target.value; }, { source: 'form', coalesce: `brk-${id}-${f}` });
    });
    wireColorFields(root, (name, value, field) => {
      const id = idOf(field);
      field.closest('.item-card').style.setProperty('--c', value);
      store.mutate((d) => { d.breakTypes.find((b) => b.id === id).color = value; }, { source: 'form', coalesce: `brk-${id}-color` });
    });

    root.addEventListener('change', (e) => {
      const row = e.target.closest('[data-period]');
      if (!row) return;
      const i = Number(row.dataset.period);
      if (e.target.dataset.colType !== undefined) {
        store.mutate((d) => { d.periods[i].breakId = e.target.value; }, { source: 'breaks' });
      } else if (e.target.dataset.dur !== undefined) {
        const m = Number(e.target.value);
        if (!Number.isInteger(m) || m < 1 || m > 240) { toast('Minutes must be between 1 and 240.', 'warn'); render(); return; }
        store.mutate((d) => setPeriodDuration(d, i, m, shifting()), { source: 'breaks' });
        toast(`Break is now ${m} minutes ⏱️`, 'success');
      } else if (e.target.dataset.pt) {
        const key = e.target.dataset.pt;
        const v = e.target.value;
        if (!v) return render();
        const shift = shifting();
        store.mutate((d) => {
          const p = d.periods[i];
          const delta = toMin(v) - toMin(p[key]);
          if (key === 'start') { const len = duration(p); p.start = v; if (shift) p.end = fromMin(toMin(v) + len); }
          else p.end = v;
          if (shift) for (let k = i + 1; k < d.periods.length; k++) {
            d.periods[k].start = fromMin(toMin(d.periods[k].start) + delta);
            d.periods[k].end = fromMin(toMin(d.periods[k].end) + delta);
          }
        }, { source: 'breaks' });
      }
      render();
      warnInvalid();
    });

    root.addEventListener('click', async (e) => {
      if (e.target.closest('[data-add]')) {
        const id = uid('br');
        store.mutate((d) => { d.breakTypes.push({ id, name: 'Play Time', icon: '🛝', color: '#e7d4fb', message: 'Off you go — play and have fun!' }); }, { source: 'form' });
        render();
        const card = root.querySelector(`[data-id="${id}"]`);
        card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        bounce(card);
        card?.querySelector('[data-f="name"]').select();
        return;
      }
      const em = e.target.closest('[data-emoji]');
      if (em) {
        const id = idOf(em);
        const v = await pickEmoji(em, tt().breakTypes.find((b) => b.id === id).icon);
        if (v) { store.mutate((d) => { d.breakTypes.find((b) => b.id === id).icon = v; }, { source: 'form' }); render(); }
        return;
      }
      if (e.target.closest('[data-set-col]')) {
        const idx = Number(root.querySelector('[data-new-period]').value);
        const type = root.querySelector('[data-new-type]').value;
        if (!(await confirmLessons(idx))) return;
        store.mutate((d) => setBreakColumn(d, idx, type), { source: 'breaks' });
        render();
        sparkle(e.clientX, e.clientY);
        toast('Break added for every day 🎉', 'success');
        return;
      }
      if (e.target.closest('[data-insert]')) {
        const after = Number(root.querySelector('[data-ins-after]').value);
        const mins = Number(root.querySelector('[data-ins-mins]').value);
        const type = root.querySelector('[data-new-type]').value;
        if (!Number.isInteger(mins) || mins < 5 || mins > 120) return toast('Minutes must be between 5 and 120.', 'warn');
        const ok = store.mutate((d) => insertBreakPeriod(d, after, type, mins), { source: 'breaks' });
        if (ok === false) return toast("There's no room left in the day for that break.", 'warn');
        render();
        sparkle(e.clientX, e.clientY);
        toast('New break inserted — later periods moved back ⏱️', 'success');
        warnInvalid();
        return;
      }
      const row = e.target.closest('[data-period]');
      if (row && e.target.closest('[data-unbreak]')) {
        const i = Number(row.dataset.period);
        store.mutate((d) => setBreakColumn(d, i, null), { source: 'breaks' });
        render();
        toast('That period is free for lessons again 📖');
        return;
      }
      if (row && e.target.closest('[data-delcol]')) {
        const i = Number(row.dataset.period);
        if (tt().periods.length <= 1) return toast('You need at least one period.', 'warn');
        if (!(await confirmDialog('Delete this break period completely? Later periods keep their times.', { ok: 'Delete period', danger: true }))) return;
        store.mutate((d) => removePeriod(d, i), { source: 'breaks' });
        render();
        return;
      }
      const del = e.target.closest('[data-delete]');
      if (del) {
        const id = idOf(del);
        const b = tt().breakTypes.find((x) => x.id === id);
        const n = breakUsage(tt(), id);
        const ok = await confirmDialog(n ? `<b>${esc(b.name)}</b> is used in ${n} period${n > 1 ? 's' : ''}. Those periods become normal lesson periods.` : `Delete <b>${esc(b.name)}</b>?`, { ok: 'Delete', danger: true });
        if (!ok) return;
        store.mutate((d) => {
          d.breakTypes = d.breakTypes.filter((x) => x.id !== id);
          for (const p of d.periods) if (p.breakId === id) delete p.breakId;
        }, { source: 'breaks' });
        render();
        toast(`Deleted ${b.name}. Ctrl+Z to undo.`);
      }
    });

    render();
    return { onChange(evt) { if (evt.source !== 'form' && evt.source !== 'breaks') render(); } };
  },
};
