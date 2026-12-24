// Implementación de la capa de acceso a datos sobre MongoDB (Mongoose).
const { guarded } = require('./helpers');
const connection = require('./connection');

const crear = () => ({
  users: guarded(require('./userRepository')),
  tasks: guarded(require('./taskRepository')),
  worlds: guarded(require('./worldRepository')),
  activity: guarded(require('./activityRepository')),
  moods: guarded(require('./moodRepository')),
  phrases: guarded(require('./phraseRepository')),
  audit: guarded(require('./auditRepository')),
  connection
});
module.exports = { crear };
