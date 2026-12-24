// Lógica de ánimo, frases y estadísticas personales
const { montar, falla, HOY, TZ } = require('../support/logicHarness');
const { addDays } = require('../../src/domain/dates');

describe('Lógica: ánimo y frases', () => {
  let m, u;
  beforeEach(async () => { m = montar({ random: () => 0 }); u = await m.registrar('ana@test.es'); await m.services.phrases.seedDefaults(); });

  it('siembra las frases del sistema una vez y no repone las que el admin borró', async () => {
    const n = (await m.repos.phrases.listSystem()).length;
    expect(n).toBe(25);
    await m.services.phrases.seedDefaults();
    expect((await m.repos.phrases.listSystem()).length).toBe(25);
    await m.repos.phrases.deleteSystem((await m.repos.phrases.listSystem())[0]._id);
    await m.services.phrases.seedDefaults();
    expect((await m.repos.phrases.listSystem()).length).toBe(24);
  });

  it('registra el ánimo y devuelve una frase de ese ánimo (sistema o propia)', async () => {
    await falla(m.services.moods.register(u._id, { mood: 'furioso' }, HOY), 'BAD_REQUEST');
    const r = await m.services.moods.register(u._id, { mood: 'cansado' }, HOY);
    expect(r.mood).toBe('cansado'); expect(r.phrase.length).toBeGreaterThan(0); expect(r.own).toBeFalse();
    const m2 = montar({ random: () => 0.99 }); const u2 = await m2.registrar('b@test.es');
    await m2.services.phrases.create(u2._id, { text: 'Solo mía', mood: 'cansado' });
    expect((await m2.services.moods.register(u2._id, { mood: 'cansado' }, HOY)).own).toBeTrue();   // con random=0.99 elige la última (la propia)
  });

  it('no repite la última frase si hay alternativa', async () => {
    const a = await m.services.moods.register(u._id, { mood: 'feliz' }, HOY);
    const b = await m.services.moods.register(u._id, { mood: 'feliz' }, HOY);
    expect(b.phrase).not.toBe(a.phrase);
  });

  it('"otra frase" cambia la de hoy sin crear un registro nuevo', async () => {
    await m.services.moods.register(u._id, { mood: 'feliz' }, HOY);
    const antes = (await m.repos.moods.listByUser(u._id)).length;
    const hoy = await m.services.moods.today(u._id, TZ, HOY);
    const r = await m.services.moods.another(u._id, { mood: 'feliz' }, TZ, HOY);
    expect(r.phrase).not.toBe(hoy.phrase);
    expect((await m.repos.moods.listByUser(u._id)).length).toBe(antes);
  });

  it('calcula la semana, la racha y el ánimo más común', async () => {
    for (const n of [0, 1, 2]) await m.repos.moods.create({ user: u._id, mood: 'feliz', day: addDays(HOY, -n), date: new Date(Date.now() - n * 24 * 3600 * 1000) });
    await m.repos.moods.create({ user: u._id, mood: 'triste', day: addDays(HOY, -4), date: new Date(Date.now() - 4 * 24 * 3600 * 1000) });
    const s = await m.services.moods.stats(u._id, TZ, HOY);
    expect(s.semana.length).toBe(7);
    expect(s.racha).toBe(3);                                               // el hueco de hace 3 días corta la racha
    expect(s.masComun).toBe('feliz');
    expect(s.semana[6]).toEqual({ date: HOY, mood: 'feliz' });
  });

  it('gestiona las frases propias: validación, límite de 100 y propiedad', async () => {
    await falla(m.services.phrases.create(u._id, { text: '', mood: 'feliz' }), 'BAD_REQUEST');
    await falla(m.services.phrases.create(u._id, { text: 'x', mood: 'xx' }), 'BAD_REQUEST');
    const p = await m.services.phrases.create(u._id, { text: ' Mía ', mood: 'feliz' });
    expect(p.text).toBe('Mía');
    expect((await m.services.phrases.update(u._id, p._id, { text: 'Editada', mood: 'triste' })).mood).toBe('triste');
    const otra = await m.registrar('otra@test.es');
    await falla(m.services.phrases.update(otra._id, p._id, { text: 'robo' }), 'NOT_FOUND');
    await falla(m.services.phrases.remove(otra._id, p._id), 'NOT_FOUND');
    for (let i = 0; i < 99; i++) await m.services.phrases.create(u._id, { text: 'f' + i, mood: 'feliz' });
    await falla(m.services.phrases.create(u._id, { text: 'una más', mood: 'feliz' }), 'BAD_REQUEST');
    expect((await m.services.phrases.list(u._id, true)).length).toBe(100 + 25);
  });
});

describe('Lógica: estadísticas personales', () => {
  it('calcula XP, nivel, totales, rachas y logros desde el historial', async () => {
    const m = montar({ random: () => 0 }); const u = await m.registrar('ana@test.es');
    for (let i = 0; i < 11; i++) { const t = await m.services.tasks.create(u._id, { title: 'T' }, HOY); await m.services.tasks.update(u._id, t._id, { status: 'done' }, HOY); }
    const f = await m.services.tasks.create(u._id, { title: 'F' }, HOY);
    await m.services.tasks.update(u._id, f._id, { status: 'failed' }, HOY);
    await m.services.tasks.create(u._id, { title: 'Pendiente vencida', dueDate: '2000-01-01' }, HOY);
    await m.services.users.registerFocusSession(u, { minutes: 25 }, HOY);
    const s = await m.services.stats.userStats(u._id, TZ, HOY);
    expect(s.xp).toBe(11 * 10 + 5 + 8); expect(s.nivel).toBe(2); expect(s.xpNivel).toBe(23);   // +8: bonificación secreta «Día redondo» (5.ª tarea del día)
    expect(s.totales).toEqual(jasmine.objectContaining({ hechas: 11, falladas: 1, sesiones: 1, minutosFoco: 25, pendientes: 1, vencidas: 1 }));
    expect(s.dias.length).toBe(14); expect(s.dias[13]).toEqual({ date: HOY, done: 11, failed: 1, focus: 25 });   // las bonificaciones no ensucian la gráfica
    expect(s.rachas.tareas).toBe(1);
    const l = id => s.logros.find(x => x.id === id);
    expect(l('primera').unlocked).toBeTrue(); expect(l('diez').unlocked).toBeTrue(); expect(l('cincuenta').unlocked).toBeFalse();
    expect(l('cincuenta').value).toBe(11);
  });

  it('deshacer una tarea ajusta también el XP', async () => {
    const m = montar({ random: () => 0 }); const u = await m.registrar('ana@test.es');
    const t = await m.services.tasks.create(u._id, { title: 'T' }, HOY);
    await m.services.tasks.update(u._id, t._id, { status: 'done' }, HOY);
    await m.services.tasks.update(u._id, t._id, { status: 'pending' }, HOY);
    expect((await m.services.stats.userStats(u._id, TZ, HOY)).xp).toBe(0);
  });
});
