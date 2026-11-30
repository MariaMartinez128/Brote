// PRESENTACIÓN · panel de administración
import { api } from '../api/index.js';
import { $, esc } from './dom.js';
import { S, MOODS } from './state.js';
import { toast, fail, ask, confirmar } from './feedback.js';

let adTimer;
export async function loadAdmin() {
  try {
    const [st, au, fr] = await Promise.all([api.admin.stats(), api.admin.audit(), api.admin.phrases()]);
    const box = (n, l) => `<div class="stat"><div class="big">${n}</div><span class="muted">${l}</span></div>`;
    $('#adStats').innerHTML = box(st.usuarios.total, 'usuarios') + box(st.usuarios.admins, 'administradores') + box(st.usuarios.sinConfirmar, 'sin confirmar') + box(st.usuarios.suspendidos, 'suspendidos') + box(st.tareas.total, 'tareas creadas') + box(st.tareas.completadas, 'tareas completadas') + box(st.sesiones7dias, 'sesiones Pomodoro (7 días)') + box(st.animos7dias.total, 'ánimos registrados (7 días)');
    $('#adAudit').innerHTML = au.length ? au.map(a => `<div class="audit"><b>${esc(a.action)}</b>${a.target ? ' · ' + esc(a.target) : ''}<br><span class="muted">${esc(a.adminEmail)} · ${new Date(a.createdAt).toLocaleString('es-ES')}</span></div>`).join('') : '<p class="muted">Todavía no hay acciones registradas.</p>';
    S.sysPhrases = fr; $('#adPhList').innerHTML = fr.map(p => `<div class="phrase" data-id="${esc(p._id)}"><span>${MOODS[p.mood]?.e || ''}</span><span class="tx">${esc(p.text)}</span><button class="alt" data-a="del">Borrar</button></div>`).join('');
    await loadUsers();
  } catch (e) { fail(e); }
}
async function loadUsers() {
  const q = $('#adSearch').value.trim();
  const users = await api.admin.users(q); S.users = users;
  $('#userList').innerHTML = users.length ? users.map(u => {
    const yo = u._id === S.me.id, tags = [u.role === 'admin' ? '<span class="tag warn">admin</span>' : '', !u.confirmed ? '<span class="tag off">sin confirmar</span>' : '', u.active === false ? '<span class="tag off">suspendido</span>' : ''].join(' ');
    return `<div class="urow" data-id="${esc(u._id)}"><div class="info"><b>${esc(u.name)}</b> ${tags}${yo ? ' <span class="tag">tú</span>' : ''}<br><span class="muted">${esc(u.email)} · ${u.tasks} tareas (${u.done} completadas)${u.lastLogin ? ' · último acceso ' + new Date(u.lastLogin).toLocaleDateString('es-ES') : ''}</span></div>
      <div class="acts">${yo ? '' : `${!u.confirmed ? '<button class="alt" data-a="confirm">Confirmar</button>' : ''}<button class="alt" data-a="role">${u.role === 'admin' ? 'Quitar admin' : 'Hacer admin'}</button><button class="alt" data-a="active">${u.active === false ? 'Reactivar' : 'Suspender'}</button><button class="alt" data-a="pass">Restablecer contraseña</button><button class="bad" data-a="del">Eliminar</button>`}</div></div>`;
  }).join('') : '<div class="empty"><span class="ico">🔍</span>Ningún usuario coincide.</div>';
}
$('#adSearch').oninput = () => { clearTimeout(adTimer); adTimer = setTimeout(() => loadUsers().catch(fail), 250); };
$('#userList').onclick = async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const u = S.users.find(x => x._id === b.closest('.urow').dataset.id); if (!u) return;
  try {
    switch (b.dataset.a) {
      case 'del':
        if (!await confirmar('Eliminar usuario', `Se eliminará a ${u.name} (${u.email}) de la base de datos junto con todas sus tareas, mundos, ánimos y estadísticas. No se puede deshacer.`, 'Eliminar usuario')) return;
        await api.admin.deleteUser(u._id); toast('Usuario eliminado', true); break;
      case 'role':
        if (!await confirmar(u.role === 'admin' ? 'Quitar rol de administrador' : 'Dar rol de administrador', u.email, 'Confirmar', false)) return;
        await api.admin.setRole(u._id, u.role === 'admin' ? 'user' : 'admin'); break;
      case 'active':
        if (u.active !== false && !await confirmar('Suspender cuenta', `${u.email} no podrá iniciar sesión hasta que la reactives.`, 'Suspender')) return;
        await api.admin.setActive(u._id, u.active === false); break;
      case 'confirm': await api.admin.confirmUser(u._id); break;
      case 'pass': {
        if (!await confirmar('Restablecer contraseña', `Se generará una contraseña temporal para ${u.email} y se cerrarán sus sesiones abiertas.`, 'Generar', false)) return;
        const r = await api.admin.resetPassword(u._id);
        await ask({ title: 'Contraseña temporal', text: 'Cópiala y envíasela al usuario: solo se muestra ahora.', html: `<code>${esc(r.passwordTemporal)}</code>`, ok: 'Hecho', cancel: null }); break;
      }
    }
    await loadAdmin();
  } catch (er) { fail(er); }
};
$('#adPhForm').onsubmit = async e => {
  e.preventDefault();
  try { await api.admin.addPhrase({ text: $('#adPhText').value, mood: $('#adPhMood').value }); $('#adPhText').value = ''; await loadAdmin(); } catch (er) { fail(er); }
};
$('#adPhList').onclick = async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  try { await api.admin.deletePhrase(b.closest('.phrase').dataset.id); await loadAdmin(); } catch (er) { fail(er); }
};
