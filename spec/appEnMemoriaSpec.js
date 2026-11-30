// La aplicación ENTERA (API + lógica + datos) funcionando sobre la implementación en memoria, sin MongoDB.
// Demuestra que la base de datos es un detalle intercambiable: solo cambia el argumento de la composición.
const request = require('supertest');
const { componer } = require('../src/composition');

describe('Aplicación completa sobre repositorios en memoria', () => {
  let app, admin, bea;
  beforeAll(async () => {
    const c = componer({ almacenamiento: 'memory' });
    app = c.app; await c.services.phrases.seedDefaults();
    const alta = async (email, name) => { const ag = request.agent(app);
      expect((await ag.post('/api/auth/register').send({ name, email, password: 'password123' })).status).toBe(201);
      expect((await ag.post('/api/auth/login').send({ email, password: 'password123' })).status).toBe(200); return ag; };
    admin = await alta('admin@test.es', 'Admin'); bea = await alta('bea@test.es', 'Bea');
  });

  it('responde a la sonda de salud', async () => expect((await request(app).get('/api/health')).body).toEqual({ ok: true, db: 'connected' }));

  it('exige sesión en las rutas privadas', async () => {
    expect((await request(app).get('/api/tasks')).status).toBe(401);
    expect((await bea.get('/api/auth/me')).body.user.email).toBe('bea@test.es');
  });

  it('flujo completo: crear tarea, completarla, ver el mundo crecer y las estadísticas', async () => {
    const t = (await bea.post('/api/tasks').send({ title: 'Estudiar', type: 'Estudio' })).body;
    expect(t._id).toBeDefined();
    const r = (await bea.put('/api/tasks/' + t._id).send({ status: 'done' })).body;
    expect(r.effect.type).toBe('pop'); expect(r.city.cells.filter(Boolean).length).toBe(1);
    expect((await bea.get('/api/city')).body.cells.filter(Boolean).length).toBe(1);
    expect((await bea.get('/api/user/stats')).body.totales.hechas).toBe(1);
    expect((await bea.put('/api/tasks/' + t._id).send({ status: 'pending' })).body.city.cells.filter(Boolean).length).toBe(0);
  });

  it('traduce los errores de dominio a los códigos HTTP correctos', async () => {
    expect((await bea.post('/api/tasks').send({ title: '' })).status).toBe(400);
    expect((await bea.put('/api/tasks/' + '0'.repeat(24)).send({ status: 'done' })).status).toBe(404);
    expect((await request(app).post('/api/auth/login').send({ email: 'bea@test.es', password: 'mal-mal-mal' })).status).toBe(400);
  });

  it('registra el ánimo con una frase del sistema', async () => {
    const r = await bea.post('/api/moods').send({ mood: 'feliz' });
    expect(r.status).toBe(201); expect(r.body.phrase.length).toBeGreaterThan(0);
  });

  it('las rutas de administración solo las usa el administrador', async () => {
    expect((await bea.get('/api/admin/usuarios')).status).toBe(403);
    expect((await admin.get('/api/admin/usuarios')).body.length).toBe(2);
    const id = (await admin.get('/api/admin/usuarios?q=bea')).body[0]._id;
    expect((await admin.get(`/api/admin/usuarios/${id}/activo`)).body).toEqual({ id, email: 'bea@test.es', active: true });
    expect((await bea.get(`/api/admin/usuarios/${id}/activo`)).status).toBe(403);
  });
});

describe('Aplicación completa en memoria: paleta y bonificaciones secretas (HTTP)', () => {
  it('elegir qué crece y recibir una bonificación al completar con dos pomodoros', async () => {
    const c = componer({ almacenamiento: 'memory' });
    const ag = request.agent(c.app);
    await ag.post('/api/auth/register').send({ email: 'x@test.es', password: 'password123' });
    await ag.post('/api/auth/login').send({ email: 'x@test.es', password: 'password123' });

    expect((await ag.put('/api/user/grow').send({ type: 'Estudio', emoji: '🥕' })).status).toBe(400);
    const g = await ag.put('/api/user/grow').send({ type: 'Estudio', emoji: '🍎' });
    expect(g.body.growChoice).toEqual({ Estudio: '🍎' });
    expect((await ag.get('/api/user')).body.growChoice).toEqual({ Estudio: '🍎' });

    const t = (await ag.post('/api/tasks').send({ title: 'Estudiar', type: 'Estudio' })).body;
    await ag.post('/api/user/session').send({ minutes: 25, taskId: t._id });
    const s2 = await ag.post('/api/user/session').send({ minutes: 25, taskId: t._id });
    expect(s2.body.bonuses).toEqual([]);
    const r = (await ag.put('/api/tasks/' + t._id).send({ status: 'done' })).body;
    expect(r.city.cells.filter(Boolean)).toEqual(['🍎']);                        // creció lo que elegí
    expect(r.bonuses.map(b => b.id)).toEqual(['foco2']);
    expect((await ag.get('/api/user/stats')).body.bonificaciones.descubiertas[0]).toEqual(jasmine.objectContaining({ id: 'foco2', xp: 5 }));
  });
});
