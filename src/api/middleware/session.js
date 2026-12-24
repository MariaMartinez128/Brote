// Sesión: cookie httpOnly con un JWT firmado. La cookie y el JWT son un detalle de HTTP, por eso viven en la capa API;
// la decisión de si una sesión sigue siendo válida (usuario suspendido, contraseña cambiada…) la toma la capa lógica.
const jwt = require('jsonwebtoken');
const config = require('../../config');
const { DomainError } = require('../../domain/errors');
const { STATUS } = require('./errors');

const COOKIE = 'brote_token';

function crearSesion(auth) {
  // Crea la cookie de sesión (el JavaScript del navegador no puede leerla)
  const iniciarSesion = (res, userId) => {
    const token = jwt.sign({ id: String(userId) }, config.jwtSecret(), { expiresIn: '7d' });
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure(), maxAge: 7 * 24 * 3600 * 1000 });
  };
  const cerrarSesion = res => res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure() });

  // Exige sesión válida; deja el usuario en req.user y su id en req.userId
  async function verificarSesion(req, res, next) {
    try {
      const token = req.cookies && req.cookies[COOKIE];
      if (!token) return res.status(401).json({ error: 'Inicia sesión para continuar' });
      let payload;
      try { payload = jwt.verify(token, config.jwtSecret()); }
      catch { return res.status(401).json({ error: 'Sesión caducada. Vuelve a iniciar sesión' }); }
      try { req.user = await auth.validateSession(payload.id, payload.iat); }
      catch (e) { if (e instanceof DomainError) return res.status(STATUS[e.code]).json({ error: e.message }); throw e; }
      req.userId = req.user._id;
      next();
    } catch (err) { next(err); }
  }

  // Restringe a administradores (usar después de verificarSesion). Primer filtro: la lógica vuelve a comprobarlo.
  function soloAdmin(req, res, next) {
    if (req.user && req.user.role === 'admin') return next();
    res.status(403).json({ error: 'Acceso denegado. Se requieren privilegios de administrador.' });
  }
  return { verificarSesion, soloAdmin, iniciarSesion, cerrarSesion };
}
module.exports = { crearSesion, COOKIE };
