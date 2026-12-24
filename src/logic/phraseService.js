const { MOODS, MAX_OWN_PHRASES } = require('../domain/constants');
const { buildPhrase } = require('../domain/entities');
const { BAD_REQUEST, NOT_FOUND } = require('../domain/errors');
const { DEFAULTS, ANTIGUAS } = require('./defaultPhrases');

const checkMood = mood => { if (!MOODS.includes(mood)) throw BAD_REQUEST('Estado de ánimo no válido'); };

function crearPhraseService({ repos }) {
  return {
    // Frases personalizadas del usuario (includeDefaults añade las del sistema)
    list: (userId, includeDefaults) => repos.phrases.listOfUser(userId, { includeDefaults }),

    async create(userId, { text, mood }) {
      checkMood(mood);
      if (!String(text || '').trim()) throw BAD_REQUEST('La frase es obligatoria');
      if (await repos.phrases.countOwn(userId) >= MAX_OWN_PHRASES) throw BAD_REQUEST(`Has alcanzado el máximo de ${MAX_OWN_PHRASES} frases propias`);
      return repos.phrases.create(buildPhrase({ user: userId, text: String(text).trim(), mood }));
    },

    async update(userId, id, body) {
      const p = await repos.phrases.findOwned(userId, id);
      if (!p) throw NOT_FOUND('Frase no encontrada');
      const patch = {};
      if (body.mood !== undefined) { checkMood(body.mood); patch.mood = body.mood; }
      if (body.text !== undefined) {
        if (!String(body.text).trim()) throw BAD_REQUEST('La frase no puede estar vacía');
        patch.text = String(body.text).trim();
      }
      return repos.phrases.update(p._id, patch);
    },

    async remove(userId, id) {
      if (!await repos.phrases.deleteOwned(userId, id)) throw NOT_FOUND('Frase no encontrada');
    },

    // Crea las frases del sistema la primera vez, o al migrar desde las antiguas.
    // Después no las vuelve a crear: si el admin borra una, se queda borrada.
    async seedDefaults() {
      const borradas = await repos.phrases.deleteSystemByText(ANTIGUAS);
      if (!borradas && await repos.phrases.anySystem()) return;
      const existentes = new Set(await repos.phrases.systemTexts());
      const nuevas = Object.entries(DEFAULTS).flatMap(([mood, list]) =>
        list.filter(t => !existentes.has(t)).map(text => buildPhrase({ text, mood, isDefault: true, user: null })));
      if (nuevas.length) await repos.phrases.insertMany(nuevas);
    }
  };
}
module.exports = { crearPhraseService };
