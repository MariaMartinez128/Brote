import { request } from './http.js';

export const tasks = {
  list: () => request('/tasks'),
  create: body => request('/tasks', { method: 'POST', body }),
  update: (id, body) => request('/tasks/' + id, { method: 'PUT', body }),
  remove: id => request('/tasks/' + id, { method: 'DELETE' }),
  clearFinished: () => request('/tasks?status=done,failed', { method: 'DELETE' })
};
