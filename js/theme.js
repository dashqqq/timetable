// Theme library + applying appearance settings to the page.
import { esc } from './ui.js';
import * as sound from './sound.js';
import { setTimeZone } from './clock.js';
import { DEFAULT_APPEARANCE, DEFAULT_SETTINGS } from './shared/defaults.js';

export const THEMES = [
  { id: 'rainbow', name: 'Pastel Rainbow', emoji: '🌈', font: 'Fredoka', mascot: 'buddy', pattern: 'dots', decor: ['🌈', '⭐', '☁️', '💖', '✨'],
    colors: { bg: '#fff6fb', bg2: '#eef6ff', surface: '#ffffff', ink: '#4b3f6b', muted: '#8f86a8', primary: '#ff8fb7', accent: '#7cc8ff', accent2: '#ffd36e' } },
  { id: 'moon', name: 'Moonlight', emoji: '🌙', font: 'Quicksand', mascot: 'moon', pattern: 'moons', decor: ['🌙', '✨', '⭐', '☁️', '🌟'], dark: true,
    colors: { bg: '#0a1822', bg2: '#173a4d', surface: '#13293a', ink: '#e9f4ff', muted: '#98b4cb', primary: '#418ad4', accent: '#bfe4ff', accent2: '#dfe9f5' } },
  { id: 'clouds', name: 'Dreamy Clouds', emoji: '☁️', font: 'Quicksand', mascot: '🐑', pattern: 'clouds', decor: ['☁️', '🌤️', '🎈', '✨', '🪁'],
    colors: { bg: '#eef5ff', bg2: '#fbf1ff', surface: '#ffffff', ink: '#3d4a6b', muted: '#7d88a8', primary: '#8bb4ff', accent: '#c4a3ff', accent2: '#ffd6a5' } },
  { id: 'garden', name: 'Flower Garden', emoji: '🌸', font: 'Fredoka', mascot: '🐝', pattern: 'flowers', decor: ['🌸', '🌼', '🦋', '🌷', '🐞'],
    colors: { bg: '#fff5f7', bg2: '#f1fbea', surface: '#ffffff', ink: '#4f3a4b', muted: '#957f90', primary: '#f78fb3', accent: '#7fcf8a', accent2: '#ffd166' } },
  { id: 'space', name: 'Space Adventure', emoji: '🚀', font: 'Baloo 2', mascot: '🚀', pattern: 'stars', decor: ['🪐', '⭐', '🌙', '☄️', '🛸'], dark: true,
    colors: { bg: '#1e1b4d', bg2: '#3b2b70', surface: '#2c2964', ink: '#f3f0ff', muted: '#b9b3e8', primary: '#a594ff', accent: '#5ee0d8', accent2: '#ffd36e' } },
  { id: 'dino', name: 'Dinosaur World', emoji: '🦕', font: 'Baloo 2', mascot: '🦕', pattern: 'leaves', decor: ['🦕', '🦖', '🌋', '🌿', '🥚'],
    colors: { bg: '#f3fbe6', bg2: '#fff3da', surface: '#ffffff', ink: '#3f4a2f', muted: '#7f8a6c', primary: '#76c27a', accent: '#f4a261', accent2: '#ffd166' } },
  { id: 'teddy', name: 'Teddy Bear Classroom', emoji: '🧸', font: 'Nunito', mascot: '🧸', pattern: 'hearts', decor: ['🧸', '🍯', '🎀', '🧁', '💛'],
    colors: { bg: '#fdf5ec', bg2: '#f7ebdf', surface: '#fffdf9', ink: '#5a4232', muted: '#9b8270', primary: '#c99b74', accent: '#f2a7a7', accent2: '#a7d3c7' } },
  { id: 'ocean', name: 'Underwater Adventure', emoji: '🌊', font: 'Fredoka', mascot: '🐙', pattern: 'waves', decor: ['🐠', '🐳', '🐚', '🐙', '💧'],
    colors: { bg: '#e5f7ff', bg2: '#d5eff6', surface: '#ffffff', ink: '#1f4a5c', muted: '#5f8796', primary: '#3fb6d4', accent: '#ff9f80', accent2: '#ffe08a' } },
  { id: 'candy', name: 'Candy Land', emoji: '🍭', font: 'Sniglet', mascot: '🐰', pattern: 'dots', decor: ['🍭', '🍬', '🧁', '🍩', '🍦'],
    colors: { bg: '#fff0f8', bg2: '#eff3ff', surface: '#ffffff', ink: '#5b2a4e', muted: '#9c6f8f', primary: '#ff6fb5', accent: '#a78bfa', accent2: '#5eead4' } },
  { id: 'forest', name: 'Enchanted Forest', emoji: '🌳', font: 'Nunito', mascot: '🦊', pattern: 'leaves', decor: ['🌳', '🍄', '🦊', '🍃', '🦔'],
    colors: { bg: '#edf7ee', bg2: '#fbf5e7', surface: '#ffffff', ink: '#2f4636', muted: '#6e8574', primary: '#5fae73', accent: '#b48ad6', accent2: '#f2c66d' } },
  { id: 'stars', name: 'Little Superstars', emoji: '⭐', font: 'Fredoka', mascot: 'buddy', pattern: 'stars', decor: ['⭐', '🌟', '✨', '🏆', '🎉'],
    colors: { bg: '#fffbe6', bg2: '#fff0f5', surface: '#ffffff', ink: '#4a3b2a', muted: '#958369', primary: '#ffb703', accent: '#fb6f92', accent2: '#8ecae6' } },
];

