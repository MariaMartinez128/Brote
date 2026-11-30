// Registro mínimo de cada petición a la API: método, ruta, código de respuesta y duración
module.exports = logger => (req, res, next) => {
  const t = Date.now();
  res.on('finish', () => logger.info('http', { metodo: req.method, ruta: req.originalUrl.split('?')[0], estado: res.statusCode, ms: Date.now() - t }));
  next();
};
