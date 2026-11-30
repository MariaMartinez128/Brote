const { User } = require('./schemas');
const { validId, toUpdate, escapeRegex } = require('./helpers');

const LISTED = 'name email role confirmed active lastLogin createdAt';

module.exports = {
  isValidId: validId,
  async findById(id) { return validId(id) ? User.findById(id).lean() : null; },
  findByEmail: email => User.findOne({ email }).lean(),
  findByGoogleId: sub => User.findOne({ googleId: sub }).lean(),
  findPendingConfirmation: (email, key) => User.findOne({ email, key, confirmed: false }).lean(),
  findByResetHash: (hash, now) => User.findOne({ resetHash: hash, resetExpires: { $gt: now } }).lean(),
  findResettable: email => User.findOne({ email, confirmed: true, active: true }).lean(),
  async existsByEmail(email) { return Boolean(await User.exists({ email })); },
  count: () => User.countDocuments(),
  countAdmins: ({ excluding } = {}) => User.countDocuments(excluding ? { role: 'admin', _id: { $ne: excluding } } : { role: 'admin' }),
  async create(data) { return (await User.create(data)).toObject(); },
  async update(id, patch) { return validId(id) ? User.findByIdAndUpdate(id, toUpdate(patch), { new: true, runValidators: true }).lean() : null; },
  async delete(id) { if (validId(id)) await User.findByIdAndDelete(id); },
  // Búsqueda por nombre o email (sin distinguir mayúsculas) para el panel de administración
  search(q, limit = 500) {
    const f = q ? { $or: [{ name: new RegExp(escapeRegex(q), 'i') }, { email: new RegExp(escapeRegex(q), 'i') }] } : {};
    return User.find(f, LISTED).sort('createdAt').limit(limit).lean();
  },
  async counters() {
    const [total, admins, sinConfirmar, suspendidos] = await Promise.all([
      User.countDocuments(), User.countDocuments({ role: 'admin' }), User.countDocuments({ confirmed: false }), User.countDocuments({ active: false })]);
    return { total, admins, sinConfirmar, suspendidos };
  },
  async countByScenario() {
    return Object.fromEntries((await User.aggregate([{ $group: { _id: '$scenario', n: { $sum: 1 } } }, { $sort: { n: -1 } }])).map(x => [x._id, x.n]));
  }
};
