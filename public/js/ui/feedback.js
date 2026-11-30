// PRESENTACIÓN · avisos, diálogos y botones ocupados
import { $, esc } from './dom.js';

export function toast(msg, good, ms) {
  const t = document.createElement('div');
  t.className = 'toast' + (good ? ' good' : ''); t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), ms || (good ? 3000 : 5000));
}
// Aviso de una bonificación secreta (se descubre al saltar)
export const announceBonus = b => toast(`🎁 ¡Bonificación secreta! ${b.icon} ${b.name} · +${b.xp} XP — ${b.text}`, true, 6500);
export const fail = e => toast(e.message || String(e));

// Diálogo genérico (sustituye a alert/confirm/prompt). fields: [{name,label,type,value,options,required,max}]
export function ask({ title, text = '', html = '', ok = 'Aceptar', danger = false, cancel = 'Cancelar', fields = [] }) {
  return new Promise(resolve => {
    const dlg = $('#dlg'), form = $('#dlgForm');
    $('#dlgTitle').textContent = title;
    $('#dlgBody').innerHTML = (text ? `<p class="muted">${esc(text)}</p>` : '') + html + fields.map(f => {
      const id = 'f_' + f.name;
      const input = f.type === 'select'
        ? `<select id="${id}">${f.options.map(o => `<option value="${esc(o.v)}" ${o.v === f.value ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`
        : f.type === 'checkbox' ? `<label class="inline"><input id="${id}" type="checkbox" ${f.value ? 'checked' : ''}> ${esc(f.label)}</label>`
        : `<input id="${id}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.required ? 'required' : ''} ${f.max ? `maxlength="${f.max}"` : ''} autocomplete="off">`;
      return f.type === 'checkbox' ? `<div style="margin-top:.7rem">${input}</div>` : `<label for="${id}">${esc(f.label)}</label>${input}`;
    }).join('');
    const okBtn = $('#dlgOk'), cancelBtn = $('#dlgCancel');
    okBtn.textContent = ok; okBtn.className = danger ? 'bad' : ''; cancelBtn.textContent = cancel; cancelBtn.classList.toggle('hidden', cancel === null);
    let result = null;
    const finish = () => { form.onsubmit = null; cancelBtn.onclick = null; dlg.onclose = null; resolve(result); };
    form.onsubmit = e => {
      e.preventDefault();
      result = fields.length ? Object.fromEntries(fields.map(f => { const el = $('#f_' + f.name); return [f.name, f.type === 'checkbox' ? el.checked : el.value]; })) : true;
      dlg.close();
    };
    cancelBtn.onclick = () => dlg.close();
    dlg.onclose = finish;
    dlg.showModal();
    (dlg.querySelector('input,select') || okBtn).focus();
  });
}
export const confirmar = (title, text, ok = 'Confirmar', danger = true) => ask({ title, text, ok, danger });

// Ejecuta una acción deshabilitando el botón y mostrando un indicador (evita dobles clics)
export async function busy(btn, fn) {
  if (btn.disabled) return;
  const label = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
  try { return await fn(); } catch (e) { fail(e); } finally { btn.disabled = false; btn.innerHTML = label; }
}
