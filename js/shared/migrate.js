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
  delete tt.messages; // motivational messages were removed
  if (Array.isArray(tt.blocks) && Array.isArray(tt.periods)) mergeAdjacent(tt);
  tt.version = 3;
  return tt;
}
