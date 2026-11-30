// PRESENTACIÓN · coordinador: navegación entre vistas, carga inicial y repintado global
import { api, onSessionExpired } from '../api/index.js';
import { $, $$ } from './dom.js';
import { S, hooks } from './state.js';
import { showAuth } from './auth.js';
import { renderDash, renderLevel } from './dash.js';
import { loadTasks, renderTasks } from './tasks.js';
import { loadCity, renderCity, renderScens } from './city.js';
import { pomoInit, renderPomoTasks } from './pomodoro.js';
import { initMoodUI, loadMood } from './mood.js';
import { loadStats } from './stats.js';
import { renderCfg } from './settings.js';
import { loadAdmin } from './admin.js';
import { scen } from './state.js';

// Si el servidor responde 401 (sesión caducada), la interfaz vuelve a la pantalla de acceso
onSessionExpired(showAuth);

async function loadDashData() { try { await loadMood(true); } catch { /* el panel sigue funcionando sin ánimo */ } try { S.stats = await api.user.stats(); renderLevel(); } catch { /* */ } }

/* ---------- navegación ---------- */
const VIEWS = ['dash', 'tasks', 'pomo', 'city', 'scen', 'mood', 'stats', 'cfg', 'admin'];
export function show(v) {
  if (v === 'admin' && S.me?.role !== 'admin') v = 'dash';
  S.view = v;
  VIEWS.forEach(x => $('#v-' + x).classList.toggle('hidden', x !== v));
  $$('nav button[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  const loaders = { dash: loadDashData, tasks: loadTasks, pomo: loadTasks, city: loadCity, mood: loadMood, stats: loadStats, admin: loadAdmin, cfg: renderCfg };
  loaders[v]?.();
  hooks.renderAll();
  window.scrollTo(0, 0);
}


/* ---------- carga inicial ---------- */
export async function enter() {
  const [{ user }, scens] = await Promise.all([api.auth.me(), S.scens.huerto ? S.scens : api.world.scenarios()]);
  S.scens = scens; S.me = user;
  const u = await api.user.get(); S.me = { ...user, ...u };
  $('#auth').classList.add('hidden'); $('#boot').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#navAdmin').classList.toggle('hidden', user.role !== 'admin');
  $('#who').textContent = user.name + (user.role === 'admin' ? ' · admin' : '');
  initMoodUI(); pomoInit();
  await Promise.all([loadTasks(true), loadCity(true)]);
  show('dash');
}

/* ---------- render global ---------- */
export function renderAll() {
  if (!S.me) return;
  renderDash(); renderTasks(); renderPomoTasks(); renderCity(); renderScens();
  $('#navCity').textContent = (scen()?.icon || '🌍') + ' Mi mundo';
}
Object.assign(hooks, { show, renderAll, renderDash, enter });
$$('nav button[data-v]').forEach(b => b.onclick = () => show(b.dataset.v));
$('#logo').onclick = () => show('dash');
