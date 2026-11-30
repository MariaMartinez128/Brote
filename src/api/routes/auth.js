const { Router } = require('express');
const { wrap } = require('../http');
const { limiteAcceso } = require('../middleware/limits');
const { DomainError } = require('../../domain/errors');

module.exports = ({ auth, session }) => {
  const r = Router();

  r.post('/register', limiteAcceso, wrap(async (req, res) => res.status(201).json(await auth.register(req.body))));

  // Enlace del correo: la respuesta es una página HTML sencilla, no JSON
  r.get('/confirmar/:email/:key', wrap(async (req, res) => {
    try { await auth.confirmEmail(req.params.email, req.params.key); }
    catch (e) {
      if (!(e instanceof DomainError)) throw e;
      return res.status(400).send('<h2>Enlace de confirmación no válido o ya utilizado</h2><p><a href="/">Ir a Brote</a></p>');
    }
    res.send('<h2>¡Cuenta confirmada con éxito! 🌱</h2><p><a href="/">Iniciar sesión en Brote</a></p>');
  }));

  r.post('/login', limiteAcceso, wrap(async (req, res) => {
    const user = await auth.login(req.body);
    session.iniciarSesion(res, user.id);
    res.json({ mensaje: 'Inicio de sesión correcto', user });
  }));

  r.post('/forgot', limiteAcceso, wrap(async (req, res) => res.json(await auth.forgotPassword(req.body.email))));
  r.post('/reset', limiteAcceso, wrap(async (req, res) => res.json(await auth.resetPassword(req.body))));

  // Qué métodos de acceso hay (el cliente lo usa para pintar la pantalla de acceso)
  r.get('/config', (req, res) => res.json(auth.config()));

  r.post('/google', limiteAcceso, wrap(async (req, res) => {
    const { aviso, user } = await auth.loginWithGoogle(req.body.credential);
    session.iniciarSesion(res, user.id);
    res.json({ mensaje: 'Inicio de sesión correcto', aviso, user });
  }));

  r.post('/logout', (req, res) => { session.cerrarSesion(res); res.json({ mensaje: 'Sesión cerrada' }); });
  r.get('/me', session.verificarSesion, (req, res) => res.json({ user: auth.publico(req.user) }));
  return r;
};
