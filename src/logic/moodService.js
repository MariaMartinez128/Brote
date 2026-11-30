const { MOODS } = require('../domain/constants');
const { addDays, streak, dayIn, dayOf } = require('../domain/dates');
const { BAD_REQUEST } = require('../domain/errors');

function crearMoodService({ repos, random = Math.random }) {
  // Elige una frase al azar (sistema + propias del usuario), evitando repetir la última si hay alternativa
  async function elegirFrase(userId, mood, evitar = '') {
    const pool = await repos.phrases.poolFor(userId, mood);
    if (!pool.length) return { text: '', own: false };
    const otras = pool.filter(p => p.text !== evitar);
    const lista = otras.length ? otras : pool;
    const p = lista[Math.floor(random() * lista.length)];
    return { text: p.text, own: !p.isDefault };
  }
  const check = mood => { if (!MOODS.includes(mood)) throw BAD_REQUEST('Estado de ánimo no válido'); };

  // Registros de ánimo de hoy (según la zona horaria del usuario), el más reciente primero
  const deHoy = async (userId, tz, today) => (await repos.moods.latest(userId, 30)).filter(l => dayOf(l, tz) === today);

  return {
    // Registra el ánimo y devuelve una frase al azar
    async register(userId, { mood }, today) {
      check(mood);
      const ultima = await repos.moods.latestOfMood(userId, mood);
      const f = await elegirFrase(userId, mood, ultima ? ultima.phrase : '');
      await repos.moods.create({ user: userId, mood, phrase: f.text, day: today });
      return { mood, phrase: f.text, own: f.own };
    },

    // "Otra frase": cambia la frase del ánimo de hoy sin crear un registro nuevo
    async another(userId, { mood }, tz, today) {
      check(mood);
      const log = (await deHoy(userId, tz, today)).find(l => l.mood === mood);
      const f = await elegirFrase(userId, mood, log ? log.phrase : '');
      if (log) await repos.moods.update(log._id, { phrase: f.text });
      else await repos.moods.create({ user: userId, mood, phrase: f.text, day: today });
      return { mood, phrase: f.text, own: f.own };
    },

    // Último ánimo registrado hoy (o null)
    async today(userId, tz, today) { return (await deHoy(userId, tz, today))[0] || null; },

    // Resumen: ánimo de cada uno de los últimos 7 días, racha de días seguidos, frecuencia (30 días) y ánimo más común
    async stats(userId, tz, today) {
      const logs = await repos.moods.since(userId, new Date(Date.now() - 45 * 24 * 3600 * 1000));
      const porDia = {};                                    // el último registro de cada día manda
      logs.forEach(l => { porDia[dayOf(l, tz)] = l.mood; });
      const semana = [];
      for (let i = 6; i >= 0; i--) { const k = addDays(today, -i); semana.push({ date: k, mood: porDia[k] || null }); }
      const racha = streak(new Set(Object.keys(porDia)), today);   // si hoy aún no has registrado, no rompe la racha
      const conteo = Object.fromEntries(MOODS.map(m => [m, 0]));
      const desde = addDays(today, -29);
      logs.forEach(l => { if (dayIn(tz, l.date) >= desde) conteo[l.mood]++; });
      const top = Object.entries(conteo).sort((a, b) => b[1] - a[1])[0];
      return { semana, racha, conteo, masComun: top[1] ? top[0] : null };
    },

    history: userId => repos.moods.latest(userId, 60)
  };
}
module.exports = { crearMoodService };
