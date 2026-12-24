// Constructores de entidades con sus valores por defecto. Es la capa lógica quien decide cómo nace cada entidad;
// los repositorios (Mongo o memoria) solo la guardan, así que ambos se comportan igual.
const { DEFAULT_SCENARIO } = require('./scenarios');
const { BOARD_SIZE } = require('./constants');

const emptyBoard = () => Array(BOARD_SIZE).fill('');

const buildUser = d => ({
  name: 'Usuario', password: '', role: 'user', confirmed: false, emailVerified: false, hasPassword: true, active: true,
  lastLogin: null, key: '', resetHash: '', resetExpires: null, passwordChangedAt: null,
  scenario: DEFAULT_SCENARIO, pomodoro: { work: 25, short: 5, long: 15 }, growChoice: {}, ...d
});
const buildTask = d => ({ type: 'Estudio', status: 'pending', dueDate: '', repeat: 'none', statusDay: '', doneAt: null, ...d });
const buildPhrase = d => ({ user: null, isDefault: false, ...d });
const buildMood = d => ({ phrase: '', day: '', date: new Date(), ...d });
const buildActivity = d => ({ type: '', minutes: 0, task: null, bonus: '', xp: 0, ...d });

module.exports = { emptyBoard, buildUser, buildTask, buildPhrase, buildMood, buildActivity };
