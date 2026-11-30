// PRESENTACIÓN · pantalla de acceso (login, registro, recuperación y botón de Google)
import { api } from '../api/index.js';
import { $, $$ } from './dom.js';
import { S, hooks } from './state.js';
import { busy, toast } from './feedback.js';

let authMode = 'login', resetToken = null, googleOn = false;
// Entra en el modo "nueva contraseña" con el token del enlace del correo
export function startPasswordReset(token) { resetToken = token; showAuth(); setAuthMode('reset'); }
export function setAuthMode(m) {
  authMode = m;
  const reg = m === 'register', forgot = m === 'forgot', reset = m === 'reset';
  $$('#authTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === m));
  $('#authTabs').classList.toggle('hidden', forgot || reset);
  $('#nameRow').classList.toggle('hidden', !reg);
  $('#mailRow').classList.toggle('hidden', reset);
  $('#aMail').required = !reset;
  $('#passRow').classList.toggle('hidden', forgot);
  $('#aPass').required = !forgot;
  $('#aPassLbl').textContent = reset ? 'Nueva contraseña' : 'Contraseña';
  $('#aPass').autocomplete = reg || reset ? 'new-password' : 'current-password';
  $('#passHint').classList.toggle('hidden', !(reg || reset));
  $('#authBtn').textContent = { login: 'Entrar', register: 'Crear cuenta', forgot: 'Enviarme el enlace', reset: 'Guardar contraseña' }[m];
  $('#forgotBtn').classList.toggle('hidden', m !== 'login');
  $('#backBtn').classList.toggle('hidden', !(forgot || reset));
  $('#googleWrap').classList.toggle('hidden', !(googleOn && (m === 'login' || m === 'register')));
  $('#authMsg').textContent = '';
}
export function showAuth() { S.me = null; $('#boot').classList.add('hidden'); $('#app').classList.add('hidden'); $('#auth').classList.remove('hidden'); }
$$('#authTabs button').forEach(b => b.onclick = () => setAuthMode(b.dataset.t));
$('#forgotBtn').onclick = () => setAuthMode('forgot');
$('#backBtn').onclick = () => { resetToken = null; history.replaceState(null, '', location.pathname); setAuthMode('login'); };
$('#authForm').onsubmit = async e => {
  e.preventDefault();
  const msg = $('#authMsg'); msg.style.color = 'var(--bad)'; msg.textContent = '';
  const email = $('#aMail').value.trim(), password = $('#aPass').value;
  await busy($('#authBtn'), async () => {
    try {
      if (authMode === 'register') {
        const r = await api.auth.register({ name: $('#aName').value, email, password });
        msg.style.color = 'var(--ok)'; msg.textContent = r.mensaje;
        if (r.confirmada) { setAuthMode('login'); $('#authMsg').style.color = 'var(--ok)'; $('#authMsg').textContent = r.mensaje; }
      } else if (authMode === 'forgot') {
        const r = await api.auth.forgot(email);
        msg.style.color = 'var(--ok)'; msg.textContent = r.mensaje;
      } else if (authMode === 'reset') {
        const r = await api.auth.reset(resetToken, password);
        resetToken = null; history.replaceState(null, '', location.pathname); setAuthMode('login');
        $('#authMsg').style.color = 'var(--ok)'; $('#authMsg').textContent = r.mensaje;
      } else {
        await api.auth.login(email, password);
        $('#aPass').value = ''; await hooks.enter();
      }
    } catch (err) { msg.textContent = err.message; }
  });
};



/* ---------- Google (Google Identity Services) ---------- */
async function onGoogle(resp) {
  const msg = $('#authMsg'); msg.style.color = 'var(--bad)'; msg.textContent = '';
  try {
    const r = await api.auth.google(resp.credential);
    await hooks.enter(); if (r.aviso) toast(r.aviso, true);
  } catch (e) { msg.textContent = e.message; }
}
export async function initGoogle() {
  try {
    const cfg = await api.auth.config(); if (!cfg.googleClientId) return;
    await new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = ok; sc.onerror = ko; document.head.append(sc); });
    google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: onGoogle, ux_mode: 'popup' });
    google.accounts.id.renderButton($('#googleBtn'), { theme: 'outline', size: 'large', text: 'continue_with', locale: 'es', width: 320 });
    googleOn = true; setAuthMode(authMode);
  } catch { /* sin Google: el acceso con correo y contraseña sigue funcionando */ }
}
