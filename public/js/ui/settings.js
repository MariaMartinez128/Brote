// PRESENTACIÓN · configuración de la cuenta (perfil, tema, contraseña, exportar y eliminar datos)
import { api } from '../api/index.js';
import { $ } from './dom.js';
import { S, hooks, store } from './state.js';
import { toast, fail, ask, busy } from './feedback.js';
import { showAuth, setAuthMode } from './auth.js';
import { pomoShutdown } from './pomodoro.js';

export function renderCfg() {
  $('#pfName').value = S.me.name; $('#pfMail').value = S.me.email;
  const sin = S.me.hasPassword === false;                      // cuenta creada con Google, sin contraseña propia
  $('#pwCur').required = !sin; $('#pwCur').parentElement.classList.toggle('hidden', sin);
  $('#pwBtn').textContent = sin ? 'Crear contraseña' : 'Cambiar contraseña';
}
$('#pfSave').onclick = e => busy(e.currentTarget, async () => { const u = await api.user.update({ name: $('#pfName').value }); S.me = { ...S.me, ...u }; $('#who').textContent = S.me.name + (S.me.role === 'admin' ? ' · admin' : ''); toast('Perfil guardado', true); hooks.renderAll(); });
$('#themeBtn').onclick = () => { const d = document.documentElement, n = d.dataset.theme === 'dark' ? 'light' : 'dark'; d.dataset.theme = n; try { localStorage.setItem('brote_theme', n); } catch { /* */ } };
$('#pwForm').onsubmit = async e => {
  e.preventDefault();
  await busy($('#pwBtn'), async () => { await api.user.changePassword($('#pwCur').value, $('#pwNew').value); $('#pwForm').reset(); S.me.hasPassword = true; renderCfg(); toast('Contraseña guardada', true); });
};
$('#exportBtn').onclick = e => busy(e.currentTarget, async () => {
  const blob = await api.user.exportData();
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'brote-mis-datos.json'; a.click(); URL.revokeObjectURL(url);
});
$('#delAcc').onclick = async () => {
  const sin = S.me.hasPassword === false;
  const v = await ask({ title: 'Eliminar mi cuenta', text: `Se borrarán para siempre tu cuenta y todos tus datos. ${sin ? 'Escribe tu correo para confirmar.' : 'Escribe tu contraseña para confirmar.'}`, ok: 'Eliminar para siempre', danger: true,
    fields: [sin ? { name: 'email', label: 'Tu correo', type: 'email', required: true } : { name: 'password', label: 'Contraseña', type: 'password', required: true }] });
  if (!v) return;
  try { await api.user.remove(v); store.del('brote_pomo'); showAuth(); setAuthMode('login'); $('#authMsg').style.color = 'var(--ok)'; $('#authMsg').textContent = 'Tu cuenta ha sido eliminada.'; } catch (e) { fail(e); }
};
$('#logout').onclick = async () => { try { await api.auth.logout(); } catch { /* */ } store.del('brote_pomo'); pomoShutdown(); showAuth(); setAuthMode('login'); };
