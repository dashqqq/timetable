// The app's clock. Returns "wall clock" Dates in the chosen time zone, so code can keep
// using getHours()/getDay() and get the right answer for the school's location.

const params = new URLSearchParams(location.search);
const override = params.get('now') ? new Date(params.get('now')) : null; // demo/testing: ?now=2026-12-03T10:40 (school time)
const t0 = Date.now();
let zone = 'auto';

export function setTimeZone(tz) { zone = isValidZone(tz) ? tz : 'auto'; }
export const timeZone = () => zone;
export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function isValidZone(tz) {
  if (!tz || tz === 'auto') return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

/** Wall-clock time in a zone, as a local Date (only its fields are meaningful). */
export function wallClock(date, tz) {
  if (!isValidZone(tz)) return new Date(date);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return new Date(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second, date.getMilliseconds());
}

export function now() {
  if (override && !isNaN(override)) return new Date(override.getTime() + (Date.now() - t0));
  return wallClock(new Date(), zone);
}

export function zoneList() {
  try { return Intl.supportedValuesOf('timeZone'); } catch { return [deviceZone(), 'UTC']; }
}

/** e.g. "UTC+06:00" for showing next to a zone name. */
export function zoneOffset(tz) {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date());
    return (p.find((x) => x.type === 'timeZoneName')?.value || '').replace('GMT', 'UTC') || 'UTC';
  } catch { return ''; }
}
