const { Router } = require('express');
const { wrap } = require('../http');

module.exports = ({ users, stats, session }) => {
  const r = Router();

  r.get('/', wrap(async (req, res) => res.json(await users.profile(req.user, req.today))));
  r.put('/', wrap(async (req, res) => res.json(await users.updateProfile(req.user, req.body, req.today))));
  r.put('/grow', wrap(async (req, res) => res.json(await users.setGrowChoice(req.user, req.body))));      // qué elemento crece por tipo de tarea
  r.put('/scenario', wrap(async (req, res) => res.json(await users.setScenario(req.user, req.body.scenario))));
  r.post('/session', wrap(async (req, res) => res.status(201).json(await users.registerFocusSession(req.user, req.body, req.today))));
  r.get('/stats', wrap(async (req, res) => res.json(await stats.userStats(req.userId, req.tz, req.today))));

  r.put('/password', wrap(async (req, res) => {
    const { id } = await users.changePassword(req.user, req.body);
    session.iniciarSesion(res, id);          // esta sesión sigue abierta con un token nuevo
    res.json({ mensaje: 'Contraseña actualizada' });
  }));

  r.get('/export', wrap(async (req, res) => {
    const datos = await users.exportData(req.user);
    res.setHeader('Content-Disposition', 'attachment; filename="brote-mis-datos.json"');
    res.json(datos);
  }));

  r.delete('/', wrap(async (req, res) => {
    await users.deleteOwnAccount(req.user, req.body);
    session.cerrarSesion(res);
    res.json({ mensaje: 'Cuenta eliminada correctamente' });
  }));
  return r;
};
