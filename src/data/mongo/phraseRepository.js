const { Phrase } = require('./schemas');
const { validId, toUpdate } = require('./helpers');

module.exports = {
  // Frases candidatas para un ánimo: las del sistema y las propias del usuario
  poolFor: (userId, mood) => Phrase.find({ mood, $or: [{ isDefault: true }, { user: userId }] }).lean(),
  listOfUser: (userId, { includeDefaults = false } = {}) =>
    Phrase.find(includeDefaults ? { $or: [{ user: userId }, { isDefault: true }] } : { user: userId }).sort('createdAt').lean(),
  listSystem: () => Phrase.find({ isDefault: true }).sort('mood createdAt').lean(),
  listOwn: userId => Phrase.find({ user: userId, isDefault: false }).lean(),
  countOwn: userId => Phrase.countDocuments({ user: userId, isDefault: false }),
  countSystem: () => Phrase.countDocuments({ isDefault: true }),
  countAllOwn: () => Phrase.countDocuments({ isDefault: false }),
  async create(data) { return (await Phrase.create(data)).toObject(); },
  async findOwned(userId, id) { return validId(id) ? Phrase.findOne({ _id: id, user: userId, isDefault: false }).lean() : null; },
  async update(id, patch) { return validId(id) ? Phrase.findByIdAndUpdate(id, toUpdate(patch), { new: true, runValidators: true }).lean() : null; },
  async deleteOwned(userId, id) { return validId(id) ? Phrase.findOneAndDelete({ _id: id, user: userId, isDefault: false }).lean() : null; },
  async deleteSystem(id) { return validId(id) ? Phrase.findOneAndDelete({ _id: id, isDefault: true }).lean() : null; },
  deleteByUser: userId => Phrase.deleteMany({ user: userId, isDefault: false }),
  // Utilidades para sembrar las frases por defecto
  async deleteSystemByText(texts) { return (await Phrase.deleteMany({ isDefault: true, text: { $in: texts } })).deletedCount; },
  async anySystem() { return Boolean(await Phrase.exists({ isDefault: true })); },
  async systemTexts() { return (await Phrase.find({ isDefault: true }, 'text').lean()).map(p => p.text); },
  async insertMany(list) { await Phrase.insertMany(list); }
};
