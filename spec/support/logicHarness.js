// Monta la CAPA LÓGICA sobre repositorios EN MEMORIA y servicios externos simulados:
// sin Express, sin MongoDB, sin red. Cada llamada devuelve un sistema nuevo y aislado.
const { crearRepositorios } = require('../../src/data');
const { crearServicios } = require('../../src/logic');

exports.HOY = '2026-11-25';
exports.TZ = 'Europe/Madrid';

exports.montar = (opts = {}) => {
  const enviados = [];
  const mailer = {
    activo: Boolean(opts.correo),
    configurado() { return this.activo; },
    async enviarConfirmacion(email, key) { if (opts.fallaCorreo) throw new Error('smtp caído'); enviados.push({ tipo: 'confirmacion', email, key }); },
    async enviarReset(email, token) { enviados.push({ tipo: 'reset', email, token }); }
  };
  const google = {
    id: opts.googleId === undefined ? 'cliente-de-prueba' : opts.googleId,
    configurado() { return Boolean(this.id); },
    clientId() { return this.id; },
    async verificar() { throw new Error('token no simulado'); }
  };
  const repos = crearRepositorios('memory');
  const services = crearServicios({
    repos, google, mailer, random: opts.random,
    config: { adminEmail: () => opts.adminEmail || '', hashCost: 4 }      // bcrypt barato: pruebas rápidas
  });
  // Da de alta a un usuario (por la lógica, como haría la API) y devuelve su entidad completa
  const registrar = async (email, name = 'Ana') => {
    await services.auth.register({ email, password: 'password123', name });
    return repos.users.findByEmail(email);
  };
  return { repos, services, mailer, google, enviados, registrar };
};

// Atajo para comprobar que una promesa falla con un código de dominio concreto
exports.falla = (promesa, code, mensaje) => expectAsync(promesa).toBeRejectedWith(jasmine.objectContaining(mensaje ? { code, message: mensaje } : { code }));
