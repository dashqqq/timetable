import { esc } from '../ui.js';

export const subjectUsage = (tt, id) => tt.blocks.filter((b) => (b.groups ? b.groups.some((g) => g.subjectId === id) : b.subjectId === id)).length;
export const teacherUsage = (tt, id) => tt.blocks.filter((b) => (b.groups ? b.groups.some((g) => g.teacherId === id) : b.teacherId === id)).length;
export const breakUsage = (tt, id) => tt.periods.filter((p) => p.breakId === id).length;

export function toggle(name, checked, label, help = '') {
  return `<label class="toggle-row"><span class="toggle-text"><b>${label}</b>${help ? `<small>${help}</small>` : ''}</span>
    <span class="switch"><input type="checkbox" role="switch" data-toggle="${name}" ${checked ? 'checked' : ''}><i></i></span></label>`;
}

export function seg(name, value, options) {
  return `<div class="seg" role="group">${options.map(([v, l]) =>
    `<button type="button" class="seg-btn ${v === value ? 'on' : ''}" data-seg="${name}" data-value="${esc(v)}" aria-pressed="${v === value}">${l}</button>`).join('')}</div>`;
}

/** Wire colour pickers built with ui.colorField(). onColor(name, value, fieldEl). */
export function wireColorFields(root, onColor) {
  root.addEventListener('input', (e) => {
    if (e.target.type === 'color' && e.target.closest('[data-color-field]')) {
      const f = e.target.closest('[data-color-field]');
      f.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('sel', s.dataset.swatch === e.target.value));
      onColor(f.dataset.colorField, e.target.value, f);
    }
  });
  root.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-swatch]');
    if (!sw) return;
    const f = sw.closest('[data-color-field]');
    f.querySelector('input[type=color]').value = sw.dataset.swatch;
    f.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('sel', s === sw));
    onColor(f.dataset.colorField, sw.dataset.swatch, f);
  });
}

export function downloadFile(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
