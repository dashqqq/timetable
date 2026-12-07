import * as store from '../store.js';
import { esc, toast, pickEmoji, colorField, confirmDialog, bounce, PASTELS, avatarHTML } from '../ui.js';
import { uid } from '../shared/defaults.js';
import { LIMITS } from '../shared/validate.js';
import { subjectUsage, wireColorFields } from './common.js';
import { assignSubject } from '../shared/ops.js';
import * as sound from '../sound.js';

export default {
  render(root) {
    const tt = () => store.state.draft;
    function render() {
      const t = tt();
      root.innerHTML = `
        <div class="page-head">
          <div><h1>📚 Subjects</h1><p class="sub">Names, short names, icons, colours and the cheer shown when each lesson starts.</p></div>
          <button type="button" class="btn btn-primary" data-add ${t.subjects.length >= LIMITS.subjects ? 'disabled' : ''}>＋ New subject</button>
        </div>
        <div class="cards-grid">${t.subjects.map((s) => `
          <article class="item-card" style="--c:${s.color}" data-id="${s.id}">
            <div class="item-top">
              <button type="button" class="emoji-btn" data-emoji title="Change icon" aria-label="Change icon for ${esc(s.name)}">${esc(s.icon)}</button>
              <div class="item-fields">
                <label class="field"><span>Name</span><input data-f="name" value="${esc(s.name)}" maxlength="40" required></label>
                <label class="field"><span>Short name <small>(on cards)</small></span><input data-f="abbr" value="${esc(s.abbr)}" maxlength="12" required></label>
              </div>
            </div>
            <div class="field"><span>Colour</span>${colorField('color', s.color, `Colour for ${s.name}`)}</div>
            <div class="assign">
              <div class="assign-h">👩‍🏫 Taught by <small>tap a teacher to choose · tap again to clear</small></div>
              <div class="assign-chips">${t.teachers.map((x, i) => {
                const mine = (x.subjectIds || []).includes(s.id);
                return `<button type="button" class="chip ${mine ? 'on' : ''}" style="--i:${i}" data-assign="${x.id}" aria-pressed="${mine}">${mine ? '✓ ' : ''}<span class="mini-av">${avatarHTML(x.avatar)}</span> ${esc(x.name)}</button>`;
              }).join('') || '<span class="muted">Add a teacher first</span>'}</div>
            </div>
            <label class="field"><span>Cheer when it starts</span><input data-f="message" value="${esc(s.message || '')}" maxlength="120" placeholder="Math adventure begins!"></label>
            <footer class="item-foot"><span class="muted">${subjectUsage(t, s.id)} lesson${subjectUsage(t, s.id) === 1 ? '' : 's'} a week</span>
              <button type="button" class="btn btn-ghost btn-sm danger-text" data-delete>🗑️ Delete</button></footer>
          </article>`).join('')}
        </div>`;
    }
    const idOf = (el) => el.closest('[data-id]')?.dataset.id;

    root.addEventListener('input', (e) => {
      const f = e.target.dataset.f;
      if (!f) return;
      const id = idOf(e.target);
      const v = e.target.value;
      if ((f === 'name' || f === 'abbr') && !v.trim()) { e.target.setCustomValidity('Required'); e.target.reportValidity(); return; }
      e.target.setCustomValidity('');
      store.mutate((d) => { d.subjects.find((s) => s.id === id)[f] = v; }, { source: 'form', coalesce: `subj-${id}-${f}` });
    });
    wireColorFields(root, (name, value, field) => {
      const id = idOf(field);
      field.closest('.item-card').style.setProperty('--c', value);
      store.mutate((d) => { d.subjects.find((s) => s.id === id).color = value; }, { source: 'form', coalesce: `subj-${id}-color` });
    });
    root.addEventListener('click', async (e) => {
      if (e.target.closest('[data-add]')) {
        const id = uid('s');
        store.mutate((d) => {
          d.subjects.push({ id, name: 'New subject', abbr: 'New', icon: '⭐', color: PASTELS[d.subjects.length % PASTELS.length], message: '' });
        }, { source: 'form' });
        render();
        const card = root.querySelector(`[data-id="${id}"]`);
        card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        bounce(card);
        card?.querySelector('[data-f="name"]').select();
        return;
      }
      const as = e.target.closest('[data-assign]');
      if (as) {
        const sid = idOf(as), tid = as.dataset.assign;
        const on = as.getAttribute('aria-pressed') !== 'true';
        store.mutate((d) => assignSubject(d, tid, sid, on), { source: 'form' });
        render();
        bounce(root.querySelector(`[data-id="${sid}"] [data-assign="${tid}"]`));
        sound.play(on ? 'pop' : 'soft');
        return;
      }
      const emojiBtn = e.target.closest('[data-emoji]');
      if (emojiBtn) {
        const id = idOf(emojiBtn);
        const s = tt().subjects.find((x) => x.id === id);
        const v = await pickEmoji(emojiBtn, s.icon);
        if (v) { store.mutate((d) => { d.subjects.find((x) => x.id === id).icon = v; }, { source: 'form' }); emojiBtn.textContent = v; bounce(emojiBtn); }
        return;
      }
      const del = e.target.closest('[data-delete]');
      if (del) {
        const id = idOf(del);
        const s = tt().subjects.find((x) => x.id === id);
        const used = subjectUsage(tt(), id);
        const ok = await confirmDialog(used
          ? `<b>${esc(s.name)}</b> is used in ${used} lesson${used > 1 ? 's' : ''}. Deleting it also removes those lessons from the timetable (split groups just lose this subject).`
          : `Delete <b>${esc(s.name)}</b>?`, { ok: 'Delete', danger: true });
        if (!ok) return;
        store.mutate((d) => {
          d.subjects = d.subjects.filter((x) => x.id !== id);
          d.blocks = d.blocks.filter((b) => b.groups || b.subjectId !== id);
          for (const b of d.blocks) if (b.groups) for (const g of b.groups) if (g.subjectId === id) g.subjectId = null;
        }, { source: 'form' });
        render();
        toast(`Deleted ${s.name}. Ctrl+Z to undo.`);
      }
    });
    render();
    return { onChange(evt) { if (evt.source !== 'form') render(); } };
  },
};
