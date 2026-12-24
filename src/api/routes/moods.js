const { Router } = require('express');
const { wrap } = require('../http');

module.exports = ({ moods }) => {
  const r = Router();
  r.post('/', wrap(async (req, res) => res.status(201).json(await moods.register(req.userId, req.body, req.today))));
  r.post('/otra', wrap(async (req, res) => res.json(await moods.another(req.userId, req.body, req.tz, req.today))));
  r.get('/today', wrap(async (req, res) => res.json(await moods.today(req.userId, req.tz, req.today))));
  r.get('/stats', wrap(async (req, res) => res.json(await moods.stats(req.userId, req.tz, req.today))));
  r.get('/', wrap(async (req, res) => res.json(await moods.history(req.userId))));
  return r;
};
