// Lógica de autenticación: se prueba SIN HTTP y SIN MongoDB (repositorios en memoria)
const { montar, falla } = require('../support/logicHarness');

describe('Lógica: registro y acceso', () => {
  it('crea la cuenta confirmada si no hay correo, y el primer usuario es administrador', async () => {
    const { services, repos } = montar();
    const r = await services.auth.register({ email: 'Ana@Test.es', password: 'password123', name: '  Ana  ' });
    expect(r.confirmada).toBeTrue();
    const u = await repos.users.findByEmail('ana@test.es');
    expect(u.role).toBe('admin'); expect(u.confirmed).toBeTrue(); expect(u.name).toBe('Ana');
    expect(u.password).not.toBe('password123');                       // se guarda cifrada
    await services.auth.register({ email: 'luis@test.es', password: 'password123' });
    expect((await repos.users.findByEmail('luis@test.es')).role).toBe('user');
  });

  it('con ADMIN_EMAIL solo ese correo recibe el rol de administrador', async () => {
    const { services, repos } = montar({ adminEmail: 'jefa@test.es' });
    await services.auth.register({ email: 'otra@test.es', password: 'password123' });
    await services.auth.register({ email: 'jefa@test.es', password: 'password123' });
    expect((await repos.users.findByEmail('otra@test.es')).role).toBe('user');
    expect((await repos.users.findByEmail('jefa@test.es')).role).toBe('admin');
  });

  it('rechaza datos no válidos con BAD_REQUEST', async () => {
    const { services, registrar } = montar();
    await falla(services.auth.register({ password: 'password123' }), 'BAD_REQUEST', 'Faltan campos obligatorios');
    await falla(services.auth.register({ email: 'sin-arroba', password: 'password123' }), 'BAD_REQUEST', 'El email no es válido');
    await falla(services.auth.register({ email: 'a@test.es', password: 'corta' }), 'BAD_REQUEST');
    await falla(services.auth.register({ email: 'a@test.es', password: 'x'.repeat(73) }), 'BAD_REQUEST');
    await registrar('dup@test.es');
    await falla(services.auth.register({ email: 'DUP@test.es', password: 'password123' }), 'BAD_REQUEST', 'El email ya está registrado');
  });

  it('con correo configurado la cuenta queda pendiente hasta usar el enlace (una sola vez)', async () => {
    const { services, enviados, repos } = montar({ correo: true });
    const r = await services.auth.register({ email: 'nueva@test.es', password: 'password123' });
    expect(r.confirmada).toBeFalse();
    expect(enviados.length).toBe(1);
    await falla(services.auth.login({ email: 'nueva@test.es', password: 'password123' }), 'FORBIDDEN');
    await services.auth.confirmEmail('nueva@test.es', enviados[0].key);
    expect((await repos.users.findByEmail('nueva@test.es')).emailVerified).toBeTrue();
    expect((await services.auth.login({ email: 'nueva@test.es', password: 'password123' })).email).toBe('nueva@test.es');
    await falla(services.auth.confirmEmail('nueva@test.es', enviados[0].key), 'BAD_REQUEST');   // clave ya usada
  });

  it('si el correo de confirmación no se puede enviar, la cuenta no se queda a medias', async () => {
    const { services, repos } = montar({ correo: true, fallaCorreo: true });
    await falla(services.auth.register({ email: 'x@test.es', password: 'password123' }), 'BAD_GATEWAY');
    expect(await repos.users.existsByEmail('x@test.es')).toBeFalse();
  });

  it('el login exige credenciales correctas y cuenta no suspendida, y no devuelve secretos', async () => {
    const { services, repos, registrar } = montar();
    const u = await registrar('ana@test.es');
    const ok = await services.auth.login({ email: ' ANA@test.es ', password: 'password123' });
    expect(ok).toEqual({ id: u._id, name: 'Ana', email: 'ana@test.es', role: 'admin' });
    expect((await repos.users.findById(u._id)).lastLogin).toEqual(jasmine.any(Date));
    await falla(services.auth.login({ email: 'ana@test.es', password: 'otra-clave' }), 'BAD_REQUEST', 'Credenciales incorrectas');
    await falla(services.auth.login({ email: 'nadie@test.es', password: 'password123' }), 'BAD_REQUEST', 'Credenciales incorrectas');
    await falla(services.auth.login({ email: 'ana@test.es' }), 'BAD_REQUEST');
    await repos.users.update(u._id, { active: false });
    await falla(services.auth.login({ email: 'ana@test.es', password: 'password123' }), 'FORBIDDEN');
  });
});

