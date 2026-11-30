// CAPA API (presentación del backend): construye la aplicación Express.
// Solo conoce HTTP: lee la petición, llama a un servicio de la capa lógica y escribe la respuesta.
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const config = require('../config');
const tz = require('./middleware/tz');
const { crearSesion } = require('./middleware/session');
const { limiteApi } = require('./middleware/limits');
const requestLogger = require('./middleware/requestLogger');
const { crearManejadorErrores } = require('./middleware/errors');

function crearApp({ services, health, logger }) {
  const isProd = config.isProd();
  const session = crearSesion(services.auth);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);              // Cloud Run / Render van detrás de un proxy HTTPS

  // Cabeceras de seguridad (CSP: solo scripts propios; las fuentes vienen de Google Fonts)
  // Google Identity Services (botón "Continuar con Google") necesita estos orígenes y una ventana emergente
  app.use(helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    contentSecurityPolicy: { useDefaults: true, directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client'],
      connectSrc: ["'self'", 'https://accounts.google.com/gsi/'], frameSrc: ['https://accounts.google.com/gsi/'],
      imgSrc: ["'self'", 'data:'], objectSrc: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com/gsi/style'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'], frameAncestors: ["'none'"], upgradeInsecureRequests: isProd ? [] : null } }
  }));
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());
  app.use(tz);                            // req.tz y req.today según la zona horaria que envía el cliente
  if (!config.isTest()) app.use('/api', requestLogger(logger));
  app.use('/api', limiteApi);

  // Rutas públicas. /health sirve de sonda para Docker/Cloud Run e informa del estado de la base de datos
  app.get('/api/health', async (req, res) => {
    const db = await health();
    res.status(db ? 200 : 503).json({ ok: db, db: db ? 'connected' : 'disconnected' });
  });
  app.use('/api/auth', require('./routes/auth')({ auth: services.auth, session }));
  app.use('/api/admin', require('./routes/admin')({ admin: services.admin, session }));   // exige sesión + rol admin

  // Rutas privadas: cada usuario solo ve sus propios datos (req.userId sale de la cookie de sesión)
  app.use('/api', session.verificarSesion);
  app.use('/api/user', require('./routes/user')({ users: services.users, stats: services.stats, session }));
  app.use('/api/tasks', require('./routes/tasks')({ tasks: services.tasks }));
  app.use('/api/city', require('./routes/city')({ world: services.world }));
  app.use('/api/scenarios', require('./routes/scenarios')({ scenarios: services.scenarios }));
  app.use('/api/phrases', require('./routes/phrases')({ phrases: services.phrases }));
  app.use('/api/moods', require('./routes/moods')({ moods: services.moods }));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  app.use(express.static(path.join(__dirname, '..', '..', 'public'), { maxAge: isProd ? '1h' : 0 }));
  app.use(crearManejadorErrores(logger));
  return app;
}
module.exports = { crearApp };
