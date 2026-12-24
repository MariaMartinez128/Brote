// PRESENTACIÓN · estado de la interfaz y ayudantes compartidos entre vistas
export const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid'; } catch { return 'Europe/Madrid'; } })();
export const dayStr = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const today = () => dayStr();
export const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* */ } } };

export const MOODS = { feliz: { e: '😄', n: 'Feliz' }, motivado: { e: '🚀', n: 'Motivado' }, tranquilo: { e: '😌', n: 'Tranquilo' }, cansado: { e: '😴', n: 'Cansado' }, triste: { e: '😔', n: 'Triste' } };
export const S = { me: null, tasks: [], city: null, scens: {}, stats: null, filter: 'today', moodToday: null, busy: new Set(), view: 'dash', pomoDone: { n: 0, min: 0 } };

// Acciones globales que las vistas necesitan pero que define app.js (así las vistas no se importan entre sí en círculo)
export const hooks = { show() {}, renderAll() {}, renderDash() {}, enter: async () => {} };

// Ayudantes de lectura del estado
export const isToday = t => t.status === 'pending' ? (!t.dueDate || t.dueDate <= today()) : t.statusDay === today();
export const scen = () => S.scens[S.me?.scenario] || S.scens.huerto;
export const fmt = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
