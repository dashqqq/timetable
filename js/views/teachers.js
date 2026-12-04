import * as store from '../store.js';
import { esc, toast, pickEmoji, confirmDialog, bounce } from '../ui.js';
import { uid } from '../shared/defaults.js';
import { LIMITS } from '../shared/validate.js';
import { teacherUsage } from './common.js';
import { blockRange, assignSubject } from '../shared/ops.js';
import * as sound from '../sound.js';

function teacherStats(tt, id) {
  const subjects = new Set();
  let minutes = 0;
  for (const b of tt.blocks) {
    const items = b.groups || (b.type === 'lesson' ? [b] : []);
    const mine = items.filter((g) => g.teacherId === id);
    if (!mine.length) continue;
    mine.forEach((g) => { const s = tt.subjects.find((x) => x.id === g.subjectId); if (s) subjects.add(`${s.icon} ${s.name}`); });
    const r = blockRange(tt, b);
    if (r) minutes += r.endMin - r.startMin;
  }
  return { subjects: [...subjects], minutes };
}

export default {
  render(root) {
    const tt = () => store.state.draft;
    function render() {
      const t = tt();
      root.innerHTML = `
        <div class="page-head">
          <div><h1>👩‍🏫 Teachers</h1><p class="sub">Everyone who teaches this class. Renaming a teacher updates every card.</p></div>
          <button type="button" class="btn btn-primary" data-add ${t.teachers.length >= LIMITS.teachers ? 'disabled' : ''}>＋ New teacher</button>
        </div>
        <div class="cards-grid">${t.teachers.map((x) => {
          const st = teacherStats(t, x.id);
          const n = teacherUsage(t, x.id);
          return `<article class="item-card teacher-card" data-id="${x.id}">
            <div class="item-top">
              <button type="button" class="emoji-btn" data-emoji title="Change avatar" aria-label="Change avatar for ${esc(x.name)}">${esc(x.avatar || '🙂')}</button>
              <div class="item-fields"><label class="field"><span>Name</span><input data-f="name" value="${esc(x.name)}" maxlength="40" required></label></div>
            </div>
            <div class="teacher-stats">
              <span class="stat-chip">📅 ${n} lesson${n === 1 ? '' : 's'} a week</span>
              <span class="stat-chip">⏱️ ${Math.floor(st.minutes / 60)}h ${st.minutes % 60}m</span>
            </div>
            <div class="assign">
              <div class="assign-h">✨ Teaches <small>tap to give or take a subject</small></div>
              <div class="assign-chips">${t.subjects.map((s, i) => {
                const mine = (x.subjectIds || []).includes(s.id);
                const other = !mine && t.teachers.find((y) => (y.subjectIds || []).includes(s.id));
                return `<button type="button" class="chip ${mine ? 'on' : ''}" style="--c:${s.color};--i:${i}" data-assign="${s.id}" aria-pressed="${mine}" title="${other ? `Currently ${esc(other.name)} — tap to move it here` : ''}">${mine ? '✓ ' : ''}${esc(s.icon)} ${esc(s.abbr)}${other ? `<small class="assign-by">${esc(other.avatar || '🙂')}</small>` : ''}</button>`;
              }).join('') || '<span class="muted">Add subjects first</span>'}</div>
            </div>
            <div class="teacher-subjects">${st.subjects.map((s) => `<span class="tag">${esc(s)}</span>`).join('') || '<span class="muted">No lessons yet</span>'}</div>
            <footer class="item-foot"><span></span><button type="button" class="btn btn-ghost btn-sm danger-text" data-delete>🗑️ Delete</button></footer>
          </article>`;
        }).join('')}</div>`;
    }
    const idOf = (el) => el.closest('[data-id]')?.dataset.id;
    root.addEventListener('input', (e) => {
      if (e.target.dataset.f !== 'name') return;
      const id = idOf(e.target);
      const v = e.target.value;
      if (!v.trim()) { e.target.setCustomValidity('Required'); e.target.reportValidity(); return; }
      e.target.setCustomValidity('');
      store.mutate((d) => { d.teachers.find((x) => x.id === id).name = v; }, { source: 'form', coalesce: `teach-${id}` });
    });
    root.addEventListener('click', async (e) => {
      if (e.target.closest('[data-add]')) {
        const id = uid('t');
        store.mutate((d) => { d.teachers.push({ id, name: 'New teacher', avatar: '🙂' }); }, { source: 'form' });
        render();
        const card = root.querySelector(`[data-id="${id}"]`);
        card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        bounce(card);
        card?.querySelector('input').select();
        return;
      }
      const as = e.target.closest('[data-assign]');
      if (as) {
        const id = idOf(as), sid = as.dataset.assign;
        const on = as.getAttribute('aria-pressed') !== 'true';
        store.mutate((d) => assignSubject(d, id, sid, on), { source: 'form' });
        render();
        const again = root.querySelector(`[data-id="${id}"] [data-assign="${sid}"]`);
        bounce(again);
        sound.play(on ? 'pop' : 'soft');
        return;
      }
      const em = e.target.closest('[data-emoji]');
      if (em) {
        const id = idOf(em);
        const v = await pickEmoji(em, tt().teachers.find((x) => x.id === id).avatar);
        if (v) { store.mutate((d) => { d.teachers.find((x) => x.id === id).avatar = v; }, { source: 'form' }); em.textContent = v; bounce(em); }
        return;
      }
      const del = e.target.closest('[data-delete]');
      if (del) {
        const id = idOf(del);
        const x = tt().teachers.find((y) => y.id === id);
        const n = teacherUsage(tt(), id);
        const ok = await confirmDialog(n ? `<b>${esc(x.name)}</b> teaches ${n} lesson${n > 1 ? 's' : ''}. Those lessons will stay, just without a teacher.` : `Delete <b>${esc(x.name)}</b>?`, { ok: 'Delete', danger: true });
        if (!ok) return;
        store.mutate((d) => {
          d.teachers = d.teachers.filter((y) => y.id !== id);
          for (const b of d.blocks) {
            if (b.teacherId === id) b.teacherId = null;
            if (b.groups) for (const g of b.groups) if (g.teacherId === id) g.teacherId = null;
          }
        }, { source: 'form' });
        render();
        toast(`Deleted ${x.name}. Ctrl+Z to undo.`);
      }
    });
    render();
    return { onChange(evt) { if (evt.source !== 'form') render(); } };
  },
};
