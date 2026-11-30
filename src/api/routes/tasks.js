const { Router } = require('express');
const { wrap } = require('../http');

module.exports = ({ tasks }) => {
  const r = Router();
  r.get('/', wrap(async (req, res) => res.json(await tasks.list(req.userId, req.today))));
  r.post('/', wrap(async (req, res) => res.status(201).json(await tasks.create(req.userId, req.body, req.today))));
  r.put('/:id', wrap(async (req, res) => res.json(await tasks.update(req.userId, req.params.id, req.body, req.today))));
  r.delete('/', wrap(async (req, res) => res.json(await tasks.clearFinished(req.userId, req.query.status))));
  r.delete('/:id', wrap(async (req, res) => { await tasks.remove(req.userId, req.params.id); res.status(204).end(); }));
  return r;
};
