const { Router } = require('express');
const { wrap } = require('../http');

module.exports = ({ phrases }) => {
  const r = Router();
  r.get('/', wrap(async (req, res) => res.json(await phrases.list(req.userId, req.query.includeDefaults === 'true'))));
  r.post('/', wrap(async (req, res) => res.status(201).json(await phrases.create(req.userId, req.body))));
  r.put('/:id', wrap(async (req, res) => res.json(await phrases.update(req.userId, req.params.id, req.body))));
  r.delete('/:id', wrap(async (req, res) => { await phrases.remove(req.userId, req.params.id); res.status(204).end(); }));
  return r;
};
