if (localStorage.color) document.documentElement.dataset.color = localStorage.color;
const form = document.querySelector('form'), warn = document.querySelector('.warn'), button = form.querySelector('button');
const wanted = new URLSearchParams(location.search).get('ziel');
const target = /^\/(anzeige|kamera)?(\?board=\d+)?$/.test(wanted ?? '') ? wanted : '/';

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  button.disabled = true; warn.hidden = true;
  try {
    const res = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: form.password.value, stay: form.stay.checked }) });
    if (res.ok) { location.replace(target); return; }
    warn.textContent = (await res.json().catch(() => ({}))).error ?? 'Das hat nicht geklappt';
  } catch { warn.textContent = 'Der Server ist nicht erreichbar'; }
  warn.hidden = false; button.disabled = false; form.password.select();
});
