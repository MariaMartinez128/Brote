// Registro, confirmación, inicio de sesión (local y con Google) y recuperación de contraseña.
// No sabe nada de HTTP, cookies ni MongoDB: recibe datos, aplica las reglas y devuelve datos (o lanza DomainError).
const crypto = require('crypto');
const { buildUser } = require('../domain/entities');
const { MAX_EMAIL } = require('../domain/constants');
const E = require('../domain/errors');
const { EMAIL_RE, normalizeEmail, assertPassword, cleanName } = require('./validators');
const policies = require('./policies');

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomSecret = () => crypto.randomBytes(32).toString('hex');
// Datos que se pueden mostrar al cliente (nunca la contraseña ni las claves)
const publico = u => ({ id: u._id, name: u.name, email: u.email, role: u.role });

function crearAuthService({ repos, hasher, mailer, google, logger, config, world }) {
  // Administrador: el email indicado en ADMIN_EMAIL; si no hay ADMIN_EMAIL, el primer usuario registrado
  const seraAdmin = async mail => (config.adminEmail() ? mail === config.adminEmail() : (await repos.users.count()) === 0);

  return {
    publico,

    // Qué métodos de acceso ofrece el servidor (lo usa el cliente para pintar la pantalla de acceso)
    config: () => ({ googleClientId: google.configurado() ? google.clientId() : null, correo: mailer.configurado() }),

    async register({ name, email, password }) {
      if (!email || !password) throw E.BAD_REQUEST('Faltan campos obligatorios');
      const mail = normalizeEmail(email);
      if (!EMAIL_RE.test(mail) || mail.length > MAX_EMAIL) throw E.BAD_REQUEST('El email no es válido');
      assertPassword(password);
      if (await repos.users.existsByEmail(mail)) throw E.BAD_REQUEST('El email ya está registrado');

      const admin = await seraAdmin(mail);
      const conCorreo = mailer.configurado();
      const key = crypto.randomBytes(24).toString('hex');
      const user = await repos.users.create(buildUser({
        name: cleanName(name), email: mail, password: await hasher.hash(password), role: admin ? 'admin' : 'user',
        confirmed: !conCorreo,           // sin correo configurado, la cuenta queda confirmada al instante
        key: conCorreo ? key : ''
      }));
      await world.getWorld(user._id, user.scenario);
      logger.info('auth.registro', { email: mail, rol: user.role, confirmada: !conCorreo });

      if (!conCorreo) return { mensaje: 'Cuenta creada. Ya puedes iniciar sesión.', confirmada: true };
      try { await mailer.enviarConfirmacion(mail, key); }
      catch (err) {
        logger.error('auth.correo_confirmacion_fallo', { email: mail, error: err.message });
        await policies.deleteUserAndData(repos, user._id);          // evita cuentas imposibles de confirmar
        throw E.BAD_GATEWAY('No se pudo enviar el correo de confirmación. Inténtalo más tarde.');
      }
      return { mensaje: 'Cuenta creada. Revisa tu correo para confirmarla.', confirmada: false };
    },

    // Enlace del correo: confirma la cuenta (la clave solo sirve una vez)
    async confirmEmail(email, key) {
      const user = key && await repos.users.findPendingConfirmation(normalizeEmail(email), key);
      if (!user) throw E.BAD_REQUEST('Enlace de confirmación no válido o ya utilizado');
      await repos.users.update(user._id, { confirmed: true, emailVerified: true, key: '' });
      logger.info('auth.cuenta_confirmada', { email: user.email });
    },

    async login({ email, password }) {
      if (!email || !password) throw E.BAD_REQUEST('Faltan campos obligatorios');
      const user = await repos.users.findByEmail(normalizeEmail(email));
      if (!user || !(await hasher.compare(password, user.password))) {
        logger.warn('auth.login_fallido', { email: normalizeEmail(email) });
        throw E.BAD_REQUEST('Credenciales incorrectas');
      }
      if (!user.confirmed) throw E.FORBIDDEN('Debes confirmar tu cuenta con el enlace que te enviamos por correo');
      if (user.active === false) throw E.FORBIDDEN('Tu cuenta está suspendida. Contacta con el administrador.');
      const updated = await repos.users.update(user._id, { lastLogin: new Date() });
      logger.info('auth.login', { email: user.email });
      return publico(updated);
    },

    // Siempre responde lo mismo exista o no el email (no revela qué cuentas hay)
    async forgotPassword(email) {
      if (!mailer.configurado())
        throw E.UNAVAILABLE('El envío de correos no está configurado. Pídele a un administrador que restablezca tu contraseña.');
      const generica = { mensaje: 'Si el correo está registrado, te hemos enviado un enlace para elegir una contraseña nueva.' };
      const mail = normalizeEmail(email);
      const user = EMAIL_RE.test(mail) && await repos.users.findResettable(mail);
      if (!user) return generica;
      const token = crypto.randomBytes(32).toString('hex');
      await repos.users.update(user._id, { resetHash: sha(token), resetExpires: new Date(Date.now() + 3600 * 1000) });
      try { await mailer.enviarReset(user.email, token); }
      catch (err) { logger.error('auth.correo_recuperacion_fallo', { email: user.email, error: err.message }); }
      return generica;
    },

    async resetPassword({ token, password }) {
      if (!token || !password) throw E.BAD_REQUEST('Faltan campos obligatorios');
      assertPassword(password);
      const user = await repos.users.findByResetHash(sha(token), new Date());
      if (!user) throw E.BAD_REQUEST('El enlace no es válido o ha caducado. Pide uno nuevo.');
      await repos.users.update(user._id, {
        password: await hasher.hash(password), hasPassword: true, emailVerified: true,
        resetHash: '', resetExpires: null, passwordChangedAt: new Date()
      });
      logger.info('auth.password_restablecida', { email: user.email });
      return { mensaje: 'Contraseña cambiada. Ya puedes iniciar sesión.' };
    },

    // El navegador obtiene un "ID token" de Google; aquí se verifica su firma y su audiencia y se crea o recupera la cuenta.
    async loginWithGoogle(credential) {
      if (!google.configurado()) throw E.UNAVAILABLE('El inicio de sesión con Google no está configurado');
      if (typeof credential !== 'string' || !credential || credential.length > 4096) throw E.BAD_REQUEST('Falta la credencial de Google');
      let g;
      try { g = await google.verificar(credential); }
      catch { throw E.UNAUTHENTICATED('No se pudo verificar tu cuenta de Google. Inténtalo de nuevo.'); }
      if (!g.sub || !g.email || !g.emailVerified) throw E.UNAUTHENTICATED('Tu cuenta de Google no tiene el correo verificado');

      let user = await repos.users.findByGoogleId(g.sub) || await repos.users.findByEmail(g.email);
      let aviso = '', patch = {};
      if (!user) {
        user = await repos.users.create(buildUser({
          name: (g.name || g.email.split('@')[0]).trim().slice(0, 60) || 'Usuario', email: g.email,
          password: await hasher.hash(randomSecret()),                 // contraseña aleatoria que nadie conoce
          hasPassword: false, googleId: g.sub, confirmed: true, emailVerified: true,
          role: (await seraAdmin(g.email)) ? 'admin' : 'user'
        }));
        await world.getWorld(user._id, user.scenario);
        logger.info('auth.registro_google', { email: user.email });
      } else if (!user.googleId) {
        // Ya existía una cuenta con ese correo: se vincula. Si su correo nunca se comprobó, alguien pudo registrarlo
        // antes que su dueño real; por eso se anula esa contraseña (el dueño la recupera con "¿Olvidaste tu contraseña?").
        patch = { googleId: g.sub, emailVerified: true, confirmed: true };
        if (!user.emailVerified) {
          patch = { ...patch, password: await hasher.hash(randomSecret()), hasPassword: false, passwordChangedAt: new Date() };
          aviso = 'Hemos vinculado tu cuenta con Google. Por seguridad, la contraseña anterior ya no es válida.';
        }
        logger.info('auth.google_vinculada', { email: user.email });
      } else if (user.googleId !== g.sub) {
        throw E.FORBIDDEN('Ese correo está vinculado a otra cuenta de Google');
      }
      if (user.active === false) throw E.FORBIDDEN('Tu cuenta está suspendida. Contacta con el administrador.');
      const updated = await repos.users.update(user._id, { ...patch, lastLogin: new Date() });
      logger.info('auth.login_google', { email: updated.email });
      return { aviso, user: publico(updated) };
    },

    // Comprueba que una sesión (id de usuario + momento de emisión del token) sigue siendo válida. Devuelve el usuario.
    async validateSession(userId, issuedAtSeconds) {
      const user = await repos.users.findById(userId);
      if (!user) throw E.UNAUTHENTICATED('Usuario no encontrado');
      if (user.active === false) throw E.FORBIDDEN('Tu cuenta está suspendida');
      // Si se cambió la contraseña después de emitir este token, la sesión ya no vale
      if (user.passwordChangedAt && issuedAtSeconds * 1000 < new Date(user.passwordChangedAt).getTime() - 1000)
        throw E.UNAUTHENTICATED('Tu contraseña cambió. Vuelve a iniciar sesión');
      return user;
    }
  };
}
module.exports = { crearAuthService, publico };
