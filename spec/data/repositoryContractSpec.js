// CONTRATO de la capa de acceso a datos: las MISMAS pruebas se ejecutan contra la implementación en memoria y contra MongoDB.
// Si pasan en las dos, la capa lógica puede usar cualquiera sin enterarse (es lo que garantiza poder cambiar de base de datos).
const { crearRepositorios } = require('../../src/data');
const { conectar, cerrar } = require('../support/testdb');

const nuevoUsuario = (email, extra = {}) => ({ email, name: 'U', password: 'hash', role: 'user', confirmed: true, active: true, scenario: 'huerto', ...extra });

for (const tipo of ['memory', 'mongo']) {
  describe(`Contrato de repositorios (${tipo})`, () => {
    let r;
    beforeAll(async () => { if (tipo === 'mongo') await conectar(); r = crearRepositorios(tipo); }, 120000);
    beforeEach(async () => {                                    // cada prueba parte de datos vacíos
      if (tipo === 'memory') r = crearRepositorios('memory');
      else { const { User, Task, WorldState, Phrase, MoodLog, Activity, Audit } = require('../../src/data/mongo/schemas');
        await Promise.all([User, Task, WorldState, Phrase, MoodLog, Activity, Audit].map(M => M.deleteMany({}))); }
    });
    afterAll(async () => { if (tipo === 'mongo') await cerrar(); });

    it('usuarios: crear, buscar por email/id/Google, actualizar y borrar', async () => {
      const u = await r.users.create(nuevoUsuario('Ana@Test.es', { googleId: 'g1' }));
      expect(u.email).toBe('ana@test.es');
      expect((await r.users.findByEmail('ana@test.es'))._id.toString()).toBe(u._id.toString());
      expect((await r.users.findById(u._id)).email).toBe('ana@test.es');
      expect((await r.users.findByGoogleId('g1')).email).toBe('ana@test.es');
      expect(await r.users.findById('no-es-un-id')).toBeNull();
      expect(await r.users.findByEmail('otro@test.es')).toBeNull();
      expect(r.users.isValidId(u._id)).toBeTrue(); expect(r.users.isValidId('xx')).toBeFalse();
      const act = await r.users.update(u._id, { name: 'Nuevo', pomodoro: { work: 30, short: 5, long: 15 } });
      expect(act.name).toBe('Nuevo'); expect(act.pomodoro.work).toBe(30);
      await r.users.delete(u._id);
      expect(await r.users.findById(u._id)).toBeNull();
    });

    it('usuarios: el email es único (CONFLICT) y se cuenta por rol y estado', async () => {
      await r.users.create(nuevoUsuario('a@test.es', { role: 'admin' }));
      await expectAsync(r.users.create(nuevoUsuario('A@test.es'))).toBeRejectedWith(jasmine.objectContaining({ code: 'CONFLICT' }));
      const b = await r.users.create(nuevoUsuario('b@test.es', { confirmed: false, active: false }));
      expect(await r.users.count()).toBe(2);
      expect(await r.users.counters()).toEqual({ total: 2, admins: 1, sinConfirmar: 1, suspendidos: 1 });
      expect(await r.users.countAdmins({ excluding: b._id })).toBe(1);
      expect(await r.users.countByScenario()).toEqual({ huerto: 2 });
      expect((await r.users.search('B@TEST')).length).toBe(1);
      expect((await r.users.search('.*')).length).toBe(0);
    });

    it('usuarios: claves de confirmación y de recuperación', async () => {
      await r.users.create(nuevoUsuario('a@test.es', { confirmed: false, key: 'k1' }));
      expect(await r.users.findPendingConfirmation('a@test.es', 'k1')).not.toBeNull();
      expect(await r.users.findPendingConfirmation('a@test.es', 'otra')).toBeNull();
      const u = await r.users.findByEmail('a@test.es');
      await r.users.update(u._id, { resetHash: 'h', resetExpires: new Date(Date.now() + 60000) });
      expect(await r.users.findByResetHash('h', new Date())).not.toBeNull();
      expect(await r.users.findByResetHash('h', new Date(Date.now() + 120000))).toBeNull();     // caducado
    });

    it('tareas: crear, listar en orden, actualizar con $unset y borrar solo las propias', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es')), v = await r.users.create(nuevoUsuario('b@test.es'));
      const t1 = await r.tasks.create({ user: u._id, title: 'Uno', type: 'Estudio', status: 'pending', dueDate: '2026-11-25', repeat: 'none' });
      await r.tasks.create({ user: u._id, title: 'Dos', type: 'Hábito', status: 'pending', dueDate: '', repeat: 'none' });
      expect((await r.tasks.listByUser(u._id)).map(t => t.title)).toEqual(['Uno', 'Dos']);
      expect((await r.tasks.listByUser(u._id, { limit: 1 })).length).toBe(1);
      expect(await r.tasks.findOwned(v._id, t1._id)).toBeNull();                                  // de otro usuario
      expect(await r.tasks.findOwned(u._id, 'basura')).toBeNull();
      await r.tasks.update(u._id, t1._id, { grown: { scenario: 'huerto', index: 3, emoji: '🌳' } });
      expect((await r.tasks.findOwned(u._id, t1._id)).grown.index).toBe(3);
      const sin = await r.tasks.update(u._id, t1._id, { title: 'Uno bis', grown: undefined });
      expect(sin.title).toBe('Uno bis'); expect(sin.grown).toBeUndefined();
      expect(await r.tasks.update(v._id, t1._id, { title: 'robo' })).toBeNull();
      expect(await r.tasks.deleteOwned(v._id, t1._id)).toBeNull();
      expect((await r.tasks.deleteOwned(u._id, t1._id)).title).toBe('Uno bis');
      expect(await r.tasks.countByUser(u._id)).toBe(1);
    });

    it('tareas: limpiar terminadas borra solo las propias con esos estados y conserva los hábitos diarios', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es')), v = await r.users.create(nuevoUsuario('b@test.es'));
      const t = (user, title, status, repeat = 'none') => r.tasks.create({ user: user._id, title, type: 'Estudio', status, dueDate: '', repeat });
      await t(u, 'Hecha', 'done'); await t(u, 'Fallida', 'failed'); await t(u, 'Pendiente', 'pending');
      await t(u, 'Hábito', 'done', 'daily'); await t(v, 'Ajena', 'done');
      expect(await r.tasks.deleteFinished(u._id, ['done'])).toBe(1);
      expect(await r.tasks.deleteFinished(u._id, ['done', 'failed'])).toBe(1);
      expect((await r.tasks.listByUser(u._id)).map(x => x.title)).toEqual(['Pendiente', 'Hábito']);
      expect(await r.tasks.countByUser(v._id)).toBe(1);
    });

    it('tareas: la reserva de estado es atómica (solo gana una)', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es'));
      const t = await r.tasks.create({ user: u._id, title: 'T', type: 'Estudio', status: 'pending', dueDate: '', repeat: 'none' });
      expect(await r.tasks.claimStatus(u._id, t._id, 'pending', 'done')).toBeTrue();
      expect(await r.tasks.claimStatus(u._id, t._id, 'pending', 'failed')).toBeFalse();
      expect((await r.tasks.findOwned(u._id, t._id)).status).toBe('done');
    });

    it('tareas: hábitos diarios, pendientes/vencidas y efecto de fallo', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es'));
      const base = { user: u._id, type: 'Hábito', repeat: 'none' };
      const h = await r.tasks.create({ ...base, title: 'H', status: 'done', repeat: 'daily', statusDay: '2026-11-24', dueDate: '', grown: { scenario: 'huerto', index: 1, emoji: '🌻' } });
      await r.tasks.create({ ...base, title: 'V', status: 'pending', dueDate: '2026-11-01' });
      await r.tasks.create({ ...base, title: 'S', status: 'pending', dueDate: '' });
      expect(await r.tasks.countPending(u._id)).toBe(2);
      expect(await r.tasks.countOverdue(u._id, '2026-11-25')).toBe(1);      // la de fecha vacía no cuenta
      await r.tasks.resetDailyHabits(u._id, '2026-11-25');
      const rec = await r.tasks.findOwned(u._id, h._id);
      expect(rec.status).toBe('pending'); expect(rec.grown).toBeUndefined(); expect(rec.dueDate).toBe('');   // sin fecha, sigue sin fecha
      const conFecha = await r.tasks.create({ ...base, title: 'D', status: 'done', repeat: 'daily', statusDay: '2026-11-25', dueDate: '2026-11-25' });
      await r.tasks.resetDailyHabits(u._id, '2026-11-27');
      expect((await r.tasks.findOwned(u._id, conFecha._id)).dueDate).toBe('2026-11-27');   // la fecha pasa a hoy (#9)
      expect(await r.tasks.countOverdue(u._id, '2026-11-27')).toBe(1);                       // solo la «V» de verdad
      const f = await r.tasks.create({ ...base, title: 'F', status: 'failed', lostFx: { scenario: 'huerto', index: 2, emoji: '🌳' } });
      const fx = { scenario: 'huerto', index: 2, emoji: '🌳' };
      expect(await r.tasks.clearLostEffect(u._id, f._id, fx)).toBeFalse();   // se excluye la propia tarea
      expect(await r.tasks.clearLostEffect(u._id, h._id, fx)).toBeTrue();
      expect((await r.tasks.findOwned(u._id, f._id)).lostFx.emoji).toBe('');
    });

    it('mundos: uno por usuario y escenario, con control de versión', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es'));
      const w = await r.worlds.findOrCreate(u._id, 'huerto');
      expect(w.cells.length).toBe(50); expect(w.lost).toBe(0);
      expect((await r.worlds.findOrCreate(u._id, 'huerto'))._id.toString()).toBe(w._id.toString());   // idempotente
      expect((await r.worlds.findOrCreate(u._id, 'playa'))._id.toString()).not.toBe(w._id.toString());
      const cells = [...w.cells]; cells[0] = '🌳';
      const w1 = await r.worlds.compareAndSwap(w._id, w.rev || 0, { cells, lost: 1 });
      expect(w1.cells[0]).toBe('🌳'); expect(w1.rev).toBe(1);
      expect(await r.worlds.compareAndSwap(w._id, 0, { cells, lost: 5 })).toBeNull();                 // revisión desfasada
      const rst = await r.worlds.reset(w._id, 1);
      expect(rst.cells.every(c => c === '')).toBeTrue(); expect(rst.completed).toBe(1); expect(rst.lost).toBe(0);
      expect((await r.worlds.listByUser(u._id)).length).toBe(2);
    });

    it('actividad: totales, días, minutos de concentración y borrado de lo último', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es'));
      const t = await r.tasks.create({ user: u._id, title: 'T', type: 'Estudio', status: 'done', dueDate: '', repeat: 'none' });
      await r.activity.create({ user: u._id, kind: 'done', day: '2026-11-24', type: 'Estudio', task: t._id });
      await r.activity.create({ user: u._id, kind: 'done', day: '2026-11-25', type: 'Estudio', task: t._id });
      await r.activity.create({ user: u._id, kind: 'focus', day: '2026-11-25', minutes: 25 });
      await r.activity.create({ user: u._id, kind: 'focus', day: '2026-11-25', minutes: 10 });
      expect(await r.activity.totalsByKind(u._id)).toEqual({ done: 2, focus: 2 });
      expect((await r.activity.distinctDays(u._id, 'done')).sort()).toEqual(['2026-11-24', '2026-11-25']);
      expect(await r.activity.focusMinutes(u._id)).toBe(35);
      expect(await r.activity.focusOfDay(u._id, '2026-11-25')).toEqual({ sessions: 2, minutes: 35 });
      expect((await r.activity.sinceDay(u._id, '2026-11-25')).length).toBe(3);
      expect(await r.activity.countKind('done')).toBe(2);
      await r.activity.deleteLatestOfTask(u._id, t._id, 'done');
      expect(await r.activity.countKind('done')).toBe(1);
      expect(await r.activity.countsByUser([u._id], 'focus')).toEqual({ [String(u._id)]: 2 });
    });

    it('ánimos: más reciente primero, desde una fecha y contadores', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es'));
      const d = n => new Date(Date.now() - n * 24 * 3600 * 1000);
      await r.moods.create({ user: u._id, mood: 'feliz', phrase: 'a', day: '2026-11-23', date: d(2) });
      const m2 = await r.moods.create({ user: u._id, mood: 'triste', phrase: 'b', day: '2026-11-24', date: d(1) });
      await r.moods.create({ user: u._id, mood: 'feliz', phrase: 'c', day: '2026-11-25', date: d(0) });
      expect((await r.moods.latest(u._id, 2)).map(x => x.phrase)).toEqual(['c', 'b']);
      expect((await r.moods.since(u._id, d(1.5))).map(x => x.phrase)).toEqual(['b', 'c']);
      expect((await r.moods.latestOfMood(u._id, 'feliz')).phrase).toBe('c');
      expect((await r.moods.update(m2._id, { phrase: 'cambiada' })).phrase).toBe('cambiada');
      expect(await r.moods.countSince(d(1.5))).toBe(2);
      expect(await r.moods.countByMoodSince(d(5))).toEqual({ feliz: 2, triste: 1 });
    });

    it('frases: del sistema y propias, con su propiedad', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es')), v = await r.users.create(nuevoUsuario('b@test.es'));
      await r.phrases.insertMany([{ text: 'Sis', mood: 'feliz', isDefault: true, user: null }]);
      const p = await r.phrases.create({ user: u._id, text: 'Mía', mood: 'feliz', isDefault: false });
      expect((await r.phrases.poolFor(u._id, 'feliz')).length).toBe(2);
      expect((await r.phrases.poolFor(v._id, 'feliz')).length).toBe(1);                    // la de otro usuario no se ve
      expect((await r.phrases.listOfUser(u._id, { includeDefaults: true })).length).toBe(2);
      expect((await r.phrases.listOfUser(u._id)).length).toBe(1);
      expect(await r.phrases.findOwned(v._id, p._id)).toBeNull();
      expect(await r.phrases.deleteOwned(v._id, p._id)).toBeNull();
      expect((await r.phrases.update(p._id, { text: 'Editada' })).text).toBe('Editada');
      expect(await r.phrases.countOwn(u._id)).toBe(1); expect(await r.phrases.countSystem()).toBe(1); expect(await r.phrases.countAllOwn()).toBe(1);
      expect(await r.phrases.systemTexts()).toEqual(['Sis']); expect(await r.phrases.anySystem()).toBeTrue();
      expect(await r.phrases.deleteSystemByText(['Sis'])).toBe(1);
      await r.phrases.deleteByUser(u._id);
      expect(await r.phrases.countOwn(u._id)).toBe(0);
    });

    it('auditoría: lo más reciente primero', async () => {
      const u = await r.users.create(nuevoUsuario('a@test.es'));
      await r.audit.create({ admin: u._id, adminEmail: 'a@test.es', action: 'uno', target: '' });
      await r.audit.create({ admin: u._id, adminEmail: 'a@test.es', action: 'dos', target: '' });
      expect((await r.audit.latest(10)).map(a => a.action)).toEqual(['dos', 'uno']);
    });
  });
}

