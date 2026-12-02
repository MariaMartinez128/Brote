// PRESENTACIÓN · temporizador Pomodoro (se calcula con la hora de fin, no contando ticks)
import { api } from '../api/index.js';
import { $, $$, esc } from './dom.js';
import { S, hooks, store, today, fmt } from './state.js';
import { toast, fail, busy, announceBonus } from './feedback.js';
import {
  minutosDeModo,
  iniciarEstadoPomodoro,
  arrancarPomodoro,
  pausarPomodoro,
  reiniciarPomodoro,
  aplicarConfiguracionPomodoro,
  duracionSesionARegistrar,
  serializarEstadoPomodoro
} from './pomodoroSession.js';

const MODE_NAMES = { work: 'Concentración', short: 'Descanso corto', long: 'Descanso largo' };
let P = { mode: 'work', endAt: null, left: 0, sessionMin: null, timer: null };
const savePomo = () => store.set('brote_pomo', serializarEstadoPomodoro(P, $('#pTask').value, today()));

export function pomoInit() {
  $('#cWork').value = S.me.pomodoro.work; $('#cShort').value = S.me.pomodoro.short; $('#cLong').value = S.me.pomodoro.long;
  S.pomoDone = { n: S.me.sessions || 0, min: S.me.focusMinutes || 0 }; renderPomoCount();
  const { estado, expirada } = iniciarEstadoPomodoro(S.me?.pomodoro, store.get('brote_pomo'));
  P = estado;
  if (P.endAt) tickStart();
  else if (expirada) {
    store.del('brote_pomo');
    pomoFinished(expirada.mode, expirada.taskId, expirada.minutes);
  }
  paintPomo();
}
export function renderPomoTasks() {
  const sel = $('#pTask'), keep = sel.value || store.get('brote_pomo')?.taskId || '';
  sel.innerHTML = '<option value="">Sin tarea concreta</option>' + S.tasks.filter(t => t.status === 'pending').map(t => `<option value="${esc(t._id)}">${esc(t.title)}</option>`).join('');
  sel.value = keep;
}
function renderPomoCount() { $('#pCount').textContent = S.pomoDone.n; $('#pMin').textContent = S.pomoDone.min; }
function paintPomo() {
  const left = P.endAt ? Math.max(0, Math.ceil((P.endAt - Date.now()) / 1000)) : P.left;
  $('#clock').textContent = fmt(left);
  $$('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === P.mode));
  const running = !!P.endAt;
  $('#pStart').disabled = running; $('#pPause').disabled = !running;
  document.title = running ? `${fmt(left)} · ${MODE_NAMES[P.mode]} · Brote` : 'Brote · Productividad gamificada';
  if (S.view === 'dash') $('#dTimer').textContent = fmt(left);
  return left;
}
function tickStart() {
  clearInterval(P.timer);
  P.timer = setInterval(() => {
    if (paintPomo() <= 0) {
      const mode = P.mode, taskId = $('#pTask').value;
      const minutes = duracionSesionARegistrar(P, S.me?.pomodoro);
      pomoStop();
      pomoFinished(mode, taskId, minutes);
    }
  }, 250);
}
function pomoStop() {
  clearInterval(P.timer);
  P.timer = null;
  reiniciarPomodoro(P, S.me?.pomodoro);
  store.del('brote_pomo');
  paintPomo();
}
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, .25, .5].forEach(t => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = .15; o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + .15); });
  } catch { /* sin audio */ }
}
async function pomoFinished(mode, taskId, minutes) {
  beep();
  const msg = mode === 'work' ? '¡Sesión completada! Toca descansar 🎉' : 'Descanso terminado. ¡A por otra sesión!';
  toast(msg, true);
  if ('Notification' in window && Notification.permission === 'granted') { try { new Notification('Brote', { body: msg, icon: '/img/icon.svg' }); } catch { /* */ } }
  if (mode === 'work') {
    try {
      const r = await api.user.registerSession({ minutes: minutes || S.me.pomodoro.work, taskId: taskId || undefined });
      S.pomoDone = { n: r.count, min: r.focusMinutes }; renderPomoCount();
      (r.bonuses || []).forEach(announceBonus);
      P.mode = r.count % 4 === 0 ? 'long' : 'short';           // cada 4 sesiones, descanso largo
    } catch (e) { fail(e); P.mode = 'short'; }
  } else P.mode = 'work';
  reiniciarPomodoro(P, S.me?.pomodoro, P.mode);
  paintPomo(); hooks.renderAll();
}
$('#pStart').onclick = () => { if (!arrancarPomodoro(P, S.me?.pomodoro)) return; savePomo(); tickStart(); paintPomo(); };
$('#pPause').onclick = () => { if (!pausarPomodoro(P)) return; clearInterval(P.timer); savePomo(); paintPomo(); };
$('#pReset').onclick = () => pomoStop();
$('#pTask').onchange = savePomo;
$('#modes').onclick = e => {
  const b = e.target.closest('[data-m]');
  if (!b) return;
  clearInterval(P.timer);
  P.timer = null;
  reiniciarPomodoro(P, S.me?.pomodoro, b.dataset.m);
  store.del('brote_pomo');
  paintPomo();
};
$('#pNotif').onclick = async () => {
  if (!('Notification' in window)) return toast('Tu navegador no admite avisos');
  const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Avisos activados' : 'Avisos no permitidos', r === 'granted');
};
$('#cSave').onclick = e => busy(e.currentTarget, async () => {
  const body = { pomodoro: { work: +$('#cWork').value, short: +$('#cShort').value, long: +$('#cLong').value } };
  const u = await api.user.update(body); S.me = { ...S.me, ...u };
  if (aplicarConfiguracionPomodoro(P, S.me.pomodoro)) {
    if (store.get('brote_pomo')) savePomo();
    paintPomo();
  }
  toast('Tiempos guardados', true); hooks.renderAll();
});


// Al cerrar sesión: parar el reloj y restaurar el título de la pestaña
export function pomoShutdown() { clearInterval(P.timer); document.title = 'Brote'; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && P.endAt) paintPomo(); });
