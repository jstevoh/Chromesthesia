// The switch on the privacy page. The app reads the same key (src/consent/consent.ts), and
// an open app hears the change and stops or starts straight away.
const KEY = 'chromesthesia.analytics';
const state = document.getElementById('state');
const button = document.getElementById('change');

const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

// What Google Analytics and Firebase leave in this browser after a yes.
function forget() {
  for (const name of document.cookie.split('; ').map(c => c.split('=')[0])) {
    if (!name.startsWith('_ga')) continue;
    for (const domain of ['', `; domain=${location.hostname}`]) {
      document.cookie = `${name}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT${domain}`;
    }
  }
  for (const db of ['firebase-installations-database', 'firebase-heartbeat-database']) indexedDB.deleteDatabase(db);
}

function show() {
  const on = read() === 'yes';
  state.textContent = on ? 'Your visits on this device are being counted.' : 'Your visits on this device are not being counted.';
  button.textContent = on ? 'Stop counting' : 'Allow counting';
}

button.addEventListener('click', () => {
  const next = read() === 'yes' ? 'no' : 'yes';
  try { localStorage.setItem(KEY, next); } catch {
    state.textContent = 'This browser does not let the page keep a choice, so your visits are not counted.';
    return;
  }
  if (next === 'no') forget();
  show();
});
window.addEventListener('storage', show);
button.hidden = false;
show();
