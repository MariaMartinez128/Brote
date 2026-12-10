const { Task } = require('./schemas');
const { validId, toUpdate, countMap } = require('./helpers');

module.exports = {
  listByUser: (userId, { limit = 0 } = {}) => Task.find({ user: userId }).sort('createdAt').limit(limit).lean(),
  async findOwned(userId, id) { return validId(id) ? Task.findOne({ _id: id, user: userId }).lean() : null; },
  countByUser: userId => Task.countDocuments({ user: userId }),
  async create(data) { return (await Task.create(data)).toObject(); },
  async update(userId, id, patch) {
    return validId(id) ? Task.findOneAndUpdate({ _id: id, user: userId }, toUpdate(patch), { new: true, runValidators: true }).lean() : null;
  },
  // "Reserva" atómica del cambio de estado: solo gana quien encuentre la tarea aún en el estado `from`
  async claimStatus(userId, id, from, to) {
    return validId(id) ? Boolean(await Task.findOneAndUpdate({ _id: id, user: userId, status: from }, { $set: { status: to } })) : false;
  },
  async deleteOwned(userId, id) { return validId(id) ? Task.findOneAndDelete({ _id: id, user: userId }).lean() : null; },
  // Los hábitos "diarios" vuelven a pendiente cada día, con la fecha límite de hoy si tenían una anterior
  // (si no, desde el segundo día saldrían como «Vencida» y contarían como vencidos aunque se cumplan).
  // Primero la fecha: después del segundo update ya no estarían en el filtro (status pasa a 'pending').
  async resetDailyHabits(userId, today) {
    const filtro = { user: userId, repeat: 'daily', status: { $ne: 'pending' }, statusDay: { $lt: today } };
    await Task.updateMany({ ...filtro, dueDate: { $ne: '', $lt: today } }, { $set: { dueDate: today } });
    return Task.updateMany(filtro, { $set: { status: 'pending', doneAt: null }, $unset: { grown: 1, lostFx: 1 } });
  },
  // Anula el efecto de "fallida" que apuntaba a una casilla concreta (salvo el de la tarea `exceptId`)
  async clearLostEffect(userId, exceptId, fx) {
    const r = await Task.updateOne(
      { user: userId, _id: { $ne: exceptId }, 'lostFx.scenario': fx.scenario, 'lostFx.index': fx.index, 'lostFx.emoji': fx.emoji },
      { $set: { 'lostFx.emoji': '' } });
    return r.modifiedCount > 0;
  },
  // Limpieza en bloque de terminadas: los hábitos diarios se conservan (vuelven a pendiente cada día)
  async deleteFinished(userId, statuses) {
    return (await Task.deleteMany({ user: userId, status: { $in: statuses }, repeat: { $ne: 'daily' } })).deletedCount;
  },
  deleteByUser: userId => Task.deleteMany({ user: userId }),
  countPending: userId => Task.countDocuments({ user: userId, status: 'pending' }),
  countOverdue: (userId, today) => Task.countDocuments({ user: userId, status: 'pending', dueDate: { $ne: '', $lt: today } }),
  countAll: () => Task.countDocuments(),
  async countsByUser(userIds) {
    return countMap(await Task.aggregate([{ $match: { user: { $in: userIds } } }, { $group: { _id: '$user', n: { $sum: 1 } } }]));
  }
};
