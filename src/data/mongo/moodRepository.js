const { MoodLog } = require('./schemas');
const { toUpdate } = require('./helpers');

module.exports = {
  async create(data) { return (await MoodLog.create(data)).toObject(); },
  latestOfMood: (userId, mood) => MoodLog.findOne({ user: userId, mood }).sort('-date').lean(),
  latest: (userId, limit) => MoodLog.find({ user: userId }).sort('-date').limit(limit).lean(),        // más reciente primero
  since: (userId, date) => MoodLog.find({ user: userId, date: { $gte: date } }).sort('date').lean(),   // más antiguo primero
  update: (id, patch) => MoodLog.findByIdAndUpdate(id, toUpdate(patch), { new: true }).lean(),
  listByUser: userId => MoodLog.find({ user: userId }).lean(),
  deleteByUser: userId => MoodLog.deleteMany({ user: userId }),
  countSince: date => MoodLog.countDocuments({ date: { $gte: date } }),
  async countByMoodSince(date) {
    const rows = await MoodLog.aggregate([{ $match: { date: { $gte: date } } }, { $group: { _id: '$mood', n: { $sum: 1 } } }]);
    return Object.fromEntries(rows.map(x => [x._id, x.n]));
  }
};