describe('Lógica: recuperación de contraseña y validez de la sesión', () => {
  it('sin correo configurado no se puede pedir el enlace', async () => {
    const { services } = montar();
    await falla(services.auth.forgotPassword('a@test.es'), 'UNAVAILABLE');
  });

  it('responde igual exista o no la cuenta y no envía nada si no existe', async () => {
    const { services, enviados, repos } = montar({ correo: true });
    await services.auth.register({ email: 'a@test.es', password: 'password123' });
    await repos.users.update((await repos.users.findByEmail('a@test.es'))._id, { confirmed: true });
    const existe = await services.auth.forgotPassword('a@test.es');
    const noExiste = await services.auth.forgotPassword('nadie@test.es');
    expect(existe).toEqual(noExiste);
    expect(enviados.filter(e => e.tipo === 'reset').length).toBe(1);
  });

  it('el token cambia la contraseña, vale una vez y cierra las sesiones anteriores', async () => {
    const { services, enviados, repos } = montar({ correo: true });
    await services.auth.register({ email: 'a@test.es', password: 'password123' });
    const u0 = await repos.users.findByEmail('a@test.es');
    await repos.users.update(u0._id, { confirmed: true });
    await services.auth.forgotPassword('a@test.es');
    const token = enviados.find(e => e.tipo === 'reset').token;
    const antes = Math.floor(Date.now() / 1000) - 60;                      // sesión emitida hace un minuto
    await services.auth.resetPassword({ token, password: 'nueva-clave-1' });
    expect((await services.auth.login({ email: 'a@test.es', password: 'nueva-clave-1' })).email).toBe('a@test.es');
    await falla(services.auth.resetPassword({ token, password: 'otra-clave-2' }), 'BAD_REQUEST');
    await falla(services.auth.validateSession(u0._id, antes), 'UNAUTHENTICATED');
    await falla(services.auth.resetPassword({ token: 'inventado', password: 'password123' }), 'BAD_REQUEST');
  });

  it('un token caducado no sirve', async () => {
    const { services, enviados, repos } = montar({ correo: true });
    await services.auth.register({ email: 'a@test.es', password: 'password123' });
    const u = await repos.users.findByEmail('a@test.es');
    await repos.users.update(u._id, { confirmed: true });
    await services.auth.forgotPassword('a@test.es');
    await repos.users.update(u._id, { resetExpires: new Date(Date.now() - 1000) });
    await falla(services.auth.resetPassword({ token: enviados.find(e => e.tipo === 'reset').token, password: 'password123' }), 'BAD_REQUEST');
  });

  it('validateSession acepta sesiones vigentes y rechaza usuarios inexistentes o suspendidos', async () => {
    const { services, repos, registrar } = montar();
    const u = await registrar('a@test.es');
    expect((await services.auth.validateSession(u._id, Math.floor(Date.now() / 1000))).email).toBe('a@test.es');
    await falla(services.auth.validateSession('0'.repeat(24), 1), 'UNAUTHENTICATED');
    await repos.users.update(u._id, { active: false });
    await falla(services.auth.validateSession(u._id, Math.floor(Date.now() / 1000)), 'FORBIDDEN');
  });
});

describe('Lógica: acceso con Google', () => {
  const perfil = (o = {}) => ({ sub: 'g-1', email: 'maria@gmail.com', emailVerified: true, name: 'María', ...o });
  const entrar = (s, google, p) => { google.verificar = async () => p; return s.auth.loginWithGoogle('t'.repeat(30)); };

  it('no está disponible si no hay GOOGLE_CLIENT_ID y rechaza credenciales mal formadas', async () => {
    const m = montar({ googleId: '' });
    await falla(m.services.auth.loginWithGoogle('x'.repeat(30)), 'UNAVAILABLE');
    const n = montar();
    await falla(n.services.auth.loginWithGoogle(''), 'BAD_REQUEST');
    await falla(n.services.auth.loginWithGoogle('x'.repeat(5000)), 'BAD_REQUEST');
    await falla(n.services.auth.loginWithGoogle('token-que-google-rechaza'), 'UNAUTHENTICATED');
  });

  it('crea una cuenta confirmada y sin contraseña propia', async () => {
    const { services, google, repos } = montar();
    const { user } = await entrar(services, google, perfil());
    const u = await repos.users.findById(user.id);
    expect(u).toEqual(jasmine.objectContaining({ googleId: 'g-1', confirmed: true, emailVerified: true, hasPassword: false, role: 'admin' }));
    await entrar(services, google, perfil());                                  // segunda vez: misma cuenta
    expect(await repos.users.count()).toBe(1);
  });

  it('exige correo verificado por Google', async () => {
    const { services, google } = montar();
    await falla(entrar(services, google, perfil({ emailVerified: false })), 'UNAUTHENTICATED');
  });

  it('vincula una cuenta local con correo SIN verificar anulando su contraseña (anti-suplantación)', async () => {
    const { services, google, registrar, repos } = montar();
    await registrar('maria@gmail.com');                                        // sin correo configurado: emailVerified=false
    const r = await entrar(services, google, perfil());
    expect(r.aviso).toMatch(/contraseña anterior/);
    await falla(services.auth.login({ email: 'maria@gmail.com', password: 'password123' }), 'BAD_REQUEST');
    expect((await repos.users.findByEmail('maria@gmail.com')).hasPassword).toBeFalse();
  });

  it('vincula una cuenta con correo YA verificado conservando su contraseña', async () => {
    const { services, google, registrar, repos } = montar();
    const u = await registrar('maria@gmail.com');
    await repos.users.update(u._id, { emailVerified: true });
    const r = await entrar(services, google, perfil());
    expect(r.aviso).toBe('');
    expect((await services.auth.login({ email: 'maria@gmail.com', password: 'password123' })).email).toBe('maria@gmail.com');
  });

  it('no deja entrar con otra cuenta de Google ni a una cuenta suspendida', async () => {
    const { services, google, repos } = montar();
    const { user } = await entrar(services, google, perfil());
    await falla(entrar(services, google, perfil({ sub: 'g-OTRA' })), 'FORBIDDEN');
    await repos.users.update(user.id, { active: false });
    await falla(entrar(services, google, perfil()), 'FORBIDDEN');
  });
});