export const FONTS = ['Fredoka', 'Baloo 2', 'Nunito', 'Quicksand', 'Sniglet', 'Comic Neue', 'Patrick Hand', 'Chewy'];
export const PATTERNS = ['none', 'dots', 'stars', 'clouds', 'hearts', 'flowers', 'leaves', 'waves', 'moons', 'grid'];
export const COLOR_KEYS = [
  ['bg', 'Background'], ['bg2', 'Background glow'], ['surface', 'Cards & panels'], ['ink', 'Text'],
  ['muted', 'Soft text'], ['primary', 'Main colour'], ['accent', 'Accent'], ['accent2', 'Highlight'],
];

export function allThemes(tt) {
  return [...THEMES, ...(tt?.appearance?.customThemes || []).map((t) => ({ ...t, custom: true }))];
}
export function resolveTheme(tt) {
  const id = tt?.appearance?.themeId;
  return allThemes(tt).find((t) => t.id === id) || THEMES[0];
}

function patternSvg(kind, color) {
  const c = encodeURIComponent(color);
  const svg = {
    dots: `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><circle cx='6' cy='6' r='2.6' fill='${c}' opacity='.22'/><circle cx='22' cy='22' r='2.6' fill='${c}' opacity='.16'/></svg>`,
    stars: `<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><path d='M14 6l2.4 5 5.4.6-4 3.7 1.1 5.3L14 18l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z' fill='${c}' opacity='.22'/><circle cx='44' cy='40' r='2' fill='${c}' opacity='.3'/><circle cx='36' cy='12' r='1.3' fill='${c}' opacity='.3'/></svg>`,
    clouds: `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='80'><path d='M20 40a10 10 0 0 1 10-10 14 14 0 0 1 26 2 9 9 0 0 1 2 18H28a8 8 0 0 1-8-10z' fill='${c}' opacity='.14'/><path d='M80 66a6 6 0 0 1 6-6 9 9 0 0 1 17 1 6 6 0 0 1 1 11H85a5 5 0 0 1-5-6z' fill='${c}' opacity='.12'/></svg>`,
    hearts: `<svg xmlns='http://www.w3.org/2000/svg' width='56' height='56'><path d='M14 22s-8-5-8-10a4.5 4.5 0 0 1 8-2.6A4.5 4.5 0 0 1 22 12c0 5-8 10-8 10z' fill='${c}' opacity='.2'/><circle cx='40' cy='42' r='2' fill='${c}' opacity='.25'/></svg>`,
    flowers: `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><g fill='${c}' opacity='.2'><circle cx='16' cy='10' r='4'/><circle cx='22' cy='16' r='4'/><circle cx='16' cy='22' r='4'/><circle cx='10' cy='16' r='4'/></g><circle cx='16' cy='16' r='3' fill='${c}' opacity='.35'/><circle cx='46' cy='46' r='2.4' fill='${c}' opacity='.25'/></svg>`,
    leaves: `<svg xmlns='http://www.w3.org/2000/svg' width='70' height='70'><path d='M12 30c0-12 10-20 22-20 0 12-10 20-22 20z' fill='${c}' opacity='.18'/><path d='M44 60c0-8 7-14 15-14 0 8-7 14-15 14z' fill='${c}' opacity='.14'/></svg>`,
    waves: `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='40'><path d='M0 20q10-10 20 0t20 0 20 0 20 0' stroke='${c}' stroke-width='3' fill='none' opacity='.18'/></svg>`,
    moons: `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><path d='M30 22a11 11 0 1 0 11 14 9 9 0 0 1-11-14z' fill='${c}' opacity='.2'/><path d='M92 84l1.5 3.2 3.5.4-2.6 2.4.7 3.4-3.1-1.7-3.1 1.7.7-3.4-2.6-2.4 3.5-.4z' fill='${c}' opacity='.2'/><circle cx='88' cy='24' r='1.6' fill='${c}' opacity='.28'/><circle cx='20' cy='86' r='1.4' fill='${c}' opacity='.24'/><circle cx='58' cy='58' r='1' fill='${c}' opacity='.22'/><circle cx='104' cy='56' r='1' fill='${c}' opacity='.2'/><circle cx='52' cy='102' r='1.2' fill='${c}' opacity='.22'/></svg>`,
    grid: `<svg xmlns='http://www.w3.org/2000/svg' width='36' height='36'><path d='M36 0H0v36' stroke='${c}' stroke-width='1.5' fill='none' opacity='.16'/></svg>`,
  }[kind];
  return svg ? `url("data:image/svg+xml,${svg}")` : 'none';
}

