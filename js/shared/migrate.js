// Upgrades older timetable documents to the current format.
import { DEFAULT_SETTINGS, DEFAULT_APPEARANCE } from './defaults.js';
import { mergeAdjacent } from './ops.js';

export function migrate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  const tt = structuredClone(input);
  tt.settings = { ...DEFAULT_SETTINGS(), ...(tt.settings || {}) };
  tt.appearance = { ...DEFAULT_APPEARANCE(), ...(tt.appearance || {}) };

  // v1 stored breaks as per-day blocks; v2 makes each break a fixed period column.
  if (Array.isArray(tt.blocks) && Array.isArray(tt.periods)) {
    const breaks = tt.blocks.filter((b) => b && b.type === 'break');
    if (breaks.length) {
      const lessons = tt.blocks.filter((b) => !b || b.type !== 'break');
      tt.periods.forEach((p, i) => {
        if (!p || p.breakId) return;
        const here = breaks.filter((b) => i >= b.start && i < b.start + b.span);
        if (!here.length || lessons.some((b) => b && i >= b.start && i < b.start + b.span)) return;
        const counts = {};
        for (const b of here) counts[b.breakId] = (counts[b.breakId] || 0) + 1;
        p.breakId = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
      });
      tt.blocks = lessons;
    }
  }
  // v4: an empty column at the very end of the day (no lessons, not a break) just looks like a stray tile — drop it once.
  if ((tt.version || 0) < 4 && Array.isArray(tt.periods) && Array.isArray(tt.blocks)) {
    while (tt.periods.length > 1) {
      const last = tt.periods.length - 1;
      const p = tt.periods[last];
      if (p.breakId || tt.blocks.some((b) => b && last >= b.start && last < b.start + (b.span || 1))) break;
      tt.periods.pop();
    }
  }
  // The first moon theme used a yellow emoji; it now has its own silver Moon Buddy.
  if (tt.appearance.themeId === 'moon' && tt.appearance.mascot === '🌙') tt.appearance.mascot = 'moon';
  delete tt.messages; // motivational messages were removed
  if (Array.isArray(tt.blocks) && Array.isArray(tt.periods)) mergeAdjacent(tt);
  tt.version = 4;
  return tt;
}
