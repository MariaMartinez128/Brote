// Constantes del dominio de Brote. Las comparten las tres capas; no dependen de Express ni de MongoDB.
module.exports = {
  MOODS: ['feliz', 'motivado', 'tranquilo', 'cansado', 'triste'],
  TYPES: ['Estudio', 'Trabajo', 'Hábito'],
  STATUS: ['pending', 'done', 'failed'],
  REPEAT: ['none', 'daily'],
  ROLES: ['user', 'admin'],
  ACTIVITY_KINDS: ['done', 'failed', 'focus', 'bonus'],
  BOARD_SIZE: 50,            // celdas del tablero
  MAX_TASKS: 500,            // tareas por usuario
  MAX_OWN_PHRASES: 100,      // frases propias por usuario
  MIN_PASSWORD: 8,
  MAX_PASSWORD_BYTES: 72,    // límite de bcrypt
  MAX_EMAIL: 120,
  XP_TASK: 10, XP_SESSION: 5, XP_LEVEL: 100
};
