// Pull down to refresh on every page except the classroom screen (which has its own).
// Drag down from the top of an empty spot; let go past the line and the page reloads with the newest version.
import * as sound from './sound.js';

const PULL_AT = 56;
// Things that already do something when touched: a pull never starts on them.
const SKIP = 'button, a, input, select, textarea, label, [contenteditable], .tt-block, .tt-slot, .chip, .resize-handle, .hold-menu, .sidebar, [role="dialog"], .modal, .toast, .emoji-pop';

export function attachPullToRefresh({ onRefresh, enabled = () => true, moveTarget = () => document.getElementById('view') } = {}) {
  const ind = document.createElement('div');
  ind.className = 'ptr ptr-fixed';
  ind.setAttribute('aria-hidden', 'true');
  ind.innerHTML = '<span class="ptr-ic">↓</span><span class="ptr-t">Pull down to refresh</span>';
  document.body.appendChild(ind);
  const ic = ind.querySelector('.ptr-ic'), tx = ind.querySelector('.ptr-t');
  let pull = null, refreshing = false;

  const scrolledAway = (t) => {
    if ((window.scrollY || document.documentElement.scrollTop) > 0) return true;
    for (let n = t; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return true;
    return false;
  };

  function down(e) {
    if (refreshing || !enabled() || document.body.classList.contains('is-dragging')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!e.isPrimary) { pull = null; return; }
    if (e.target.closest?.(SKIP) || scrolledAway(e.target)) return;
    pull = { y0: e.clientY, dy: 0, active: false, id: e.pointerId };
    // Fingers are followed anyway; capturing a touch would only get in the way of normal scrolling.
    if (e.pointerType !== 'touch') { try { document.documentElement.setPointerCapture(e.pointerId); } catch { /* fine */ } }
  }
  function move(e) {
    if (!pull || e.pointerId !== pull.id) return;
    const raw = e.clientY - pull.y0;
    if (!pull.active && raw < -24) { pull = null; return; }
    if (!pull.active) { if (raw < 12) return; pull.active = true; document.body.classList.add('ptr-pulling'); }
    pull.dy = Math.max(0, Math.min(150, raw * 0.6));
    const ready = pull.dy >= PULL_AT;
    ind.classList.add('on', 'dragging');
    ind.classList.toggle('ready', ready);
    ind.style.transform = `translate(-50%, ${pull.dy - 54}px)`;
    ic.style.transform = `rotate(${Math.min(180, pull.dy * 2.6)}deg)`;
    tx.textContent = ready ? 'Let go to refresh ✨' : 'Pull down to refresh';
    const m = moveTarget(); if (m) m.style.transform = `translateY(${pull.dy * 0.35}px)`;
  }
  function up(e) {
    if (!pull || (e.type !== 'pointercancel' && e.pointerId !== pull.id)) return;
    const { active, dy } = pull;
    pull = null;
    document.body.classList.remove('ptr-pulling');
    const m = moveTarget(); if (m) m.style.transform = '';
    ind.classList.remove('dragging');
    if (active && dy >= PULL_AT) {
      refreshing = true;
      ind.classList.add('on', 'spin'); ind.classList.remove('ready');
      ind.style.transform = 'translate(-50%, 14px)';
      ic.style.transform = ''; ic.textContent = '⟳'; tx.textContent = 'Refreshing…';
      sound.play('pop');
      setTimeout(async () => { try { await onRefresh?.(); } catch { /* reload anyway */ } location.reload(); }, 750);
    } else {
      ind.classList.remove('on', 'ready');
      ind.style.transform = '';
    }
  }
  // iOS: blocking the first finger move cancels the whole swipe, so only block a downward pull.
  // A swipe up (or sideways) is ordinary scrolling and is left completely alone.
  const touch = (e) => {
    if (!pull || !e.cancelable || !e.touches[0]) return;
    const y = e.touches[0].clientY;
    if (!pull.active && y <= pull.y0) { if (y < pull.y0) pull = null; return; }
    e.preventDefault();
  };

  document.addEventListener('pointerdown', down);
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
  document.addEventListener('touchmove', touch, { passive: false });
}
