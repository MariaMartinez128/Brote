// Lógica de tareas y del mundo (crecer, destruir, deshacer): sin HTTP y sin MongoDB
const { montar, falla, HOY } = require('../support/logicHarness');

const lleno = c => c.filter(Boolean).length;

describe('Lógica: tareas', () => {
  let m, u;
  beforeEach(async () => { m = montar({ random: () => 0 }); u = await m.registrar('ana@test.es'); });
  const crear = (body = {}) => m.services.tasks.create(u._id, { title: 'Estudiar', ...body }, HOY);
  const cambiar = (t, status) => m.services.tasks.update(u._id, t._id, { status }, HOY);

  it('crea tareas con valores por defecto (hoy como fecha límite) y las limpia', async () => {
    const t = await crear({ title: '  Leer  ', type: 'Hábito' });
    expect(t).toEqual(jasmine.objectContaining({ title: 'Leer', type: 'Hábito', status: 'pending', dueDate: HOY, repeat: 'none' }));
    expect((await crear({ dueDate: '' })).dueDate).toBe('');
  });

  it('valida título, tipo, fecha real y repetición', async () => {
    await falla(crear({ title: '   ' }), 'BAD_REQUEST', 'El título es obligatorio');
    await falla(crear({ title: 'x'.repeat(201) }), 'BAD_REQUEST');
    await falla(crear({ type: 'Ocio' }), 'BAD_REQUEST');
    await falla(crear({ dueDate: '2026-02-30' }), 'BAD_REQUEST');          // fecha imposible
    await falla(crear({ repeat: 'weekly' }), 'BAD_REQUEST');
    await falla(m.services.tasks.update(u._id, (await crear())._id, { status: 'otro' }, HOY), 'BAD_REQUEST');
  });

  it('limita a 500 tareas por usuario', async () => {
    for (let i = 0; i < 500; i++) await m.repos.tasks.create({ user: u._id, title: 't' + i, status: 'pending' });
    await falla(crear(), 'BAD_REQUEST');
  });

  it('cada usuario solo ve y modifica sus propias tareas', async () => {
    const otra = await m.registrar('otra@test.es', 'Otra');
    const t = await crear();
    await falla(m.services.tasks.update(otra._id, t._id, { status: 'done' }, HOY), 'NOT_FOUND');
    await falla(m.services.tasks.remove(otra._id, t._id), 'NOT_FOUND');
    expect(await m.services.tasks.list(otra._id, HOY)).toEqual([]);
    expect((await m.services.tasks.list(u._id, HOY)).length).toBe(1);
  });

  it('un identificador mal formado es "no encontrado", no un fallo del servidor', async () => {
    await falla(m.services.tasks.update(u._id, 'no-es-un-id', { status: 'done' }, HOY), 'NOT_FOUND');
  });

  it('eliminar una tarea no toca el tablero', async () => {
    const t = await crear();
    await cambiar(t, 'done');
    await m.services.tasks.remove(u._id, t._id);
    expect(lleno((await m.services.world.getWorld(u._id)).cells)).toBe(1);
  });

  it('los hábitos diarios vuelven a pendiente al día siguiente y conservan el progreso', async () => {
    const h = await crear({ type: 'Hábito', repeat: 'daily' });
    await cambiar(h, 'done');
    expect((await m.services.tasks.list(u._id, HOY))[0].status).toBe('done');
    const manana = (await m.services.tasks.list(u._id, '2026-11-26'))[0];
    expect(manana.status).toBe('pending'); expect(manana.grown).toBeUndefined();
    expect(manana.dueDate).toBe('2026-11-26');                                  // no sale como «Vencida» (#9)
    expect(lleno((await m.services.world.getWorld(u._id)).cells)).toBe(1);
  });

  it('un hábito diario cumplido no cuenta como vencido al día siguiente; una tarea normal sí (#9)', async () => {
    const h = await crear({ type: 'Hábito', repeat: 'daily' });
    await crear({ title: 'Entregar práctica' });                                 // no se repite: sigue pendiente con fecha de hoy
    await cambiar(h, 'done');
    await m.services.tasks.list(u._id, '2026-11-27');                            // dos días después
    expect((await m.services.stats.userStats(u._id, 'Europe/Madrid', '2026-11-27')).totales.vencidas).toBe(1);
    const sinFecha = await crear({ type: 'Hábito', repeat: 'daily', dueDate: '' });
    await cambiar(sinFecha, 'done');
    expect((await m.services.tasks.list(u._id, '2026-11-28')).find(t => t._id === sinFecha._id).dueDate).toBe('');   // sin fecha sigue sin fecha
  });
});

