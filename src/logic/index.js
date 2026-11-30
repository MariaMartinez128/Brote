// CAPA LÓGICA (fachada). Construye todos los servicios a partir de sus dependencias, que se INYECTAN:
//   repos   -> capa de acceso a datos (MongoDB o memoria)
//   google, mailer -> servicios externos (verificación de Google y correo)
//   logger, config -> registro de actividad y configuración
// Esta capa no importa Express ni Mongoose: solo conoce interfaces. Por eso se puede probar sin servidor ni base de datos.
const { crearHasher } = require('./hasher');
const { crearWorldService } = require('./worldService');
const { crearTaskService } = require('./taskService');
const { crearBonusService } = require('./bonusService');
const { crearStatsService } = require('./statsService');
const { crearAuthService } = require('./authService');
const { crearUserService } = require('./userService');
const { crearMoodService } = require('./moodService');
const { crearPhraseService } = require('./phraseService');
const { crearAdminService } = require('./adminService');
const { SCENARIOS } = require('../domain/scenarios');

const silencioso = { info() {}, warn() {}, error() {} };
const configPorDefecto = { adminEmail: () => (process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.trim().toLowerCase() : ''), hashCost: 10 };

function crearServicios({ repos, google, mailer, logger = silencioso, config = configPorDefecto, random = Math.random, hasher }) {
  hasher = hasher || crearHasher(config.hashCost);
  const world = crearWorldService({ repos, random });
  const bonus = crearBonusService({ repos, logger });
  const tasks = crearTaskService({ repos, world, bonus });
  const stats = crearStatsService({ repos });
  const auth = crearAuthService({ repos, hasher, mailer, google, logger, config, world });
  const users = crearUserService({ repos, hasher, world, bonus, logger });
  const moods = crearMoodService({ repos, random });
  const phrases = crearPhraseService({ repos });
  const admin = crearAdminService({ repos, hasher, logger });
  const scenarios = { catalog: () => SCENARIOS };
  return { auth, users, tasks, world, stats, moods, phrases, admin, scenarios };
}
module.exports = { crearServicios };
