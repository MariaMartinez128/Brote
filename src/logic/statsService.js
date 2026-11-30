const { addDays, streak, dayIn, dayOf } = require('../domain/dates');
const { XP_TASK, XP_SESSION, XP_LEVEL } = require('../domain/constants');
const { RULES, byId } = require('./bonusRules');

function crearStatsService({ repos }) {
  // Estadísticas del usuario: totales, últimos 14 días, nivel/XP, rachas y logros.
  // Todo se calcula desde el historial (actividad), así que deshacer una tarea también ajusta el XP.
  async function userStats(userId, tz, today) {
    const from = addDays(today, -13);
    const [t, recent, doneDays, moods, worlds, pending, overdue, focusMinutes, bonusRows] = await Promise.all([
      repos.activity.totalsByKind(userId),
      repos.activity.sinceDay(userId, from),
      repos.activity.distinctDays(userId, 'done'),
      repos.moods.since(userId, new Date(Date.now() - 90 * 24 * 3600 * 1000)),
      repos.worlds.listByUser(userId),
      repos.tasks.countPending(userId),
      repos.tasks.countOverdue(userId, today),
      repos.activity.focusMinutes(userId),
      repos.activity.bonusTotals(userId)
    ]);
    const done = t.done || 0, failed = t.failed || 0, sessions = t.focus || 0;

    const dias = [];
    for (let i = 13; i >= 0; i--) dias.push({ date: addDays(today, -i), done: 0, failed: 0, focus: 0 });
    const idx = Object.fromEntries(dias.map((d, i) => [d.date, i]));
    recent.forEach(a => { const d = dias[idx[a.day]]; if (!d || a.kind === 'bonus') return; if (a.kind === 'focus') d.focus += a.minutes; else d[a.kind] += 1; });

    const moodDays = new Set(moods.map(m => dayOf(m, tz)));
    const conteo = {};
    moods.forEach(m => { if (dayIn(tz, m.date) >= addDays(today, -29)) conteo[m.mood] = (conteo[m.mood] || 0) + 1; });

    const bonusXp = bonusRows.reduce((s, r) => s + r.xp, 0);
    const xp = done * XP_TASK + sessions * XP_SESSION + bonusXp;
    const rachaTareas = streak(new Set(doneDays), today), rachaAnimo = streak(moodDays, today);
    const mundosCompletos = worlds.reduce((s, w) => s + (w.completed || 0), 0);
    const escenariosJugados = worlds.filter(w => w.completed || w.cells.some(Boolean)).length;

    const logro = (id, icon, name, desc, value, target) => ({ id, icon, name, desc, value: Math.min(value, target), target, unlocked: value >= target });
    const logros = [
      logro('primera', '🌱', 'Primer brote', 'Completa tu primera tarea', done, 1),
      logro('diez', '🌿', 'Manos a la obra', 'Completa 10 tareas', done, 10),
      logro('cincuenta', '🌳', 'Imparable', 'Completa 50 tareas', done, 50),
      logro('racha3', '🔥', 'Calentando', '3 días seguidos completando tareas', rachaTareas, 3),
      logro('racha7', '🏅', 'Semana perfecta', '7 días seguidos completando tareas', rachaTareas, 7),
      logro('foco', '⏱️', 'Concentrado', 'Termina 10 sesiones Pomodoro', sessions, 10),
      logro('maraton', '🧠', 'Maratón', 'Acumula 600 minutos de concentración', focusMinutes, 600),
      logro('mundo', '🏆', 'Mundo completo', 'Llena un tablero entero', mundosCompletos, 1),
      logro('explorador', '🧭', 'Explorador', 'Juega en 3 escenarios distintos', escenariosJugados, 3),
      logro('animo', '💬', 'Constante contigo', '7 días seguidos registrando tu ánimo', rachaAnimo, 7)
    ];

    return {
      nivel: Math.floor(xp / XP_LEVEL) + 1, xp, xpNivel: xp % XP_LEVEL, xpPorNivel: XP_LEVEL,
      totales: { hechas: done, falladas: failed, sesiones: sessions, minutosFoco: focusMinutes, pendientes: pending, vencidas: overdue, mundosCompletos, escenariosJugados },
      rachas: { tareas: rachaTareas, animo: rachaAnimo },
      dias, animos: conteo, logros,
      // Solo se muestran las bonificaciones ya descubiertas; de las demás no se revela ni el nombre ni cuántas hay
      bonificaciones: {
        descubiertas: bonusRows.filter(r => byId[r.bonus]).map(r => ({ id: r.bonus, icon: byId[r.bonus].icon, name: byId[r.bonus].name, veces: r.n, xp: r.xp })),
        hayMas: bonusRows.filter(r => byId[r.bonus]).length < RULES.length
      }
    };
  }
  return { userStats };
}
module.exports = { crearStatsService };
