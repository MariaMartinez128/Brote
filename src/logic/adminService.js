// Administración de la aplicación. TODAS las operaciones comprueban que quien actúa es administrador:
// la autorización es una regla de negocio y se aplica aquí aunque la capa API ya filtre las rutas.
const crypto = require('crypto');
const { MOODS, ROLES } = require('../domain/constants');
const { buildPhrase } = require('../domain/entities');
const E = require('../domain/errors');
const policies = require('./policies');

const same = (a, b) => String(a) === String(b);

function crearAdminService({ repos, hasher, logger }) {
  const assertAdmin = actor => {
    if (!actor || actor.role !== 'admin') throw E.FORBIDDEN('Acceso denegado. Se requieren privilegios de administrador.');
  };
  const audit = (actor, action, target) => policies.audit(repos, logger, actor, action, target);
  const target = async id => {
    if (!repos.users.isValidId(id)) throw E.BAD_REQUEST('Identificador no válido');
    const u = await repos.users.findById(id);
    if (!u) throw E.NOT_FOUND('Usuario no encontrado');
    return u;
  };

  return {
    // Listar usuarios con su actividad. q filtra por nombre o email
    async listUsers(actor, q) {
      assertAdmin(actor);
      const users = await repos.users.search(String(q || '').trim().slice(0, 80));
      const ids = users.map(u => u._id);
      const [t, d] = await Promise.all([repos.tasks.countsByUser(ids), repos.activity.countsByUser(ids, 'done')]);
      return users.map(u => ({ ...u, tasks: t[String(u._id)] || 0, done: d[String(u._id)] || 0 }));
    },

    // ¿Está activo el usuario? Activo = cuenta confirmada (o creada con Google) y no suspendida.
    async isUserActive(actor, id) {
      assertAdmin(actor);
      const u = await target(id);
      return { id: u._id, email: u.email, active: Boolean(u.confirmed) && u.active !== false };
    },

    // Estadísticas generales de la aplicación
    async stats(actor) {
      assertAdmin(actor);
      const hace7 = new Date(Date.now() - 7 * 24 * 3600 * 1000);
      const [usuarios, tareas, hechas, sistema, propias, animos, porAnimo, escenarios, sesiones7dias] = await Promise.all([
        repos.users.counters(), repos.tasks.countAll(), repos.activity.countKind('done'),
        repos.phrases.countSystem(), repos.phrases.countAllOwn(),
        repos.moods.countSince(hace7), repos.moods.countByMoodSince(hace7),
        repos.users.countByScenario(), repos.activity.countKind('focus', { since: hace7 })
      ]);
      return { usuarios, tareas: { total: tareas, completadas: hechas }, frases: { sistema, propias },
        animos7dias: { total: animos, porAnimo }, escenarios, sesiones7dias };
    },

    // Cambiar el rol (user <-> admin). Nadie puede quitarse el rol a sí mismo ni dejar la app sin admins.
    async changeRole(actor, id, role) {
      assertAdmin(actor);
      if (!ROLES.includes(role)) throw E.BAD_REQUEST('Rol no válido (user o admin)');
      const u = await target(id);
      if (u.role === 'admin' && role === 'user' && (same(u._id, actor._id) || await policies.isLastAdmin(repos, u._id)))
        throw E.BAD_REQUEST('No puedes quitarte el rol de administrador a ti mismo ni dejar la app sin administradores');
      await repos.users.update(u._id, { role });
      await audit(actor, role === 'admin' ? 'Dio el rol de administrador' : 'Quitó el rol de administrador', u.email);
      return { id: u._id, role };
    },

    // Suspender o reactivar una cuenta (la sesión deja de valer al instante)
    async setActive(actor, id, active) {
      assertAdmin(actor);
      if (typeof active !== 'boolean') throw E.BAD_REQUEST('active debe ser true o false');
      const u = await target(id);
      if (same(u._id, actor._id)) throw E.BAD_REQUEST('No puedes suspender tu propia cuenta');
      await repos.users.update(u._id, { active });
      await audit(actor, active ? 'Reactivó la cuenta' : 'Suspendió la cuenta', u.email);
      return { id: u._id, active };
    },

    // Confirmar manualmente una cuenta que no recibió el correo
    async confirmUser(actor, id) {
      assertAdmin(actor);
      const u = await target(id);
      await repos.users.update(u._id, { confirmed: true, key: '' });
      await audit(actor, 'Confirmó la cuenta', u.email);
      return { id: u._id, confirmed: true };
    },

    // Restablecer la contraseña de un usuario: genera una temporal que se muestra UNA vez al administrador
    async resetPassword(actor, id) {
      assertAdmin(actor);
      const u = await target(id);
      if (same(u._id, actor._id)) throw E.BAD_REQUEST('Cambia tu propia contraseña desde Configuración');
      const temporal = crypto.randomBytes(9).toString('base64url');          // 12 caracteres
      await repos.users.update(u._id, { password: await hasher.hash(temporal), passwordChangedAt: new Date(), resetHash: '', resetExpires: null });
      await audit(actor, 'Restableció la contraseña', u.email);
      return { id: u._id, email: u.email, passwordTemporal: temporal };
    },

    // Eliminar un usuario de la base de datos junto con TODOS sus datos
    async deleteUser(actor, id) {
      assertAdmin(actor);
      const u = await target(id);
      if (same(u._id, actor._id)) throw E.BAD_REQUEST('No puedes eliminar tu propia cuenta desde el panel. Hazlo desde Configuración.');
      if (u.role === 'admin' && await policies.isLastAdmin(repos, u._id)) throw E.BAD_REQUEST('No se puede eliminar al único administrador');
      await policies.deleteUserAndData(repos, u._id);
      await audit(actor, 'Eliminó al usuario y todos sus datos', u.email);
    },

    // Registro de acciones de los administradores
    async auditLog(actor) { assertAdmin(actor); return repos.audit.latest(30); },

    // Frases del sistema (las que ven todos los usuarios)
    async listSystemPhrases(actor) { assertAdmin(actor); return repos.phrases.listSystem(); },

    async addSystemPhrase(actor, { text, mood }) {
      assertAdmin(actor);
      if (!MOODS.includes(mood)) throw E.BAD_REQUEST('Estado de ánimo no válido');
      if (!String(text || '').trim()) throw E.BAD_REQUEST('La frase es obligatoria');
      const p = await repos.phrases.create(buildPhrase({ user: null, isDefault: true, text: String(text).trim(), mood }));
      await audit(actor, 'Añadió una frase del sistema', p.text.slice(0, 60));
      return p;
    },

    async deleteSystemPhrase(actor, id) {
      assertAdmin(actor);
      if (!repos.users.isValidId(id)) throw E.BAD_REQUEST('Identificador no válido');
      const p = await repos.phrases.deleteSystem(id);
      if (!p) throw E.NOT_FOUND('Frase no encontrada');
      await audit(actor, 'Eliminó una frase del sistema', p.text.slice(0, 60));
    }
  };
}
module.exports = { crearAdminService };
