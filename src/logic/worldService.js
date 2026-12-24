// Motor del mundo: crecer, destruir y deshacer. Una tarea hecha hace aparecer un elemento en el tablero; una fallida destruye uno.
const { SCENARIOS } = require('../domain/scenarios');
const { BOARD_SIZE } = require('../domain/constants');
const { emptyBoard } = require('../domain/entities');
const { CONFLICT } = require('../domain/errors');
const conCola = require('./lock');

const where = (cells, pred) => cells.map((c, i) => (pred(c) ? i : -1)).filter(i => i >= 0);

function crearWorldService({ repos, random = Math.random }) {
  const pick = a => a[Math.floor(random() * a.length)];

  // Mundo del escenario indicado (o el activo del usuario). Se crea la primera vez.
  async function getWorld(userId, scenario) {
    if (!scenario) scenario = (await repos.users.findById(userId)).scenario;
    return repos.worlds.findOrCreate(userId, scenario);
  }

  // Lectura-modificación-escritura con control de concurrencia optimista: si dos peticiones tocan el mismo
  // mundo a la vez (doble clic, dos pestañas) la segunda reintenta en vez de pisar los cambios de la primera.
  async function mutate(userId, scenario, fn) {
    for (let i = 0; i < 8; i++) {
      const w = await getWorld(userId, scenario);
      const draft = { cells: [...w.cells], lost: w.lost };
      if (draft.cells.length !== BOARD_SIZE) draft.cells = [...draft.cells, ...emptyBoard()].slice(0, BOARD_SIZE);
      const result = fn(draft);
      const updated = await repos.worlds.compareAndSwap(w._id, w.rev || 0, draft);
      if (updated) return { world: updated, result };
    }
    throw CONFLICT('El mundo se está actualizando, inténtalo de nuevo');
  }

  // Deshace lo que hizo una tarea al pasar a "hecha": quita exactamente la casilla que creó.
  // Si esa casilla ya la había destruido otra tarea fallida, se anula la restauración de esa fallida
  // (si no, al deshacer ambas quedaría una casilla "huérfana" que ninguna tarea justifica).
  async function undoDone(task, fallbackScenario) {
    const g = task.grown;
    const scenario = (g && g.scenario) || fallbackScenario;
    let destruida = false;
    if (g && g.emoji) {
      const w = await getWorld(task.user, scenario);
      if (w.cells[g.index] !== g.emoji) destruida = await repos.tasks.clearLostEffect(task.user, task._id, g);
    }
    return mutate(task.user, scenario, d => {
      if (destruida) return;
      if (g && g.emoji) {
        if (d.cells[g.index] === g.emoji) d.cells[g.index] = '';
        else { const i = d.cells.lastIndexOf(g.emoji); if (i >= 0) d.cells[i] = ''; }
      } else {                                 // tareas antiguas sin registro: se quita la última casilla ocupada
        const f = where(d.cells, c => c); if (f.length) d.cells[f[f.length - 1]] = '';
      }
    });
  }

  // Deshace lo que hizo una tarea al pasar a "fallida": baja el contador y repone lo destruido si el hueco sigue libre.
  function undoFailed(task, fallbackScenario) {
    const f = task.lostFx;
    const scenario = (f && f.scenario) || fallbackScenario;
    return mutate(task.user, scenario, d => {
      d.lost = Math.max(0, d.lost - 1);
      if (f && f.index >= 0 && f.emoji && d.cells[f.index] === '') d.cells[f.index] = f.emoji;
    });
  }

  // Aplica al mundo activo el efecto de que `task` pase a `next` y deshace el del estado anterior.
  // Devuelve { world, effect, patch }: patch son los campos de la tarea que hay que guardar.
  async function transition(task, next, today) {
    const user = await repos.users.findById(task.user);
    const scenario = user.scenario, theme = SCENARIOS[scenario];
    const prev = task.status;
    const patch = { status: next, statusDay: today, doneAt: next === 'done' ? new Date() : null };
    let effect = null;

    if (prev === 'done') {
      await undoDone(task, scenario); patch.grown = undefined;
      await repos.activity.deleteLatestOfTask(task.user, task._id, 'done');
      await repos.activity.deleteBonusesOfTask(task.user, task._id);        // deshacer también retira sus bonificaciones secretas
    }
    if (prev === 'failed') { await undoFailed(task, scenario); patch.lostFx = undefined; await repos.activity.deleteLatestOfTask(task.user, task._id, 'failed'); }

    if (next === 'done') {
      // Si el jugador eligió un elemento para este tipo de tarea (y sigue disponible), crece ese; si no, uno al azar
      const options = theme.grow[task.type] || theme.grow.Estudio;
      const chosen = user.growChoice && user.growChoice[scenario] && user.growChoice[scenario][task.type];
      const { result } = await mutate(task.user, scenario, d => {
        const free = where(d.cells, c => !c);
        if (!free.length) return { full: true };
        const index = pick(free), emoji = options.includes(chosen) ? chosen : pick(options);
        d.cells[index] = emoji;
        return { index, emoji, filled: free.length === 1 };       // filled: con esta casilla el tablero queda completo
      });
      if (result.full) effect = { type: 'full' };
      else {
        patch.grown = { scenario, index: result.index, emoji: result.emoji };
        effect = { index: result.index, type: 'pop', completed: result.filled };
      }
      await repos.activity.create({ user: task.user, kind: 'done', day: today, type: task.type, task: task._id });
    }
    if (next === 'failed') {
      const { result } = await mutate(task.user, scenario, d => {
        const filled = where(d.cells, c => c);
        d.lost += 1;
        if (!filled.length) return { index: -1, emoji: '' };
        const index = pick(filled), emoji = d.cells[index];
        d.cells[index] = '';
        return { index, emoji };
      });
      patch.lostFx = { scenario, index: result.index, emoji: result.emoji };
      effect = result.index >= 0 ? { index: result.index, type: 'boom' } : { type: 'lost' };
      await repos.activity.create({ user: task.user, kind: 'failed', day: today, type: task.type, task: task._id });
    }
    return { world: await getWorld(task.user, scenario), effect, patch };
  }

  // Reinicia el mundo activo. Si estaba completo, cuenta como mundo terminado.
  const reset = userId => conCola(String(userId), async () => {
    const u = await repos.users.findById(userId);
    const w = await getWorld(userId, u.scenario);
    return repos.worlds.reset(w._id, w.cells.every(Boolean) ? 1 : 0);
  });

  return { getWorld, mutate, transition, reset };
}
module.exports = { crearWorldService };
