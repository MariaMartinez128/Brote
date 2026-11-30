const { TYPES, STATUS, REPEAT, MAX_TASKS } = require('../domain/constants');
const { isDay } = require('../domain/dates');
const { buildTask } = require('../domain/entities');
const { BAD_REQUEST, NOT_FOUND, CONFLICT } = require('../domain/errors');
const conCola = require('./lock');

const LIMPIABLES = ['done', 'failed'];   // estados que se pueden limpiar en bloque

// Valida los campos editables de una tarea; lanza BAD_REQUEST o devuelve los valores limpios
function validar(body, { parcial }) {
  const v = {};
  if (!parcial || body.title !== undefined) {
    const title = String(body.title || '').trim();
    if (!title) throw BAD_REQUEST(parcial ? 'El título no puede estar vacío' : 'El título es obligatorio');
    if (title.length > 200) throw BAD_REQUEST('El título no puede superar los 200 caracteres');
    v.title = title;
  }
  if (body.type !== undefined) { if (!TYPES.includes(body.type)) throw BAD_REQUEST('Tipo no válido (Estudio, Trabajo o Hábito)'); v.type = body.type; }
  if (body.dueDate !== undefined) {
    if (body.dueDate !== '' && body.dueDate !== null && !isDay(body.dueDate)) throw BAD_REQUEST('Fecha no válida (AAAA-MM-DD)');
    v.dueDate = body.dueDate || '';
  }
  if (body.repeat !== undefined) { if (!REPEAT.includes(body.repeat)) throw BAD_REQUEST('Repetición no válida (none o daily)'); v.repeat = body.repeat; }
  return v;
}

function crearTaskService({ repos, world, bonus }) {
  return {
    // Los hábitos "diarios" vuelven a pendiente cada día (el progreso del mundo se conserva)
    async list(userId, today) {
      await repos.tasks.resetDailyHabits(userId, today);
      return repos.tasks.listByUser(userId, { limit: MAX_TASKS });
    },

    async create(userId, body, today) {
      const values = validar(body, { parcial: false });
      if (await repos.tasks.countByUser(userId) >= MAX_TASKS)
        throw BAD_REQUEST(`Has alcanzado el máximo de ${MAX_TASKS} tareas. Elimina las antiguas.`);
      return repos.tasks.create(buildTask({ dueDate: today, ...values, user: userId }));
    },

    // Editar campos y/o cambiar el estado. Si cambia el estado, el mundo se actualiza (y se deshace el efecto anterior).
    async update(userId, id, body, today) {
      const { status } = body;
      if (status !== undefined && !STATUS.includes(status)) throw BAD_REQUEST('Estado no válido (pending, done o failed)');
      const values = validar(body, { parcial: true });

      return conCola(String(userId), async () => {
        const task = await repos.tasks.findOwned(userId, id);
        if (!task) throw NOT_FOUND('Tarea no encontrada');
        const patch = { ...values };
        let city = null, effect = null, completada = false;
        if (status !== undefined && status !== task.status) {
          const prev = task.status;
          // "Reserva" atómica del cambio de estado: si otra instancia lo cambió a la vez, no se aplica dos veces
          if (!await repos.tasks.claimStatus(userId, task._id, prev, status)) throw CONFLICT('La tarea ya había cambiado. Recarga la lista.');
          try {
            const t = await world.transition(task, status, today);
            Object.assign(patch, t.patch); city = t.world; effect = t.effect; completada = status === 'done';
          } catch (e) {
            await repos.tasks.update(userId, task._id, { status: prev });   // no dejar la tarea a medias
            throw e;
          }
        }
        const saved = await repos.tasks.update(userId, task._id, patch);
        // Bonificaciones secretas: si alguna salta, se devuelve para que la interfaz avise
        const bonuses = completada ? await bonus.forCompletedTask(userId, saved, today) : [];
        return { task: saved, city, effect, bonuses };
      });
    },

    // Limpieza en bloque: status "done", "failed" o "done,failed" (sin distinguir mayúsculas).
    // Los hábitos diarios se conservan y el mundo no cambia, igual que al borrar una.
    async clearFinished(userId, status) {
      const estados = String(status || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      if (!estados.length || !estados.every(s => LIMPIABLES.includes(s)))
        throw BAD_REQUEST('Indica qué tareas borrar: status=done, failed o done,failed');
      return { deleted: await conCola(String(userId), () => repos.tasks.deleteFinished(userId, estados)) };
    },

    // Eliminar una tarea no toca el mundo: lo que ya ganaste (o perdiste) se queda
    async remove(userId, id) {
      if (!await repos.tasks.deleteOwned(userId, id)) throw NOT_FOUND('Tarea no encontrada');
    }
  };
}
module.exports = { crearTaskService };
