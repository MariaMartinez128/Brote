// Perfil, ajustes, sesiones Pomodoro, cambio de contraseña, exportación de datos y baja de la cuenta propia.
const { SCENARIOS } = require('../domain/scenarios');
const { TYPES } = require('../domain/constants');
const E = require('../domain/errors');
const { assertPassword, isMinutes } = require('./validators');
const policies = require('./policies');

function crearUserService({ repos, hasher, world, bonus, logger }) {
  const view = async (u, today) => {
    const f = await repos.activity.focusOfDay(u._id, today);
    return { name: u.name, email: u.email, role: u.role, hasPassword: u.hasPassword !== false, google: Boolean(u.googleId),
      scenario: u.scenario, pomodoro: u.pomodoro, sessions: f.sessions, focusMinutes: f.minutes,
      growChoice: (u.growChoice || {})[u.scenario] || {} };
  };

  return {
    profile: (user, today) => view(user, today),

    async updateProfile(user, { name, pomodoro }, today) {   // el email no se puede cambiar (está confirmado por correo)
      const patch = {};
      if (name !== undefined) {
        if (!String(name).trim()) throw E.BAD_REQUEST('El nombre no puede estar vacío');
        patch.name = String(name).trim().slice(0, 60);
      }
      if (pomodoro) {
        const p = { ...user.pomodoro };
        for (const k of ['work', 'short', 'long']) {
          if (pomodoro[k] === undefined) continue;
          const v = Number(pomodoro[k]);
          if (!isMinutes(v)) throw E.BAD_REQUEST(`Duración no válida: ${k} (1-180 minutos)`);
          p[k] = v;
        }
        patch.pomodoro = p;
      }
      const u = Object.keys(patch).length ? await repos.users.update(user._id, patch) : user;
      return view(u, today);
    },

    // Cambia de escenario; cada uno conserva su progreso
    async setScenario(user, scenario) {
      if (!SCENARIOS[scenario]) throw E.BAD_REQUEST('Escenario no válido');
      await repos.users.update(user._id, { scenario });
      return { scenario, city: await world.getWorld(user._id, scenario), growChoice: (user.growChoice || {})[scenario] || {} };
    },

    // Elegir qué elemento crece al completar tareas de cada tipo (en el escenario activo). Sin emoji = al azar.
    async setGrowChoice(user, { type, emoji }) {
      if (!TYPES.includes(type)) throw E.BAD_REQUEST('Tipo no válido (Estudio, Trabajo o Hábito)');
      if (emoji && !SCENARIOS[user.scenario].grow[type].includes(emoji)) throw E.BAD_REQUEST('Ese elemento no está disponible en este escenario');
      const all = { ...(user.growChoice || {}) }, mine = { ...(all[user.scenario] || {}) };
      if (emoji) mine[type] = emoji; else delete mine[type];
      all[user.scenario] = mine;
      await repos.users.update(user._id, { growChoice: all });
      return { scenario: user.scenario, growChoice: mine };
    },

    // Registra una sesión Pomodoro de concentración terminada
    async registerFocusSession(user, { minutes, taskId }, today) {
      const m = Number(minutes === undefined ? user.pomodoro.work : minutes);
      if (!isMinutes(m)) throw E.BAD_REQUEST('Duración no válida (1-180 minutos)');
      let task = null;
      if (taskId) {
        const t = await repos.tasks.findOwned(user._id, taskId);
        if (!t) throw E.NOT_FOUND('Tarea no encontrada');
        task = t._id;
      }
      await repos.activity.create({ user: user._id, kind: 'focus', day: today, minutes: m, task });
      const h = await repos.activity.focusOfDay(user._id, today);
      return { count: h.sessions, focusMinutes: h.minutes, bonuses: await bonus.forFocusSession(user._id, today) };
    },

    // Cambiar contraseña (pide la actual). Las demás sesiones dejan de valer.
    async changePassword(user, { current, password }) {
      const sinClave = user.hasPassword === false;    // cuenta creada con Google: puede fijar una contraseña sin conocer la anterior
      if (!password || (!sinClave && !current)) throw E.BAD_REQUEST('Faltan campos obligatorios');
      assertPassword(password, 'La nueva contraseña debe tener al menos 8 caracteres');
      if (!sinClave && !(await hasher.compare(current, user.password))) throw E.BAD_REQUEST('La contraseña actual no es correcta');
      await repos.users.update(user._id, { password: await hasher.hash(password), hasPassword: true, passwordChangedAt: new Date() });
      logger.info('usuario.password_cambiada', { email: user.email });
      return { id: user._id };
    },

    // Descarga de todos tus datos (derecho de acceso/portabilidad, RGPD)
    async exportData(user) {
      const id = user._id;
      const [tareas, mundos, frasesPropias, animos, actividad] = await Promise.all([
        repos.tasks.listByUser(id), repos.worlds.listByUser(id), repos.phrases.listOwn(id), repos.moods.listByUser(id), repos.activity.listByUser(id)]);
      return { exportadoEl: new Date().toISOString(),
        cuenta: { name: user.name, email: user.email, role: user.role, scenario: user.scenario, pomodoro: user.pomodoro, createdAt: user.createdAt },
        tareas, mundos, frasesPropias, animos, actividad };
    },

    // Eliminar mi propia cuenta (pide la contraseña). Se borran también todos mis datos.
    async deleteOwnAccount(user, { email, password }) {
      const sinClave = user.hasPassword === false;     // sin contraseña propia se confirma escribiendo el correo
      const ok = sinClave ? String(email || '').trim().toLowerCase() === user.email : await hasher.compare(String(password || ''), user.password);
      if (!ok) throw E.BAD_REQUEST(sinClave ? 'El correo no coincide' : 'La contraseña no es correcta');
      if (user.role === 'admin' && await policies.isLastAdmin(repos, user._id))
        throw E.BAD_REQUEST('Eres el único administrador: nombra a otro antes de eliminar tu cuenta');
      await policies.deleteUserAndData(repos, user._id);
      logger.info('usuario.cuenta_eliminada', { email: user.email });
    }
  };
}
module.exports = { crearUserService };
