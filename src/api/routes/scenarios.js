const { Router } = require('express');

module.exports = ({ scenarios }) => {
  const r = Router();
  // Catálogo completo de escenarios (el cliente lo usa para pintar el selector y los temas)
  r.get('/', (req, res) => res.json(scenarios.catalog()));
  return r;
};
