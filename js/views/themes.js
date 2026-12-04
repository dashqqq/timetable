// Themes & Customization with a live preview.
import * as store from '../store.js';
import { esc, toast, pickEmoji, sparkleScreen, mascotHTML, MASCOTS, formDialog, confirmDialog, modal, bounce } from '../ui.js';
import { THEMES, FONTS, PATTERNS, COLOR_KEYS, allThemes, resolveTheme, themeCard } from '../theme.js';
import { gridHTML } from '../grid.js';
import { now } from '../clock.js';
import { uid } from '../shared/defaults.js';
import { LIMITS } from '../shared/validate.js';
import { toggle, seg } from './common.js';
import * as sound from '../sound.js';

export default {
  render(root) {
    const tt = () => store.state.draft;

    function render() {
      const t = tt();
      const a = t.appearance;
      const isImg = t.logo.startsWith('data:');
      root.innerHTML = `
        <div class="page-head"><div><h1>🎨 Themes & Customization</h1><p class="sub">Every change shows up instantly in the live preview.</p></div></div>
        <div class="custom-layout">
          <div class="custom-main">
            <section class="card section-card">
              <h2>🌈 Theme library</h2>
              <div class="theme-grid" data-themes>${allThemes(t).map((th) => themeCard(th, th.id === a.themeId)).join('')}</div>
              <div class="row-btns">
                <button type="button" class="btn btn-ghost btn-sm" data-new-theme ${a.customThemes.length >= LIMITS.customThemes ? 'disabled' : ''}>✨ Create custom theme</button>
                ${resolveTheme(t).custom ? `<button type="button" class="btn btn-ghost btn-sm" data-edit-theme>✏️ Edit “${esc(resolveTheme(t).name)}”</button>
                  <button type="button" class="btn btn-ghost btn-sm danger-text" data-del-theme>🗑️ Delete it</button>` : ''}
              </div>
            </section>

            <section class="card section-card">
              <h2>🏫 Class & logo</h2>
              <div class="form-grid">
                <label class="field"><span>Class name & section</span><input data-a="className" value="${esc(t.className)}" maxlength="40" required></label>
              </div>
              <div class="field"><span>School logo</span>
                <div class="logo-row">
                  <div class="logo-preview">${isImg ? `<img src="${t.logo}" alt="School logo">` : esc(t.logo)}</div>
                  <button type="button" class="btn btn-ghost btn-sm" data-logo-emoji>😀 Pick emoji</button>
                  <label class="btn btn-ghost btn-sm file-btn">🖼️ Upload image<input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" data-logo-file hidden></label>
                  ${isImg ? '<button type="button" class="btn btn-ghost btn-sm" data-logo-reset>↩ Use emoji</button>' : ''}
                </div>
                <small class="help">PNG, JPG, GIF, WEBP or SVG up to 300 KB.</small>
              </div>
            </section>

            <section class="card section-card">
              <h2>✍️ Text & cards</h2>
              <div class="form-grid">
                <label class="field"><span>Font</span><select data-a="font">${FONTS.map((f) => `<option value="${f}" ${f === a.font ? 'selected' : ''} style="font-family:'${f}'">${f}</option>`).join('')}</select></label>
                <label class="field"><span>Text size: <b data-scale-label>${Math.round(a.fontScale * 100)}%</b></span>
                  <input type="range" min="0.8" max="1.4" step="0.05" value="${a.fontScale}" data-a="fontScale"></label>
              </div>
              <div class="field"><span>Card corners</span>${seg('corner', a.corner, [['sharp', '◻️ Neat'], ['round', '🟦 Rounded'], ['bubbly', '🫧 Bubbly']])}</div>
              <div class="field"><span>Card style</span>${seg('cardStyle', a.cardStyle, [['soft', '☁️ Soft shadow'], ['flat', '▭ Flat'], ['sticker', '🏷️ Sticker'], ['outline', '✏️ Outline']])}</div>
            </section>

            <section class="card section-card">
              <h2>🧸 Background, mascot & decorations</h2>
              <div class="field"><span>Background pattern</span>
                <div class="pattern-row">${PATTERNS.map((p) => `<button type="button" class="pattern-btn ${p === a.pattern ? 'on' : ''}" data-pattern="${p}" aria-pressed="${p === a.pattern}">${{ none: '⬜', dots: '⚪', stars: '⭐', clouds: '☁️', hearts: '💗', flowers: '🌼', leaves: '🍃', waves: '🌊', moons: '🌙', grid: '▦' }[p]} ${p}</button>`).join('')}</div>
              </div>
              <div class="field"><span>Mascot</span>
                <div class="mascot-row">${MASCOTS.map((m) => `<button type="button" class="mascot-btn ${m.id === a.mascot ? 'on' : ''}" data-mascot="${esc(m.id)}" title="${m.label}" aria-label="${m.label}" aria-pressed="${m.id === a.mascot}">${m.id === 'buddy' || m.id === 'moon' ? mascotHTML(m.id, 'tiny') : m.id}</button>`).join('')}</div>
              </div>
              ${toggle('decorations', a.decorations, 'Floating decorations', 'Gently drifting theme stickers in the background')}
            </section>
          </div>
          <aside class="custom-preview card" aria-label="Live preview">
            <div class="preview-head"><b>👀 Live preview</b><a href="#/preview" class="btn btn-ghost btn-sm">Full preview</a></div>
            <div data-live></div>
          </aside>
        </div>`;
      renderPreview();
    }

    function renderPreview() {
      const box = root.querySelector('[data-live]');
      if (!box) return;
      const t = tt();
      const logo = t.logo.startsWith('data:') ? `<img src="${t.logo}" alt="">` : esc(t.logo);
      box.innerHTML = `
        <div class="live-head"><span class="live-logo">${logo}</span><div><h3>Class ${esc(t.className)}</h3></div>${mascotHTML(t.appearance.mascot, 'small')}</div>
        <div class="live-grid">${gridHTML(t, { now: now() })}</div>
        `;
    }

    const set = (fn, coalesce) => store.mutate(fn, { source: 'form', coalesce });

    root.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.a === 'className') {
        if (el.dataset.a === 'className' && !el.value.trim()) { el.setCustomValidity('Required'); el.reportValidity(); return; }
        el.setCustomValidity('');
        set((d) => { d[el.dataset.a] = el.value; }, `a-${el.dataset.a}`);
      } else if (el.dataset.a === 'fontScale') {
        root.querySelector('[data-scale-label]').textContent = `${Math.round(el.value * 100)}%`;
        set((d) => { d.appearance.fontScale = Number(el.value); }, 'a-scale');
      }
    });
    root.addEventListener('change', async (e) => {
      const el = e.target;
      if (el.dataset.a === 'font') set((d) => { d.appearance.font = el.value; });
      else if (el.dataset.toggle === 'decorations') set((d) => { d.appearance.decorations = el.checked; });
      else if (el.dataset.logoFile !== undefined) {
        const file = el.files[0];
        if (!file) return;
        if (file.size > 300 * 1024) return toast('That image is over 300 KB — try a smaller one.', 'warn');
        const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
        if (!/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/.test(url)) return toast('Please choose a PNG, JPG, GIF, WEBP or SVG image.', 'warn');
        set((d) => { d.logo = url; });
        render();
        toast('Logo updated 🖼️', 'success');
      }
    });
    root.addEventListener('click', async (e) => {
      const th = e.target.closest('[data-theme]');
      if (th) {
        const theme = allThemes(tt()).find((x) => x.id === th.dataset.theme);
        set((d) => {
          d.appearance.themeId = theme.id;
          d.appearance.font = theme.font || d.appearance.font;
          d.appearance.pattern = theme.pattern || d.appearance.pattern;
          d.appearance.mascot = theme.mascot || d.appearance.mascot;
        });
        render();
        sparkleScreen();
        sound.play('theme');
        toast(`${theme.emoji || '🎨'} ${theme.name} theme on!`, 'success');
        return;
      }
      const sg = e.target.closest('[data-seg]');
      if (sg) { set((d) => { d.appearance[sg.dataset.seg] = sg.dataset.value; }); render(); return; }
      const pt = e.target.closest('[data-pattern]');
      if (pt) { set((d) => { d.appearance.pattern = pt.dataset.pattern; }); render(); return; }
      const ms = e.target.closest('[data-mascot]');
      if (ms) { set((d) => { d.appearance.mascot = ms.dataset.mascot; }); render(); sound.play('pop'); bounce(root.querySelector('.live-head .mascot')); return; }
      if (e.target.closest('[data-logo-emoji]')) {
        const v = await pickEmoji(e.target.closest('button'), tt().logo.startsWith('data:') ? '' : tt().logo);
        if (v) { set((d) => { d.logo = v; }); render(); }
        return;
      }
      if (e.target.closest('[data-logo-reset]')) { set((d) => { d.logo = '🏫'; }); render(); return; }
      if (e.target.closest('[data-new-theme]')) return themeEditor(null);
      if (e.target.closest('[data-edit-theme]')) return themeEditor(resolveTheme(tt()));
      if (e.target.closest('[data-del-theme]')) {
        const cur = resolveTheme(tt());
        if (!(await confirmDialog(`Delete the custom theme <b>${esc(cur.name)}</b>?`, { ok: 'Delete', danger: true }))) return;
        set((d) => { d.appearance.customThemes = d.appearance.customThemes.filter((x) => x.id !== cur.id); d.appearance.themeId = THEMES[0].id; });
        render();
      }
    });

    async function themeEditor(existing) {
      const base = existing || resolveTheme(tt());
      const colors = { ...base.colors };
      const body = `
        <div class="form-grid">
          <label class="field"><span>Theme name</span><input name="name" maxlength="40" required value="${esc(existing ? existing.name : `My ${base.name}`)}"></label>
          <div class="field"><span>Icon</span><button type="button" class="emoji-btn" data-te-emoji>${esc(base.emoji || '🎨')}</button></div>
        </div>
        <div class="color-grid">${COLOR_KEYS.map(([k, label]) => `<label class="color-pick"><input type="color" name="c_${k}" value="${colors[k]}"><span>${label}</span></label>`).join('')}</div>
        <label class="check"><input type="checkbox" name="dark" ${base.dark ? 'checked' : ''}> Dark background (light text)</label>
        <label class="field"><span>Sounds</span><select name="soundStyle">${sound.PROFILE_LIST.map(([id, p]) => `<option value="${id}" ${id === (base.soundStyle || (sound.PROFILES[base.id] ? base.id : 'rainbow')) ? 'selected' : ''}>${p.emoji} ${p.label}</option>`).join('')}</select></label>
        <div class="te-preview" data-te-preview></div>`;
      let emoji = base.emoji || '🎨';
      const result = await modal({
        title: existing ? '✏️ Edit custom theme' : '✨ New custom theme',
        body, wide: true,
        actions: [{ label: 'Cancel', value: null }, { label: existing ? 'Save theme' : 'Create theme', kind: 'primary', submit: true }],
        onMount: (form) => {
          const prev = form.querySelector('[data-te-preview]');
          const paint = () => {
            const c = Object.fromEntries(COLOR_KEYS.map(([k]) => [k, form[`c_${k}`].value]));
            prev.innerHTML = themeCard({ id: 'preview', name: form.name.value || 'Preview', emoji, colors: c, pattern: tt().appearance.pattern, font: tt().appearance.font }, true);
          };
          form.addEventListener('input', paint);
          form.querySelector('[data-te-emoji]').onclick = async (ev) => {
            const v = await pickEmoji(ev.currentTarget, emoji);
            if (v) { emoji = v; ev.target.textContent = v; paint(); }
          };
          paint();
        },
        onSubmit: (form) => {
          if (!form.name.value.trim()) throw new Error('Please name your theme.');
          return {
            name: form.name.value.trim(), emoji, dark: form.dark.checked, soundStyle: form.soundStyle.value,
            colors: Object.fromEntries(COLOR_KEYS.map(([k]) => [k, form[`c_${k}`].value])),
          };
        },
      });
      if (!result) return;
      set((d) => {
        if (existing) Object.assign(d.appearance.customThemes.find((x) => x.id === existing.id), result);
        else {
          const id = uid('theme');
          d.appearance.customThemes.push({ id, font: d.appearance.font, pattern: d.appearance.pattern, mascot: d.appearance.mascot, decor: base.decor || ['⭐', '✨'], ...result });
          d.appearance.themeId = id;
        }
      });
      render();
      sparkleScreen();
      toast(existing ? 'Theme saved 🎨' : 'Your custom theme is ready! 🎨', 'success');
    }

    render();
    return {
      onChange(evt) { if (evt.source === 'form') renderPreview(); else render(); },
    };
  },
};
