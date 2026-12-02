// Tiny Web Audio synth: cute UI sounds whose character matches the theme.
// Everything is generated in the browser, so there are no audio files to load.

export const PROFILES = {
  rainbow: { label: 'Bubbly Pop', emoji: '🌈', wave: 'sine', root: 72, scale: [0, 4, 7, 12, 16], decay: 0.18, fx: 'pop' },
  clouds: { label: 'Soft Breeze', emoji: '☁️', wave: 'sine', root: 67, scale: [0, 2, 7, 9, 12], decay: 0.35, fx: 'soft' },
  garden: { label: 'Flower Pluck', emoji: '🌸', wave: 'triangle', root: 76, scale: [0, 2, 4, 7, 9], decay: 0.16, fx: 'pluck' },
  space: { label: 'Space Bloop', emoji: '🚀', wave: 'sine', root: 64, scale: [0, 3, 7, 10, 14], decay: 0.3, fx: 'sweep' },
  dino: { label: 'Dino Boing', emoji: '🦕', wave: 'triangle', root: 55, scale: [0, 5, 7, 12, 17], decay: 0.26, fx: 'boing' },
  teddy: { label: 'Cozy Hum', emoji: '🧸', wave: 'triangle', root: 60, scale: [0, 4, 7, 9, 12], decay: 0.3, fx: 'soft' },
  ocean: { label: 'Bubbles', emoji: '🌊', wave: 'sine', root: 69, scale: [0, 2, 4, 7, 9], decay: 0.16, fx: 'bubble' },
  candy: { label: 'Candy Pop', emoji: '🍭', wave: 'square', root: 79, scale: [0, 4, 7, 11, 12], decay: 0.1, fx: 'pop', gain: 0.32 },
  forest: { label: 'Wood Chimes', emoji: '🌳', wave: 'triangle', root: 62, scale: [0, 3, 5, 7, 10], decay: 0.22, fx: 'wood' },
  stars: { label: 'Twinkle Bells', emoji: '⭐', wave: 'sine', root: 84, scale: [0, 4, 7, 12, 16], decay: 0.5, fx: 'bell' },
};
export const PROFILE_LIST = Object.entries(PROFILES);

let ctx = null;
let master = null;
let enabled = true;
let volume = 0.5;
let profile = PROFILES.rainbow;
let lastPlay = 0;

export function profileFor(tt) {
  const style = tt?.settings?.soundStyle;
  if (style && style !== 'theme' && PROFILES[style]) return PROFILES[style];
  const themeId = tt?.appearance?.themeId;
  if (PROFILES[themeId]) return PROFILES[themeId];
  const custom = tt?.appearance?.customThemes?.find((t) => t.id === themeId);
  return PROFILES[custom?.soundStyle] || PROFILES.rainbow;
}

/** Called whenever the active timetable's appearance/settings change. */
export function configure(tt) {
  enabled = tt?.settings?.sound !== false;
  volume = typeof tt?.settings?.volume === 'number' ? tt.settings.volume : 0.5;
  profile = profileFor(tt);
  if (master) master.gain.value = volume;
}

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

const freqOf = (midi) => 440 * 2 ** ((midi - 69) / 12);
function noteFreq(p, step, octave = 0) {
  const n = p.scale.length;
  const oct = Math.floor(step / n) + octave;
  const idx = ((step % n) + n) % n;
  return freqOf(p.root + p.scale[idx] + oct * 12);
}

