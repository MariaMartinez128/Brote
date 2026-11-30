// PRESENTACIÓN · lista de tareas
import { api } from '../api/index.js';
import { $ } from './dom.js';
import { esc } from './dom.js';
import { S, hooks, today, isToday } from './state.js';
import { toast, fail, ask, confirmar, busy, announceBonus } from './feedback.js';
import { renderPomoTasks } from './pomodoro.js';
import { renderCity } from './city.js';
import { renderLevel } from './dash.js';

const limpiable = t => t.status !== 'pending' && t.repeat !== 'daily';   // lo que borra "Limpiar terminadas"
const FILTERS = { today: ['Hoy', isToday], pending: ['Pendientes', t => t.status === 'pending'], done: ['Hechas', t => t.status !== 'pending'], all: ['Todas', () => true] };
export async function loadTasks(quiet) { try { S.tasks = await api.tasks.list(); } catch (e) { if (!quiet) fail(e); } renderTasks(); renderPomoTasks(); }
export function renderTasks() {
  $('#taskTabs').innerHTML = Object.entries(FILTERS).map(([k, [n, f]]) =>
    `<button data-f="${k}" role="tab" aria-selected="${S.filter === k}" class="${S.filter === k ? 'on' : ''}">${n} (${S.tasks.filter(f).length})</button>`).join('');
  $('#taskTools').classList.toggle('hidden', S.filter !== 'done' || !S.tasks.some(limpiable));
  const list = S.tasks.filter(FILTERS[S.filter][1]).sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || (a.dueDate || '9') .localeCompare(b.dueDate || '9'));
  const box = $('#taskList');
  if (!list.length) {
    const msg = { today: ['🌤️', 'No tienes nada para hoy. ¡Añade una tarea y planta tu primer brote!'], pending: ['✅', 'No tienes tareas pendientes.'], done: ['📭', 'Todavía no has completado ni fallado ninguna tarea.'], all: ['📝', 'Aún no hay tareas. Escribe la primera arriba.'] }[S.filter];
    box.innerHTML = `<div class="empty"><span class="ico">${msg[0]}</span>${msg[1]}</div>`; return;
  }
  const t = today();
  box.innerHTML = list.map(k => {
    const b = S.busy.has(k._id) ? 'disabled' : '';
    const due = k.dueDate ? (k.status === 'pending' && k.dueDate < t ? `<span class="tag off">⏰ Vencida (${esc(k.dueDate)})</span>` : `<span class="tag warn">📅 ${k.dueDate === t ? 'Hoy' : esc(k.dueDate)}</span>`) : '';
    const acts = k.status === 'pending'
      ? `<button class="ok" data-a="done" ${b}>Completar</button><button class="bad" data-a="failed" ${b}>Fallida</button>`
      : `<button class="alt" data-a="pending" ${b}>Desmarcar</button>`;
    return `<div class="task ${k.status}" data-id="${esc(k._id)}"><div class="t"><b>${esc(k.title)}</b></div>
      <span class="tag">${esc(k.type)}</span>${k.repeat === 'daily' ? '<span class="tag">↻ Diaria</span>' : ''}${due}
      <div class="acts">${acts}<button class="alt" data-a="edit" ${b} aria-label="Editar">✏️</button><button class="alt" data-a="del" ${b} aria-label="Eliminar">🗑️</button></div></div>`;
  }).join('');
}
$('#taskTabs').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { S.filter = b.dataset.f; renderTasks(); } };
$('#taskForm').onsubmit = async e => {
  e.preventDefault();
  const title = $('#tTitle').value.trim(); if (!title) return;
  await busy($('#tAdd'), async () => {
    const t = await api.tasks.create({ title, type: $('#tType').value, dueDate: $('#tDue').value || today(), repeat: $('#tRepeat').checked ? 'daily' : 'none' });
    S.tasks.push(t); $('#tTitle').value = ''; $('#tDue').value = ''; $('#tRepeat').checked = false; hooks.renderAll(); $('#tTitle').focus();
  });
};
$('#tClean').onclick = async () => {
  const n = S.tasks.filter(limpiable).length; if (!n) return;
  if (!await confirmar('Limpiar terminadas', `Se borrarán ${n} tarea${n === 1 ? '' : 's'} completada${n === 1 ? '' : 's'} o fallida${n === 1 ? '' : 's'}. Los hábitos diarios se conservan y lo que ya ganaste en tu mundo se queda.`, 'Limpiar')) return;
  await busy($('#tClean'), async () => {
    const r = await api.tasks.clearFinished();
    S.tasks = S.tasks.filter(t => !limpiable(t)); hooks.renderAll();
    toast(`🧹 ${r.deleted} tarea${r.deleted === 1 ? '' : 's'} eliminada${r.deleted === 1 ? '' : 's'}`, true);
  });
};
$('#tType').onchange = () => { if ($('#tType').value === 'Hábito') $('#tRepeat').checked = true; };
$('#taskList').onclick = async e => {
  const btn = e.target.closest('[data-a]'); if (!btn) return;
  const row = btn.closest('.task'), task = S.tasks.find(t => t._id === row.dataset.id); if (!task) return;
  const a = btn.dataset.a;
  if (a === 'del') {
    if (!await confirmar('Eliminar tarea', `"${task.title}" se borrará. Lo que ya ganaste en tu mundo se queda.`, 'Eliminar')) return;
    try { await api.tasks.remove(task._id); S.tasks = S.tasks.filter(t => t._id !== task._id); hooks.renderAll(); } catch (er) { fail(er); }
  } else if (a === 'edit') {
    const v = await ask({ title: 'Editar tarea', ok: 'Guardar', fields: [
      { name: 'title', label: 'Título', value: task.title, required: true, max: 200 },
      { name: 'type', label: 'Tipo', type: 'select', value: task.type, options: ['Estudio', 'Trabajo', 'Hábito'].map(x => ({ v: x, t: x })) },
      { name: 'dueDate', label: 'Fecha límite', type: 'date', value: task.dueDate },
      { name: 'repeat', label: 'Repetir cada día', type: 'checkbox', value: task.repeat === 'daily' }] });
    if (!v) return;
    try { const r = await api.tasks.update(task._id, { title: v.title, type: v.type, dueDate: v.dueDate, repeat: v.repeat ? 'daily' : 'none' }); Object.assign(task, r.task); hooks.renderAll(); } catch (er) { fail(er); }
  } else changeStatus(task, a);
};
async function changeStatus(task, status) {
  if (S.busy.has(task._id)) return;
  S.busy.add(task._id); renderTasks();
  try {
    const r = await api.tasks.update(task._id, { status });
    Object.assign(task, r.task); S.city = r.city;
    const eff = r.effect;
    if (eff?.type === 'full') toast('Tu tablero está lleno: empieza un mundo nuevo desde "Mi mundo".', true);
    if (eff?.completed) { toast('🏆 ¡Has completado tu mundo!', true); }
    if (eff && (eff.type === 'pop' || eff.type === 'boom')) S.lastFx = eff;
    (r.bonuses || []).forEach(announceBonus);
    S.stats = null; api.user.stats().then(s => { S.stats = s; renderLevel(); }).catch(() => {});
    if (S.view === 'city') renderCity();
  } catch (e) { fail(e); loadTasks(true); }
  finally { S.busy.delete(task._id); hooks.renderAll(); }
}
