// Reglas de cuentas compartidas por los servicios de usuario y de administración.

// Borra un usuario y TODOS sus datos (tareas, mundos, ánimos, actividad y frases propias)
async function deleteUserAndData(repos, id) {
  await repos.users.delete(id);
  await Promise.all([repos.tasks, repos.worlds, repos.moods, repos.activity, repos.phrases].map(r => r.deleteByUser(id)));
}

// ¿Quedaría la aplicación sin administradores si `id` dejara de serlo?
const isLastAdmin = async (repos, id) => (await repos.users.countAdmins({ excluding: id })) === 0;

// Registro de acciones de los administradores (no debe romper la operación si falla)
const audit = (repos, logger, admin, action, target = '') => {
  logger.info('admin.accion', { admin: admin.email, action, target });
  return repos.audit.create({ admin: admin._id, adminEmail: admin.email, action, target })
    .catch(e => logger.error('auditoria.fallo', { error: e.message }));
};

module.exports = { deleteUserAndData, isLastAdmin, audit };
