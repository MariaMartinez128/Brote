// Bonificaciones secretas: se ganan sin que el jugador las conozca, se descubren al saltar y se deshacen con la tarea
const { montar, HOY } = require('../support/logicHarness');
const { addDays } = require('../../src/domain/dates');

describe('Lógica: bonificaciones secretas', () => {
  let m, u;
  beforeEach(async () => { m = montar({ random: () => 0 }); u = await m.registrar('ana@test.es'); });
  const tarea = (extra = {}) => m.services.tasks.create(u._id, { title: 'Estudiar', type: 'Estudio', ...extra }, HOY);
  const completar = (t, dia = HOY) => m.services.tasks.update(u._id, t._id, { status: 'done' }, dia);
  const pomodoros = async (n, taskId) => { let r; for (let i = 0; i < n; i++) r = await m.services.users.registerFocusSession(u, { minutes: 25, taskId }, HOY); return r; };
  const stats = () => m.services.stats.userStats(u._id, 'Europe/Madrid', HOY);
  const ids = r => r.bonuses.map(b => b.id);

  it('una tarea sin pomodoros se completa sin bonificación (comportamiento normal)', async () => {
    const r = await completar(await tarea());
    expect(r.task.status).toBe('done'); expect(r.bonuses).toEqual([]);
    expect((await stats()).xp).toBe(10);
  });

  it('con UN pomodoro la tarea se completa igual y sin extra', async () => {
    const t = await tarea(); await pomodoros(1, t._id);
    expect(ids(await completar(t))).toEqual([]);
  });

  it('con DOS pomodoros en la tarea salta «Doble foco» (+5 XP) y se descubre', async () => {
    const t = await tarea(); await pomodoros(2, t._id);
    const r = await completar(t);
    expect(r.bonuses).toEqual([jasmine.objectContaining({ id: 'foco2', xp: 5, name: 'Doble foco' })]);
    const s = await stats();
    expect(s.xp).toBe(10 + 2 * 5 + 5);                                    // tarea + 2 sesiones + bonificación
    expect(s.bonificaciones.descubiertas).toEqual([jasmine.objectContaining({ id: 'foco2', veces: 1, xp: 5 })]);
  });

  it('con TRES o más pomodoros salta «Foco total» (+12) en lugar de «Doble foco»', async () => {
    const t = await tarea(); await pomodoros(3, t._id);
    expect(ids(await completar(t))).toEqual(['foco3']);
    expect((await stats()).xp).toBe(10 + 3 * 5 + 12);
  });

  it('los pomodoros sueltos (sin tarea) o de otra tarea no cuentan', async () => {
    const t = await tarea(), otra = await tarea({ title: 'Otra' });
    await pomodoros(2); await pomodoros(2, otra._id);
    expect(ids(await completar(t))).toEqual([]);
  });

  it('deshacer la tarea retira la bonificación y su XP; volver a completarla la devuelve', async () => {
    const t = await tarea(); await pomodoros(2, t._id);
    await completar(t);
    await m.services.tasks.update(u._id, t._id, { status: 'pending' }, HOY);
    let s = await stats();
    expect(s.xp).toBe(2 * 5); expect(s.bonificaciones.descubiertas).toEqual([]);
    expect(ids(await completar(t))).toEqual(['foco2']);
    s = await stats(); expect(s.bonificaciones.descubiertas[0].veces).toBe(1);   // no se acumula por desmarcar y marcar
  });

  it('pasar de hecha a fallida también retira la bonificación', async () => {
    const t = await tarea(); await pomodoros(2, t._id);
    await completar(t);
    await m.services.tasks.update(u._id, t._id, { status: 'failed' }, HOY);
    expect((await stats()).bonificaciones.descubiertas).toEqual([]);
  });

  it('«Adelantado» (+4): terminar antes de la fecha límite; el mismo día o con retraso, no', async () => {
    expect(ids(await completar(await tarea({ dueDate: addDays(HOY, 2) })))).toEqual(['adelantado']);
    expect(ids(await completar(await tarea({ dueDate: HOY })))).toEqual([]);
    expect(ids(await completar(await tarea({ dueDate: addDays(HOY, -1) })))).toEqual([]);
    expect(ids(await completar(await tarea({ dueDate: '' })))).toEqual([]);
  });

  it('fallar o desmarcar una tarea nunca da bonificación', async () => {
    const t = await tarea({ dueDate: addDays(HOY, 3) });
    const r = await m.services.tasks.update(u._id, t._id, { status: 'failed' }, HOY);
    expect(r.bonuses).toEqual([]);
  });

  it('«Día redondo» (+8): la 5.ª tarea del día, una sola vez al día', async () => {
    const r = [];
    for (let i = 0; i < 7; i++) r.push(ids(await completar(await tarea({ title: 'T' + i }))));
    expect(r.map(x => x.includes('dia_redondo'))).toEqual([false, false, false, false, true, false, false]);
    const manana = addDays(HOY, 1);                                        // otro día: vuelve a poder ganarse
    const x = [];
    for (let i = 0; i < 5; i++) { const t = await m.services.tasks.create(u._id, { title: 'M' + i }, manana); x.push(ids(await completar(t, manana))); }
    expect(x[4]).toContain('dia_redondo');
  });

  it('«Ciclo completo» (+10): la 4.ª sesión Pomodoro del día, una sola vez al día', async () => {
    const intentos = [];
    for (let i = 0; i < 5; i++) intentos.push((await m.services.users.registerFocusSession(u, { minutes: 25 }, HOY)).bonuses.map(b => b.id));
    expect(intentos).toEqual([[], [], [], ['ciclo'], []]);
    expect((await stats()).xp).toBe(5 * 5 + 10);
  });

  it('la lista de descubiertas no revela las que faltan ni cuántas hay', async () => {
    let s = await stats();
    expect(s.bonificaciones).toEqual({ descubiertas: [], hayMas: true });
    const t = await tarea(); await pomodoros(2, t._id); await completar(t);
    s = await stats();
    const texto = JSON.stringify(s.bonificaciones);
    for (const secreto of ['Foco total', 'Adelantado', 'Día redondo', 'Ciclo completo', 'foco3']) expect(texto).not.toContain(secreto);
    expect(s.bonificaciones.hayMas).toBeTrue();
  });

  it('un fallo al evaluar bonificaciones NUNCA impide completar la tarea', async () => {
    const t = await tarea();
    spyOn(m.repos.activity, 'focusOfTask').and.rejectWith(new Error('fallo de base de datos'));
    const r = await completar(t);
    expect(r.task.status).toBe('done'); expect(r.bonuses).toEqual([]);
    expect(r.city.cells.filter(Boolean).length).toBe(1);
  });

  it('las bonificaciones no aparecen como actividad en la gráfica de 14 días', async () => {
    const t = await tarea(); await pomodoros(2, t._id); await completar(t);
    const hoy = (await stats()).dias[13];
    expect(hoy).toEqual({ date: HOY, done: 1, failed: 0, focus: 50 });
  });
});

