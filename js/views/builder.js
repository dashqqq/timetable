// Timetable Builder: pointer-based drag & drop, resize, swap, split/merge, undo/redo.
import * as store from '../store.js';
import { esc, toast, flip, bounce, sparkle, confirmDialog, groupIndexOf, groupGhost } from '../ui.js';
import { gridHTML } from '../grid.js';
import {
  planDrop, applyPlan, findBlock, blockAt, describe, blockRange, fmtTime, maxSpan, resizeBlock,
  mergeWithNext, splitGroups, mergeGroups, nextFreeCell, newBlockFrom, toMin,
} from '../shared/ops.js';
import { LIMITS } from '../shared/validate.js';
import { uid } from '../shared/defaults.js';
import * as sound from '../sound.js';

let selectedId = null;

export default {
  render(root, { shell }) {
    const tt = () => store.state.draft;
    root.innerHTML = `
      <div class="builder">
        <div class="page-head">
          <div><h1>🧩 Timetable Builder</h1>
          <p class="sub">Drag cards to move or swap · drag the right edge to resize · tap a card to edit · hold a card to switch its subject or teacher · drag one half of a split class to swap just that subject · tap an empty spot to add</p></div>
          <div class="head-actions">
            <a class="btn btn-ghost btn-sm" href="#/settings">⏰ Bell times & days</a>
            <button type="button" class="btn btn-primary btn-sm" data-open-display>📺 Open classroom screen</button>
          </div>
        </div>
        <div class="builder-main">
          <aside class="tray card" aria-label="Subject tray" data-tray></aside>
          <div class="grid-card card">
            <div class="grid-wrap" data-gridwrap></div>
          </div>
          <aside class="inspector card" data-inspector aria-live="polite"></aside>
        </div>
      </div>`;
    const gridWrap = root.querySelector('[data-gridwrap]');
    const trayEl = root.querySelector('[data-tray]');
    const inspEl = root.querySelector('[data-inspector]');

    // ---------------------------------------------------------------- render
    function renderGrid() {
      if (selectedId && !findBlock(tt(), selectedId)) selectedId = null;
      gridWrap.innerHTML = gridHTML(tt(), { editable: true, selectedId, corner: '<span title="Your class">🎒</span>' });
    }
    function renderGridAnimated(fn) {
      flip(gridWrap, '.tt-block[data-block]', 'data-block', () => { fn?.(); renderGrid(); });
    }

    function renderTray() {
      const t = tt();
      trayEl.innerHTML = `
        <h3>📚 Subjects</h3>
        <div class="chips">${t.subjects.map((s) => `<button type="button" class="chip" data-chip data-type="lesson" data-id="${s.id}" style="--c:${s.color}" title="Drag ${esc(s.name)} onto the timetable">
          <span>${esc(s.icon)}</span><span>${esc(s.abbr)}</span></button>`).join('') || '<p class="muted">No subjects yet.</p>'}</div>
        <a class="tray-link" href="#/subjects">＋ Add or edit subjects</a>
        <h3>🍽️ Breaks</h3>
        <p class="tray-note">Breaks are fixed columns for the whole week — they don't move.</p>
        <a class="tray-link" href="#/breaks">🍱 Set up break times</a>
        <div class="trash" data-trash aria-label="Drop here to remove">🗑️ <span>Drop here to remove</span></div>`;
    }

    function renderInspector() {
      const t = tt();
      const b = selectedId && findBlock(t, selectedId);
      if (!b) {
        inspEl.innerHTML = `
          <div class="insp-empty">
            <div class="insp-empty-icon">🧸</div>
            <h3>Pick a card!</h3>
            <p>Tap any class to change its subject, teacher, length or groups.</p>
            <ul class="tips">
              <li>🔀 Drop a card on another to <b>swap</b> them</li>
              <li>↔️ Drag a card's right edge to make a <b>double period</b></li>
              <li>🎨 Drop a tray subject onto a card to <b>replace</b> it</li>
              <li>🍎 Break columns are fixed — edit them in <a href="#/breaks">Break Management</a></li>
              <li>⌨️ Arrow keys move the focused card, Shift+←/→ resize</li>
              <li>🤝 Two same lessons side by side join into one card</li>
              <li>↶ Ctrl+Z undo · Ctrl+Y redo</li>
            </ul>
          </div>`;
        return;
      }
      const d = describe(t, b);
      const day = t.days.find((x) => x.id === b.day);
      const rng = blockRange(t, b);
      const fmt = t.settings.timeFormat;
      const subjOpts = (sel) => t.subjects.map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.icon)} ${esc(s.name)}</option>`).join('');
      const teachOpts = (sel) => `<option value="">— No teacher —</option>${t.teachers.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}`;
      const next = blockAt(t, b.day, b.start + b.span);
      const mins = rng ? rng.endMin - rng.startMin : 0;
      inspEl.innerHTML = `
        <div class="insp-head" style="--c:${d.color}">
          <span class="insp-icon">${esc(d.icon)}</span>
          <div class="insp-title"><b>${esc(d.name)}</b><small>${esc(day?.name || '')} · ${rng ? `${fmtTime(rng.start, fmt)}–${fmtTime(rng.end, fmt)} (${mins} min)` : ''}</small></div>
          <button type="button" class="icon-btn" data-deselect aria-label="Close editor">✕</button>
        </div>
        ${b.groups ? `
          <div class="groups-edit">${b.groups.map((g, i) => `
            <fieldset class="group-box" style="--c:${t.subjects.find((s) => s.id === g.subjectId)?.color || '#eee'}">
              <legend><input data-g="${i}" data-gf="label" value="${esc(g.label)}" maxlength="20" aria-label="Group name"></legend>
              <label class="field"><span>Subject</span><select data-g="${i}" data-gf="subjectId">${subjOpts(g.subjectId)}</select></label>
              <label class="field"><span>Teacher</span><select data-g="${i}" data-gf="teacherId">${teachOpts(g.teacherId)}</select></label>
              ${b.groups.length > 2 ? `<button type="button" class="btn btn-ghost btn-sm" data-remove-group="${i}">Remove group</button>` : ''}
            </fieldset>`).join('')}
            <div class="row-btns">
              ${b.groups.length < LIMITS.groups ? '<button type="button" class="btn btn-ghost btn-sm" data-add-group>＋ Add group</button>' : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-merge-groups>🤝 Back to one class</button>
            </div>
          </div>
        ` : `
          <label class="field"><span>Subject</span><select data-f="subjectId">${subjOpts(b.subjectId)}</select></label>
          <label class="field"><span>Teacher</span><select data-f="teacherId">${teachOpts(b.teacherId)}</select></label>
        `}
        <div class="field"><span>Length</span>
          <div class="stepper">
            <button type="button" class="icon-btn" data-span="-1" ${b.span <= 1 ? 'disabled' : ''} aria-label="Shorter">−</button>
            <b>${b.span} period${b.span > 1 ? 's' : ''}</b>
            <button type="button" class="icon-btn" data-span="1" ${maxSpan(t, b) <= b.span ? 'disabled' : ''} aria-label="Longer">＋</button>
          </div>
        </div>
        <label class="field"><span>Note <small>(optional, e.g. room)</small></span><input data-f="note" value="${esc(b.note || '')}" maxlength="60" placeholder="Room 12, bring sneakers…"></label>
        <div class="insp-actions">
          ${!b.groups ? '<button type="button" class="btn btn-ghost btn-sm" data-split-groups>✂️ Split into groups</button>' : ''}
          ${next ? `<button type="button" class="btn btn-ghost btn-sm" data-merge-next>🔗 Merge with next</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" data-duplicate>📄 Duplicate</button>
          <button type="button" class="btn btn-danger btn-sm" data-delete>🗑️ Delete</button>
        </div>`;
    }

    // ------------------------------------------------------- inspector events
    const editSel = (fn, msg) => {
      const ok = store.mutate((d) => fn(d, findBlock(d, selectedId)), { source: 'inspector' });
      if (ok !== false && msg) toast(msg, 'success');
    };
    inspEl.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t || !selectedId) return;
      if (t.dataset.deselect !== undefined) { select(null); return; }
      if (t.dataset.span) editSel((d, b) => resizeBlock(d, b.id, b.span + Number(t.dataset.span)));
      else if (t.dataset.splitGroups !== undefined) editSel((d, b) => splitGroups(d, b.id), 'Split into two groups ✂️');
      else if (t.dataset.mergeGroups !== undefined) editSel((d, b) => mergeGroups(d, b.id), 'Back to one class 🤝');
      else if (t.dataset.addGroup !== undefined) editSel((d, b) => { b.groups.push({ label: `Group ${b.groups.length + 1}`, subjectId: d.subjects[0]?.id ?? null, teacherId: null }); });
      else if (t.dataset.removeGroup !== undefined) editSel((d, b) => { b.groups.splice(Number(t.dataset.removeGroup), 1); });
      else if (t.dataset.mergeNext !== undefined) editSel((d, b) => mergeWithNext(d, b.id), 'Merged! 🔗');
      else if (t.dataset.duplicate !== undefined) {
        const b = findBlock(tt(), selectedId);
        const spot = nextFreeCell(tt(), b.day, b.start + b.span);
        if (!spot) return toast('The timetable is full — no free spot to copy into.', 'warn');
        let newId = null;
        store.mutate((d) => {
          const src = findBlock(d, selectedId);
          const copy = { ...structuredClone(src), id: uid('b'), day: spot.day, start: spot.idx, span: 1 };
          copy.span = Math.min(src.span, maxSpan(d, copy) || 1);
          d.blocks.push(copy);
          newId = copy.id;
        }, { source: 'inspector' });
        select(newId);
        toast('Copied into the next free spot 📄', 'success');
      } else if (t.dataset.delete !== undefined) deleteBlock(selectedId);
    });
    inspEl.addEventListener('change', (e) => {
      const el = e.target;
      if (el.dataset.f && el.tagName === 'SELECT') {
        const f = el.dataset.f;
        editSel((d, b) => { b[f] = el.value || null; });
      } else if (el.dataset.gf && el.tagName === 'SELECT') {
        editSel((d, b) => { b.groups[Number(el.dataset.g)][el.dataset.gf] = el.value || null; });
      }
    });
    inspEl.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.f === 'note') {
        store.mutate((d) => { const b = findBlock(d, selectedId); if (el.value.trim()) b.note = el.value; else delete b.note; }, { source: 'insp-text', coalesce: `note-${selectedId}` });
      } else if (el.dataset.gf === 'label') {
        store.mutate((d) => { findBlock(d, selectedId).groups[Number(el.dataset.g)].label = el.value; }, { source: 'insp-text', coalesce: `glabel-${selectedId}-${el.dataset.g}` });
      }
    });

    function select(id, { focus = false } = {}) {
      selectedId = id;
      gridWrap.querySelectorAll('.tt-block.selected').forEach((x) => x.classList.remove('selected'));
      const el = id && gridWrap.querySelector(`[data-block="${id}"]`);
      if (el) { el.classList.add('selected'); bounce(el); if (focus) el.focus(); if (!focus) sound.play('soft'); }
      renderInspector();
      root.querySelector('.builder-main').classList.toggle('has-selection', !!id);
    }

    async function deleteBlock(id) {
      const b = findBlock(tt(), id);
      if (!b) return;
      const name = describe(tt(), b).name;
      renderGridAnimated(() => store.mutate((d) => { d.blocks = d.blocks.filter((x) => x.id !== id); }, { source: 'builder' }));
      sound.play('delete');
      if (selectedId === id) select(null);
      toast(`Removed ${name}. Press Ctrl+Z to undo.`, 'info');
    }

    // ---------------------------------------------------- quick-add popover
    function quickAdd(day, idx, anchor) {
      document.querySelector('.quick-add')?.remove();
      const t = tt();
      const pop = document.createElement('div');
      pop.className = 'quick-add';
      pop.setAttribute('role', 'dialog');
      const dayName = t.days.find((d) => d.id === day)?.name;
      pop.setAttribute('aria-label', `Add to ${dayName} period ${t.periods[idx].label}`);
      pop.innerHTML = `<div class="qa-head"><b>Add to ${esc(dayName)}, period ${esc(t.periods[idx].label)}</b><button type="button" class="icon-btn" data-x aria-label="Close">✕</button></div>
        <div class="qa-grid">${t.subjects.map((s) => `<button type="button" class="chip" style="--c:${s.color}" data-type="lesson" data-id="${s.id}">${esc(s.icon)} ${esc(s.abbr)}</button>`).join('')}</div>`;
      document.body.appendChild(pop);
      const r = anchor.getBoundingClientRect();
      const w = Math.min(340, innerWidth - 24);
      pop.style.width = `${w}px`;
      pop.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px`;
      const h = pop.offsetHeight;
      pop.style.top = `${r.bottom + 8 + h < innerHeight ? r.bottom + 8 : Math.max(12, r.top - h - 8)}px`;
      const close = () => { pop.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', key, true); };
      const outside = (e) => { if (!pop.contains(e.target)) close(); };
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
      setTimeout(() => document.addEventListener('pointerdown', outside, true));
      document.addEventListener('keydown', key, true);
      pop.querySelector('[data-x]').onclick = close;
      pop.addEventListener('click', (e) => {
        const c = e.target.closest('[data-type]');
        if (!c) return;
        const plan = planDrop(tt(), { create: { type: 'lesson', subjectId: c.dataset.id } }, { day, idx });
        close();
        if (!plan.ok) { sound.play('error'); return toast(plan.note, 'warn'); }
        let touched = [];
        renderGridAnimated(() => store.mutate((d) => { touched = applyPlan(d, plan); }, { source: 'builder' }));
        select(touched[0], { focus: true });
        sound.play('pop');
        const rr = anchor.getBoundingClientRect();
        sparkle(rr.left + rr.width / 2, rr.top + rr.height / 2, 8);
      });
      pop.querySelector('.chip')?.focus();
    }

    // ------------------------------------------- hold a card: switch subject / teacher
    let closeHold = null;
    function holdMenu(blockEl, startGroup = 0) {
      closeHold?.();
      const id = blockEl.dataset.block;
      let gi = Math.max(0, startGroup);
      const pop = document.createElement('div');
      pop.className = 'hold-menu';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Switch subject or teacher');
      document.body.appendChild(pop);
      const mark = () => { gridWrap.querySelectorAll('.hold-target').forEach((x) => x.classList.remove('hold-target')); gridWrap.querySelector(`[data-block="${id}"]`)?.classList.add('hold-target'); };
      mark();
      const place = () => {
        const el = gridWrap.querySelector(`[data-block="${id}"]`) || blockEl;
        const r = el.getBoundingClientRect();
        const w = Math.min(380, innerWidth - 24);
        pop.style.width = `${w}px`;
        const left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
        pop.style.left = `${left}px`;
        const h = pop.offsetHeight;
        const below = r.bottom + 10 + h < innerHeight;
        pop.style.top = `${below ? r.bottom + 10 : Math.max(12, r.top - h - 10)}px`;
        pop.style.setProperty('--ox', `${r.left + r.width / 2 - left}px`);
        pop.style.setProperty('--oy', below ? '0%' : '100%');
      };
      const fill = () => {
        const t = tt();
        const b = findBlock(t, id);
        if (!b) return close();
        const c = b.groups ? (b.groups[gi] || b.groups[0]) : b;
        const dsc = describe(t, b);
        pop.innerHTML = `
          <div class="hm-head"><span class="hm-emoji">${esc(dsc.icon)}</span><b>${esc(b.groups ? 'Two groups' : dsc.name)}</b><button type="button" class="icon-btn" data-x aria-label="Close">✕</button></div>
          ${b.groups ? `<div class="hm-tabs">${b.groups.map((g, i) => `<button type="button" class="hm-tab ${i === gi ? 'on' : ''}" data-gi="${i}">${esc(g.label)}</button>`).join('')}</div>` : ''}
          <div class="hm-label">✨ Switch subject</div>
          <div class="hm-chips">${t.subjects.map((s, i) => `<button type="button" class="chip ${s.id === c.subjectId ? 'on' : ''}" style="--c:${s.color};--i:${i}" data-subj="${s.id}">${esc(s.icon)} ${esc(s.abbr)}</button>`).join('')}</div>
          <div class="hm-label">🧑‍🏫 Switch teacher</div>
          <div class="hm-chips">${[{ id: '', name: 'No teacher' }, ...t.teachers].map((x, i) => `<button type="button" class="chip plain ${(x.id || null) === (c.teacherId || null) ? 'on' : ''}" style="--i:${i}" data-teach="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>`;
      };
      const close = () => {
        pop.remove();
        gridWrap.querySelectorAll('.hold-target').forEach((x) => x.classList.remove('hold-target'));
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('keydown', key, true);
        if (closeHold === close) closeHold = null;
      };
      const outside = (e) => { if (!pop.contains(e.target)) close(); };
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
      closeHold = close;
      fill();
      place();
      setTimeout(() => document.addEventListener('pointerdown', outside, true), 350);
      document.addEventListener('keydown', key, true);
      pop.addEventListener('click', (e) => {
        const x = e.target.closest('button');
        if (!x) return;
        if (x.dataset.x !== undefined) return close();
        if (x.dataset.gi !== undefined) { gi = Number(x.dataset.gi); fill(); sound.play('soft'); return; }
        const subj = x.dataset.subj, teach = x.dataset.teach;
        if (subj === undefined && teach === undefined) return;
        renderGridAnimated(() => store.mutate((d) => {
          const b = findBlock(d, id);
          if (!b) return false;
          const c = b.groups ? (b.groups[gi] || b.groups[0]) : b;
          if (subj !== undefined) c.subjectId = subj; else c.teacherId = teach || null;
        }, { source: 'builder' }));
        renderInspector();
        const nt = gridWrap.querySelector(`[data-block="${id}"]`);
        if (!nt) return close(); // joined with a neighbour that is now the same lesson
        mark();
        bounce(nt);
        const r = nt.getBoundingClientRect();
        sparkle(r.left + r.width / 2, r.top + r.height / 2, 10);
        sound.play(subj !== undefined ? 'swap' : 'pop');
        fill();
        place();
      });
    }

    // -------------------------------------------------------- drag & drop
    let drag = null;

    function cellFromPoint(x, y) {
      const grid = gridWrap.querySelector('[data-grid]');
      const heads = [...grid.querySelectorAll('.tt-ph')];
      const rows = [...grid.querySelectorAll('.tt-dh')];
      if (!heads.length || !rows.length) return null;
      const first = heads[0].getBoundingClientRect(), last = heads[heads.length - 1].getBoundingClientRect();
      const top = rows[0].getBoundingClientRect(), bottom = rows[rows.length - 1].getBoundingClientRect();
      if (x < first.left - 4 || x > last.right + 4 || y < top.top - 4 || y > bottom.bottom + 4) return null;
      let idx = heads.findIndex((h) => { const r = h.getBoundingClientRect(); return x >= r.left && x < r.right; });
      if (idx < 0) idx = x < first.left ? 0 : heads.length - 1;
      let r = rows.findIndex((h) => { const rr = h.getBoundingClientRect(); return y >= rr.top && y < rr.bottom; });
      if (r < 0) r = y < top.top ? 0 : rows.length - 1;
      return { day: tt().days[r].id, idx };
    }
    function colInRow(x) {
      const heads = [...gridWrap.querySelectorAll('.tt-ph')];
      let idx = heads.findIndex((h) => { const r = h.getBoundingClientRect(); return x >= r.left && x < r.right; });
      if (idx < 0) idx = x < heads[0].getBoundingClientRect().left ? 0 : heads.length - 1;
      return idx;
    }

    function clearHighlights() {
      gridWrap.querySelectorAll('.drop-ok,.drop-bad,.swap-target,.col-bad').forEach((el) => el.classList.remove('drop-ok', 'drop-bad', 'swap-target', 'col-bad'));
      trayEl.querySelector('[data-trash]')?.classList.remove('over');
    }
    function highlight(plan) {
      clearHighlights();
      if (!plan) return;
      if (plan.breakCol !== undefined) {
        gridWrap.querySelector(`[data-break-col="${plan.breakCol}"]`)?.classList.add('col-bad');
      }
      for (const [day, idx] of plan.cells || []) {
        gridWrap.querySelector(`[data-slot][data-day="${day}"][data-idx="${idx}"]`)?.classList.add(plan.ok ? 'drop-ok' : 'drop-bad');
      }
      if (plan.ok && plan.kind === 'swapContent') {
        const card = gridWrap.querySelector(`[data-block="${plan.b.id}"]`);
        (plan.b.g !== null && card?.querySelectorAll('.b-group')[plan.b.g] || card)?.classList.add('swap-target');
      }
      if (plan.ok && plan.kind === 'swap') {
        const other = plan.moves.find((m) => m.id !== drag.blockId);
        gridWrap.querySelector(`[data-block="${other?.id}"]`)?.classList.add('swap-target');
      }
      if (plan.ok && plan.kind === 'replace') gridWrap.querySelector(`[data-block="${plan.replaceId}"]`)?.classList.add('swap-target');
    }

    function onDown(e) {
      if (e.button !== 0) return;
      if (e.target.closest('select,input,textarea,a')) return;
      const breakCol = e.target.closest('[data-break-col]');
      if (breakCol) {
        const p = tt().periods[Number(breakCol.dataset.breakCol)];
        const br = tt().breakTypes.find((x) => x.id === p?.breakId);
        bounce(breakCol);
        sound.play('soft');
        toast(`${br?.icon || '🍎'} ${br?.name || 'Break'} is a fixed break for every day. Change it in Break Management.`);
        return;
      }
      const resize = e.target.closest('[data-resize]');
      const blockEl = e.target.closest('.tt-block[data-block]');
      const chip = e.target.closest('[data-chip]');
      const slot = e.target.closest('[data-slot]');
      if (!resize && !blockEl && !chip && !slot) return;
      drag = { x0: e.clientX, y0: e.clientY, started: false, src: resize ? 'resize' : blockEl ? 'block' : chip ? 'chip' : 'slot' };
      if (blockEl) {
        drag.el = blockEl;
        const gEl = e.target.closest('.b-group');
        if (gEl && blockEl.contains(gEl)) { drag.groupEl = gEl; drag.groupIndex = groupIndexOf(gEl); }
        drag.blockId = blockEl.dataset.block;
        const span = Number(blockEl.dataset.span);
        const r = blockEl.getBoundingClientRect();
        drag.grabOffset = Math.max(0, Math.min(span - 1, Math.floor(((e.clientX - r.left) / r.width) * span)));
        drag.offX = e.clientX - r.left; drag.offY = e.clientY - r.top;
        if (drag.groupEl) { const gr = drag.groupEl.getBoundingClientRect(); drag.offX = e.clientX - gr.left; drag.offY = e.clientY - gr.top; }
        // Hold still for half a second: a little menu to switch subject or teacher.
        blockEl.classList.add('holding');
        drag.holdTimer = setTimeout(() => {
          if (!drag || drag.started || drag.el !== blockEl) return;
          drag.held = true;
          blockEl.classList.remove('holding');
          sound.play('pop');
          holdMenu(blockEl, drag.groupIndex ?? 0);
        }, 500);
      } else if (chip) {
        drag.el = chip;
        drag.create = { type: 'lesson', subjectId: chip.dataset.id };
        const r = chip.getBoundingClientRect();
        drag.offX = e.clientX - r.left; drag.offY = e.clientY - r.top;
      } else drag.el = slot;
      if (drag.src !== 'slot') e.preventDefault();
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    }

    function startDrag() {
      drag.started = true;
      clearTimeout(drag.holdTimer);
      closeHold?.();
      document.querySelector('.quick-add')?.remove();
      document.body.classList.add('is-dragging');
      gridWrap.querySelector('[data-grid]')?.classList.add('dragging');
      sound.play('pick');
      if (drag.src === 'resize') { drag.el.classList.add('resizing'); return; }
      const r = (drag.groupEl || drag.el).getBoundingClientRect();
      const ghost = drag.groupEl ? groupGhost(drag.groupEl, drag.el) : drag.el.cloneNode(true);
      ghost.classList.add('drag-ghost');
      ghost.classList.remove('selected');
      ghost.removeAttribute('data-block');
      ghost.style.width = `${r.width}px`;
      ghost.style.height = `${r.height}px`;
      ghost.style.gridRow = ghost.style.gridColumn = '';
      ghost.insertAdjacentHTML('beforeend', '<span class="ghost-note"></span>');
      document.body.appendChild(ghost);
      drag.ghost = ghost;
      if (drag.src === 'block') (drag.groupEl || drag.el).classList.add('drag-source');
    }

    function onMove(e) {
      if (!drag || drag.src === 'slot' || drag.held) return;
      if (!drag.started) {
        if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
        startDrag();
      }
      e.preventDefault();
      autoScroll(e);
      if (drag.src === 'resize') {
        const b = findBlock(tt(), drag.blockId);
        const want = colInRow(e.clientX) - b.start + 1;
        const span = Math.max(1, Math.min(want, maxSpan(tt(), b)));
        drag.newSpan = span;
        drag.el.style.gridColumn = `${b.start + 2} / span ${span}`;
        return;
      }
      drag.ghost.style.transform = `translate(${e.clientX - drag.offX}px, ${e.clientY - drag.offY}px) rotate(-3deg)`;
      const over = document.elementsFromPoint(e.clientX, e.clientY);
      const onTrash = over.some((el) => el.closest?.('[data-trash]'));
      if (onTrash && drag.blockId) {
        clearHighlights();
        trayEl.querySelector('[data-trash]').classList.add('over');
        drag.plan = { trash: true, ok: true };
        drag.ghost.querySelector('.ghost-note').textContent = 'Remove';
        return;
      }
      const cell = cellFromPoint(e.clientX, e.clientY);
      if (!cell) { drag.plan = null; highlight(null); drag.ghost.querySelector('.ghost-note').textContent = ''; return; }
      const overBlock = blockAt(tt(), cell.day, cell.idx);
      const gHit = over.map((x) => x.closest?.('.b-group')).find((x) => x && !x.closest('.drag-ghost'));
      const overGroupIndex = gHit && overBlock && gHit.closest('[data-block]')?.dataset.block === overBlock.id ? groupIndexOf(gHit) : undefined;
      const plan = planDrop(tt(), drag.create ? { create: drag.create } : { blockId: drag.blockId, grabOffset: drag.grabOffset, groupIndex: drag.groupIndex },
        { ...cell, overBlockId: overBlock?.id || null, overGroupIndex });
      drag.plan = plan;
      highlight(plan);
      drag.ghost.classList.toggle('bad', !plan.ok);
      drag.ghost.querySelector('.ghost-note').textContent = plan.note || '';
    }

    function autoScroll(e) {
      const r = gridWrap.getBoundingClientRect();
      if (e.clientX > r.right - 30) gridWrap.scrollLeft += 12;
      else if (e.clientX < r.left + 30) gridWrap.scrollLeft -= 12;
    }

    function endDrag() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      document.body.classList.remove('is-dragging');
      clearHighlights();
      drag?.ghost?.remove();
      clearTimeout(drag?.holdTimer);
      drag?.el?.classList.remove('drag-source', 'resizing', 'holding');
      drag?.groupEl?.classList.remove('drag-source');
      gridWrap.querySelector('[data-grid]')?.classList.remove('dragging');
    }
    function onCancel() { endDrag(); drag = null; renderGrid(); }

    function onUp(e) {
      const d = drag;
      endDrag();
      drag = null;
      if (!d || d.held) return;
      if (!d.started) {
        if (d.src === 'block' || d.src === 'resize') select(d.blockId || d.el.dataset.block);
        else if (d.src === 'slot') quickAdd(d.el.dataset.day, Number(d.el.dataset.idx), d.el);
        else if (d.src === 'chip') {
          const sel = selectedId && findBlock(tt(), selectedId);
          if (sel && !sel.groups) {
            const plan = { ok: true, kind: 'replace', replaceId: sel.id, create: d.create };
            renderGridAnimated(() => store.mutate((x) => applyPlan(x, plan), { source: 'builder' }));
            renderInspector();
          } else {
            const spot = nextFreeCell(tt(), tt().days[0].id, 0);
            if (!spot) return toast('No empty spots left — drag onto a card to replace it.', 'warn');
            toast('Tip: drag the subject onto the timetable, or select a card first ✨');
          }
        }
        return;
      }
      if (d.src === 'resize') {
        const b = findBlock(tt(), d.blockId);
        if (d.newSpan && b && d.newSpan !== b.span) {
          store.mutate((x) => resizeBlock(x, d.blockId, d.newSpan), { source: 'builder' });
          renderGrid();
          select(d.blockId);
          sound.play('stretch');
        } else renderGrid();
        return;
      }
      const plan = d.plan;
      if (plan?.trash) { deleteBlock(d.blockId); return; }
      if (!plan || !plan.ok) {
        sound.play('error');
        return;
      }
      if (plan.kind === 'none') return;
      let touched = [];
      renderGridAnimated(() => store.mutate((x) => { touched = applyPlan(x, plan); }, { source: 'builder' }));
      sparkle(e.clientX, e.clientY, 8);
      sound.play(plan.kind === 'swap' || plan.kind === 'swapContent' ? 'swap' : plan.kind === 'create' || plan.kind === 'replace' ? 'pop' : 'drop');
      select(plan.kind === 'create' ? touched[0] : (d.blockId || plan.replaceId), { focus: true });
    }

    root.addEventListener('pointerdown', onDown);
    gridWrap.addEventListener('contextmenu', (e) => { if (e.target.closest('.tt-block')) e.preventDefault(); });
    root.querySelector('[data-open-display]').onclick = () => shell.openDisplay();

    // Keyboard: arrows move, Shift+arrows resize, Delete removes, Enter selects.
    gridWrap.addEventListener('keydown', (e) => {
      const el = e.target.closest('.tt-block');
      if (!el) return;
      const id = el.dataset.block;
      const b = findBlock(tt(), id);
      if (!b) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(id); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteBlock(id); return; }
      if (e.key === 'Escape') { select(null); return; }
      const arrows = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
      if (!arrows[e.key]) return;
      e.preventDefault();
      const [dr, dc] = arrows[e.key];
      if (e.shiftKey && dc) {
        store.mutate((x) => resizeBlock(x, id, b.span + dc), { source: 'builder' });
        renderGrid();
        select(id, { focus: true });
        return;
      }
      const di = tt().days.findIndex((x) => x.id === b.day) + dr;
      if (di < 0 || di >= tt().days.length) return;
      const idx = dc < 0 ? b.start - 1 : dc > 0 ? b.start + b.span : b.start;
      if (idx < 0 || idx >= tt().periods.length) return;
      const day = tt().days[di].id;
      const over = blockAt(tt(), day, idx);
      const plan = planDrop(tt(), { blockId: id, grabOffset: dc > 0 ? 0 : 0 }, { day, idx, overBlockId: over && over.id !== id ? over.id : null });
      if (!plan.ok || plan.kind === 'none') return;
      renderGridAnimated(() => store.mutate((x) => applyPlan(x, plan), { source: 'builder' }));
      sound.play(plan.kind === 'swap' ? 'swap' : 'drop');
      select(id, { focus: true });
    });

    renderTray();
    renderGrid();
    renderInspector();
    root.querySelector('.builder-main').classList.toggle('has-selection', !!selectedId);

    return {
      handlesHistory: true,
      onChange(evt) {
        if (evt.source === 'builder') { renderInspector(); return; }
        if (evt.source === 'insp-text') { renderGrid(); return; }
        if (evt.source === 'inspector') { renderGridAnimated(); renderInspector(); return; }
        renderTray(); renderGrid(); renderInspector();
      },
      destroy() {
        endDrag();
        closeHold?.();
        document.querySelector('.quick-add')?.remove();
        root.removeEventListener('pointerdown', onDown);
      },
    };
  },
};
