const { Router } = require('express');
const { wrap } = require('../http');

module.exports = ({ world }) => {
  const r = Router();
  // Mundo del escenario activo. El tablero solo cambia completando o fallando tareas (el servidor es la única fuente de verdad).
  r.get('/', wrap(async (req, res) => res.json(await world.getWorld(req.userId))));
  // Reinicia el tablero activo. Si estaba lleno cuenta como "mundo completado" (para los logros).
  r.post('/reset', wrap(async (req, res) => res.json(await world.reset(req.userId))));
  return r;
};
