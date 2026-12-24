// Traduce los errores a respuestas HTTP. Es el ÚNICO sitio donde un código de dominio se convierte en un número HTTP.
const { DomainError } = require('../../domain/errors');

const STATUS = { BAD_REQUEST: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, BAD_GATEWAY: 502, UNAVAILABLE: 503 };

const crearManejadorErrores = logger => (err, req, res, next) => {
  if (err instanceof DomainError) return res.status(STATUS[err.code] || 500).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON no válido' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'La petición es demasiado grande' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  logger.error('error.no_controlado', { ruta: req.originalUrl.split('?')[0], error: err.message, pila: err.stack });
  res.status(500).json({ error: 'Error del servidor' });
};
module.exports = { crearManejadorErrores, STATUS };
