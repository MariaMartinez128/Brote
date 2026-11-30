import { request } from './http.js';

export const admin = {
  stats: () => request('/admin/stats'),
  audit: () => request('/admin/auditoria'),
  phrases: () => request('/admin/frases'),
  addPhrase: body => request('/admin/frases', { method: 'POST', body }),
  deletePhrase: id => request('/admin/frases/' + id, { method: 'DELETE' }),
  users: q => request('/admin/usuarios' + (q ? '?q=' + encodeURIComponent(q) : '')),
  deleteUser: id => request('/admin/usuarios/' + id, { method: 'DELETE' }),
  setRole: (id, role) => request(`/admin/usuarios/${id}/rol`, { method: 'PUT', body: { role } }),
  setActive: (id, active) => request(`/admin/usuarios/${id}/activo`, { method: 'PUT', body: { active } }),
  confirmUser: id => request(`/admin/usuarios/${id}/confirmar`, { method: 'PUT' }),
  resetPassword: id => request(`/admin/usuarios/${id}/password`, { method: 'PUT' })
};
