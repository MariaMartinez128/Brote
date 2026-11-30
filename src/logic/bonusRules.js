// BONIFICACIONES SECRETAS. Estas reglas NO se muestran en ninguna pantalla ni documentación de usuario:
// el jugador las descubre al cumplirlas (aparece un aviso) y desde entonces quedan en su lista de "descubiertas".
// Cada regla es datos + una condición pura; para añadir o quitar una basta con editar esta lista.
//   on:   'task'    -> se evalúa al completar una tarea
//         'session' -> se evalúa al terminar una sesión Pomodoro
//   once: 'day'     -> como mucho una vez al día
//   applies(ctx): ctx = { today, task, focus: { sessions, minutes }, doneToday, sessionsToday }
const RULES = [
  { id: 'foco2', icon: '🎯', name: 'Doble foco', xp: 5, on: 'task',
    text: 'Dedicaste dos pomodoros a esta tarea.',
    applies: c => c.focus.sessions === 2 },
  { id: 'foco3', icon: '🔥', name: 'Foco total', xp: 12, on: 'task',
    text: 'Tres o más pomodoros en una sola tarea: eso es constancia.',
    applies: c => c.focus.sessions >= 3 },
  { id: 'adelantado', icon: '⏩', name: 'Adelantado', xp: 4, on: 'task',
    text: 'Terminaste antes de la fecha límite.',
    applies: c => Boolean(c.task.dueDate) && c.task.dueDate > c.today },
  { id: 'dia_redondo', icon: '🌟', name: 'Día redondo', xp: 8, on: 'task', once: 'day',
    text: 'Cinco tareas completadas en un mismo día.',
    applies: c => c.doneToday === 5 },
  { id: 'ciclo', icon: '🍅', name: 'Ciclo completo', xp: 10, on: 'session', once: 'day',
    text: 'Cuatro sesiones de concentración en un día.',
    applies: c => c.sessionsToday === 4 }
];

const byId = Object.fromEntries(RULES.map(r => [r.id, r]));
// Lo que se envía al cliente cuando una bonificación salta (nunca la condición)
const view = r => ({ id: r.id, icon: r.icon, name: r.name, xp: r.xp, text: r.text });

module.exports = { RULES, byId, view };
