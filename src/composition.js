// RAÍZ DE COMPOSICIÓN: aquí (y solo aquí) se eligen las implementaciones concretas y se conectan las tres capas.
//   datos (repositorios)  ->  lógica (servicios)  ->  API (Express)
const { crearRepositorios } = require('./data');
const { crearServicios } = require('./logic');
const { crearApp } = require('./api/createApp');
const { crearLogger } = require('./logger');
const config = require('./config');
const google = require('./integrations/google');
const mailer = require('./integrations/email');

function componer({ almacenamiento = 'mongo', logger = crearLogger() } = {}) {
  const repos = crearRepositorios(almacenamiento);
  const services = crearServicios({ repos, google, mailer, logger, config });
  const app = crearApp({ services, health: async () => repos.connection.estaConectado(), logger });
  return { app, services, repos, logger };
}
module.exports = { componer };
