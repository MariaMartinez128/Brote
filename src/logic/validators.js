// Validaciones de entrada compartidas por los servicios (reglas de negocio, no de HTTP).
const { BAD_REQUEST } = require('../domain/errors');
const { MIN_PASSWORD, MAX_PASSWORD_BYTES } = require('../domain/constants');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalizeEmail = e => String(e || '').trim().toLowerCase();

function assertPassword(password, tooShort = `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`) {
  if (String(password).length < MIN_PASSWORD) throw BAD_REQUEST(tooShort);
  if (Buffer.byteLength(String(password)) > MAX_PASSWORD_BYTES) throw BAD_REQUEST(`La contraseña es demasiado larga (máximo ${MAX_PASSWORD_BYTES} caracteres)`);
}
const cleanName = (name, fallback = 'Usuario') => (name && String(name).trim() ? String(name).trim().slice(0, 60) : fallback);

// Duración en minutos de una sesión/temporizador: entero entre 1 y 180
const isMinutes = v => Number.isInteger(v) && v >= 1 && v <= 180;

module.exports = { EMAIL_RE, normalizeEmail, assertPassword, cleanName, isMinutes };
