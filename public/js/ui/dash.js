// PRESENTACIÓN · panel de inicio
import { $, $$ } from './dom.js';
import { S, hooks, isToday, scen, fmt } from './state.js';

export function renderLevel() { if (S.stats) $('#navLvl').textContent = `Nivel ${S.stats.nivel} · ${S.stats.xp} XP`; }

export function renderDash() {
  const hr = new Date().getHours();
  $('#hello').textContent = `${hr < 6 ? 'Buenas noches' : hr < 13 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches'}, ${S.me.name} 👋`;
  const hoy = S.tasks.filter(isToday), hechas = hoy.filter(t => t.status === 'done').length, pend = hoy.filter(t => t.status === 'pending').length;
  const pct = hoy.length ? Math.round(hechas / hoy.length * 100) : 0;
  $('#dPct').textContent = pct + '%'; $('#dBar').style.width = pct + '%';
  $('#dTxt').textContent = hoy.length ? `${hechas} de ${hoy.length} tareas de hoy completadas${pend ? ` · te quedan ${pend}` : ' · ¡todo listo!'}` : 'No hay tareas para hoy. Añade alguna en Tareas.';
  const sc = scen();
  if (sc && S.city) { $('#dCityTitle').textContent = sc.icon + ' ' + sc.title; $('#dCity').textContent = S.city.cells.filter(Boolean).length + ' / ' + S.city.cells.length; $('#dCityLbl').textContent = sc.built; }
  $('#dTimer').textContent = fmt((S.me.pomodoro?.work || 25) * 60);
  $('#dSess').textContent = `${S.pomoDone.n} sesiones hoy · ${S.pomoDone.min} min`;
  $('#dQuote').textContent = S.moodToday?.phrase || 'Elige tu estado de ánimo para recibir una frase.';
}
$$('[data-go]').forEach(b => b.onclick = () => hooks.show(b.dataset.go));
