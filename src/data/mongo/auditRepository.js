const { Audit } = require('./schemas');

module.exports = {
  async create(data) { return (await Audit.create(data)).toObject(); },
  latest: limit => Audit.find().sort('-createdAt').limit(limit).lean()
};
