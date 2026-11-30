// Errores de negocio. La capa lógica lanza DomainError con un CÓDIGO (no con un número HTTP):
// traducirlo a una respuesta HTTP es responsabilidad de la capa API (src/api/middleware/errors.js).
const CODES = ['BAD_REQUEST', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'BAD_GATEWAY', 'UNAVAILABLE'];

class DomainError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}
const factory = Object.fromEntries(CODES.map(c => [c, message => new DomainError(c, message)]));

module.exports = { DomainError, CODES, ...factory };