describe('Lógica: el mundo crece y se destruye', () => {
  let m, u;
  beforeEach(async () => { m = montar({ random: () => 0 }); u = await m.registrar('ana@test.es'); });
  const nueva = (type = 'Estudio') => m.services.tasks.create(u._id, { title: 'T', type }, HOY);
  const cambiar = (t, status) => m.services.tasks.update(u._id, t._id, { status }, HOY);
  const mundo = async () => m.services.world.getWorld(u._id);

  it('completar una tarea hace aparecer un elemento del tipo adecuado y registra actividad', async () => {
    const t = await nueva('Hábito');
    const r = await cambiar(t, 'done');
    expect(r.effect).toEqual(jasmine.objectContaining({ type: 'pop' }));
    expect(lleno(r.city.cells)).toBe(1);
    expect(r.task.grown).toEqual(jasmine.objectContaining({ scenario: 'huerto' }));
    expect(r.task.doneAt).toEqual(jasmine.any(Date));
    expect((await m.repos.activity.totalsByKind(u._id)).done).toBe(1);
  });

  it('fallar una tarea destruye un elemento y suma una pérdida', async () => {
    await cambiar(await nueva(), 'done');
    await cambiar(await nueva(), 'done');
    const r = await cambiar(await nueva(), 'failed');
    expect(r.effect.type).toBe('boom');
    expect(lleno(r.city.cells)).toBe(1); expect(r.city.lost).toBe(1);
  });

  it('fallar con el tablero vacío solo suma la pérdida', async () => {
    const r = await cambiar(await nueva(), 'failed');
    expect(r.effect).toEqual({ type: 'lost' });
    expect(r.city.lost).toBe(1); expect(lleno(r.city.cells)).toBe(0);
  });

  it('deshacer una tarea hecha quita exactamente su casilla y su actividad', async () => {
    const t = await nueva();
    await cambiar(t, 'done');
    const r = await cambiar(t, 'pending');
    expect(lleno(r.city.cells)).toBe(0);
    expect(r.task.grown).toBeUndefined();
    expect((await m.repos.activity.totalsByKind(u._id)).done).toBeUndefined();
  });

  it('deshacer una tarea fallida devuelve lo destruido y baja el contador', async () => {
    await cambiar(await nueva(), 'done');
    const f = await nueva();
    await cambiar(f, 'failed');
    const r = await cambiar(f, 'pending');
    expect(r.city.lost).toBe(0); expect(lleno(r.city.cells)).toBe(1);
  });

  it('pasar de hecha a fallida deshace el efecto anterior y aplica el nuevo', async () => {
    const t = await nueva();
    await cambiar(t, 'done');
    const r = await cambiar(t, 'failed');
    expect(r.city.lost).toBe(1); expect(lleno(r.city.cells)).toBe(0);
    expect((await m.repos.activity.totalsByKind(u._id))).toEqual({ failed: 1 });
  });

  it('repetir el mismo estado no cambia nada', async () => {
    const t = await nueva();
    await cambiar(t, 'done');
    const r = await cambiar(t, 'done');
    expect(r.effect).toBeNull(); expect(lleno((await mundo()).cells)).toBe(1);
  });

  it('con el tablero lleno avisa de que está completo y se puede reiniciar contando el mundo', async () => {
    let r;
    for (let i = 0; i < 50; i++) r = await cambiar(await nueva(), 'done');
    expect(r.effect.completed).toBeTrue();
    expect(lleno(r.city.cells)).toBe(50);
    expect((await cambiar(await nueva(), 'done')).effect).toEqual({ type: 'full' });
    const w = await m.services.world.reset(u._id);
    expect(lleno(w.cells)).toBe(0); expect(w.completed).toBe(1);
  });

  it('cada escenario guarda su propio progreso', async () => {
    await cambiar(await nueva(), 'done');
    await m.services.users.setScenario(u, 'playa');
    expect(lleno((await mundo()).cells)).toBe(0);
    await cambiar(await nueva(), 'done');
    await cambiar(await nueva(), 'done');
    await m.services.users.setScenario(await m.repos.users.findById(u._id), 'huerto');
    expect(lleno((await mundo()).cells)).toBe(1);
    await falla(m.services.users.setScenario(u, 'marte'), 'BAD_REQUEST');
  });

  it('si otra petición cambió la tarea a la vez, no se aplica dos veces (CONFLICT)', async () => {
    const t = await nueva();
    spyOn(m.repos.tasks, 'claimStatus').and.resolveTo(false);
    await falla(cambiar(t, 'done'), 'CONFLICT');
    expect(lleno((await mundo()).cells)).toBe(0);
  });

  it('si falla la actualización del mundo, la tarea no se queda a medias', async () => {
    const t = await nueva();
    spyOn(m.services.world, 'transition').and.rejectWith(new Error('fallo inesperado'));
    await expectAsync(cambiar(t, 'done')).toBeRejected();
    expect((await m.repos.tasks.findOwned(u._id, t._id)).status).toBe('pending');
  });

  it('reintenta ante escrituras simultáneas en el mismo mundo (concurrencia optimista)', async () => {
    const original = m.repos.worlds.compareAndSwap.bind(m.repos.worlds);
    let fallos = 2;
    spyOn(m.repos.worlds, 'compareAndSwap').and.callFake((...a) => (fallos-- > 0 ? Promise.resolve(null) : original(...a)));
    const r = await cambiar(await nueva(), 'done');
    expect(lleno(r.city.cells)).toBe(1);
    m.repos.worlds.compareAndSwap.and.resolveTo(null);                          // siempre en conflicto
    await falla(cambiar(await nueva(), 'done'), 'CONFLICT');
  });
});
