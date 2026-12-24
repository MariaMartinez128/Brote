const mongoose = require('mongoose');
const { DomainError } = require('../../domain/errors');

const validId = id => mongoose.isValidObjectId(id);

// Convierte un "patch" ({campo: valor}) en operadores de MongoDB: los valores undefined se eliminan ($unset)
function toUpdate(patch) {
  const $set = {}, $unset = {};
  for (const [k, v] of Object.entries(patch)) (v === undefined ? $unset : $set)[k] = v === undefined ? 1 : v;
  const u = {};
  if (Object.keys($set).length) u.$set = $set;
  if (Object.keys($unset).length) u.$unset = $unset;
  return u;
}

// Los errores propios de Mongoose no deben salir de esta capa: se traducen a errores de dominio.
function translate(err) {
  if (err instanceof DomainError) return err;
  if (err && err.name === 'ValidationError') return new DomainError('BAD_REQUEST', Object.values(err.errors).map(e => e.message).join(', '));
  if (err && err.name === 'CastError') return new DomainError('NOT_FOUND', 'No encontrado');
  if (err && err.code === 11000) return new DomainError('CONFLICT', 'Ese valor ya existe');   // clave duplicada
  return err;
}
// Envuelve todos los métodos asíncronos de un repositorio con esa traducción
// (los métodos síncronos, como isValidId, se dejan tal cual)
const guarded = repo => Object.fromEntries(Object.entries(repo).map(([name, fn]) =>
  [name, typeof fn === 'function' && !/^is[A-Z]/.test(name) ? async (...a) => { try { return await fn(...a); } catch (e) { throw translate(e); } } : fn]));

const escapeRegex = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const countMap = rows => Object.fromEntries(rows.map(x => [String(x._id), x.n]));

module.exports = { validId, toUpdate, guarded, escapeRegex, countMap };
