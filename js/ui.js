// Small UI toolkit: escaping, toasts, dialogs, emoji picker, confetti, mascot.

/** Renders an app name with its last word highlighted, e.g. "Little Stars <span>Timetable</span>". */
export function brandHTML(name) {
  const words = String(name).trim().split(/\s+/);
  if (words.length < 2) return `<span>${esc(name)}</span>`;
  const last = words.pop();
  return `${esc(words.join(' '))} <span>${esc(last)}</span>`;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function animationsOn() {
  return !document.body.classList.contains('no-anim') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---- Toasts -----------------------------------------------------------------
export function toast(message, type = 'info', ms = 2800) {
  let host = $('#toasts');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toasts';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const icons = { info: '💬', success: '🌟', error: '🙈', warn: '⚠️' };
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `<span class="toast-icon">${icons[type] || '💬'}</span><span>${esc(message)}</span>`;
  host.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 350); }, ms);
}

// ---- Dialogs ----------------------------------------------------------------
export function modal({ title, body = '', actions = [{ label: 'OK', value: true, kind: 'primary' }], onMount, wide = false, onSubmit }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <form class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title" novalidate>
        <header class="modal-head"><h2 id="modal-title">${title}</h2>
          <button type="button" class="icon-btn" data-close aria-label="Close">✕</button></header>
        <div class="modal-body">${body}</div>
        <p class="form-error" role="alert" hidden></p>
        <footer class="modal-foot">${actions.map((a, i) =>
          `<button type="${a.submit ? 'submit' : 'button'}" class="btn btn-${a.kind || 'ghost'}" data-act="${i}">${a.label}</button>`).join('')}</footer>
      </form>`;
    document.body.appendChild(wrap);
    const form = wrap.querySelector('form');
    const errEl = wrap.querySelector('.form-error');
    const close = (v) => {
      wrap.classList.add('out');
      document.removeEventListener('keydown', onKey, true);
      setTimeout(() => wrap.remove(), 200);
      prevFocus?.focus?.();
      resolve(v);
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(null); });
    wrap.querySelector('[data-close]').onclick = () => close(null);
    const showError = (m) => { errEl.textContent = m; errEl.hidden = !m; };
    const runAction = async (a) => {
      if (a.submit && onSubmit) {
        if (!form.reportValidity()) return;
        try {
          const v = await onSubmit(form, showError);
          if (v !== undefined && v !== false) close(v);
        } catch (e) { showError(e.message); }
      } else close(a.value);
    };
    actions.forEach((a, i) => {
      if (!a.submit) wrap.querySelector(`[data-act="${i}"]`).onclick = () => runAction(a);
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const a = actions.find((x) => x.submit);
      if (a) runAction(a);
    });
    onMount?.(form, close);
    (form.querySelector('input,select,textarea') || form.querySelector('.btn-primary') || form.querySelector('button'))?.focus();
  });
}

export function confirmDialog(message, { title = 'Are you sure?', ok = 'Yes', danger = false } = {}) {
  return modal({
    title,
    body: `<p class="confirm-text">${message}</p>`,
    actions: [{ label: 'Cancel', value: false }, { label: ok, value: true, kind: danger ? 'danger' : 'primary' }],
  }).then(Boolean);
}

/**
 * fields: [{name, label, type, value, options:[{value,label}], required, minlength, maxlength, help, placeholder}]
 * validate(values) → error string or ''.
 */
export function formDialog({ title, fields, submit = 'Save', validate, wide }) {
  const body = fields.map((f) => {
    const id = `f_${f.name}`;
    const attrs = `id="${id}" name="${f.name}" ${f.required ? 'required' : ''} ${f.minlength ? `minlength="${f.minlength}"` : ''} ${f.maxlength ? `maxlength="${f.maxlength}"` : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.autocomplete ? `autocomplete="${f.autocomplete}"` : ''}`;
    let input;
    if (f.type === 'select') input = `<select ${attrs}>${f.options.map((o) => `<option value="${esc(o.value)}" ${o.value === f.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
    else if (f.type === 'textarea') input = `<textarea ${attrs} rows="4">${esc(f.value ?? '')}</textarea>`;
    else input = `<input type="${f.type || 'text'}" ${attrs} value="${esc(f.value ?? '')}">`;
    return `<label class="field" for="${id}"><span>${f.label}</span>${input}${f.help ? `<small class="help">${f.help}</small>` : ''}</label>`;
  }).join('');
  return modal({
    title, body, wide,
    actions: [{ label: 'Cancel', value: null }, { label: submit, kind: 'primary', submit: true }],
    onSubmit: async (form, showError) => {
      const values = Object.fromEntries(new FormData(form).entries());
      const err = validate ? await validate(values) : '';
      if (err) { showError(err); return false; }
      return values;
    },
  });
}

// ---- Emoji picker -------------------------------------------------------------
export const EMOJIS = [
  '🔢', '➕', '📐', '🧮', '📝', '✏️', '📖', '📚', '📘', '📕', '📗', '🔬', '🧪', '🌍', '🗺️', '🧭', '🎨', '🖌️', '✂️', '🎵', '🎹', '🥁', '🎸', '🎤',
  '⚽', '🏀', '🤸', '🏊', '💻', '🖥️', '🤖', '🧠', '🧩', '🎭', '🌱', '🦋', '🐞', '🌞', '🌈', '⭐', '🌟', '✨', '🚀', '🪐', '🦕', '🧸', '🐠', '🍭',
  '🌳', '🍄', '🦊', '🦉', '🐻', '🐰', '🐙', '🦄', '🐝', '🐼', '🥐', '🍱', '🍎', '🥪', '🥛', '🍪', '🧃', '🍌', '🍉', '🧁', '☕', '🛝', '😴', '🧘',
  '👩‍🏫', '👨‍🏫', '🧑‍🏫', '🏃‍♀️', '💃', '🖍️', '🗣️', '🇬🇧', '🔤', '🏫', '🎒', '🔔', '🏆', '🎉', '💖', '🌸', '🌼', '🍀', '🌊', '☁️',
  '🐥', '🐣', '🐶', '🐱', '🐹', '🐨', '🐯', '🦁', '🐸', '🐢', '🦒', '🦔', '🐿️', '🦩', '🦜', '🐧', '🐳', '🐬', '🦋', '🦖',
  '🍓', '🍒', '🍑', '🥕', '🌽', '🍩', '🍦', '🧋', '🥞', '🍫', '🌻', '🌷', '🌺', '🌙', '☃️', '🌵', '🏝️', '🚲', '🛸', '🎈',
  '🎀', '🪁', '🎠', '🎡', '🧶', '🪄', '🔮', '🛼', '🎯', '🎲', '💎', '🫧', '🧚', '🧜‍♀️', '🦸‍♀️', '🥳', '😊', '🤩', '🫶', '💫',
  // school subjects
  '➗', '➖', '✖️', '💯', '📏', '🔟', '🔠', '🔡', '🅰️', '✍️', '📓', '📒', '📔', '📰', '📜', '🔭', '🧬', '⚗️', '🧲', '🌋', '🌐', '🏛️', '🗽', '🏰', '🕰️', '⏳',
  '🎼', '🎶', '🎻', '🎺', '🎷', '🪕', '🎬', '📷', '🖼️', '🎪', '🩰', '🥋', '🏐', '🏈', '🎾', '🏓', '🏸', '♟️', '🚴', '⛹️', '🤾', '🧗', '🌿', '🌲', '🐾',
  '⌨️', '🖱️', '📡', '🔋', '💡', '🛠️', '🍳', '🧵', '🪡', '📮', '🕊️', '🙏', '❤️', '🤝', '🗨️', '💬',
  // teachers
  '👩', '👨', '🧑', '👩‍🔬', '👨‍🔬', '👩‍🎨', '👨‍🎨', '👩‍💻', '👨‍💻', '👩‍🚀', '🧙‍♀️', '🦸', '🧑‍🍳', '👩‍🌾', '👵', '👴', '😄', '😎', '🤓', '🥰', '😇', '🌹', '🌺', '🦚', '🐈', '🐕',
];

export function pickEmoji(anchor, current = '', { characters = false } = {}) {
  return new Promise((resolve) => {
    document.querySelector('.emoji-pop')?.remove();
    const pop = document.createElement('div');
    pop.className = 'emoji-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Choose an emoji');
    pop.innerHTML = `
      ${characters ? `<div class="char-h">✨ Cute characters</div><div class="char-grid">${CHARACTERS.map((c) => `<button type="button" class="char-opt ${`c:${c.id}` === current ? 'sel' : ''}" data-e="c:${c.id}" title="${c.label}" aria-label="${c.label}">${characterSVG(c)}</button>`).join('')}</div><div class="char-h">😀 Emojis</div>` : ''}
      <div class="emoji-grid">${EMOJIS.map((e) => `<button type="button" class="emoji-opt ${e === current ? 'sel' : ''}" data-e="${e}" aria-label="${e}">${e}</button>`).join('')}</div>
      <label class="emoji-custom"><span>Or type any emoji</span><input maxlength="8" value="${esc(current)}" aria-label="Custom emoji"><button type="button" class="btn btn-primary btn-sm">Use</button></label>`;
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const pw = Math.min(330, innerWidth - 24);
    pop.style.width = `${pw}px`;
    pop.style.left = `${Math.max(12, Math.min(innerWidth - pw - 12, r.left))}px`;
    const below = r.bottom + 8 + 320 < innerHeight;
    pop.style.top = below ? `${r.bottom + 8}px` : `${Math.max(12, r.top - 328)}px`;
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      pop.remove();
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key, true);
      resolve(v);
    };
    const outside = (e) => { if (!pop.contains(e.target) && e.target !== anchor) finish(null); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(null); } };
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
    document.addEventListener('keydown', key, true);
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('[data-e]');
      if (b) finish(b.dataset.e);
    });
    const input = pop.querySelector('input');
    const use = () => { const v = input.value.trim(); if (v) finish(v); };
    pop.querySelector('.emoji-custom button').onclick = use;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); use(); } });
    pop.querySelector('.emoji-opt')?.focus();
  });
}

// ---- Little hand-drawn characters, used as teacher pictures (stored as "c:<id>") ----------------
export const CHARACTERS = [
  { id: 'bear', label: 'Bear', color: '#e9b88a', ears: 'round', muzzle: '#fbe3c8' },
  { id: 'bunny', label: 'Bunny', color: '#fbe6ee', ears: 'long', inner: '#ffb3c8' },
  { id: 'cat', label: 'Kitty', color: '#ffc98b', ears: 'point', whiskers: true },
  { id: 'fox', label: 'Fox', color: '#ff9f5a', ears: 'point', muzzle: '#fff3e6' },
  { id: 'panda', label: 'Panda', color: '#ffffff', ears: 'round', earColor: '#3b3355', patches: true },
  { id: 'owl', label: 'Owl', color: '#b79cf2', ears: 'point', beak: '#ffc13b', bigEyes: true },
  { id: 'frog', label: 'Froggy', color: '#8fdc8a', ears: 'frog' },
  { id: 'chick', label: 'Chick', color: '#ffe66b', ears: 'tuft', beak: '#ff9a3b' },
  { id: 'penguin', label: 'Penguin', color: '#4a4670', ears: 'none', belly: '#ffffff', beak: '#ffb13b' },
  { id: 'puppy', label: 'Puppy', color: '#f4d6a8', ears: 'floppy', earColor: '#b9855a', muzzle: '#fff4e0' },
  { id: 'koala', label: 'Koala', color: '#b9bfd0', ears: 'round', muzzle: '#e9ecf4', bigNose: true },
  { id: 'unicorn', label: 'Unicorn', color: '#fff0fb', ears: 'point', horn: true },
  { id: 'lion', label: 'Lion', color: '#ffcf6b', ears: 'round', mane: '#e8934a' },
  { id: 'tiger', label: 'Tiger', color: '#ffae5c', ears: 'round', stripes: true },
  { id: 'sheep', label: 'Lamb', color: '#fff8f0', ears: 'floppy', earColor: '#cdb8a6', fluff: true },
  { id: 'dino', label: 'Dino', color: '#9be0b5', ears: 'spikes' },
];
const CHAR = (id) => CHARACTERS.find((c) => c.id === id);
const INK = '#3b3355';

export function characterSVG(c) {
  const ec = c.earColor || c.color, inn = c.inner || '#ffb3c8';
  let back = '', front = '';
  if (c.mane) back += `<circle cx="32" cy="36" r="29" fill="${c.mane}"/>`;
  if (c.fluff) back += [[12,28],[22,16],[36,13],[50,22],[54,38],[8,42]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="${c.color}" stroke="#e8dccd" stroke-width="1.5"/>`).join('');
  switch (c.ears) {
    case 'round': back += `<circle cx="14" cy="17" r="9" fill="${ec}"/><circle cx="50" cy="17" r="9" fill="${ec}"/>` + (c.earColor ? '' : `<circle cx="14" cy="17" r="4.5" fill="${c.muzzle || inn}"/><circle cx="50" cy="17" r="4.5" fill="${c.muzzle || inn}"/>`); break;
    case 'point': back += `<path d="M9 30 L12 6 L30 18Z" fill="${ec}"/><path d="M55 30 L52 6 L34 18Z" fill="${ec}"/><path d="M14 22 L14.5 12 L23 18Z" fill="${inn}"/><path d="M50 22 L49.5 12 L41 18Z" fill="${inn}"/>`; break;
    case 'long': back += `<ellipse cx="21" cy="12" rx="6.5" ry="15" fill="${ec}" transform="rotate(-8 21 12)"/><ellipse cx="43" cy="12" rx="6.5" ry="15" fill="${ec}" transform="rotate(8 43 12)"/><ellipse cx="21" cy="13" rx="3" ry="10" fill="${inn}" transform="rotate(-8 21 13)"/><ellipse cx="43" cy="13" rx="3" ry="10" fill="${inn}" transform="rotate(8 43 13)"/>`; break;
    case 'floppy': back += `<ellipse cx="9" cy="32" rx="8" ry="15" fill="${ec}" transform="rotate(14 9 32)"/><ellipse cx="55" cy="32" rx="8" ry="15" fill="${ec}" transform="rotate(-14 55 32)"/>`; break;
    case 'frog': back += `<circle cx="19" cy="17" r="9.5" fill="${c.color}"/><circle cx="45" cy="17" r="9.5" fill="${c.color}"/>`; break;
    case 'tuft': back += `<path d="M32 15 Q27 5 24 9 M32 15 Q32 3 32 4 M32 15 Q37 5 40 9" stroke="${c.color}" stroke-width="4" stroke-linecap="round" fill="none"/>`; break;
    case 'spikes': back += `<path d="M20 18 L24 8 L28 17 L32 6 L36 17 L40 8 L44 18Z" fill="#6ccf97"/>`; break;
    default: break;
  }
  let head = `<ellipse cx="32" cy="38" rx="26" ry="23" fill="${c.color}"${c.color === '#ffffff' || c.color === '#fff0fb' || c.color === '#fff8f0' ? ' stroke="#e6def2" stroke-width="1.5"' : ''}/>`;
  if (c.belly) head += `<ellipse cx="32" cy="43" rx="17" ry="16" fill="${c.belly}"/>`;
  if (c.stripes) head += `<path d="M32 16 L32 24 M22 18 L24 25 M42 18 L40 25 M8 38 L15 39 M56 38 L49 39" stroke="#6b4a3a" stroke-width="3" stroke-linecap="round"/>`;
  if (c.muzzle) head += `<ellipse cx="32" cy="47" rx="11" ry="8.5" fill="${c.muzzle}"/>`;
  if (c.patches) head += `<ellipse cx="22" cy="37" rx="7" ry="8.5" fill="${INK}" transform="rotate(-18 22 37)"/><ellipse cx="42" cy="37" rx="7" ry="8.5" fill="${INK}" transform="rotate(18 42 37)"/>`;
  const er = c.bigEyes ? 5.2 : 3.6;
  const eyes = [[23, 38], [41, 38]].map(([x, y]) => c.bigEyes
    ? `<circle cx="${x}" cy="${y}" r="7.5" fill="#fff"/><circle cx="${x}" cy="${y}" r="${er}" fill="${INK}"/><circle cx="${x + 1.6}" cy="${y - 1.8}" r="1.6" fill="#fff"/>`
    : `<circle cx="${x}" cy="${y}" r="${er}" fill="${c.patches ? '#fff' : INK}"/><circle cx="${x + 1.2}" cy="${y - 1.3}" r="1.2" fill="${c.patches ? INK : '#fff'}"/>`).join('');
  front += eyes;
  if (c.whiskers) front += `<path d="M10 46 L18 47 M10 51 L18 50 M54 46 L46 47 M54 51 L46 50" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>`;
  front += `<ellipse cx="15" cy="47" rx="5" ry="3.3" fill="#ff9fb5" opacity=".7"/><ellipse cx="49" cy="47" rx="5" ry="3.3" fill="#ff9fb5" opacity=".7"/>`;
  if (c.beak) front += `<path d="M27 45 Q32 41 37 45 Q32 53 27 45Z" fill="${c.beak}"/>`;
  else if (c.muzzle || c.bigNose) front += `<ellipse cx="32" cy="43.5" rx="${c.bigNose ? 5 : 3.2}" ry="${c.bigNose ? 3.6 : 2.4}" fill="${INK}"/><path d="M27.5 49 q4.5 4.5 9 0" stroke="${INK}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
  else front += `<ellipse cx="32" cy="44" rx="2.2" ry="1.6" fill="${INK}" opacity=".75"/><path d="M27 48 q5 5 10 0" stroke="${INK}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
  if (c.horn) front += `<path d="M32 3 L27.5 18 L36.5 18Z" fill="#ffd54f"/><path d="M29 12 L35 10" stroke="#f5b800" stroke-width="1.5"/>`;
  return `<svg class="char-svg" viewBox="0 0 64 64" aria-hidden="true">${back}${head}${front}</svg>`;
}

/** Markup for a picture that is either an emoji or one of the characters above. */
export function avatarHTML(v = '🙂') {
  const m = /^c:(\w+)$/.exec(v || '');
  const c = m && CHAR(m[1]);
  return c ? characterSVG(c) : esc(v || '🙂');
}

export const PASTELS = ['#ffd6e0', '#ffe2c4', '#fff2a6', '#e2f6d3', '#c9f0c4', '#c4eed6', '#a9e3f7', '#c3e2fb', '#d7dcfb', '#bdb6f7', '#e7d4fb', '#f8d3ec', '#f7bcbc', '#ffe8a3', '#d2f3c0', '#e0e0e0'];

export function colorField(name, value, label = 'Colour') {
  return `<div class="color-field" data-color-field="${name}">
    <input type="color" name="${name}" value="${esc(value)}" aria-label="${label}">
    <div class="swatches">${PASTELS.map((c) => `<button type="button" class="swatch ${c === value ? 'sel' : ''}" style="--sw:${c}" data-swatch="${c}" aria-label="Use colour ${c}"></button>`).join('')}</div>
  </div>`;
}

// ---- Celebrations -----------------------------------------------------------
export function confetti({ count = 170, duration = 2800 } = {}) {
  if (!animationsOn()) return;
  const c = document.createElement('canvas');
  c.className = 'confetti-canvas';
  document.body.appendChild(c);
  const ctx = c.getContext('2d');
  const dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);
  const colors = ['#ff8fb7', '#7cc8ff', '#ffd36e', '#8fd694', '#c7a6ff', '#ffa69e', '#5ee0d8'];
  const parts = Array.from({ length: count }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.3,
    y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 13 - 4,
    s: 6 + Math.random() * 7,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    c: colors[(Math.random() * colors.length) | 0],
    shape: Math.random() < 0.3 ? 'circle' : Math.random() < 0.5 ? 'star' : 'rect',
  }));
  const start = performance.now();
  const frame = (t) => {
    const el = t - start;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - el / duration);
      ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
      if (p.shape === 'circle') { ctx.beginPath(); ctx.arc(0, 0, p.s / 2, 0, Math.PI * 2); ctx.fill(); }
      else if (p.shape === 'star') { ctx.font = `${p.s * 1.8}px sans-serif`; ctx.fillText('★', -p.s / 2, p.s / 2); }
      else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    }
    if (el < duration) requestAnimationFrame(frame); else c.remove();
  };
  requestAnimationFrame(frame);
}

