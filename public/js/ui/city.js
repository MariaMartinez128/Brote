// PRESENTACIÓN · tablero del mundo y selector de escenarios
import { api } from '../api/index.js';
import { $, esc } from './dom.js';
import { S, hooks, scen } from './state.js';
import { toast, fail, confirmar, busy } from './feedback.js';

export async function loadCity(quiet) { try { S.city = await api.world.get(); } catch (e) { if (!quiet) fail(e); } renderCity(); }
export function renderCity() {
  const sc = scen(); if (!sc || !S.city) return;
  const cells = S.city.cells, built = cells.filter(Boolean).length, full = built === cells.length;
  $('#cityTitle').textContent = sc.title;
  $('#city').style.background = sc.bg; $('#city').setAttribute('aria-label', `${sc.title}: ${built} de ${cells.length} casillas`);
  const fx = S.lastFx; S.lastFx = null;
  $('#city').innerHTML = cells.map((c, i) => `<div class="${fx && fx.index === i ? fx.type : ''}">${esc(c)}</div>`).join('');
  $('#cBuilt').textContent = built; $('#cBuiltLbl').textContent = sc.built;
  $('#cLost').textContent = S.city.lost; $('#cLostLbl').textContent = sc.lost;
  $('#cityMsg').textContent = sc.tip;
  $('#celebrate').classList.toggle('hidden', !full);
  $('#resetWorld').classList.toggle('hidden', full || !built && !S.city.lost);
  renderPalette(sc);
}

/* Paleta: qué elemento crece al completar cada tipo de tarea en este escenario (🎲 = al azar) */
const TYPES = ['Estudio', 'Trabajo', 'Hábito'];
function renderPalette(sc) {
  const mine = S.me?.growChoice || {};
  $('#paletteRows').innerHTML = TYPES.map(type => {
    const sel = mine[type] || '';
    const opts = [{ e: '', label: 'Al azar', t: '🎲' }, ...(sc.grow[type] || []).map(e => ({ e, label: e, t: e }))];
    return `<div class="prow" data-type="${esc(type)}"><span class="plabel">${esc(type)}</span><div class="popts">${opts.map(o =>
      `<button class="opt ${sel === o.e ? 'on' : ''}" data-e="${esc(o.e)}" aria-pressed="${sel === o.e}" aria-label="${esc(type)}: ${esc(o.label)}">${esc(o.t)}</button>`).join('')}</div></div>`;
  }).join('');
}
$('#paletteRows').onclick = async e => {
  const b = e.target.closest('[data-e]'); if (!b) return;
  try { const r = await api.user.setGrow(b.closest('.prow').dataset.type, b.dataset.e); S.me.growChoice = r.growChoice; renderPalette(scen()); } catch (er) { fail(er); }
};
async function resetCity(btn) {
  await busy(btn, async () => { S.city = await api.world.reset(); renderCity(); hooks.renderAll(); toast('Tablero reiniciado', true); });
}
$('#newWorld').onclick = e => resetCity(e.currentTarget);
$('#resetWorld').onclick = async e => {
  const btn = e.currentTarget;
  if (await confirmar('Reiniciar tablero', 'Se vaciará este tablero y su contador de pérdidas. Tus tareas no cambian.', 'Reiniciar')) resetCity(btn);
};

export function renderScens() {
  $('#scens').innerHTML = Object.entries(S.scens).map(([id, s]) =>
    `<button class="scen ${S.me.scenario === id ? 'on' : ''}" data-id="${id}" aria-pressed="${S.me.scenario === id}"><span class="ico">${s.icon}</span><b>${esc(s.name)}</b><small>${S.me.scenario === id ? 'Escenario activo' : 'Jugar aquí'}</small></button>`).join('');
}
$('#scens').onclick = async e => {
  const b = e.target.closest('[data-id]'); if (!b || b.dataset.id === S.me.scenario) return;
  try { const r = await api.user.setScenario(b.dataset.id); S.me.scenario = r.scenario; S.city = r.city; S.me.growChoice = r.growChoice || {}; hooks.renderAll(); hooks.show('city'); } catch (er) { fail(er); }
};
