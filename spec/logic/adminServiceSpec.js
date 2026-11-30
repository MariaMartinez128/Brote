// Lógica de administración: la autorización y las protecciones se aplican en la lógica, no solo en la API
const { montar, falla, HOY } = require('../support/logicHarness');

describe('Lógica: administración', () => {
  let m, admin, bea;
  beforeEach(async () => { m = montar(); admin = await m.registrar('admin@test.es', 'Admin'); bea = await m.registrar('bea@test.es', 'Bea'); });
  const A = () => m.services.admin;

  it('un usuario normal NO puede ejecutar ninguna operación de administración', async () => {
    const id = String(admin._id);
    const intentos = [() => A().listUsers(bea, ''), () => A().isUserActive(bea, id), () => A().stats(bea), () => A().changeRole(bea, id, 'user'),
      () => A().setActive(bea, id, false), () => A().confirmUser(bea, id), () => A().resetPassword(bea, id), () => A().deleteUser(bea, id),
      () => A().auditLog(bea), () => A().listSystemPhrases(bea), () => A().addSystemPhrase(bea, { text: 'x', mood: 'feliz' }), () => A().deleteSystemPhrase(bea, id)];
    for (const [i, f] of intentos.entries()) await falla(f(), 'FORBIDDEN', 'Acceso denegado. Se requieren privilegios de administrador.').then(() => {}, () => { throw new Error('operación ' + i + ' no protegida'); });
    expect(await m.repos.users.findById(admin._id)).not.toBeNull();       // nadie borró nada
  });

  it('lista y busca usuarios con su actividad, sin interpretar expresiones regulares', async () => {
    const t = await m.services.tasks.create(bea._id, { title: 'T' }, HOY);
    await m.services.tasks.update(bea._id, t._id, { status: 'done' }, HOY);
    const todos = await A().listUsers(admin, '');
    expect(todos.length).toBe(2);
    expect(todos.find(u => u.email === 'bea@test.es')).toEqual(jasmine.objectContaining({ tasks: 1, done: 1 }));
    expect(todos[0].password).toBeUndefined();
    expect((await A().listUsers(admin, 'BEA')).length).toBe(1);
    expect((await A().listUsers(admin, '.*')).length).toBe(0);
  });

  it('comprueba si un usuario está activo: confirmado y no suspendido', async () => {
    expect((await A().isUserActive(admin, String(bea._id))).active).toBeTrue();
    await A().setActive(admin, String(bea._id), false);
    expect((await A().isUserActive(admin, String(bea._id))).active).toBeFalse();
    await A().setActive(admin, String(bea._id), true);
    await m.repos.users.update(bea._id, { confirmed: false });
    expect((await A().isUserActive(admin, String(bea._id))).active).toBeFalse();
    await falla(A().isUserActive(admin, '0'.repeat(24)), 'NOT_FOUND');
    await falla(A().isUserActive(admin, 'no-es-un-id'), 'BAD_REQUEST');
  });

  it('cambia roles pero nunca deja la aplicación sin administradores ni te quita el tuyo', async () => {
    await falla(A().changeRole(admin, String(admin._id), 'user'), 'BAD_REQUEST');
    await falla(A().changeRole(admin, String(bea._id), 'superman'), 'BAD_REQUEST');
    await A().changeRole(admin, String(bea._id), 'admin');
    expect((await m.repos.users.findById(bea._id)).role).toBe('admin');
    const beaAdmin = await m.repos.users.findById(bea._id);
    await A().changeRole(beaAdmin, String(admin._id), 'user');           // ahora Bea es la única administradora
    await falla(A().changeRole(beaAdmin, String(beaAdmin._id), 'user'), 'BAD_REQUEST');
  });

  it('suspende y reactiva cuentas (no la propia) y el usuario suspendido no puede entrar', async () => {
    await falla(A().setActive(admin, String(admin._id), false), 'BAD_REQUEST');
    await falla(A().setActive(admin, String(bea._id), 'no'), 'BAD_REQUEST');
    await A().setActive(admin, String(bea._id), false);
    await falla(m.services.auth.login({ email: 'bea@test.es', password: 'password123' }), 'FORBIDDEN');
    await A().setActive(admin, String(bea._id), true);
    expect((await m.services.auth.login({ email: 'bea@test.es', password: 'password123' })).email).toBe('bea@test.es');
  });

  it('restablece contraseñas con una temporal que sirve para entrar (no la del propio admin)', async () => {
    await falla(A().resetPassword(admin, String(admin._id)), 'BAD_REQUEST');
    const r = await A().resetPassword(admin, String(bea._id));
    expect(r.passwordTemporal.length).toBeGreaterThanOrEqual(12);
    expect((await m.services.auth.login({ email: 'bea@test.es', password: r.passwordTemporal })).email).toBe('bea@test.es');
  });

  it('confirma cuentas a mano', async () => {
    await m.repos.users.update(bea._id, { confirmed: false, key: 'abc' });
    await A().confirmUser(admin, String(bea._id));
    expect(await m.repos.users.findById(bea._id)).toEqual(jasmine.objectContaining({ confirmed: true, key: '' }));
  });

  it('elimina un usuario con todos sus datos, pero no a sí mismo', async () => {
    const t = await m.services.tasks.create(bea._id, { title: 'T' }, HOY);
    await m.services.tasks.update(bea._id, t._id, { status: 'done' }, HOY);
    await falla(A().deleteUser(admin, String(admin._id)), 'BAD_REQUEST');
    await A().deleteUser(admin, String(bea._id));
    expect(await m.repos.users.findById(bea._id)).toBeNull();
    for (const r of ['tasks', 'worlds', 'activity']) expect((await m.repos[r].listByUser(bea._id)).length).withContext(r).toBe(0);
    await falla(A().deleteUser(admin, String(bea._id)), 'NOT_FOUND');
  });

  it('registra todas las acciones en el log de auditoría', async () => {
    await A().setActive(admin, String(bea._id), false);
    await A().deleteUser(admin, String(bea._id));
    const log = await A().auditLog(admin);
    expect(log.map(l => l.action)).toEqual(['Eliminó al usuario y todos sus datos', 'Suspendió la cuenta']);
    expect(log[0]).toEqual(jasmine.objectContaining({ adminEmail: 'admin@test.es', target: 'bea@test.es' }));
  });

  it('gestiona las frases del sistema', async () => {
    await falla(A().addSystemPhrase(admin, { text: '  ', mood: 'feliz' }), 'BAD_REQUEST');
    await falla(A().addSystemPhrase(admin, { text: 'x', mood: 'furioso' }), 'BAD_REQUEST');
    const p = await A().addSystemPhrase(admin, { text: ' Ánimo ', mood: 'feliz' });
    expect(p).toEqual(jasmine.objectContaining({ text: 'Ánimo', isDefault: true, user: null }));
    expect((await A().listSystemPhrases(admin)).length).toBe(1);
    await A().deleteSystemPhrase(admin, String(p._id));
    await falla(A().deleteSystemPhrase(admin, String(p._id)), 'NOT_FOUND');
  });

  it('calcula las estadísticas generales', async () => {
    const t = await m.services.tasks.create(bea._id, { title: 'T' }, HOY);
    await m.services.tasks.update(bea._id, t._id, { status: 'done' }, HOY);
    await m.services.moods.register(bea._id, { mood: 'feliz' }, HOY);
    expect(await A().stats(admin)).toEqual(jasmine.objectContaining({
      usuarios: { total: 2, admins: 1, sinConfirmar: 0, suspendidos: 0 }, tareas: { total: 1, completadas: 1 },
      animos7dias: { total: 1, porAnimo: { feliz: 1 } }, escenarios: { huerto: 2 } }));
  });
});