export function sparkle(x, y, n = 8) {
  if (!animationsOn()) return;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'sparkle';
    s.textContent = ['✨', '⭐', '💫', '🌟'][i % 4];
    const a = (Math.PI * 2 * i) / n;
    const d = 30 + Math.random() * 40;
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    s.style.setProperty('--dx', `${Math.cos(a) * d}px`);
    s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 900);
  }
}

export function sparkleScreen(n = 26) {
  if (!animationsOn()) return;
  for (let i = 0; i < n; i++) {
    setTimeout(() => sparkle(Math.random() * innerWidth, Math.random() * innerHeight, 3), i * 35);
  }
}

// ---- Mascot -------------------------------------------------------------------
export const MASCOTS = [
  { id: 'buddy', label: 'Sprout Buddy' }, { id: 'moon', label: 'Moon Buddy' },
  { id: '🦉', label: 'Owl' }, { id: '🐻', label: 'Bear' }, { id: '🦕', label: 'Dino' }, { id: '🐙', label: 'Octopus' },
  { id: '🐰', label: 'Bunny' }, { id: '🚀', label: 'Rocket' }, { id: '🧸', label: 'Teddy' }, { id: '🦄', label: 'Unicorn' },
  { id: '🐝', label: 'Bee' }, { id: '🐼', label: 'Panda' }, { id: '🦊', label: 'Fox' }, { id: '🐑', label: 'Sheep' }, { id: '🌟', label: 'Star' },
  { id: '🐥', label: 'Chick' }, { id: '🐶', label: 'Puppy' }, { id: '🐱', label: 'Kitten' }, { id: '🐨', label: 'Koala' },
  { id: '🐯', label: 'Tiger' }, { id: '🦁', label: 'Lion' }, { id: '🐸', label: 'Froggy' }, { id: '🐢', label: 'Turtle' },
  { id: '🦒', label: 'Giraffe' }, { id: '🦔', label: 'Hedgehog' }, { id: '🦩', label: 'Flamingo' }, { id: '🐧', label: 'Penguin' },
  { id: '🐳', label: 'Whale' }, { id: '🐬', label: 'Dolphin' }, { id: '🦋', label: 'Butterfly' }, { id: '🐞', label: 'Ladybug' },
  { id: '🍓', label: 'Strawberry' }, { id: '🍩', label: 'Donut' }, { id: '🧁', label: 'Cupcake' }, { id: '🌻', label: 'Sunflower' },
  { id: '🧚', label: 'Fairy' }, { id: '🛸', label: 'Spaceship' }, { id: '🎈', label: 'Balloon' }, { id: '🌈', label: 'Rainbow' },
];

