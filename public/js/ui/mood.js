// PRESENTACIÓN · estado de ánimo y frases propias
import { api } from '../api/index.js';
import { $, $$, esc } from './dom.js';
import { S, hooks, MOODS } from './state.js';
import { toast, fail, ask, confirmar, busy } from './feedback.js';

let curMood = null;
export function initMoodUI() {
  $('#moods').innerHTML = Object.entries(MOODS).map(([k, m]) => `<button data-m="${k}" aria-pressed="false">${m.e}<span>${m.n}</span></button>`).join('');
  const opts = Object.entries(MOODS).map(([k, m]) => `<option value="${k}">${m.e} ${m.n}</option>`).join('');
  $('#phMood').innerHTML = opts; $('#adPhMood').innerHTML = opts;
}
function showMood(r) {
  curMood = r?.mood || null;
  $$('#moods button').forEach(b => { b.classList.toggle('on', b.dataset.m === curMood); b.setAttribute('aria-pressed', b.dataset.m === curMood); });
  $('#moodQuote').textContent = r ? (r.phrase || 'Aún no hay frases para este ánimo. ¡Escribe la tuya!') : 'Selecciona un estado de ánimo.';
  const src = $('#moodSrc'); src.classList.toggle('hidden', !r); if (r) src.textContent = r.own ? '✍️ Frase tuya' : '💡 Frase del sistema';
  $('#moodAgain').classList.toggle('hidden', !r);
}
export async function loadMood(onlyToday) {
  S.moodToday = await api.moods.today(); showMood(S.moodToday ? { ...S.moodToday } : null);
  if (onlyToday) { hooks.renderDash(); return; }
  const [st, phr] = await Promise.all([api.moods.stats(), api.phrases.list()]);
  $('#week').innerHTML = st.semana.map(d => {
    const day = new Date(d.date + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short' });
    return `<div class="${d.mood ? '' : 'none'}" title="${esc(d.date)}">${d.mood ? MOODS[d.mood].e : '·'}<small>${esc(day)}</small></div>`;
  }).join('');
  $('#weekTxt').textContent = `🔥 Racha: ${st.racha} día${st.racha === 1 ? '' : 's'} seguidos` + (st.masComun ? ` · Ánimo más común (30 días): ${MOODS[st.masComun].e} ${MOODS[st.masComun].n}` : '');
  S.phrases = phr; renderPhrases();
}
function renderPhrases() {
  const l = S.phrases || []; $('#phCount').textContent = l.length;
  $('#phList').innerHTML = l.length ? l.map(p => `<div class="phrase" data-id="${esc(p._id)}"><span>${MOODS[p.mood]?.e || ''}</span><span class="tx">${esc(p.text)}</span><button class="alt" data-a="edit">Editar</button><button class="alt" data-a="del">Borrar</button></div>`).join('')
    : '<div class="empty"><span class="ico">✍️</span>Aún no has escrito frases propias.</div>';
}
$('#moods').onclick = async e => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  try { const r = await api.moods.register(b.dataset.m); S.moodToday = r; showMood(r); loadMood(); } catch (er) { fail(er); }
};
$('#moodAgain').onclick = e => busy(e.currentTarget, async () => { const r = await api.moods.another(curMood); S.moodToday = r; showMood(r); });
$('#phForm').onsubmit = async e => {
  e.preventDefault();
  await busy($('#phAdd'), async () => { await api.phrases.create({ text: $('#phText').value, mood: $('#phMood').value }); $('#phText').value = ''; toast('Frase guardada', true); await loadMood(); });
};
$('#phList').onclick = async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const p = S.phrases.find(x => x._id === b.closest('.phrase').dataset.id); if (!p) return;
  try {
    if (b.dataset.a === 'del') { if (!await confirmar('Borrar frase', `"${p.text}"`, 'Borrar')) return; await api.phrases.remove(p._id); }
    else {
      const v = await ask({ title: 'Editar frase', ok: 'Guardar', fields: [
        { name: 'mood', label: 'Estado de ánimo', type: 'select', value: p.mood, options: Object.entries(MOODS).map(([k, m]) => ({ v: k, t: m.e + ' ' + m.n })) },
        { name: 'text', label: 'Frase', value: p.text, required: true, max: 200 }] });
      if (!v) return; await api.phrases.update(p._id, v);
    }
    await loadMood();
  } catch (er) { fail(er); }
};
