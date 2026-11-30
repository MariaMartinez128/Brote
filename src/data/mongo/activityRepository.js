const { Activity } = require('./schemas');
const { countMap } = require('./helpers');

module.exports = {
  async create(data) { return (await Activity.create(data)).toObject(); },
  // Elimina el registro más reciente de esa tarea y tipo (al deshacer un cambio de estado)
  deleteLatestOfTask: (userId, taskId, kind) => Activity.findOneAndDelete({ user: userId, task: taskId, kind }, { sort: { createdAt: -1 } }),
  async totalsByKind(userId) {
    const rows = await Activity.aggregate([{ $match: { user: userId } }, { $group: { _id: '$kind', n: { $sum: 1 } } }]);
    return Object.fromEntries(rows.map(x => [x._id, x.n]));
  },
  sinceDay: (userId, day) => Activity.find({ user: userId, day: { $gte: day } }, 'kind day minutes').lean(),
  distinctDays: (userId, kind) => Activity.distinct('day', { user: userId, kind }),
  async focusMinutes(userId) {
    const r = await Activity.aggregate([{ $match: { user: userId, kind: 'focus' } }, { $group: { _id: null, total: { $sum: '$minutes' } } }]);
    return r.length ? r[0].total : 0;
  },
  async focusOfDay(userId, day) {
    const s = await Activity.find({ user: userId, kind: 'focus', day }, 'minutes').lean();     // pocas filas al día
    return { sessions: s.length, minutes: s.reduce((t, x) => t + x.minutes, 0) };
  },
  listByUser: userId => Activity.find({ user: userId }).lean(),
  deleteByUser: userId => Activity.deleteMany({ user: userId }),
  // --- Bonificaciones secretas y apoyo para evaluarlas ---
  async focusOfTask(userId, taskId) {
    const s = await Activity.find({ user: userId, kind: 'focus', task: taskId }, 'minutes').lean();
    return { sessions: s.length, minutes: s.reduce((t, x) => t + x.minutes, 0) };
  },
  countDoneOnDay: (userId, day) => Activity.countDocuments({ user: userId, kind: 'done', day }),
  async bonusExists(userId, bonus, day) { return Boolean(await Activity.exists({ user: userId, kind: 'bonus', bonus, day })); },
  async deleteBonusesOfTask(userId, taskId) { return (await Activity.deleteMany({ user: userId, kind: 'bonus', task: taskId })).deletedCount; },
  async bonusTotals(userId) {
    const rows = await Activity.aggregate([{ $match: { user: userId, kind: 'bonus' } }, { $group: { _id: '$bonus', n: { $sum: 1 }, xp: { $sum: '$xp' } } }]);
    return rows.map(r => ({ bonus: r._id, n: r.n, xp: r.xp }));
  },
  countKind: (kind, { since } = {}) => Activity.countDocuments(since ? { kind, createdAt: { $gte: since } } : { kind }),
  async countsByUser(userIds, kind) {
    return countMap(await Activity.aggregate([{ $match: { user: { $in: userIds }, kind } }, { $group: { _id: '$user', n: { $sum: 1 } } }]));
  }
};
