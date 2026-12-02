import * as api from '../api.js';
import * as store from '../store.js';
import { esc, toast, confirmDialog, formDialog } from '../ui.js';
import { WEEK, uid } from '../shared/defaults.js';
import { LIMITS, validateTimetable } from '../shared/validate.js';
import { migrate } from '../shared/migrate.js';
import * as sound from '../sound.js';
import { insertPeriod, removePeriod, setPeriodDuration, duration, toMin, fromMin, fmtTime, setBreakColumn, lessonsInColumn } from '../shared/ops.js';
import { fmtDate, fmtClock } from '../display.js';
import { now, zoneList, deviceZone, zoneOffset, wallClock } from '../clock.js';
import { toggle, seg, downloadFile } from './common.js';

function tzPreview(tz) {
  const zone = tz === 'auto' ? deviceZone() : tz;
  const d = wallClock(new Date(), zone);
  const c = fmtClock(d, store.state.draft.settings.timeFormat);
  return `🕒 Right now it is <b>${esc(c.main)}${c.ap ? ` ${c.ap}` : ''}</b> on <b>${esc(fmtDate(d, 'short'))}</b> in ${esc(zone.replace(/_/g, ' '))} <span class="muted">(${esc(zoneOffset(zone))})</span>`;
}

export default {
  render(root, { navigate, shell }) {
    const tt = () => store.state.draft;
    function render() {
      const t = tt();
      const s = t.settings;
      const sample = now();
      const tz = s.timeZone || 'auto';
      const zones = zoneList();
      root.innerHTML = `
        <div class="page-head"><div><h1>⚙️ Settings</h1><p class="sub">App name, school day, sounds, formats, your account and timetable data.</p></div></div>

        <section class="card section-card">
          <h2>🏷️ App name</h2>
          <p class="sub">Shown on the login screen, in the sidebar and in the browser tab.</p>
          <form class="inline-form" data-app-form>
            <label class="field grow"><span class="sr-only">App name</span><input name="appName" value="${esc(store.state.appName)}" maxlength="40" required aria-label="App name"></label>
            <button type="submit" class="btn btn-primary btn-sm">💾 Save name</button>
          </form>
        </section>

        <section class="card section-card">
          <h2>📅 School days</h2>
          <div class="days-edit">${WEEK.map((w) => {
            const d = t.days.find((x) => x.id === w.id);
            return `<div class="day-row ${d ? 'on' : ''}">
              <label class="check"><input type="checkbox" data-day-on="${w.id}" ${d ? 'checked' : ''}> ${w.name}</label>
              <input data-day-name="${w.id}" value="${esc(d?.name || w.name)}" maxlength="20" ${d ? '' : 'disabled'} aria-label="Display name for ${w.name}">
              <input data-day-short="${w.id}" value="${esc(d?.short || w.short)}" maxlength="4" class="short" ${d ? '' : 'disabled'} aria-label="Short name for ${w.name}">
            </div>`;
          }).join('')}</div>
        </section>

        <section class="card section-card" id="bell">
          <h2>⏰ Bell times (periods)</h2>
          <p class="sub">${t.periods.length} periods · ${fmtTime(t.periods[0].start, s.timeFormat, true)} to ${fmtTime(t.periods[t.periods.length - 1].end, s.timeFormat, true)}</p>
          <div class="table-wrap"><table class="nice-table periods-table">
            <thead><tr><th>Label</th><th>Starts</th><th>Ends</th><th>Minutes</th><th>Break?</th><th><span class="sr-only">Actions</span></th></tr></thead>
            <tbody>${t.periods.map((p, i) => `
              <tr data-p="${i}">
                <td><input data-pf="label" value="${esc(p.label)}" maxlength="8" class="short" aria-label="Label"></td>
                <td><input type="time" data-pf="start" value="${p.start}" aria-label="Start"></td>
                <td><input type="time" data-pf="end" value="${p.end}" aria-label="End"></td>
                <td><input type="number" data-pf="dur" min="1" max="240" value="${duration(p)}" class="short" aria-label="Minutes"></td>
                <td><select data-pf="break" aria-label="Break for this period"><option value="">📖 Lessons</option>${t.breakTypes.map((b) => `<option value="${b.id}" ${b.id === p.breakId ? 'selected' : ''}>${esc(b.icon)} ${esc(b.name)}</option>`).join('')}</select></td>
                <td class="actions">
                  <button type="button" class="icon-btn" data-insert="${i}" title="Insert a period after this one" aria-label="Insert after" ${t.periods.length >= LIMITS.periods ? 'disabled' : ''}>＋</button>
                  <button type="button" class="icon-btn" data-remove="${i}" title="Remove this period" aria-label="Remove" ${t.periods.length <= 1 ? 'disabled' : ''}>🗑️</button>
                </td>
              </tr>`).join('')}</tbody>
          </table></div>
          <div class="row-btns">
            <button type="button" class="btn btn-ghost btn-sm" data-add-period ${t.periods.length >= LIMITS.periods ? 'disabled' : ''}>＋ Add period at the end</button>
            <label class="check"><input type="checkbox" data-shift checked> Shift later periods when a duration changes</label>
          </div>
        </section>

        <section class="card section-card">
          <h2>🌍 Time zone</h2>
          <p class="sub">The classroom clock, today's highlight and the countdowns all follow this time zone — even if this computer is set to a different country.</p>
          <div class="tz-row">
            <label class="field grow"><span>School time zone</span>
              <input list="tz-options" data-tz value="${esc(tz === 'auto' ? '' : tz)}" placeholder="This device's time zone (${esc(deviceZone())})" autocomplete="off" spellcheck="false">
              <datalist id="tz-options">${zones.map((z) => `<option value="${esc(z)}">${esc(z.replace(/_/g, ' '))}</option>`).join('')}</datalist>
            </label>
            <button type="button" class="btn btn-ghost btn-sm" data-tz-device>📍 Use this device's</button>
          </div>
          <p class="tz-preview" data-tz-preview>${tzPreview(tz)}</p>
        </section>

        <section class="card section-card">
          <h2>🕒 Formats & display</h2>
          <div class="field"><span>Time format</span>${seg('timeFormat', s.timeFormat, [['12', '12-hour (2:30 pm)'], ['24', '24-hour (14:30)']])}</div>
          <div class="form-grid">
            <label class="field"><span>Date format (display clock)</span><select data-set="dateFormat">${['long', 'short', 'us', 'dmy', 'iso'].map((f) => `<option value="${f}" ${f === s.dateFormat ? 'selected' : ''}>${esc(fmtDate(sample, f))}</option>`).join('')}</select></label>
            <label class="field"><span>Dates under day names</span><select data-dd>${[['none', 'Hide'], ['dd/mm', 'dd/mm (16/11)'], ['mm/dd', 'mm/dd (11/16)'], ['d mon', '16 Nov']].map(([v, l]) => `<option value="${v}" ${v === t.appearance.dayDates ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          </div>
          ${toggle('showTeacher', s.showTeacher, 'Show teacher names on cards')}
          ${toggle('showIcons', s.showIcons, 'Show subject icons on cards')}
          ${toggle('animations', s.animations, 'Playful animations', 'Bounces, sparkles and confetti. Turn off for a calmer screen.')}
          ${toggle('sound', s.sound !== false, 'Cute sounds', 'Little pops, swooshes and chimes when you click, move or swap things')}
          <div class="sound-row ${s.sound === false ? 'disabled' : ''}">
            <label class="field"><span>Volume: <b data-vol-label>${Math.round((s.volume ?? 0.5) * 100)}%</b></span>
              <input type="range" min="0" max="1" step="0.05" value="${s.volume ?? 0.5}" data-volume></label>
            <label class="field"><span>Sound style</span><select data-sound-style>
              <option value="theme" ${s.soundStyle === 'theme' ? 'selected' : ''}>🎨 Match the theme (${esc(sound.profileFor(tt()).label)})</option>
              ${sound.PROFILE_LIST.map(([id, p]) => `<option value="${id}" ${s.soundStyle === id ? 'selected' : ''}>${esc(p.emoji)} ${esc(p.label)}</option>`).join('')}
            </select></label>
            <button type="button" class="btn btn-ghost btn-sm" data-test-sound>🔊 Try it</button>
          </div>
          ${toggle('autosave', s.autosave, 'Auto-save', 'Saves (and shows on the classroom screen) a moment after every change. Turn off to save only when you press Save.')}
        </section>

        ${api.LOCAL ? `<section class="card section-card">
          <h2>📱 Your devices</h2>
          <p class="sub">To use this timetable on another device (pad, school PC, smartboard), open this <b>connection link</b> there once. Keep it private — it works like a key.</p>
          <div class="row-btns">
            <button type="button" class="btn btn-ghost btn-sm" data-copy-link>📋 Copy connection link</button>
            <button type="button" class="btn btn-ghost btn-sm danger-text" data-disconnect>🔌 Disconnect this device</button>
          </div>
        </section>` : ''}

        <section class="card section-card">
          <h2>🙋 My account</h2>
          <p>Signed in as <b>${esc(store.state.user.displayName)}</b> (<code>${esc(store.state.user.username)}</code>). You stay logged in on this device.</p>
          <button type="button" class="btn btn-ghost btn-sm" data-change-pw>✏️ Change name, username or PIN</button>
        </section>

        <section class="card section-card">
          <h2>🗂️ Timetable data</h2>
          ${api.LOCAL ? '<p class="sub">☁️ Your timetable is saved in your private GitHub storage, so every connected device sees the same one. <b>Export as file</b> makes an extra backup copy.</p>' : ''}
          <div class="data-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-export>⬇️ Export as file</button>
            <label class="btn btn-ghost btn-sm file-btn">⬆️ Import from file<input type="file" accept="application/json,.json" data-import hidden></label>
            <button type="button" class="btn btn-ghost btn-sm" data-duplicate>🪄 Duplicate this class</button>
            <button type="button" class="btn btn-ghost btn-sm" data-reset-tpl>📋 Reset to 3 C template</button>
            <button type="button" class="btn btn-danger btn-sm" data-delete ${store.state.list.length <= 1 ? 'disabled title="You need at least one timetable"' : ''}>🗑️ Delete this class</button>
          </div>
        </section>`;
    }

    const set = (fn, opts = {}) => store.mutate(fn, { source: 'settings', ...opts });
    const afterTimes = () => { if (store.state.status === 'invalid') toast(store.state.lastError, 'warn', 4500); };

    root.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.dayName || el.dataset.dayShort) {
        const id = el.dataset.dayName || el.dataset.dayShort;
        const key = el.dataset.dayName ? 'name' : 'short';
        if (!el.value.trim()) return;
        set((d) => { d.days.find((x) => x.id === id)[key] = el.value; }, { coalesce: `day-${id}-${key}` });
      } else if (el.dataset.volume !== undefined) {
        root.querySelector('[data-vol-label]').textContent = `${Math.round(el.value * 100)}%`;
        set((d) => { d.settings.volume = Number(el.value); }, { coalesce: 'volume' });
      } else if (el.dataset.pf === 'label') {
        const i = Number(el.closest('[data-p]').dataset.p);
        set((d) => { d.periods[i].label = el.value; }, { coalesce: `plabel-${i}` });
      }
    });

    root.addEventListener('change', async (e) => {
      const el = e.target;
      if (el.dataset.dayOn) {
        const id = el.dataset.dayOn;
        if (!el.checked) {
          if (tt().days.length <= 1) { el.checked = true; return toast('You need at least one school day.', 'warn'); }
          const n = tt().blocks.filter((b) => b.day === id).length;
          if (n && !(await confirmDialog(`Turning off <b>${WEEK.find((w) => w.id === id).name}</b> removes its ${n} card${n > 1 ? 's' : ''} from the timetable.`, { ok: 'Turn off', danger: true }))) { el.checked = true; return; }
          set((d) => { d.days = d.days.filter((x) => x.id !== id); d.blocks = d.blocks.filter((b) => b.day !== id); });
        } else {
          const w = WEEK.find((x) => x.id === id);
          set((d) => {
            d.days.push({ ...w });
            d.days.sort((a, b) => WEEK.findIndex((x) => x.id === a.id) - WEEK.findIndex((x) => x.id === b.id));
          });
        }
        render();
      } else if (el.dataset.pf === 'start' || el.dataset.pf === 'end') {
        const i = Number(el.closest('[data-p]').dataset.p);
        if (!el.value) return render();
        const shift = root.querySelector('[data-shift]').checked;
        set((d) => {
          const p = d.periods[i];
          const delta = toMin(el.value) - toMin(p[el.dataset.pf]);
          if (el.dataset.pf === 'start') {
            const len = duration(p);
            p.start = el.value;
            if (shift) p.end = fromMin(toMin(p.start) + len);
          } else p.end = el.value;
          if (shift) for (let k = i + 1; k < d.periods.length; k++) {
            d.periods[k].start = fromMin(toMin(d.periods[k].start) + delta);
            d.periods[k].end = fromMin(toMin(d.periods[k].end) + delta);
          }
        });
        render(); afterTimes();
      } else if (el.dataset.pf === 'break') {
        const i = Number(el.closest('[data-p]').dataset.p);
        const n = lessonsInColumn(tt(), i);
        if (el.value && !tt().periods[i].breakId && n && !(await confirmDialog(`This period has ${n} lesson${n > 1 ? 's' : ''}. Making it a break removes them (double lessons get shorter).`, { ok: 'Make it a break', danger: true }))) return render();
        set((d) => setBreakColumn(d, i, el.value || null));
        render();
      } else if (el.dataset.pf === 'dur') {
        const i = Number(el.closest('[data-p]').dataset.p);
        const m = Number(el.value);
        if (!Number.isInteger(m) || m < 1 || m > 240) { toast('Minutes must be between 1 and 240.', 'warn'); return render(); }
        set((d) => setPeriodDuration(d, i, m, root.querySelector('[data-shift]').checked));
        render(); afterTimes();
      } else if (el.dataset.tz !== undefined) {
        const v = el.value.trim();
        const zones = zoneList();
        const zone = !v ? 'auto' : zones.find((z) => z.toLowerCase() === v.toLowerCase().replace(/ /g, '_'));
        if (!zone) { toast('Please pick a time zone from the list (e.g. Asia/Bishkek).', 'warn', 4000); return render(); }
        set((d) => { d.settings.timeZone = zone; });
        render();
        toast(zone === 'auto' ? "Using this device's time zone 📍" : `Time zone set to ${zone.replace(/_/g, ' ')} 🌍`, 'success');
      } else if (el.dataset.soundStyle !== undefined) {
        set((d) => { d.settings.soundStyle = el.value; });
        sound.play('swap');
      } else if (el.dataset.set) {
        set((d) => { d.settings[el.dataset.set] = el.value; });
      } else if (el.dataset.dd !== undefined) {
        set((d) => { d.appearance.dayDates = el.value; });
      } else if (el.dataset.toggle) {
        set((d) => { d.settings[el.dataset.toggle] = el.checked; });
        if (el.dataset.toggle === 'autosave' && el.checked && store.state.dirty) store.save({ auto: true });
        if (el.dataset.toggle === 'sound') { root.querySelector('.sound-row')?.classList.toggle('disabled', !el.checked); if (el.checked) sound.play('pop'); }
      } else if (el.dataset.import !== undefined) {
        const file = el.files[0];
        el.value = '';
        if (!file) return;
        try {
          const data = JSON.parse(await file.text());
          const tt2 = migrate(data.timetable || data);
          const v = validateTimetable(tt2);
          if (!v.ok) return toast(`That file doesn't look right: ${v.errors[0]}`, 'error', 5000);
          if (!(await confirmDialog(`Replace this draft with <b>Class ${esc(tt2.className)}</b> from the file? You can undo with Ctrl+Z.`, { ok: 'Import' }))) return;
          store.replaceDraft(tt2);
          toast('Imported! 🎉 It is live on the classroom screen.', 'success');
        } catch { toast("That file isn't a valid timetable export.", 'error'); }
      }
    });

    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.testSound !== undefined) { sound.play('swap', { force: true }); setTimeout(() => sound.play('success', { force: true }), 350); return; }
      if (b.dataset.seg === 'timeFormat') { set((d) => { d.settings.timeFormat = b.dataset.value; }); render(); }
      else if (b.dataset.insert !== undefined || b.dataset.addPeriod !== undefined) {
        const at = b.dataset.insert !== undefined ? Number(b.dataset.insert) + 1 : tt().periods.length;
        set((d) => {
          const prev = d.periods[at - 1];
          const next = d.periods[at];
          const start = prev ? toMin(prev.end) : toMin(d.periods[0].start) - 30;
          let end = start + 30;
          if (next && end > toMin(next.start)) end = Math.max(start + 5, toMin(next.start));
          if (start < 0 || end > 23 * 60 + 59) return false;
          insertPeriod(d, at, { id: uid('p'), label: String(d.periods.length + 1), start: fromMin(start), end: fromMin(end) });
        });
        render(); afterTimes();
        root.querySelector(`[data-p="${at}"] input`)?.focus();
      } else if (b.dataset.remove !== undefined) {
        const i = Number(b.dataset.remove);
        const affected = tt().blocks.filter((x) => i >= x.start && i < x.start + x.span).length;
        if (affected && !(await confirmDialog(`Period ${esc(tt().periods[i].label)} has ${affected} card${affected > 1 ? 's' : ''} in it. Single-period cards there will be removed and longer ones shortened.`, { ok: 'Remove period', danger: true }))) return;
        set((d) => removePeriod(d, i));
        render();
      } else if (b.dataset.changePw !== undefined) {
        let saved = null;
        const v = await formDialog({
          title: '✏️ My account',
          fields: [
            { name: 'displayName', label: 'Your name', required: true, maxlength: 40, value: store.state.user.displayName },
            { name: 'username', label: 'Username', required: true, maxlength: 32, value: store.state.user.username, autocomplete: 'username' },
            { name: 'newPin', label: 'New PIN (leave empty to keep your PIN)', type: 'password', maxlength: 8, autocomplete: 'new-password', help: '4–8 numbers' },
            { name: 'newPin2', label: 'New PIN again', type: 'password', maxlength: 8, autocomplete: 'new-password' },
            { name: 'currentPin', label: 'Your current PIN (to confirm)', type: 'password', required: true, maxlength: 8, autocomplete: 'current-password' },
          ],
          submit: 'Save',
          validate: async (x) => {
            if (x.newPin && !/^\d{4,8}$/.test(x.newPin)) return 'Your new PIN must be 4–8 numbers.';
            if (x.newPin !== x.newPin2) return "The new PINs don't match.";
            try { saved = (await api.put('/api/me', x)).user; return ''; } catch (err) { return err.message; }
          },
        });
        if (v && saved) {
          Object.assign(store.state.user, saved);
          try { localStorage.setItem('tt-username', saved.username); } catch { /* ignore */ }
          const me = document.querySelector('.me-name');
          if (me) me.textContent = saved.displayName;
          render();
          toast(v.newPin ? 'Saved — your new PIN is ready 🔐' : 'Saved ✅', 'success');
        }
      } else if (b.dataset.export !== undefined) {
        const name = `timetable-${tt().className.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`;
        downloadFile(name, JSON.stringify({ app: 'little-stars-timetable', exportedAt: new Date().toISOString(), appName: store.state.appName, timetable: tt() }, null, 2));
        toast('Exported ⬇️', 'success');
      } else if (b.dataset.duplicate !== undefined) {
        const v = await formDialog({
          title: '🪄 Duplicate this class', submit: 'Duplicate',
          fields: [{ name: 'className', label: 'Name for the copy', required: true, maxlength: 40, value: `${tt().className} copy` }],
        });
        if (!v) return;
        try { await store.createTimetable('duplicate', v.className.trim(), store.state.currentId); toast(`Now editing Class ${v.className} ✨`, 'success'); }
        catch (err) { toast(err.message, 'error'); }
      } else if (b.dataset.copyLink !== undefined) {
        const { connectionLink } = await import('../localapi.js');
        const link = connectionLink();
        try { await navigator.clipboard.writeText(link); toast('Connection link copied — open it on your other device 📋', 'success', 4000); }
        catch { await formDialog({ title: '📋 Connection link', fields: [{ name: 'link', label: 'Copy this link', type: 'textarea', value: link }], submit: 'Done' }); }
      } else if (b.dataset.disconnect !== undefined) {
        if (!(await confirmDialog("Disconnect this device? The timetable stays safe in your GitHub storage — you'll just need the connection link again to use it here.", { ok: 'Disconnect', danger: true }))) return;
        await api.post('/api/disconnect');
        location.reload();
      } else if (b.dataset.tzDevice !== undefined) {
        set((d) => { d.settings.timeZone = 'auto'; });
        render();
        toast(`Using this device's time zone (${deviceZone()}) 📍`, 'success');
      } else if (b.dataset.resetTpl !== undefined) {
        if (!(await confirmDialog('Replace this timetable with the original Class 3 C template? The classroom screen will show it straight away. (You can press Undo afterwards.)', { ok: 'Reset', danger: true }))) return;
        try { await store.resetToTemplate(); toast('Reset to the template 📋', 'success'); } catch (err) { toast(err.message, 'error'); }
      } else if (b.dataset.delete !== undefined) {
        if (!(await confirmDialog(`Delete <b>Class ${esc(tt().className)}</b> for good? This can't be undone.`, { ok: 'Delete forever', danger: true }))) return;
        try { await store.deleteTimetable(store.state.currentId); toast('Class deleted'); navigate('#/home'); } catch (err) { toast(err.message, 'error'); }
      }
    });

    root.addEventListener('submit', async (e) => {
      if (!e.target.matches('[data-app-form]')) return;
      e.preventDefault();
      const name = e.target.appName.value.trim();
      if (!name) return toast('Please type a name.', 'warn');
      try {
        const r = await api.put('/api/app-settings', { appName: name });
        shell.setAppName(r.appName);
        sound.play('success');
        toast(`The app is now called “${r.appName}” ✨`, 'success');
      } catch (err) { sound.play('error'); toast(err.message, 'error'); }
    });

    render();
    return { onChange(evt) { if (evt.source !== 'settings') render(); } };
  },
};
