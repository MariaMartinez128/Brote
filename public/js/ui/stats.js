// PRESENTACIÓN · estadísticas, nivel y logros
import { api } from '../api/index.js';
import { $, esc } from './dom.js';
import { S, MOODS } from './state.js';
import { fail } from './feedback.js';
import { renderLevel } from './dash.js';

function barChart(dias) {
  const W = 640, H = 200, padL = 28, padB = 24, n = dias.length, gw = (W - padL) / n;
  const maxT = Math.max(4, ...dias.map(d => d.done)), maxF = Math.max(30, ...dias.map(d => d.focus)), ch = H - padB - 10;
  let g = [0, .5, 1].map(f => `<line class="grid" x1="${padL}" x2="${W}" y1="${10 + ch * (1 - f)}" y2="${10 + ch * (1 - f)}"/><text x="${padL - 4}" y="${14 + ch * (1 - f)}" text-anchor="end">${Math.round(maxT * f)}</text>`).join('');
  dias.forEach((d, i) => {
    const x = padL + i * gw, h1 = ch * d.done / maxT, h2 = ch * Math.min(d.focus, maxF) / maxF;
    g += `<rect class="b1" x="${x + gw * .12}" y="${10 + ch - h1}" width="${gw * .36}" height="${h1}" rx="2"><title>${d.date}: ${d.done} tareas</title></rect>`;
    g += `<rect class="b2" x="${x + gw * .5}" y="${10 + ch - h2}" width="${gw * .36}" height="${h2}" rx="2"><title>${d.date}: ${d.focus} min de concentración</title></rect>`;
    g += `<text x="${x + gw / 2}" y="${H - 8}" text-anchor="middle">${+d.date.slice(8)}</text>`;
  });
  const total = dias.reduce((s, d) => s + d.done, 0), min = dias.reduce((s, d) => s + d.focus, 0);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Últimos 14 días: ${total} tareas completadas y ${min} minutos de concentración">${g}</svg>`;
}
export async function loadStats() {
  try { S.stats = await api.user.stats(); } catch (e) { return fail(e); }
  const s = S.stats, t = s.totales;
  renderLevel();
  $('#stLevel').textContent = `Nivel ${s.nivel}`; $('#stXp').textContent = `${s.xpNivel} / ${s.xpPorNivel} XP para el siguiente nivel`; $('#stBar').style.width = s.xpNivel / s.xpPorNivel * 100 + '%';
  const box = (n, l) => `<div class="stat"><div class="big">${n}</div><span class="muted">${l}</span></div>`;
  $('#stTotals').innerHTML = box(t.hechas, 'tareas completadas') + box(t.falladas, 'tareas falladas') + box(t.sesiones, 'sesiones Pomodoro') + box(Math.round(t.minutosFoco / 60 * 10) / 10 + ' h', 'de concentración') + box(t.mundosCompletos, 'mundos completados') + box(t.vencidas, 'tareas vencidas');
  $('#stChart').innerHTML = barChart(s.dias);
  const maxM = Math.max(1, ...Object.values(s.animos));
  $('#stMoods').innerHTML = Object.entries(MOODS).map(([k, m]) => `<div><span>${m.e} ${m.n}</span><div class="bar"><i style="width:${(s.animos[k] || 0) / maxM * 100}%;background:var(--accent)"></i></div><b>${s.animos[k] || 0}</b></div>`).join('');
  $('#stStreaks').innerHTML = `🔥 ${s.rachas.tareas} día${s.rachas.tareas === 1 ? '' : 's'} seguidos completando tareas<br>💬 ${s.rachas.animo} día${s.rachas.animo === 1 ? '' : 's'} seguidos registrando tu ánimo`;
  // Bonificaciones secretas: la tarjeta solo aparece cuando se ha descubierto al menos una
  const bn = s.bonificaciones, card = $('#stBonusCard');
  card.classList.toggle('hidden', !bn.descubiertas.length);
  $('#stBonus').innerHTML = bn.descubiertas.map(b => `<div class="logro"><span class="ico">${b.icon}</span><div><b>${esc(b.name)}</b><small>${b.veces} ${b.veces === 1 ? 'vez' : 'veces'} · +${b.xp} XP en total</small></div></div>`).join('');
  $('#stBonusHint').textContent = bn.hayMas ? 'Hay más sorpresas por descubrir. Sigue jugando.' : '¡Las has descubierto todas!';
  $('#stLogN').textContent = `${s.logros.filter(l => l.unlocked).length}/${s.logros.length}`;
  $('#stLogros').innerHTML = s.logros.map(l => `<div class="logro ${l.unlocked ? '' : 'lock'}"><span class="ico">${l.icon}</span><div><b>${esc(l.name)}</b><small>${esc(l.desc)}</small><div class="bar"><i style="width:${l.value / l.target * 100}%"></i></div><small>${l.value}/${l.target}</small></div></div>`).join('');
}
