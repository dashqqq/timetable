// Pure timetable operations: time maths, occupancy, drag-and-drop planning and
// period/day edits. No DOM access, so they are testable from Node.
import { uid } from './defaults.js';

export const toMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
export const fromMin = (m) => {
  m = Math.max(0, Math.min(23 * 60 + 59, Math.round(m)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export function fmtTime(hhmm, format = '12', withAmPm = false) {
  const m = toMin(hhmm);
  let h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, '0');
  if (format === '24') return `${String(h).padStart(2, '0')}:${mm}`;
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${mm}${withAmPm ? ` ${ap}` : ''}`;
}
export const duration = (p) => toMin(p.end) - toMin(p.start);

export const findBlock = (tt, id) => tt.blocks.find((b) => b.id === id) || null;

export function blockRange(tt, b) {
  const s = tt.periods[b.start], e = tt.periods[b.start + b.span - 1];
  if (!s || !e) return null;
  return { start: s.start, end: e.end, startMin: toMin(s.start), endMin: toMin(e.end) };
}

export const isBreakCol = (tt, i) => !!tt.periods[i]?.breakId;

export function occupancy(tt, dayId, exclude = []) {
  const occ = tt.periods.map((p) => (p.breakId ? '#break' : null));
  for (const b of tt.blocks) {
    if (b.day !== dayId || exclude.includes(b.id)) continue;
    for (let i = b.start; i < b.start + b.span && i < occ.length; i++) occ[i] = b.id;
  }
  return occ;
}

export function canPlace(tt, dayId, start, span, exclude = []) {
  if (start < 0 || span < 1 || start + span > tt.periods.length) return false;
  const occ = occupancy(tt, dayId, exclude);
  for (let i = start; i < start + span; i++) if (occ[i]) return false;
  return true;
}

export function freeRunFrom(tt, dayId, idx, exclude = []) {
  const occ = occupancy(tt, dayId, exclude);
  let n = 0;
  for (let i = idx; i < occ.length && !occ[i]; i++) n++;
  return n;
}

export const blockAt = (tt, dayId, idx) =>
  tt.blocks.find((b) => b.day === dayId && idx >= b.start && idx < b.start + b.span) || null;

const overlaps = (a, b) => a.day === b.day && a.start < b.start + b.span && b.start < a.start + a.span;

/** The teacher who most often teaches a subject — used when dropping a new lesson. */
export function suggestTeacher(tt, subjectId) {
  const owner = (tt.teachers || []).find((t) => (t.subjectIds || []).includes(subjectId));
  if (owner) return owner.id;
  const counts = new Map();
  for (const b of tt.blocks) {
    const items = b.groups ? b.groups : [b];
    for (const g of items) if (g.subjectId === subjectId && g.teacherId) counts.set(g.teacherId, (counts.get(g.teacherId) || 0) + 1);
  }
  let best = null, max = 0;
  for (const [t, c] of counts) if (c > max) { best = t; max = c; }
  return best;
}

/**
 * Give a subject to a teacher (on = true) or take it away (on = false).
 * A subject has one teacher: assigning moves it from anyone else, and every lesson of that
 * subject (including split-class groups) switches to the new teacher.
 */
export function assignSubject(tt, teacherId, subjectId, on) {
  const teacher = tt.teachers.find((t) => t.id === teacherId);
  if (!teacher) return;
  for (const t of tt.teachers) t.subjectIds = (t.subjectIds || []).filter((x) => x !== subjectId);
  if (on) teacher.subjectIds.push(subjectId);
  for (const b of tt.blocks) {
    for (const g of (b.groups || [b])) {
      if (g.subjectId !== subjectId) continue;
      if (on) g.teacherId = teacherId;
      else if (g.teacherId === teacherId) g.teacherId = null;
    }
  }
}

function cellsFor(moves) {
  const cells = [];
  for (const m of moves) for (let i = m.start; i < m.start + m.span; i++) cells.push([m.day, i]);
  return cells;
}

/**
 * Work out what dropping something at a target cell would do.
 * drag:   { blockId, grabOffset } for an existing block, or { create: {type, subjectId|breakId} } from the tray.
 * target: { day, idx, overBlockId }
 * Returns { ok, kind, moves, create, replaceId, cells, note }.
 */
export function planDrop(tt, drag, target) {
  const P = tt.periods.length;
  const { day, idx } = target;
  if (!tt.days.some((d) => d.id === day) || !Number.isInteger(idx) || idx < 0 || idx >= P) {
    return { ok: false, cells: [], note: 'Drop it inside the timetable' };
  }
  if (isBreakCol(tt, idx)) return { ok: false, cells: [], breakCol: idx, note: "That's break time! 🍎" };

  if (drag.create) {
    const over = target.overBlockId ? findBlock(tt, target.overBlockId) : null;
    if (over) {
      return { ok: true, kind: 'replace', replaceId: over.id, create: drag.create, cells: cellsFor([over]), note: 'Swap in this subject' };
    }
    if (blockAt(tt, day, idx)) return { ok: false, cells: [[day, idx]], note: 'That spot is taken' };
    const create = { ...drag.create, day, start: idx, span: 1 };
    return { ok: true, kind: 'create', create, cells: cellsFor([create]), note: 'Pop it in here!' };
  }

  const b = findBlock(tt, drag.blockId);
  if (!b) return { ok: false, cells: [], note: '' };
  const mk = (kind, moves, note = '') => ({ ok: true, kind, moves, cells: cellsFor(moves), note });

  // Dragging ONE group out of a split class: swap just its subject + teacher with another class
  // (or with the other group of the same class). The cards themselves stay where they are.
  if (Number.isInteger(drag.groupIndex) && b.groups?.[drag.groupIndex]) {
    const o = target.overBlockId ? findBlock(tt, target.overBlockId) : null;
    if (!o) return { ok: false, cells: [], note: 'Drop on another class to swap just this one' };
    const oi = o.groups ? (Number.isInteger(target.overGroupIndex) ? target.overGroupIndex : 0) : null;
    if (o.id === b.id && (oi === null || oi === drag.groupIndex)) return { ok: true, kind: 'none', moves: [], cells: [], note: '' };
    return { ok: true, kind: 'swapContent', a: { id: b.id, g: drag.groupIndex }, b: { id: o.id, g: oi }, cells: cellsFor([o]), note: 'Swap just this one!' };
  }

  const overId = target.overBlockId && target.overBlockId !== b.id ? target.overBlockId : null;
  if (overId) {
    const o = findBlock(tt, overId);
    if (!o) return { ok: false, cells: [], note: '' };
    const ex = [b.id, o.id];
    if (o.span === b.span) {
      return mk('swap', [
        { id: b.id, day: o.day, start: o.start, span: b.span },
        { id: o.id, day: b.day, start: b.start, span: o.span },
      ], 'Swap places!');
    }
    const nb = { id: b.id, day: o.day, start: o.start, span: b.span };
    const no = { id: o.id, day: b.day, start: b.start, span: o.span };
    if (canPlace(tt, nb.day, nb.start, nb.span, ex) && canPlace(tt, no.day, no.start, no.span, ex) && !overlaps(nb, no)) {
      return mk('swap', [nb, no], 'Swap places!');
    }
    // Exchange footprints: each block adapts to the other's time slot.
    return mk('swap', [
      { id: b.id, day: o.day, start: o.start, span: o.span },
      { id: o.id, day: b.day, start: b.start, span: b.span },
    ], 'Swap & resize to fit');
  }

  const start = Math.max(0, Math.min(P - b.span, idx - (drag.grabOffset || 0)));
  if (canPlace(tt, day, start, b.span, [b.id])) {
    if (start === b.start && day === b.day) return { ok: true, kind: 'none', moves: [], cells: cellsFor([{ day, start, span: b.span }]), note: '' };
    return mk('move', [{ id: b.id, day, start, span: b.span }], 'Move here');
  }
  const run = freeRunFrom(tt, day, idx, [b.id]);
  if (run >= 1) {
    const span = Math.min(b.span, run);
    return mk('move', [{ id: b.id, day, start: idx, span }], span < b.span ? `Squeeze into ${span} period${span > 1 ? 's' : ''}` : 'Move here');
  }
  return { ok: false, cells: [[day, idx]], note: 'No room here' };
}

/** Apply a plan from planDrop. Returns the ids of blocks that changed. */
export function applyPlan(tt, plan) {
  if (!plan.ok) return [];
  const touched = [];
  if (plan.moves) for (const m of plan.moves) {
    const b = findBlock(tt, m.id);
    if (b) { b.day = m.day; b.start = m.start; b.span = m.span; touched.push(b.id); }
  }
  if (plan.kind === 'swapContent') {
    const pick = (x) => { const blk = findBlock(tt, x.id); return blk && (x.g === null ? blk : blk.groups?.[x.g]); };
    const A = pick(plan.a), B = pick(plan.b);
    if (A && B) {
      for (const k of ['subjectId', 'teacherId']) { const t = A[k]; A[k] = B[k]; B[k] = t; }
      touched.push(plan.a.id, plan.b.id);
    }
  }
  if (plan.kind === 'create') {
    const nb = newBlockFrom(tt, plan.create);
    tt.blocks.push(nb);
    touched.push(nb.id);
  }
  if (plan.kind === 'replace') {
    const b = findBlock(tt, plan.replaceId);
    if (b) {
      const nb = newBlockFrom(tt, plan.create);
      delete b.groups;
      Object.assign(b, { type: 'lesson', subjectId: nb.subjectId, teacherId: nb.teacherId });
      touched.push(b.id);
    }
  }
  return touched;
}

export function newBlockFrom(tt, c) {
  const base = { id: uid('b'), day: c.day, start: c.start ?? 0, span: c.span ?? 1 };
  return { ...base, type: 'lesson', subjectId: c.subjectId, teacherId: c.teacherId !== undefined ? c.teacherId : suggestTeacher(tt, c.subjectId) };
}

/** Maximum span a block could grow to without overlapping. */
export const maxSpan = (tt, b) => freeRunFrom(tt, b.day, b.start, [b.id]);

export function resizeBlock(tt, blockId, span) {
  const b = findBlock(tt, blockId);
  if (!b) return false;
  const s = Math.max(1, Math.min(span, maxSpan(tt, b)));
  if (s === b.span) return false;
  b.span = s;
  return true;
}

export function mergeWithNext(tt, blockId) {
  const b = findBlock(tt, blockId);
  if (!b) return false;
  const n = blockAt(tt, b.day, b.start + b.span);
  if (!n) return false;
  b.span += n.span;
  tt.blocks = tt.blocks.filter((x) => x.id !== n.id);
  return true;
}

const sameLesson = (a, b) => a.type === 'lesson' && b.type === 'lesson' && !a.groups && !b.groups
  && a.subjectId === b.subjectId && (a.teacherId ?? null) === (b.teacherId ?? null) && (a.note || '') === (b.note || '');

/** Joins neighbouring cards that are the same lesson (same subject, teacher and note) into one longer card. */
export function mergeAdjacent(tt) {
  let merged = 0;
  for (const day of new Set(tt.blocks.map((b) => b.day))) {
    const list = tt.blocks.filter((b) => b.day === day).sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1];
      if (a.start + a.span === b.start && sameLesson(a, b)) {
        a.span += b.span;
        tt.blocks = tt.blocks.filter((x) => x.id !== b.id);
        list.splice(i + 1, 1);
        i--;
        merged++;
      }
    }
  }
  return merged;
}

export function splitPeriods(tt, blockId) {
  const b = findBlock(tt, blockId);
  if (!b || b.span < 2) return false;
  for (let i = 1; i < b.span; i++) tt.blocks.push({ ...structuredClone(b), id: uid('b'), start: b.start + i, span: 1 });
  b.span = 1;
  return true;
}

export function splitGroups(tt, blockId) {
  const b = findBlock(tt, blockId);
  if (!b || b.type !== 'lesson' || b.groups) return false;
  b.groups = [
    { label: 'Group 1', subjectId: b.subjectId, teacherId: b.teacherId ?? null },
    { label: 'Group 2', subjectId: b.subjectId, teacherId: null },
  ];
  b.subjectId = null; b.teacherId = null;
  return true;
}

export function mergeGroups(tt, blockId) {
  const b = findBlock(tt, blockId);
  if (!b || !b.groups) return false;
  const g = b.groups.find((x) => x.subjectId) || b.groups[0];
  b.subjectId = g.subjectId || tt.subjects[0]?.id || null;
  b.teacherId = g.teacherId ?? null;
  delete b.groups;
  return true;
}

/** First free cell after a block (same day, then following days). */
export function nextFreeCell(tt, fromDay, fromIdx) {
  const di = Math.max(0, tt.days.findIndex((d) => d.id === fromDay));
  for (let k = 0; k < tt.days.length; k++) {
    const day = tt.days[(di + k) % tt.days.length].id;
    const occ = occupancy(tt, day);
    for (let i = k === 0 ? fromIdx : 0; i < occ.length; i++) if (!occ[i]) return { day, idx: i };
  }
  return null;
}

// ---- Periods & days -------------------------------------------------------

export function insertPeriod(tt, at, period) {
  tt.periods.splice(at, 0, period);
  for (const b of tt.blocks) {
    if (b.start >= at) b.start++;
    else if (b.start + b.span > at) b.span++;
  }
}

export function removePeriod(tt, idx) {
  tt.periods.splice(idx, 1);
  tt.blocks = tt.blocks.filter((b) => {
    if (b.start > idx) { b.start--; return true; }
    if (idx >= b.start && idx < b.start + b.span) { b.span--; return b.span > 0; }
    return true;
  });
}

/** Change a period's duration; optionally shift every later period by the same delta. */
export function setPeriodDuration(tt, idx, minutes, shiftLater) {
  const p = tt.periods[idx];
  const oldEnd = toMin(p.end);
  const newEnd = toMin(p.start) + Math.max(1, minutes);
  p.end = fromMin(newEnd);
  if (shiftLater) {
    const delta = newEnd - oldEnd;
    for (let i = idx + 1; i < tt.periods.length; i++) {
      tt.periods[i].start = fromMin(toMin(tt.periods[i].start) + delta);
      tt.periods[i].end = fromMin(toMin(tt.periods[i].end) + delta);
    }
  }
}

// ---- Break columns ---------------------------------------------------------

/** Groups consecutive periods with the same break into runs: [{breakId, start, span}]. */
export function breakRuns(tt) {
  const runs = [];
  tt.periods.forEach((p, i) => {
    if (!p.breakId) return;
    const last = runs[runs.length - 1];
    if (last && last.breakId === p.breakId && last.start + last.span === i) last.span++;
    else runs.push({ breakId: p.breakId, start: i, span: 1 });
  });
  return runs;
}

export const lessonsInColumn = (tt, idx) => tt.blocks.filter((b) => idx >= b.start && idx < b.start + b.span).length;

/** Turn a period into a break column (removing/trimming lessons there), or back into a normal period. */
export function setBreakColumn(tt, idx, breakId) {
  const p = tt.periods[idx];
  if (!p) return false;
  if (!breakId) { if (!p.breakId) return false; delete p.breakId; return true; }
  const keep = [];
  for (const b of tt.blocks) {
    const end = b.start + b.span - 1;
    if (idx < b.start || idx > end) { keep.push(b); continue; }
    if (b.span === 1) continue;
    if (idx === b.start) { b.start++; b.span--; keep.push(b); }
    else if (idx === end) { b.span--; keep.push(b); }
    else {
      keep.push({ ...structuredClone(b), id: uid('b'), start: idx + 1, span: end - idx });
      b.span = idx - b.start;
      keep.push(b);
    }
  }
  tt.blocks = keep;
  p.breakId = breakId;
  return true;
}

/** Insert a brand-new break period after `after` (−1 = at the start), pushing later periods back if needed. */
export function insertBreakPeriod(tt, after, breakId, minutes = 15) {
  const prev = tt.periods[after];
  const next = tt.periods[after + 1];
  const start = prev ? toMin(prev.end) : toMin(tt.periods[0].start) - minutes;
  const end = start + minutes;
  if (start < 0 || end > 23 * 60 + 59) return false;
  if (next && end > toMin(next.start)) {
    const delta = end - toMin(next.start);
    const lastEnd = toMin(tt.periods[tt.periods.length - 1].end) + delta;
    if (lastEnd > 23 * 60 + 59) return false;
    for (let k = after + 1; k < tt.periods.length; k++) {
      tt.periods[k].start = fromMin(toMin(tt.periods[k].start) + delta);
      tt.periods[k].end = fromMin(toMin(tt.periods[k].end) + delta);
    }
  }
  insertPeriod(tt, after + 1, { id: uid('p'), label: '', start: fromMin(start), end: fromMin(end), breakId });
  // A new column inside a multi-period lesson would split it; trim instead.
  for (const b of tt.blocks) if (after + 1 > b.start && after + 1 < b.start + b.span) setBreakColumn(tt, after + 1, breakId);
  return true;
}

/** Everything on a day's schedule (lessons + break columns) sorted by time: [{b, r}]. */
export function dayItems(tt, dayId) {
  const items = tt.blocks.filter((b) => b.day === dayId).map((b) => ({ b, r: blockRange(tt, b) }));
  for (const run of breakRuns(tt)) {
    const b = { id: `brk_${dayId}_${run.start}`, day: dayId, start: run.start, span: run.span, type: 'break', breakId: run.breakId };
    items.push({ b, r: blockRange(tt, b) });
  }
  return items.filter((x) => x.r).sort((a, b) => a.r.startMin - b.r.startMin);
}

// ---- Live "now" information -------------------------------------------------

const JS_DAYS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
export const weekdayId = (date) => JS_DAYS[date.getDay()];

export function nowInfo(tt, date) {
  const dayId = weekdayId(date);
  const mins = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  const isSchoolDay = tt.days.some((d) => d.id === dayId);
  const hasLessons = tt.blocks.some((b) => b.day === dayId);
  const blocks = isSchoolDay && hasLessons ? dayItems(tt, dayId) : [];
  const base = { dayId, isSchoolDay, mins, blocks, current: null, next: null, progress: 0 };
  if (!blocks.length) return { ...base, state: 'off' };
  const dayStart = blocks[0].r.startMin;
  const dayEnd = Math.max(...blocks.map((x) => x.r.endMin));
  const current = blocks.find((x) => mins >= x.r.startMin && mins < x.r.endMin) || null;
  const next = blocks.find((x) => x.r.startMin > mins) || null;
  const state = mins < dayStart ? 'before' : mins >= dayEnd ? 'after' : 'during';
  const progress = Math.max(0, Math.min(1, (mins - dayStart) / Math.max(1, dayEnd - dayStart)));
  return { ...base, state, current, next, dayStart, dayEnd, progress };
}

export function nextSchoolDay(tt, date) {
  for (let k = 1; k <= 7; k++) {
    const d = new Date(date);
    d.setDate(d.getDate() + k);
    const id = weekdayId(d);
    const day = tt.days.find((x) => x.id === id);
    if (day && tt.blocks.some((b) => b.day === id)) return { day, date: d };
  }
  return null;
}

/** Monday-based date of a weekday in the week containing `ref`. */
export function dateOfWeekday(dayId, ref = new Date()) {
  const order = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
  const refIdx = (ref.getDay() + 6) % 7;
  const d = new Date(ref);
  d.setDate(ref.getDate() - refIdx + order.indexOf(dayId));
  return d;
}

/** Name/icon/colour/teacher for rendering a block. */
export function describe(tt, b) {
  if (b.type === 'break') {
    const br = tt.breakTypes.find((x) => x.id === b.breakId) || { name: 'Break', icon: '☕', color: '#eeeeee', message: '' };
    return { kind: 'break', name: br.name, abbr: br.name, icon: br.icon, color: br.color, message: br.message, teacher: '' };
  }
  const subj = (id) => tt.subjects.find((s) => s.id === id) || { name: 'Lesson', abbr: '?', icon: '📌', color: '#eeeeee', message: '' };
  const teach = (id) => tt.teachers.find((t) => t.id === id)?.name || '';
  if (b.groups) {
    const groups = b.groups.map((g) => ({ ...subj(g.subjectId), label: g.label, teacher: teach(g.teacherId) }));
    return {
      kind: 'groups', groups,
      name: groups.map((g) => g.name).join(' / '), abbr: groups.map((g) => g.abbr).join(' / '),
      icon: groups[0].icon, color: groups[0].color, message: groups[0].message, teacher: groups.map((g) => g.teacher).filter(Boolean).join(' & '),
    };
  }
  const s = subj(b.subjectId);
  return { kind: 'lesson', name: s.name, abbr: s.abbr, icon: s.icon, color: s.color, message: s.message, teacher: teach(b.teacherId) };
}
