import { request } from './http.js';

export const moods = {
  today: () => request('/moods/today'),
  stats: () => request('/moods/stats'),
  register: mood => request('/moods', { method: 'POST', body: { mood } }),
  another: mood => request('/moods/otra', { method: 'POST', body: { mood } })
};

export const phrases = {
  list: () => request('/phrases'),
  create: body => request('/phrases', { method: 'POST', body }),
  update: (id, body) => request('/phrases/' + id, { method: 'PUT', body }),
  remove: id => request('/phrases/' + id, { method: 'DELETE' })
};
