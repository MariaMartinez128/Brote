import { request } from './http.js';

export const world = {
  get: () => request('/city'),
  reset: () => request('/city/reset', { method: 'POST' }),
  scenarios: () => request('/scenarios')
};
