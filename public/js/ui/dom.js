// PRESENTACIÓN · utilidades del DOM
export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
// Escapa texto antes de insertarlo como HTML (evita XSS)
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
