// GET /api/admin/usuarios/:id/activo — "comprobar si un usuario está activo" (solo administrador), contra MongoDB real
const { conectar, cerrar, alta } = require('./support/testdb');

describe('Admin: comprobar si un usuario está activo', () => {
  let app, admin, bea, beaId, models;
  beforeAll(async () => {
    await conectar(); app = require('../server'); models = require('../src/data/mongo/schemas');
    admin = await alta(app, 'admin@test.es', 'Admin'); bea = await alta(app, 'bea@test.es', 'Bea');
    beaId = (await models.User.findOne({ email: 'bea@test.es' }))._id.toString();
  }, 120000);
  afterAll(cerrar);

  it('indica activo / suspendido / sin confirmar', async () => {
    expect((await admin.get(`/api/admin/usuarios/${beaId}/activo`)).body.active).toBeTrue();
    await admin.put(`/api/admin/usuarios/${beaId}/activo`).send({ active: false });
    expect((await admin.get(`/api/admin/usuarios/${beaId}/activo`)).body.active).toBeFalse();
    await admin.put(`/api/admin/usuarios/${beaId}/activo`).send({ active: true });
    await models.User.updateOne({ _id: beaId }, { confirmed: false });
    expect((await admin.get(`/api/admin/usuarios/${beaId}/activo`)).body.active).toBeFalse();
  });

  it('un usuario normal no puede consultarlo; id inválido o inexistente dan error', async () => {
    expect((await bea.get(`/api/admin/usuarios/${beaId}/activo`)).status).toBe(403);
    expect((await admin.get('/api/admin/usuarios/xyz/activo')).status).toBe(400);
    expect((await admin.get('/api/admin/usuarios/' + '0'.repeat(24) + '/activo')).status).toBe(404);
  });
});
