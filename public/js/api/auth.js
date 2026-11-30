import { request } from './http.js';

export const auth = {
  config: () => request('/auth/config'),
  me: () => request('/auth/me'),
  register: ({ name, email, password }) => request('/auth/register', { method: 'POST', body: { name, email, password } }),
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  google: credential => request('/auth/google', { method: 'POST', body: { credential } }),
  forgot: email => request('/auth/forgot', { method: 'POST', body: { email } }),
  reset: (token, password) => request('/auth/reset', { method: 'POST', body: { token, password } }),
  logout: () => request('/auth/logout', { method: 'POST' })
};
