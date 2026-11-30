// Lógica de cuenta de usuario: perfil, Pomodoro, contraseña, exportación y baja
const { montar, falla, HOY } = require('../support/logicHarness');

describe('Lógica: usuario', () => {
  let m, u;
  beforeEach(async () => { m = montar(); u = await m.registrar('ana@test.es'); });
  const fresco = () => m.repos.users.findById(u._id);

  it('muestra el perfil con valores por defecto de Pomodoro', async () => {
    expect(await m.services.users.profile(u, HOY)).toEqual(jasmine.objectContaining({
      name: 'Ana', email: 'ana@test.es', scenario: 'huerto', hasPassword: true, google: false,
      pomodoro: { work: 25, short: 5, long: 15 }, sessions: 0, focusMinutes: 0 }));
  });

  it('edita nombre y duraciones validando los límites (1-180 minutos enteros)', async () => {
    const p = await m.services.users.updateProfile(u, { name: ' Nuevo ', pomodoro: { work: 50 } }, HOY);
    expect(p.name).toBe('Nuevo'); expect(p.pomodoro).toEqual({ work: 50, short: 5, long: 15 });
    await falla(m.services.users.updateProfile(await fresco(), { name: '  ' }, HOY), 'BAD_REQUEST');
    for (const v of [0, 181, 1.5, 'x']) await falla(m.services.users.updateProfile(await fresco(), { pomodoro: { short: v } }, HOY), 'BAD_REQUEST');
  });

  it('registra sesiones de concentración, opcionalmente ligadas a una tarea propia', async () => {
    const t = await m.services.tasks.create(u._id, { title: 'T' }, HOY);
    await m.services.users.registerFocusSession(u, { taskId: t._id }, HOY);
    const r = await m.services.users.registerFocusSession(u, { minutes: 10 }, HOY);
    expect(r).toEqual({ count: 2, focusMinutes: 35, bonuses: [] });
    await falla(m.services.users.registerFocusSession(u, { minutes: 0 }, HOY), 'BAD_REQUEST');
    await falla(m.services.users.registerFocusSession(u, { taskId: '0'.repeat(24) }, HOY), 'NOT_FOUND');
  });

  it('cambiar la contraseña exige la actual y aplica las reglas de longitud', async () => {
    await falla(m.services.users.changePassword(u, { password: 'nueva-clave-1' }), 'BAD_REQUEST');
    await falla(m.services.users.changePassword(u, { current: 'mal', password: 'nueva-clave-1' }), 'BAD_REQUEST', 'La contraseña actual no es correcta');
    await falla(m.services.users.changePassword(u, { current: 'password123', password: 'corta' }), 'BAD_REQUEST');
    await m.services.users.changePassword(u, { current: 'password123', password: 'nueva-clave-1' });
    expect((await m.services.auth.login({ email: 'ana@test.es', password: 'nueva-clave-1' })).email).toBe('ana@test.es');
  });

  it('una cuenta de Google puede fijar contraseña sin conocer la anterior', async () => {
    await m.repos.users.update(u._id, { hasPassword: false });
    await m.services.users.changePassword(await fresco(), { password: 'mi-primera-clave' });
    expect((await fresco()).hasPassword).toBeTrue();
  });

  it('exporta todos los datos propios sin la contraseña', async () => {
    await m.services.tasks.create(u._id, { title: 'T' }, HOY);
    await m.services.phrases.create(u._id, { text: 'Mi frase', mood: 'feliz' });
    const e = await m.services.users.exportData(u);
    expect(e.tareas.length).toBe(1); expect(e.frasesPropias.length).toBe(1);
    expect(JSON.stringify(e)).not.toContain('password');
  });

  it('el único administrador no puede borrar su cuenta', async () => {
    await falla(m.services.users.deleteOwnAccount(u, { password: 'password123' }), 'BAD_REQUEST', 'Eres el único administrador: nombra a otro antes de eliminar tu cuenta');
  });

  it('borrar la cuenta pide la contraseña y elimina TODOS los datos del usuario', async () => {
    const otro = await m.registrar('otro@test.es', 'Otro');
    const t = await m.services.tasks.create(otro._id, { title: 'T' }, HOY);
    await m.services.tasks.update(otro._id, t._id, { status: 'done' }, HOY);
    await m.services.moods.register(otro._id, { mood: 'feliz' }, HOY);
    await m.services.phrases.create(otro._id, { text: 'propia', mood: 'feliz' });
    await falla(m.services.users.deleteOwnAccount(otro, { password: 'mal' }), 'BAD_REQUEST');
    await m.services.users.deleteOwnAccount(otro, { password: 'password123' });
    expect(await m.repos.users.findById(otro._id)).toBeNull();
    for (const r of ['tasks', 'worlds', 'activity', 'moods']) expect((await m.repos[r].listByUser(otro._id)).length).withContext(r).toBe(0);
    expect((await m.repos.phrases.listOwn(otro._id)).length).toBe(0);
    expect(await m.repos.users.findById(u._id)).not.toBeNull();            // el resto de usuarios no se toca
  });

  it('una cuenta de Google confirma la baja escribiendo su correo', async () => {
    const g = await m.repos.users.create({ email: 'g@test.es', name: 'G', password: 'x', hasPassword: false, role: 'user', active: true, confirmed: true });
    await falla(m.services.users.deleteOwnAccount(g, { email: 'otro@test.es' }), 'BAD_REQUEST', 'El correo no coincide');
    await m.services.users.deleteOwnAccount(g, { email: 'G@test.es' });
    expect(await m.repos.users.findById(g._id)).toBeNull();
  });
});