const RADII = { sharp: '8px', round: '16px', bubbly: '26px' };

/** Apply theme + appearance + settings of a timetable to the whole document. */
export function applyAppearance(tt) {
  if (!tt) tt = { appearance: DEFAULT_APPEARANCE(), settings: DEFAULT_SETTINGS() };
  const theme = resolveTheme(tt);
  const a = tt.appearance;
  const root = document.documentElement;
  for (const [k] of COLOR_KEYS) root.style.setProperty(`--${k}`, theme.colors[k]);
  root.style.setProperty('--font', `'${a.font}', 'Fredoka', 'Nunito', system-ui, sans-serif`);
  root.style.setProperty('--scale', String(a.fontScale || 1));
  root.style.setProperty('--radius', RADII[a.corner] || RADII.round);
  root.style.setProperty('--pattern', patternSvg(a.pattern, theme.colors.primary));
  document.body.classList.toggle('theme-dark', !!theme.dark);
  document.body.dataset.skin = theme.id;
  for (const s of ['soft', 'flat', 'sticker', 'outline']) document.body.classList.toggle(`card-${s}`, a.cardStyle === s);
  document.body.classList.toggle('no-anim', tt.settings?.animations === false);
  document.body.classList.toggle('hide-icons', tt.settings?.showIcons === false);
  document.body.classList.toggle('hide-teacher', tt.settings?.showTeacher === false);
  renderDecor(a.decorations ? theme.decor : []);
  sound.configure(tt);
  setTimeZone(tt.settings?.timeZone);
}

let lastDecor = '';
function renderDecor(list) {
  const key = list.join('');
  let layer = document.getElementById('decor');
  if (key === lastDecor && layer) return;
  lastDecor = key;
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'decor';
    layer.setAttribute('aria-hidden', 'true');
    document.body.prepend(layer);
  }
  const spots = [[4, 12], [92, 8], [8, 78], [88, 70], [48, 94], [70, 30], [22, 45], [96, 42]];
  layer.innerHTML = list.length ? spots.map(([x, y], i) =>
    `<span style="left:${x}%;top:${y}%;animation-delay:${-i * 1.7}s;font-size:${22 + (i % 3) * 10}px">${list[i % list.length]}</span>`).join('') : '';
}

/** Theme preview swatch markup (used in the theme library). */
export function themeCard(t, selected) {
  const c = t.colors;
  return `<button type="button" class="theme-card ${selected ? 'sel' : ''}" data-theme="${t.id}" aria-pressed="${selected}"
      style="--t-bg:${c.bg};--t-bg2:${c.bg2};--t-ink:${c.ink};--t-p:${c.primary};--t-a:${c.accent};--t-a2:${c.accent2};--t-s:${c.surface};font-family:'${t.font}',var(--font)">
    <span class="tc-preview" style="background-image:${esc(patternSvg(t.pattern, c.primary))}, linear-gradient(135deg, ${c.bg}, ${c.bg2})">
      <span class="tc-emoji">${esc(t.emoji || "🎨")}</span>
      <span class="tc-bars"><i style="background:${c.primary}"></i><i style="background:${c.accent}"></i><i style="background:${c.accent2}"></i></span>
    </span>
    <span class="tc-name">${esc(t.name)}${t.custom ? ' <small>custom</small>' : ''}</span>
  </button>`;
}