export function mascotHTML(kind = 'buddy', cls = '') {
  if (kind === 'moon') return `<div class="mascot mascot-moon ${cls}" aria-hidden="true">
  <svg viewBox="0 0 120 130">
    <defs><linearGradient id="mmg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#bddcff"/></linearGradient></defs>
    <ellipse class="m-shadow" cx="60" cy="122" rx="28" ry="5"/>
    <g class="m-body">
      <path class="m-crescent" d="M64.7 18.5 A46 46 0 1 0 98.5 85.9 A38 38 0 0 1 64.7 18.5 Z"/>
      <path class="m-star m-star1" d="M96 22l2.2 4.6 5 .6-3.7 3.4 1 5-4.5-2.5-4.5 2.5 1-5-3.7-3.4 5-.6z"/>
      <path class="m-star m-star2" d="M104 58l1.4 2.9 3.2.4-2.3 2.1.6 3.1-2.9-1.6-2.9 1.6.6-3.1-2.3-2.1 3.2-.4z"/>
      <path class="m-happy-eye" d="M20 62 Q27 53 34 62"/>
      <ellipse class="m-cheek" cx="23" cy="74" rx="6.5" ry="4"/>
      <path class="m-mouth" d="M27 79 Q32 85 37 79"/>
    </g>
  </svg></div>`;
  if (kind !== 'buddy') return `<div class="mascot mascot-emoji ${cls}" aria-hidden="true"><span>${esc(kind)}</span></div>`;
  return `<div class="mascot mascot-buddy ${cls}" aria-hidden="true">
  <svg viewBox="0 0 120 130">
    <ellipse class="m-shadow" cx="60" cy="122" rx="30" ry="5"/>
    <g class="m-body">
      <path class="m-leaf" d="M60 22 C58 12 50 6 40 6 C46 12 52 16 60 22 C62 12 70 6 80 8 C72 12 66 16 60 22Z"/>
      <path class="m-fill" d="M60 20 C92 20 104 46 104 72 C104 100 86 112 60 112 C34 112 16 100 16 72 C16 46 28 20 60 20Z"/>
      <ellipse class="m-belly" cx="60" cy="86" rx="26" ry="19"/>
      <g class="m-eyes">
        <ellipse class="m-eye" cx="45" cy="64" rx="6" ry="8"/><ellipse class="m-eye" cx="75" cy="64" rx="6" ry="8"/>
        <g class="m-pupils"><circle cx="47" cy="61" r="2.2" fill="#fff"/><circle cx="77" cy="61" r="2.2" fill="#fff"/></g>
      </g>
      <g class="m-happy"><path d="M38 67 Q45 57 52 67"/><path d="M68 67 Q75 57 82 67"/></g>
      <ellipse class="m-cheek" cx="34" cy="78" rx="7" ry="4"/><ellipse class="m-cheek" cx="86" cy="78" rx="7" ry="4"/>
      <path class="m-mouth" d="M52 79 Q60 87 68 79"/>
      <g class="m-arm m-arm-l"><ellipse cx="22" cy="84" rx="8" ry="12"/></g>
      <g class="m-arm m-arm-r"><ellipse cx="98" cy="84" rx="8" ry="12"/></g>
    </g>
  </svg></div>`;
}

