const rateLimit = require('express-rate-limit');
const config = require('../../config');

// Límite estricto para el acceso (registro, login, recuperación): frena la fuerza bruta. Solo cuentan los intentos fallidos.
const limiteAcceso = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, skip: config.isTest,
  skipSuccessfulRequests: true, message: { error: 'Demasiados intentos. Prueba de nuevo en unos minutos.' } });
// Límite general de la API
const limiteApi = rateLimit({ windowMs: 15 * 60 * 1000, limit: 1500, standardHeaders: true, legacyHeaders: false,
  skip: config.isTest, message: { error: 'Demasiadas peticiones. Espera un momento.' } });

module.exports = { limiteAcceso, limiteApi };
