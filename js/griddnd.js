// Drag & drop for the classroom screen (weekly grid and the day view), so the timetable
// can be rearranged right on the smartboard — including in full screen.
// Uses the same move/swap rules as the Timetable Builder (planDrop / applyPlan).
import * as store from './store.js';
import * as sound from './sound.js';
import { sparkle, groupIndexOf, groupGhost } from './ui.js';
import { planDrop, applyPlan, findBlock, blockAt } from './shared/ops.js';

export function attachDisplayDnd(root) {
  let drag = null;

  function cellFromGrid(x, y) {
    const grid = root.querySelector('.display-grid');
    if (!grid) return null;
    const heads = [...grid.querySelectorAll('.tt-ph')];
    const rows = [...grid.querySelectorAll('.tt-dh')];
    if (!heads.length || !rows.length) return null;
    const first = heads[0].getBoundingClientRect(), last = heads[heads.length - 1].getBoundingClientRect();
    const top = rows[0].getBoundingClientRect(), bottom = rows[rows.length - 1].getBoundingClientRect();
    if (x < first.left || x > last.right || y < top.top || y > bottom.bottom) return null;
    const idx = heads.findIndex((h) => { const r = h.getBoundingClientRect(); return x >= r.left && x < r.right; });
    const r = rows.findIndex((h) => { const rr = h.getBoundingClientRect(); return y >= rr.top && y < rr.bottom; });
    if (idx < 0 || r < 0) return null;
    return { day: store.state.draft.days[r].id, idx };
  }

  /** What's under the pointer: another card (swap), an empty grid cell (move), a break column, or nothing. */
  function targetAt(x, y) {
    const tt = store.state.draft;
    const hits = document.elementsFromPoint(x, y);
    const card = hits.map((e) => e.closest?.('[data-block]')).find((e) => e && !e.classList.contains('drag-ghost'));
    if (card) {
      const b = findBlock(tt, card.dataset.block);
      if (b) {
        const gi = groupIndexOf(hits.find((e) => card.contains(e) && e.closest?.('.b-group')));
        return { day: b.day, idx: b.start, overBlockId: b.id, overGroupIndex: gi >= 0 ? gi : undefined };
      }
    }
    const col = hits.map((e) => e.closest?.('[data-break-col]')).find(Boolean);
    if (col) return { day: tt.days[0].id, idx: Number(col.dataset.breakCol), overBlockId: null };
    const cell = cellFromGrid(x, y);
    if (cell) return { ...cell, overBlockId: blockAt(tt, cell.day, cell.idx)?.id || null };
    return null;
  }

  function clearMarks() {
    root.querySelectorAll('.drop-ok,.drop-bad,.swap-target,.col-bad').forEach((e) => e.classList.remove('drop-ok', 'drop-bad', 'swap-target', 'col-bad'));
  }
  function mark(plan) {
    clearMarks();
    if (!plan) return;
    if (plan.breakCol !== undefined) root.querySelector(`[data-break-col="${plan.breakCol}"]`)?.classList.add('col-bad');
    for (const [day, idx] of plan.cells || []) root.querySelector(`[data-slot][data-day="${day}"][data-idx="${idx}"]`)?.classList.add(plan.ok ? 'drop-ok' : 'drop-bad');
    if (plan.ok && plan.kind === 'swapContent') {
      const card = root.querySelector(`[data-block="${plan.b.id}"]`);
      (plan.b.g !== null && card?.querySelectorAll('.b-group')[plan.b.g] || card)?.classList.add('swap-target');
    }
    if (plan.ok && plan.kind === 'swap') {
      const other = plan.moves.find((m) => m.id !== drag.blockId);
      root.querySelectorAll(`[data-block="${other?.id}"]`).forEach((e) => e.classList.add('swap-target'));
    }
  }

  function onDown(e) {
    if (e.button !== 0 || e.target.closest('button, select, a, input')) return;
    const el = e.target.closest('.tt-block[data-block], .today-card[data-block]');
    if (!el || !root.contains(el)) return;
    const r = el.getBoundingClientRect();
    const span = Number(el.dataset.span || 1);
    const groupEl = e.target.closest('.b-group');
    drag = {
      groupEl: groupEl && el.contains(groupEl) ? groupEl : null,
      groupIndex: groupEl && el.contains(groupEl) ? groupIndexOf(groupEl) : undefined,
      el, blockId: el.dataset.block, x0: e.clientX, y0: e.clientY, started: false,
      offX: e.clientX - (groupEl ? groupEl.getBoundingClientRect().left : r.left), offY: e.clientY - (groupEl ? groupEl.getBoundingClientRect().top : r.top),
      grabOffset: el.classList.contains('tt-block') ? Math.max(0, Math.min(span - 1, Math.floor(((e.clientX - r.left) / r.width) * span))) : 0,
    };
    e.preventDefault();
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function start() {
    drag.started = true;
    document.body.classList.add('is-dragging');
    root.querySelector('.display-grid')?.classList.add('dragging');
    const r = (drag.groupEl || drag.el).getBoundingClientRect();
    const ghost = drag.groupEl ? groupGhost(drag.groupEl, drag.el) : drag.el.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.classList.remove('is-now', 'is-next', 'st-now', 'st-next');
    ghost.removeAttribute('data-block');
    Object.assign(ghost.style, { width: `${r.width}px`, height: `${r.height}px`, gridRow: '', gridColumn: '', animation: 'none', margin: '0' });
    ghost.insertAdjacentHTML('beforeend', '<span class="ghost-note"></span>');
    document.body.appendChild(ghost);
    drag.ghost = ghost;
    (drag.groupEl || drag.el).classList.add('drag-source');
    sound.play('pick');
  }

  function onMove(e) {
    if (!drag) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
      start();
    }
    e.preventDefault();
    drag.ghost.style.transform = `translate(${e.clientX - drag.offX}px, ${e.clientY - drag.offY}px) rotate(-3deg)`;
    const target = targetAt(e.clientX, e.clientY);
    drag.plan = target ? planDrop(store.state.draft, { blockId: drag.blockId, grabOffset: drag.grabOffset, groupIndex: drag.groupIndex }, target) : null;
    mark(drag.plan);
    drag.ghost.classList.toggle('bad', !!drag.plan && !drag.plan.ok);
    drag.ghost.querySelector('.ghost-note').textContent = drag.plan?.note || '';
  }

  function cleanup() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    document.body.classList.remove('is-dragging');
    root.querySelector('.display-grid')?.classList.remove('dragging');
    clearMarks();
    drag?.ghost?.remove();
    drag?.el?.classList.remove('drag-source');
    drag?.groupEl?.classList.remove('drag-source');
  }
  function onCancel() { cleanup(); drag = null; }

  function onUp(e) {
    const d = drag;
    cleanup();
    drag = null;
    if (!d?.started) return;
    const plan = d.plan;
    if (!plan || !plan.ok) {
      if (plan) sound.play('error'); // the red highlight + label on the dragged card already explain why
      return;
    }
    if (plan.kind === 'none') return;
    store.mutate((tt) => applyPlan(tt, plan), { source: 'display' }); // the display glides the cards into place
    sound.play(plan.kind === 'swap' || plan.kind === 'swapContent' ? 'swap' : 'drop');
    sparkle(e.clientX, e.clientY, 8);
  }

  root.addEventListener('pointerdown', onDown);
  return { destroy() { cleanup(); root.removeEventListener('pointerdown', onDown); } };
}
