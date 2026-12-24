// PRESENTACIÓN · punto de entrada del cliente: decide si hay sesión o si hay que mostrar el acceso
import './ui/app.js';
import { hooks } from './ui/state.js';
import { setAuthMode, showAuth, startPasswordReset, initGoogle } from './ui/auth.js';

(async function boot() {
  const m = location.hash.match(/reset=([a-f0-9]{64})/);
  if (m) { startPasswordReset(m[1]); return; }
  initGoogle();
  try { await hooks.enter(); } catch { showAuth(); setAuthMode('login'); }
})();
