// PRESENTACIÓN · avisos del navegador (Pomodoro y tareas de hoy)
import { S, store, today } from './state.js';
import { toast } from './feedback.js';

const dueKey = () => `brote_due_notice:${S.me?.email || ''}`;
let notifiedFor = '';

export function notify(body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try { new Notification('Brote', { body, icon: '/img/icon.svg' }); return true; }
  catch { return false; }
}

export async function askNotifyPermission() {
  if (!('Notification' in window)) { toast('Tu navegador no admite avisos'); return 'unsupported'; }
  let r;
  try { r = await Notification.requestPermission(); }
  catch { toast('No se ha podido pedir el permiso de avisos'); return 'denied'; }
  toast(r === 'granted' ? 'Avisos activados' : 'Avisos no permitidos', r === 'granted');
  if (r === 'granted') maybeNotifyDueTasks();
  return r;
}

function duePending() {
  const day = today();
  return S.tasks
    .filter(t => t.status === 'pending' && t.dueDate && t.dueDate <= day)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function maybeNotifyDueTasks() {
  if (!S.me) return;
  const day = today();
  const mark = `${S.me.email || ''}|${day}`;
  if (notifiedFor === mark || store.get(dueKey()) === day) return;
  const list = duePending();
  if (!list.length) return;
  const n = list.length;
  const shown = list.slice(0, 3).map(t => t.title).join(', ');
  const rest = n > 3 ? ` y ${n - 3} más` : '';
  const noun = n === 1 ? '1 tarea' : `${n} tareas`;
  if (!notify(`Tienes ${noun} para hoy: ${shown}${rest}`)) return;
  notifiedFor = mark;
  store.set(dueKey(), day);
}