// Métodos para las bonificaciones secretas (también deben comportarse igual en las dos implementaciones)
for (const tipo of ['memory', 'mongo']) {
  describe(`Contrato de repositorios: bonificaciones (${tipo})`, () => {
    let r, u, t;
    beforeAll(async () => { if (tipo === 'mongo') await conectar(); r = crearRepositorios(tipo); }, 120000);
    beforeEach(async () => {
      if (tipo === 'memory') r = crearRepositorios('memory');
      else { const { User, Task, Activity } = require('../../src/data/mongo/schemas'); await Promise.all([User, Task, Activity].map(M => M.deleteMany({}))); }
      u = await r.users.create(nuevoUsuario('a@test.es'));
      t = await r.tasks.create({ user: u._id, title: 'T', type: 'Estudio', status: 'pending', dueDate: '', repeat: 'none' });
    });
    afterAll(async () => { if (tipo === 'mongo') await cerrar(); });

    it('cuenta sesiones de una tarea, tareas hechas en un día y comprueba bonificaciones por día', async () => {
      await r.activity.create({ user: u._id, kind: 'focus', day: '2026-11-25', minutes: 25, task: t._id });
      await r.activity.create({ user: u._id, kind: 'focus', day: '2026-11-25', minutes: 10, task: t._id });
      await r.activity.create({ user: u._id, kind: 'focus', day: '2026-11-25', minutes: 99 });              // sin tarea
      await r.activity.create({ user: u._id, kind: 'done', day: '2026-11-25', type: 'Estudio', task: t._id });
      await r.activity.create({ user: u._id, kind: 'done', day: '2026-11-24', type: 'Estudio', task: t._id });
      expect(await r.activity.focusOfTask(u._id, t._id)).toEqual({ sessions: 2, minutes: 35 });
      expect(await r.activity.countDoneOnDay(u._id, '2026-11-25')).toBe(1);
      await r.activity.create({ user: u._id, kind: 'bonus', bonus: 'ciclo', xp: 10, day: '2026-11-25' });
      expect(await r.activity.bonusExists(u._id, 'ciclo', '2026-11-25')).toBeTrue();
      expect(await r.activity.bonusExists(u._id, 'ciclo', '2026-11-24')).toBeFalse();
      expect(await r.activity.bonusExists(u._id, 'otra', '2026-11-25')).toBeFalse();
    });

    it('suma los totales por bonificación y borra solo las de la tarea indicada', async () => {
      await r.activity.create({ user: u._id, kind: 'bonus', bonus: 'foco2', xp: 5, day: '2026-11-25', task: t._id });
      await r.activity.create({ user: u._id, kind: 'bonus', bonus: 'foco2', xp: 5, day: '2026-11-26', task: t._id });
      await r.activity.create({ user: u._id, kind: 'bonus', bonus: 'ciclo', xp: 10, day: '2026-11-25' });          // sin tarea
      const tot = (await r.activity.bonusTotals(u._id)).sort((a, b) => a.bonus.localeCompare(b.bonus));
      expect(tot).toEqual([{ bonus: 'ciclo', n: 1, xp: 10 }, { bonus: 'foco2', n: 2, xp: 10 }]);
      expect(await r.activity.deleteBonusesOfTask(u._id, t._id)).toBe(2);
      expect((await r.activity.bonusTotals(u._id)).map(x => x.bonus)).toEqual(['ciclo']);
    });

    it('guarda y recupera la paleta del usuario (growChoice)', async () => {
      const x = await r.users.update(u._id, { growChoice: { huerto: { Hábito: '🌷' } } });
      expect(x.growChoice).toEqual({ huerto: { Hábito: '🌷' } });
      expect((await r.users.findById(u._id)).growChoice.huerto['Hábito']).toBe('🌷');
    });
  });
}