function voice(f, at, { dur, vol = 1, p = profile }) {
  const c = ctx;
  const t = c.currentTime + at;
  const d = dur ?? p.decay;
  const peak = 0.28 * vol * (p.gain ?? 1);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = p.wave;
  const attack = p.fx === 'soft' ? 0.025 : 0.006;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + d);
  const fq = osc.frequency;
  switch (p.fx) {
    case 'pop': fq.setValueAtTime(f * 0.75, t); fq.exponentialRampToValueAtTime(f, t + 0.03); break;
    case 'bubble': fq.setValueAtTime(f * 0.6, t); fq.exponentialRampToValueAtTime(f * 1.5, t + d); break;
    case 'boing': fq.setValueAtTime(f * 1.5, t); fq.exponentialRampToValueAtTime(f * 0.75, t + d); break;
    case 'sweep': fq.setValueAtTime(f, t); fq.exponentialRampToValueAtTime(f * 1.26, t + d); break;
    default: fq.setValueAtTime(f, t);
  }
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + attack + d + 0.05);

  // Extra sparkle for some styles.
  if (p.fx === 'bell' || p.fx === 'sweep' || p.fx === 'wood') {
    const o2 = c.createOscillator();
    const g2 = c.createGain();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(p.fx === 'bell' ? f * 2.76 : p.fx === 'wood' ? f * 3.2 : f * 1.006, t);
    const d2 = p.fx === 'sweep' ? d : d * 0.35;
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(peak * (p.fx === 'sweep' ? 0.6 : 0.35), t + 0.005);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.005 + d2);
    o2.connect(g2).connect(master);
    o2.start(t);
    o2.stop(t + d2 + 0.05);
  }
}

// Each sound is a little melody: [scale step, delay (s), options].
const SOUNDS = {
  click: [[4, 0, { dur: 0.07, vol: 0.45 }]],
  toggle: [[3, 0, { dur: 0.06, vol: 0.5 }], [5, 0.05, { dur: 0.06, vol: 0.4 }]],
  soft: [[2, 0, { dur: 0.12, vol: 0.5 }]],
  pop: [[2, 0, { vol: 0.7 }], [4, 0.06, { vol: 0.7 }]],
  pick: [[0, 0, { dur: 0.08, vol: 0.6 }], [2, 0.05, { dur: 0.1, vol: 0.6 }]],
  drop: [[2, 0, { vol: 0.75 }], [0, 0.07, { vol: 0.75 }]],
  swap: [[0, 0, { vol: 0.7 }], [2, 0.07, { vol: 0.7 }], [4, 0.14, { vol: 0.8 }]],
  stretch: [[0, 0, { vol: 0.6 }], [3, 0.08, { vol: 0.7 }]],
  delete: [[4, 0, { vol: 0.6 }], [2, 0.08, { vol: 0.6 }], [0, 0.16, { vol: 0.6, octave: -1 }]],
  error: [[1, 0, { vol: 0.6, octave: -1, dur: 0.16 }], [0, 0.12, { vol: 0.6, octave: -1, dur: 0.22 }]],
  success: [[0, 0], [1, 0.08], [2, 0.16], [3, 0.24], [4, 0.32, { dur: 0.5 }], [5, 0.4, { dur: 0.6 }]],
  theme: [[0, 0, { vol: 0.6 }], [2, 0.05, { vol: 0.6 }], [4, 0.1, { vol: 0.6 }], [5, 0.15, { vol: 0.7, dur: 0.4 }]],
  chime: [[4, 0, { dur: 0.6 }], [2, 0.28, { dur: 0.8 }]],
  celebrate: [[0, 0], [2, 0.1], [4, 0.2], [2, 0.3], [4, 0.4], [7, 0.5, { dur: 0.8 }], [5, 0.62], [9, 0.74, { dur: 1 }]],
};

/** play('swap'); opts.force plays even when sounds are turned off (for the "Try it" button). */
export function play(name, opts = {}) {
  if ((!enabled && !opts.force) || volume <= 0) return;
  const notes = SOUNDS[name];
  if (!notes) return;
  if ((name === 'click' || name === 'toggle') && performance.now() - lastPlay < 90) return; // a richer sound just played
  const c = audio();
  if (!c) return;
  lastPlay = performance.now();
  for (const [step, delay, o = {}] of notes) voice(noteFreq(profile, step, o.octave || 0), delay, o);
}

// A gentle click for every button, link-button, tab and toggle.
let installed = false;
export function install() {
  if (installed) return;
  installed = true;
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('button, a.btn, a.nav-item, a.tile, a.tray-link, [role=tab], .toggle-row, .check, summary');
    if (!el || el.closest('[data-sound="none"]') || el.disabled) return;
    play(el.matches('.toggle-row, .check') ? 'toggle' : 'click');
  });
}
