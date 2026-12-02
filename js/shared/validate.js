// Structural validation for a timetable document. Used by the server before
// persisting and by the browser before saving / importing.
import { WEEK } from './defaults.js';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const IMG = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

export const LIMITS = { periods: 20, subjects: 100, teachers: 100, breakTypes: 30, groups: 4, messages: 60, customThemes: 30 };
export const CORNERS = ['sharp', 'round', 'bubbly'];
export const CARD_STYLES = ['soft', 'flat', 'sticker', 'outline'];

const str = (v, max, min = 0) => typeof v === 'string' && v.length <= max && v.trim().length >= min;
const optStr = (v, max) => v === undefined || v === null || str(v, max);
const toMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));

export function validateTimetable(tt) {
  const errors = [];
  const fail = (m) => { if (errors.length < 25) errors.push(m); };
  if (!tt || typeof tt !== 'object' || Array.isArray(tt)) return { ok: false, errors: ['Timetable data is missing or malformed.'] };

  if (!str(tt.className, 40, 1)) fail('Class name is required (max 40 characters).');
  if (!optStr(tt.schoolName, 80)) fail('School name is too long (max 80 characters).');
  if (typeof tt.logo !== 'string' || tt.logo.length > 420000) fail('School logo is too large (max ~300 KB).');
  else if (tt.logo.startsWith('data:') && !IMG.test(tt.logo)) fail('Logo must be a PNG, JPG, GIF, WEBP or SVG image.');
  else if (!tt.logo.startsWith('data:') && tt.logo.length > 16) fail('Logo emoji is too long.');

  // Days
  const weekIds = new Set(WEEK.map((d) => d.id));
  const dayIds = new Set();
  if (!Array.isArray(tt.days) || tt.days.length < 1 || tt.days.length > 7) fail('Choose between 1 and 7 school days.');
  else for (const d of tt.days) {
    if (!d || !weekIds.has(d.id) || dayIds.has(d.id)) { fail('A school day is invalid or repeated.'); continue; }
    dayIds.add(d.id);
    if (!str(d.name, 20, 1)) fail(`Day name for "${d.id}" must be 1–20 characters.`);
    if (!str(d.short, 4, 1)) fail(`Short day name for "${d.name}" must be 1–4 characters.`);
  }

  // Periods
  const P = Array.isArray(tt.periods) ? tt.periods.length : 0;
  if (!Array.isArray(tt.periods) || P < 1 || P > LIMITS.periods) fail(`Use between 1 and ${LIMITS.periods} periods.`);
  else {
    const ids = new Set();
    let prevEnd = -1;
    tt.periods.forEach((p, i) => {
      const name = `Period ${p?.label || i + 1}`;
      if (!p || !ID.test(p.id) || ids.has(p.id)) return fail(`${name} has an invalid id.`);
      ids.add(p.id);
      if (!str(p.label, 8)) fail(`${name}: label must be at most 8 characters.`);
      if (!HHMM.test(p.start) || !HHMM.test(p.end)) return fail(`${name}: times must look like 09:30.`);
      const s = toMin(p.start), e = toMin(p.end);
      if (e <= s) fail(`${name}: end time must be after the start time.`);
      if (s < prevEnd) fail(`${name} starts before the previous period ends.`);
      prevEnd = e;
    });
  }

  const checkList = (list, label, max, extra) => {
    const ids = new Set();
    if (!Array.isArray(list) || list.length > max) { fail(`${label}: at most ${max} allowed.`); return ids; }
    for (const item of list) {
      if (!item || !ID.test(item.id) || ids.has(item.id)) { fail(`${label}: an item has an invalid or duplicate id.`); continue; }
      ids.add(item.id);
      extra(item);
    }
    return ids;
  };
  const subjectIds = checkList(tt.subjects, 'Subjects', LIMITS.subjects, (s) => {
    if (!str(s.name, 40, 1)) fail('Every subject needs a name (max 40 characters).');
    if (!str(s.abbr, 12, 1)) fail(`Subject "${s.name}" needs a short name (max 12 characters).`);
    if (!str(s.icon, 16)) fail(`Subject "${s.name}" has an invalid icon.`);
    if (!COLOR.test(s.color)) fail(`Subject "${s.name}" has an invalid colour.`);
    if (!optStr(s.message, 120)) fail(`Subject "${s.name}" message is too long.`);
  });
  const teacherIds = checkList(tt.teachers, 'Teachers', LIMITS.teachers, (t) => {
    if (!str(t.name, 40, 1)) fail('Every teacher needs a name (max 40 characters).');
    if (!optStr(t.avatar, 16)) fail(`Teacher "${t.name}" has an invalid avatar.`);
  });
  const breakIds = checkList(tt.breakTypes, 'Breaks', LIMITS.breakTypes, (b) => {
    if (!str(b.name, 30, 1)) fail('Every break needs a name (max 30 characters).');
    if (!str(b.icon, 16)) fail(`Break "${b.name}" has an invalid icon.`);
    if (!COLOR.test(b.color)) fail(`Break "${b.name}" has an invalid colour.`);
    if (!optStr(b.message, 120)) fail(`Break "${b.name}" message is too long.`);
  });

  if (Array.isArray(tt.periods)) for (const p of tt.periods) {
    if (p && p.breakId != null && !breakIds.has(p.breakId)) fail(`Period ${p.label} uses a break type that no longer exists.`);
  }

  // Blocks
  if (!Array.isArray(tt.blocks) || tt.blocks.length > 7 * LIMITS.periods) fail('Too many timetable blocks.');
  else if (P > 0) {
    const ids = new Set();
    const occ = new Map();
    for (const b of tt.blocks) {
      if (!b || !ID.test(b.id) || ids.has(b.id)) { fail('A timetable block has an invalid id.'); continue; }
      ids.add(b.id);
      if (!dayIds.has(b.day)) { fail('A timetable block is on a day that is not in the week.'); continue; }
      if (!Number.isInteger(b.start) || !Number.isInteger(b.span) || b.start < 0 || b.span < 1 || b.start + b.span > P) {
        fail('A timetable block sits outside the periods of the day.'); continue;
      }
      if (b.type === 'lesson') {
        if (Array.isArray(b.groups)) {
          if (b.groups.length < 2 || b.groups.length > LIMITS.groups) fail(`Split classes need 2–${LIMITS.groups} groups.`);
          for (const g of b.groups) {
            if (!g || !str(g.label, 20)) fail('A group label is invalid (max 20 characters).');
            else {
              if (g.subjectId != null && !subjectIds.has(g.subjectId)) fail('A group uses a subject that no longer exists.');
              if (g.teacherId != null && !teacherIds.has(g.teacherId)) fail('A group uses a teacher that no longer exists.');
            }
          }
        } else {
          if (!subjectIds.has(b.subjectId)) fail('A lesson uses a subject that no longer exists.');
          if (b.teacherId != null && !teacherIds.has(b.teacherId)) fail('A lesson uses a teacher that no longer exists.');
        }
      } else fail('A timetable block has an unknown type.');
      if (!optStr(b.note, 60)) fail('A block note is too long (max 60 characters).');
      for (let i = b.start; i < b.start + b.span; i++) {
        if (tt.periods[i]?.breakId) { fail(`A lesson on ${b.day.toUpperCase()} sits inside break period ${tt.periods[i].label || i + 1}.`); break; }
        const key = `${b.day}:${i}`;
        if (occ.has(key)) { fail(`Two classes overlap on ${b.day.toUpperCase()} period ${i + 1}.`); break; }
        occ.set(key, b.id);
      }
    }
  }

  // Appearance / settings / messages
  const a = tt.appearance;
  if (!a || typeof a !== 'object') fail('Appearance settings are missing.');
  else {
    if (!str(a.themeId, 60, 1)) fail('Theme is invalid.');
    if (typeof a.fontScale !== 'number' || a.fontScale < 0.7 || a.fontScale > 1.6) fail('Text size must be between 70% and 160%.');
    if (!CORNERS.includes(a.corner)) fail('Corner style is invalid.');
    if (!CARD_STYLES.includes(a.cardStyle)) fail('Card style is invalid.');
    if (!str(a.font, 40, 1) || !str(a.pattern, 20, 1) || !str(a.mascot, 16, 1)) fail('Font, pattern or mascot is invalid.');
    if (!Array.isArray(a.customThemes) || a.customThemes.length > LIMITS.customThemes) fail('Too many custom themes.');
    else for (const t of a.customThemes) {
      if (!t || !ID.test(t.id) || !str(t.name, 40, 1) || !t.colors || typeof t.colors !== 'object'
        || !Object.values(t.colors).every((c) => COLOR.test(c))) fail('A custom theme is invalid.');
    }
  }
  if (!tt.settings || typeof tt.settings !== 'object') fail('Settings are missing.');
  else {
    if (!['12', '24'].includes(tt.settings.timeFormat)) fail('Time format is invalid.');
    const v = tt.settings.volume;
    if (v !== undefined && (typeof v !== 'number' || v < 0 || v > 1)) fail('Volume must be between 0 and 1.');
    const tz = tt.settings.timeZone;
    if (tz !== undefined && !(tz === 'auto' || (str(tz, 64, 1) && /^[A-Za-z0-9_+\-/]+$/.test(tz)))) fail('Time zone is invalid.');
    if (tt.settings.soundStyle !== undefined && !str(tt.settings.soundStyle, 20, 1)) fail('Sound style is invalid.');
  }
  return { ok: errors.length === 0, errors };
}
