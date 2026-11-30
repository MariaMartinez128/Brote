const { WorldState } = require('./schemas');
const { emptyBoard } = require('../../domain/entities');

module.exports = {
  // Un mundo por usuario y escenario: se crea la primera vez que se pide
  findOrCreate: (userId, scenario) => WorldState.findOneAndUpdate(
    { user: userId, scenario },
    { $setOnInsert: { cells: emptyBoard(), lost: 0, completed: 0, rev: 0 } },
    { upsert: true, new: true }).lean(),
  // Escritura con control de concurrencia optimista: solo se aplica si la revisión sigue siendo `rev`
  compareAndSwap: (id, rev, { cells, lost }) => WorldState.findOneAndUpdate(
    { _id: id, rev: rev ? rev : { $in: [0, null] } },
    { $set: { cells, lost }, $inc: { rev: 1 } }, { new: true }).lean(),
  reset: (id, completedInc) => WorldState.findOneAndUpdate({ _id: id },
    { $set: { cells: emptyBoard(), lost: 0 }, $inc: { rev: 1, completed: completedInc } }, { new: true }).lean(),
  listByUser: userId => WorldState.find({ user: userId }).lean(),
  deleteByUser: userId => WorldState.deleteMany({ user: userId })
};
