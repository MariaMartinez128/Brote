// Evalúa las bonificaciones secretas y las registra en el historial de actividad (kind 'bonus').
// Como el XP se calcula siempre desde el historial, deshacer una tarea retira también sus bonificaciones.
const { buildActivity } = require('../domain/entities');
const { RULES, view } = require('./bonusRules');

function crearBonusService({ repos, logger }) {
  // `cargar` obtiene los datos de contexto; va DENTRO del try para que ningún fallo (ni de lectura) afecte a la tarea
  async function evaluate(userId, on, cargar, task) {
    try {
      const ctx = await cargar();
      const ganadas = [];
      for (const rule of RULES.filter(r => r.on === on)) {
        if (!rule.applies(ctx)) continue;
        if (rule.once === 'day' && await repos.activity.bonusExists(userId, rule.id, ctx.today)) continue;
        await repos.activity.create(buildActivity({ user: userId, kind: 'bonus', bonus: rule.id, xp: rule.xp, day: ctx.today, task: task ? task._id : null }));
        ganadas.push(view(rule));
        logger.info('bonus.ganada', { bonus: rule.id, xp: rule.xp });
      }
      return ganadas;
    } catch (e) {
      logger.error('bonus.fallo', { error: e.message });     // una bonificación nunca debe impedir completar la tarea
      return [];
    }
  }

  return {
    // Se llama justo después de pasar una tarea a "hecha" (la actividad 'done' ya está registrada)
    forCompletedTask(userId, task, today) {
      return evaluate(userId, 'task', async () => {
        const [focus, doneToday] = await Promise.all([repos.activity.focusOfTask(userId, task._id), repos.activity.countDoneOnDay(userId, today)]);
        return { today, task, focus, doneToday };
      }, task);
    },
    // Se llama justo después de registrar una sesión Pomodoro
    forFocusSession(userId, today) {
      return evaluate(userId, 'session', async () => ({ today, sessionsToday: (await repos.activity.focusOfDay(userId, today)).sessions }), null);
    }
  };
}
module.exports = { crearBonusService };