/** Which group of a split class is under this element (index), or -1. */
export function groupIndexOf(el) {
  const g = el?.closest?.('.b-group');
  return g ? [...g.parentElement.children].indexOf(g) : -1;
}

/** A floating copy of just one group, for dragging it on its own. */
export function groupGhost(groupEl, blockEl) {
  const r = groupEl.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = `${[...blockEl.classList].filter((c) => c !== 'drag-source').join(' ')} group-ghost drag-ghost`;
  if (blockEl.closest('.display-grid')) ghost.classList.add('display-grid');
  ghost.style.setProperty('--c', getComputedStyle(groupEl).getPropertyValue('--c'));
  ghost.innerHTML = `<div class="b-groups">${groupEl.outerHTML}</div>`;
  Object.assign(ghost.style, { width: `${r.width}px`, height: `${r.height}px`, gridRow: '', gridColumn: '', animation: 'none', margin: '0' });
  return ghost;
}

export function bounce(el) {
  if (!el || !animationsOn()) return;
  el.classList.remove('bounce');
  void el.offsetWidth;
  el.classList.add('bounce');
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** FLIP animation helper: animates elements matched by `selector` from old to new positions. */
export function flip(root, selector, keyAttr, mutateDom) {
  const before = new Map();
  if (animationsOn()) for (const el of root.querySelectorAll(selector)) before.set(el.getAttribute(keyAttr), el.getBoundingClientRect());
  mutateDom();
  if (!before.size) return;
  for (const el of root.querySelectorAll(selector)) {
    const b = before.get(el.getAttribute(keyAttr));
    if (!b) { el.classList.add('pop-in'); continue; }
    const a = el.getBoundingClientRect();
    const dx = b.left - a.left, dy = b.top - a.top, sx = b.width / (a.width || 1), sy = b.height / (a.height || 1);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01) continue;
    el.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, transformOrigin: 'top left' },
      { transform: 'none', transformOrigin: 'top left' },
    ], { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1.25)' });
  }
}