describe('Lógica: elegir qué crece en el mundo', () => {
  let m, u;
  beforeEach(async () => { m = montar({ random: () => 0 }); u = await m.registrar('ana@test.es'); });
  const fresco = () => m.repos.users.findById(u._id);
  const cultivar = async (type, n = 1) => {
    for (let i = 0; i < n; i++) { const t = await m.services.tasks.create(u._id, { title: 'T', type }, HOY); await m.services.tasks.update(u._id, t._id, { status: 'done' }, HOY); }
    return (await m.services.world.getWorld(u._id)).cells.filter(Boolean);
  };

  it('por defecto el elemento es el que toque al azar dentro de las opciones del tipo', async () => {
    expect(await cultivar('Estudio')).toEqual(['🌳']);                        // random()=0 → primera opción
  });

  it('elegir un elemento hace que crezca SIEMPRE ese para ese tipo de tarea', async () => {
    const r = await m.services.users.setGrowChoice(u, { type: 'Estudio', emoji: '🌲' });
    expect(r).toEqual({ scenario: 'huerto', growChoice: { Estudio: '🌲' } });
    expect(await cultivar('Estudio', 3)).toEqual(['🌲', '🌲', '🌲']);
  });

  it('la elección de un tipo no afecta a los demás tipos', async () => {
    await m.services.users.setGrowChoice(u, { type: 'Estudio', emoji: '🌲' });
    const celdas = await cultivar('Hábito');
    expect(celdas).toEqual(['🌻']);                                            // Hábito sigue al azar
  });

  it('se puede volver a "al azar" y cambiar de opinión', async () => {
    await m.services.users.setGrowChoice(u, { type: 'Trabajo', emoji: '🥦' });
    await m.services.users.setGrowChoice(await fresco(), { type: 'Trabajo', emoji: '🌽' });
    expect(await cultivar('Trabajo')).toEqual(['🌽']);
    const r = await m.services.users.setGrowChoice(await fresco(), { type: 'Trabajo', emoji: null });
    expect(r.growChoice).toEqual({});
  });

  it('solo se aceptan elementos de ese tipo y de ese escenario', async () => {
    await expectAsync(m.services.users.setGrowChoice(u, { type: 'Estudio', emoji: '🥕' })).toBeRejectedWith(jasmine.objectContaining({ code: 'BAD_REQUEST' }));  // es de Trabajo
    await expectAsync(m.services.users.setGrowChoice(u, { type: 'Estudio', emoji: '🏫' })).toBeRejectedWith(jasmine.objectContaining({ code: 'BAD_REQUEST' }));  // es de la ciudad
    await expectAsync(m.services.users.setGrowChoice(u, { type: 'Ocio', emoji: '🌳' })).toBeRejectedWith(jasmine.objectContaining({ code: 'BAD_REQUEST' }));
    expect((await fresco()).growChoice).toEqual({});
  });

  it('cada escenario recuerda su propia paleta', async () => {
    await m.services.users.setGrowChoice(u, { type: 'Estudio', emoji: '🌲' });
    const alPlaya = await m.services.users.setScenario(await fresco(), 'playa');
    expect(alPlaya.growChoice).toEqual({});
    await m.services.users.setGrowChoice(await fresco(), { type: 'Estudio', emoji: '🏄' });
    expect(await cultivar('Estudio')).toEqual(['🏄']);
    const deVuelta = await m.services.users.setScenario(await fresco(), 'huerto');
    expect(deVuelta.growChoice).toEqual({ Estudio: '🌲' });
  });

  it('el perfil incluye la paleta del escenario activo', async () => {
    await m.services.users.setGrowChoice(u, { type: 'Hábito', emoji: '🌷' });
    expect((await m.services.users.profile(await fresco(), HOY)).growChoice).toEqual({ Hábito: '🌷' });
  });

  it('si la elección guardada ya no existe, se usa un elemento al azar en vez de fallar', async () => {
    await m.repos.users.update(u._id, { growChoice: { huerto: { Estudio: '🦄' } } });
    expect(await cultivar('Estudio')).toEqual(['🌳']);
  });
});
