// Renders the weekly timetable grid (used by the builder, previews and the display).
import { esc } from './ui.js';
import { now } from './clock.js';
import { describe, fmtTime, dateOfWeekday, weekdayId, blockRange, breakRuns } from './shared/ops.js';

export function dayDateLabel(tt, dayId, ref = now()) {
  const f = tt.appearance.dayDates;
  if (!f || f === 'none') return '';
  const d = dateOfWeekday(dayId, ref);
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0');
  if (f === 'mm/dd') return `${mm}/${dd}`;
  if (f === 'd mon') return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${dd}/${mm}`;
}

export function blockInner(tt, b, d, { full = false } = {}) {
  const label = (x) => esc(full ? x.name : x.abbr);
  if (d.kind === 'groups') {
    return `<div class="b-groups">${d.groups.map((g) => `
      <div class="b-group" style="--c:${g.color}">
        <small class="b-glabel">${esc(g.label)}</small>
        <span class="b-main"><span class="b-icon">${esc(g.icon)}</span><span class="b-name">${label(g)}</span></span>
        ${g.teacher ? `<small class="b-teacher">${esc(g.teacher)}</small>` : ''}
      </div>`).join('')}</div>`;
  }
  return `<span class="b-icon">${esc(d.icon)}</span>
    <span class="b-name">${d.kind === 'break' ? esc(d.name) : label(d)}</span>
    ${d.teacher ? `<small class="b-teacher">${esc(d.teacher)}</small>` : ''}
    ${b.note ? `<small class="b-note">${esc(b.note)}</small>` : ''}`;
}

/**
 * opts: { editable, now: Date, info: nowInfo result, selectedId, cls }
 */
export function gridHTML(tt, opts = {}) {
  const fmt = tt.settings.timeFormat;
  const todayId = opts.now ? weekdayId(opts.now) : null;
  const info = opts.info;
  const P = tt.periods.length;
  let html = `<div class="tt-grid ${opts.editable ? 'editable' : ''} ${opts.cls || ''}" style="--cols:${P};--rows:${tt.days.length}" data-grid role="grid" aria-label="Weekly timetable for ${esc(tt.className)}">`;
  html += `<div class="tt-corner" style="grid-row:1;grid-column:1">${opts.corner || ''}</div>`;
  tt.periods.forEach((p, i) => {
    const nowCol = info?.state === 'during' && info.mins >= toM(p.start) && info.mins < toM(p.end);
    html += `<div class="tt-ph ${nowCol ? 'is-now' : ''}" style="grid-row:1;grid-column:${i + 2}" role="columnheader">
      <b>${esc(p.label)}</b><small>${fmtTime(p.start, fmt)}–${fmtTime(p.end, fmt)}</small></div>`;
  });
  tt.days.forEach((day, r) => {
    const row = r + 2;
    const isToday = day.id === todayId;
    html += `<div class="tt-dh ${isToday ? 'is-today' : ''}" style="grid-row:${row};grid-column:1" role="rowheader">
      <b>${esc(day.short)}</b><small>${esc(dayDateLabel(tt, day.id, opts.now || now()))}</small>${isToday ? '<i class="today-dot" title="Today"></i>' : ''}</div>`;
    for (let i = 0; i < P; i++) {
      if (tt.periods[i].breakId) continue;
      html += `<div class="tt-slot ${isToday ? 'is-today' : ''}" data-slot data-day="${day.id}" data-idx="${i}" style="grid-row:${row};grid-column:${i + 2}"
        ${opts.editable ? `tabindex="-1" aria-label="Empty: ${esc(day.name)} period ${esc(tt.periods[i].label)}"` : ''}></div>`;
    }
    for (const b of tt.blocks.filter((x) => x.day === day.id)) {
      const d = describe(tt, b);
      const rng = blockRange(tt, b);
      const cls = ['tt-block', `k-${d.kind}`];
      if (b.span > 1) cls.push('multi');
      if (opts.selectedId === b.id) cls.push('selected');
      if (isToday && info && rng) {
        if (info.current?.b.id === b.id) cls.push('is-now');
        else if (info.mins >= rng.endMin) cls.push('is-past');
        else if (info.next?.b.id === b.id) cls.push('is-next');
      }
      const label = `${d.name}${d.teacher ? ` with ${d.teacher}` : ''}, ${day.name} ${rng ? `${fmtTime(rng.start, fmt, true)} to ${fmtTime(rng.end, fmt, true)}` : ''}`;
      html += `<div class="${cls.join(' ')}" data-block="${b.id}" data-day="${day.id}" data-start="${b.start}" data-span="${b.span}"
        style="grid-row:${row};grid-column:${b.start + 2} / span ${b.span};--c:${d.color}"
        ${opts.editable ? 'tabindex="0" role="button"' : 'role="gridcell"'} aria-label="${esc(label)}">
        ${blockInner(tt, b, d)}
        ${cls.includes('is-now') ? '<span class="now-badge">NOW</span>' : ''}
        ${opts.editable ? '<span class="resize-handle" data-resize title="Drag to resize"></span>' : ''}
      </div>`;
    }
  });
  // Breaks: one tall, fixed block per break column covering every day.
  const todayIsSchool = todayId && tt.days.some((d) => d.id === todayId);
  for (const run of breakRuns(tt)) {
    const b = { id: `brk_${run.start}`, day: todayId, start: run.start, span: run.span, type: 'break', breakId: run.breakId };
    const d = describe(tt, b);
    const rng = blockRange(tt, b);
    const cls = ['tt-block', 'k-break', 'k-col'];
    if (todayIsSchool && info && rng && info.state !== 'off') {
      if (info.current?.b.type === 'break' && info.current.b.start === run.start) cls.push('is-now');
      else if (info.next?.b.type === 'break' && info.next.b.start === run.start) cls.push('is-next');
    }
    const label = `${d.name}, every day ${rng ? `${fmtTime(rng.start, fmt, true)} to ${fmtTime(rng.end, fmt, true)}` : ''}`;
    html += `<div class="${cls.join(' ')}" data-break-col="${run.start}" style="grid-row:2 / span ${tt.days.length};grid-column:${run.start + 2} / span ${run.span};--c:${d.color}"
      role="gridcell" aria-label="${esc(label)}" ${opts.editable ? `title="${esc(d.name)} — a fixed break. Change it in Break Management."` : ''}>
      <span class="b-icon">${esc(d.icon)}</span>
      <span class="b-name col-name">${esc(d.name)}</span>
      <span class="b-icon b-icon-end">${esc(d.icon)}</span>
      ${cls.includes('is-now') ? '<span class="now-badge">NOW</span>' : ''}
    </div>`;
  }
  html += '</div>';
  return html;
}

const toM = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
