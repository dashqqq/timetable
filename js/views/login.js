// First-time registration (name + username + PIN) and the PIN login screen.
import * as api from '../api.js';
import * as store from '../store.js';
import * as sound from '../sound.js';
import { esc, mascotHTML, sparkle, bounce, brandHTML, confirmDialog, toast } from '../ui.js';

function greeting(name) {
  const h = new Date().getHours();
  const who = name ? `, ${name}` : '';
  return h < 12 ? `🌞 Good morning${who}!` : h < 17 ? `🌈 Good afternoon${who}!` : `🌙 Good evening${who}!`;
}

/** A PIN field with big friendly keypad buttons; also accepts typing. */
function pinPad(id, label) {
  return `<div class="pin-field" data-pin="${id}">
    <span class="pin-label" id="${id}-label">${label}</span>
    <div class="pin-dots" aria-hidden="true">${'<i></i>'.repeat(8)}</div>
    <input class="pin-input" id="${id}" name="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8"
      autocomplete="off" aria-labelledby="${id}-label">
    <div class="pin-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-key="${n}">${n}</button>`).join('')}
      <button type="button" data-key="clear" aria-label="Clear">✕</button><button type="button" data-key="0">0</button><button type="button" data-key="back" aria-label="Delete last number">⌫</button></div>
  </div>`;
}

function wirePinPads(root) {
  root.querySelectorAll('.pin-field').forEach((field) => {
    const input = field.querySelector('input');
    const dots = [...field.querySelectorAll('.pin-dots i')];
    const paint = () => {
      input.value = input.value.replace(/\D/g, '').slice(0, 8);
      dots.forEach((d, i) => { d.classList.toggle('on', i < input.value.length); d.classList.toggle('slot', i < Math.max(4, input.value.length)); });
    };
    input.addEventListener('input', paint);
    field.querySelector('.pin-dots').addEventListener('click', () => input.focus());
    field.querySelectorAll('[data-key]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.key;
      if (k === 'back') input.value = input.value.slice(0, -1);
      else if (k === 'clear') input.value = '';
      else if (input.value.length < 8) input.value += k;
      paint();
      input.dispatchEvent(new Event('pin-change'));
    }));
    paint();
  });
}

export async function renderLogin(root, { onLoggedIn }) {
  let setup = { setupDone: true, appName: store.state.appName };
  try { setup = await api.get('/api/setup'); } catch { /* offline */ }
  if (setup.appName) { store.state.appName = setup.appName; document.title = `Welcome · ${setup.appName}`; }
  if (setup.needsConnect) return renderConnect(root, setup, { onLoggedIn });
  const firstTime = !setup.setupDone;
  let savedUser = '';
  try { savedUser = localStorage.getItem('tt-username') || ''; } catch { /* ignore */ }

  root.innerHTML = `
  <div class="login-page">
    <div class="login-sky" aria-hidden="true"><span class="cloud c1">☁️</span><span class="cloud c2">☁️</span><span class="cloud c3">☁️</span><span class="sun">🌞</span></div>
    <div class="login-card ${firstTime ? 'is-setup' : ''}">
      <button type="button" class="login-mascot" aria-label="Say hi to the mascot">${mascotHTML('buddy', 'waving')}</button>
      <div class="speech" aria-live="polite">
        <p class="speech-main">${esc(firstTime ? '👋 Hello! Let\'s set up your timetable.' : greeting(''))}</p>
        <p class="speech-sub">${firstTime ? 'You only do this once — after that you stay logged in.' : 'Type your username and PIN to come back in.'}</p>
      </div>
      <h1 class="login-title">${brandHTML(store.state.appName)}</h1>
      <form class="login-form" novalidate>
        ${firstTime ? `
          ${setup.setupCodeRequired ? `<label class="field"><span>Setup code <small>(you got this with the link)</small></span><input name="setupCode" required autocomplete="off" autocapitalize="off" spellcheck="false"></label>` : ''}
          <label class="field"><span>Your name</span><input name="displayName" maxlength="40" required placeholder="e.g. Ms. Smith" autocomplete="name"></label>
          <label class="field"><span>Choose a username</span><input name="username" maxlength="32" required autocapitalize="off" spellcheck="false" placeholder="e.g. msmith" autocomplete="username"></label>
          <div class="pin-pair">${pinPad('pin', 'Choose a PIN')}${pinPad('pin2', 'Type it again')}</div>
          <p class="pin-hint">Your PIN is 4–8 numbers. You'll only need it if you log out${setup.local ? '' : ' or use another device'}.</p>
        ` : `
          <label class="field"><span>Username</span><input name="username" maxlength="32" required autocapitalize="off" spellcheck="false" value="${esc(savedUser)}" autocomplete="username"></label>
          ${pinPad('pin', 'PIN')}
        `}
        <p class="form-error" role="alert" hidden></p>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${firstTime ? '✨ Create my timetable' : "Let's go! 🚀"}</button>
      </form>
      ${firstTime ? '' : setup.local
        ? '<p class="forgot">Forgot your PIN? <button type="button" class="link-btn" data-reset-login>Reset the login</button> — your timetables are kept.</p>'
        : '<p class="forgot">Forgot your PIN? Run <code>npm run reset-pin</code> on the computer running the app — your timetables are kept.</p>'}
      ${setup.local && firstTime ? '<p class="forgot">☁️ Saved in your private GitHub storage — your other devices see the same timetable.</p>' : ''}
    </div>
  </div>`;

  const card = root.querySelector('.login-card');
  const mascot = root.querySelector('.login-mascot .mascot');
  const form = root.querySelector('form');
  const err = root.querySelector('.form-error');
  wirePinPads(root);

  // Mascot: eyes follow the pointer, covers its eyes while a PIN is typed.
  const pupils = mascot.querySelector('.m-pupils');
  const onMove = (e) => {
    if (!document.body.contains(pupils)) return document.removeEventListener('pointermove', onMove);
    const r = mascot.getBoundingClientRect();
    const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / 300));
    const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / 300));
    pupils.style.transform = `translate(${dx * 3}px, ${dy * 3}px)`;
  };
  document.addEventListener('pointermove', onMove);
  root.querySelectorAll('.pin-field').forEach((f) => {
    f.addEventListener('focusin', () => mascot.classList.add('shy'));
    f.addEventListener('focusout', () => setTimeout(() => { if (!f.contains(document.activeElement)) mascot.classList.remove('shy'); }));
  });
  root.querySelector('.login-mascot').onclick = (e) => { bounce(mascot); sound.play('pop'); sparkle(e.clientX, e.clientY, 10); };

  const fail = (msg) => {
    err.textContent = msg;
    err.hidden = false;
    sound.play('error');
    card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
  };

  root.querySelector('[data-reset-login]')?.addEventListener('click', async () => {
    const ok = await confirmDialog('Reset the login? Your timetables stay safe, and you can choose a new username and PIN straight away (your other devices will ask for the new PIN).', { ok: 'Reset login', danger: true });
    if (!ok) return;
    await api.post('/api/reset-login');
    toast('Login reset — choose a new username and PIN 🔑', 'success');
    renderLogin(root, { onLoggedIn });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const username = form.username.value.trim();
    const pin = form.pin.value;
    if (firstTime) {
      const displayName = form.displayName.value.trim();
      if (setup.setupCodeRequired && !form.setupCode.value.trim()) return fail('Please type the setup code you were given with the link.');
      if (!displayName) return fail('Please tell us your name.');
      if (!/^[a-z0-9._-]{3,32}$/i.test(username)) return fail('Usernames need 3–32 letters, numbers, dots, dashes or underscores.');
      if (!/^\d{4,8}$/.test(pin)) return fail('Your PIN must be 4–8 numbers.');
      if (pin !== form.pin2.value) return fail("The two PINs don't match — try again.");
    } else {
      if (!username) return fail('Please type your username.');
      if (!/^\d{4,8}$/.test(pin)) return fail('Please type your PIN (4–8 numbers).');
    }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const { user } = firstTime
        ? await api.post('/api/setup', { displayName: form.displayName.value.trim(), username, pin, setupCode: form.setupCode?.value.trim() || '' })
        : await api.post('/api/login', { username, pin });
      try { localStorage.setItem('tt-username', user.username); } catch { /* ignore */ }
      if (firstTime) { try { const s2 = await api.get('/api/setup'); if (s2.appName) store.state.appName = s2.appName; } catch { /* keep current name */ } }
      mascot.classList.remove('shy');
      bounce(mascot);
      sound.play('success');
      onLoggedIn(user);
    } catch (ex) {
      form.pin.value = '';
      form.pin.dispatchEvent(new Event('input'));
      fail(ex.message);
      btn.disabled = false;
    }
  });
  (firstTime ? (form.setupCode || form.displayName) : (savedUser ? form.pin : form.username)).focus();
}

/** GitHub Pages version: link this device to the timetable storage (data.json in a private GitHub repository). */
function renderConnect(root, setup, { onLoggedIn }) {
  root.innerHTML = `
  <div class="login-page">
    <div class="login-sky" aria-hidden="true"><span class="cloud c1">☁️</span><span class="cloud c2">☁️</span><span class="sun">🌞</span></div>
    <div class="login-card">
      <div class="login-mascot">${mascotHTML('buddy', 'waving')}</div>
      <div class="speech">
        <p class="speech-main">🔗 Let's connect this device</p>
        <p class="speech-sub">Open the <b>connection link</b> you were sent on this device — or paste it below. You only do this once per device.</p>
      </div>
      <h1 class="login-title">${brandHTML(store.state.appName)}</h1>
      ${setup.connectError ? `<p class="form-error" role="alert">${esc(setup.connectError)}</p>` : ''}
      <form class="login-form" data-connect novalidate>
        <label class="field"><span>Connection link</span><textarea name="key" rows="3" required spellcheck="false" placeholder="https://…#connect=…"></textarea></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn btn-primary btn-lg btn-block" type="submit">🔗 Connect</button>
      </form>
      <details class="make-link">
        <summary>Setting this up for the first time? Make a connection link</summary>
        <p class="pin-hint">You need a <b>private</b> GitHub repository with a <code>data.json</code> file, and a fine-grained access key that can read and write only that repository.</p>
        <form data-make novalidate>
          <label class="field"><span>Private repository <small>(your-username/repository-name)</small></span><input name="repo" required spellcheck="false" autocapitalize="off" placeholder="e.g. msmith/timetable-data"></label>
          <label class="field"><span>Access key <small>(starts with github_pat_)</small></span><input name="token" type="password" required spellcheck="false" autocomplete="off"></label>
          <button class="btn btn-ghost btn-block" type="submit">✨ Make the link</button>
        </form>
        <div class="made-link" hidden>
          <label class="field"><span>Your connection link — send it privately, it works like a key</span><textarea readonly rows="4" data-link></textarea></label>
          <div class="row-btns"><button type="button" class="btn btn-ghost btn-sm" data-copy>📋 Copy link</button>
            <button type="button" class="btn btn-primary btn-sm" data-use>🔗 Connect this device with it</button></div>
        </div>
      </details>
    </div>
  </div>`;
  const form = root.querySelector('[data-connect]');
  const err = form.querySelector('.form-error');
  const connect = async (key) => {
    err.hidden = true;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await api.post('/api/connect', { key });
      sound.play('success');
      toast('This device is connected to your timetable 🔗', 'success');
      renderLogin(root, { onLoggedIn });
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
      sound.play('error');
      btn.disabled = false;
    }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const key = form.key.value.trim();
    if (!key) { err.textContent = 'Please paste the connection link.'; err.hidden = false; return; }
    connect(key);
  });
  const make = root.querySelector('[data-make]');
  const out = root.querySelector('.made-link');
  make.addEventListener('submit', async (e) => {
    e.preventDefault();
    const repo = make.repo.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
    const token = make.token.value.trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return toast('Type the repository as your-username/repository-name.', 'warn');
    if (token.length < 20) return toast('Paste the whole access key (it starts with github_pat_).', 'warn');
    const { makeConnectionKey } = await import('../localapi.js');
    out.querySelector('[data-link]').value = `${location.origin}${location.pathname}#connect=${makeConnectionKey({ repo, token })}`;
    out.hidden = false;
  });
  out.querySelector('[data-copy]').onclick = async () => {
    const ta = out.querySelector('[data-link]');
    try { await navigator.clipboard.writeText(ta.value); toast('Link copied 📋', 'success'); }
    catch { ta.select(); document.execCommand('copy'); toast('Link copied 📋', 'success'); }
  };
  out.querySelector('[data-use]').onclick = () => connect(out.querySelector('[data-link]').value);
}
