// Punto de entrada. Solo arranca: la estructura de la aplicación está en src/ (api -> logic -> data).
require('dotenv').config();
const { componer } = require('./src/composition');
const config = require('./src/config');

const { app, services, repos, logger } = componer({ almacenamiento: process.env.STORAGE || 'mongo' });

// Arranque: se abre el puerto enseguida (Cloud Run lo exige) y la base de datos se conecta en segundo plano.
function start() {
  const requeridas = process.env.STORAGE === 'memory' ? ['JWT_SECRET'] : ['MONGO_URI', 'JWT_SECRET'];   // STORAGE=memory: demo sin base de datos
  for (const v of requeridas)
    if (!process.env[v]) { logger.error('config.falta_variable', { variable: v }); process.exit(1); }
  if (config.isProd() && process.env.JWT_SECRET.length < 32) logger.warn('config.jwt_secret_corto', { aviso: 'usa al menos 32 caracteres aleatorios' });
  const port = process.env.PORT || 3000;
  const server = app.listen(port, () => {
    logger.info('servidor.arrancado', { puerto: port });
    repos.connection.conectar(process.env.MONGO_URI)
      .then(() => { logger.info('almacenamiento.conectado', { tipo: process.env.STORAGE || 'mongo' }); return services.phrases.seedDefaults(); })
      .catch(e => { logger.error('almacenamiento.error_conexion', { error: e.message }); process.exit(1); });
  });
  // Cierre ordenado: Cloud Run envía SIGTERM al parar o reemplazar una instancia
  const cerrar = () => {
    logger.info('servidor.cerrando');
    server.close(() => repos.connection.desconectar().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', cerrar); process.on('SIGINT', cerrar);
}
// Solo arranca si se ejecuta con "node server.js" (los tests importan `app` sin abrir el puerto)
if (require.main === module) start();

module.exports = app;
module.exports.seed = () => services.phrases.seedDefaults();     // lo usan los tests para sembrar las frases del sistema
module.exports.services = services;
