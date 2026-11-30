const { Router } = require('express');
const { wrap } = require('../http');

module.exports = ({ admin, session }) => {
  const r = Router();
  // Todas las rutas de este archivo exigen sesión + rol administrador (y la lógica lo vuelve a comprobar)
  r.use(session.verificarSesion, session.soloAdmin);
  const a = req => req.user;

  // Usuarios
  r.get('/usuarios', wrap(async (req, res) => res.json(await admin.listUsers(a(req), req.query.q))));
  r.get('/usuarios/:id/activo', wrap(async (req, res) => res.json(await admin.isUserActive(a(req), req.params.id))));
  r.put('/usuarios/:id/rol', wrap(async (req, res) => res.json(await admin.changeRole(a(req), req.params.id, req.body.role))));
  r.put('/usuarios/:id/activo', wrap(async (req, res) => res.json(await admin.setActive(a(req), req.params.id, req.body.active))));
  r.put('/usuarios/:id/confirmar', wrap(async (req, res) => res.json(await admin.confirmUser(a(req), req.params.id))));
  r.put('/usuarios/:id/password', wrap(async (req, res) => res.json(await admin.resetPassword(a(req), req.params.id))));
  r.delete('/usuarios/:id', wrap(async (req, res) => { await admin.deleteUser(a(req), req.params.id); res.json({ mensaje: 'Usuario eliminado correctamente' }); }));

  // Estadísticas generales y registro de acciones
  r.get('/stats', wrap(async (req, res) => res.json(await admin.stats(a(req)))));
  r.get('/auditoria', wrap(async (req, res) => res.json(await admin.auditLog(a(req)))));

  // Frases del sistema (las que ven todos los usuarios)
  r.get('/frases', wrap(async (req, res) => res.json(await admin.listSystemPhrases(a(req)))));
  r.post('/frases', wrap(async (req, res) => res.status(201).json(await admin.addSystemPhrase(a(req), req.body))));
  r.delete('/frases/:id', wrap(async (req, res) => { await admin.deleteSystemPhrase(a(req), req.params.id); res.status(204).end(); }));
  return r;
};
