import { request } from './http.js';

export const user = {
  get: () => request('/user'),
  update: body => request('/user', { method: 'PUT', body }),
  // Qué elemento crece al completar tareas de cada tipo (emoji vacío = al azar)
  setGrow: (type, emoji) => request('/user/grow', { method: 'PUT', body: { type, emoji: emoji || null } }),
  setScenario: scenario => request('/user/scenario', { method: 'PUT', body: { scenario } }),
  registerSession: body => request('/user/session', { method: 'POST', body }),
  stats: () => request('/user/stats'),
  changePassword: (current, password) => request('/user/password', { method: 'PUT', body: { current, password } }),
  // Devuelve el archivo (Blob) con todos los datos de la cuenta
  async exportData() {
    const res = await request('/user/export', { raw: true });
    if (!res.ok) throw new Error('No se pudieron descargar los datos');
    return res.blob();
  },
  remove: body => request('/user', { method: 'DELETE', body })
};
