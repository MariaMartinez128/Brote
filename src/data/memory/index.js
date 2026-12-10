// Implementación EN MEMORIA de la capa de acceso a datos. Tiene la misma interfaz que la de MongoDB
// (src/data/mongo), de modo que la capa lógica funciona igual con una u otra sin modificar una línea.
// Se usa en las pruebas unitarias de la lógica (rápidas y sin base de datos) y sirve para demostrar el intercambio.
const crypto = require('crypto');
const { DomainError } = require('../../domain/errors');
const { emptyBoard } = require('../../domain/entities');

const same = (a, b) => String(a) === String(b);
const copy = x => (x === null || x === undefined ? x : structuredClone(x));
const newId = () => crypto.randomBytes(12).toString('hex');
const isValidId = id => /^[0-9a-f]{24}$/i.test(String(id));
const now = () => new Date();

// Colección con las operaciones comunes (insertar, actualizar con "patch", ordenar, limitar)
function collection({ timestamps = true } = {}) {
  const rows = [];
  const api = {
    rows,
    insert(data) {
      const row = { _id: newId(), ...copy(data) };
      if (timestamps) { row.createdAt = now(); row.updatedAt = row.createdAt; }
      rows.push(row);
      return copy(row);
    },
    find: pred => rows.filter(pred),
    patch(row, patch) {
      for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete row[k]; else row[k] = copy(v); }
      if (timestamps) row.updatedAt = now();
      return copy(row);
    },
    remove(pred) { let n = 0; for (let i = rows.length - 1; i >= 0; i--) if (pred(rows[i])) { rows.splice(i, 1); n++; } return n; }
  };
  return api;
}
const byDate = key => (a, b) => (a[key] - b[key]);            // orden estable: a igualdad, el más antiguo primero
const limited = (list, n) => (n ? list.slice(0, n) : list);
const countMap = (rows, keyFn) => rows.reduce((m, r) => { const k = String(keyFn(r)); m[k] = (m[k] || 0) + 1; return m; }, {});

function crear() {
  const U = collection(), T = collection(), W = collection(), A = collection(), M = collection({ timestamps: false }), P = collection(), AU = collection();
  const user = id => U.rows.find(u => same(u._id, id));

  const users = {
    isValidId,
    async findById(id) { return copy(user(id)) || null; },
    async findByEmail(email) { return copy(U.rows.find(u => u.email === email)) || null; },
    async findByGoogleId(sub) { return copy(U.rows.find(u => u.googleId === sub)) || null; },
    async findPendingConfirmation(email, key) { return copy(U.rows.find(u => u.email === email && u.key === key && u.confirmed === false)) || null; },
    async findByResetHash(hash, at) { return copy(U.rows.find(u => u.resetHash === hash && u.resetExpires && u.resetExpires > at)) || null; },
    async findResettable(email) { return copy(U.rows.find(u => u.email === email && u.confirmed === true && u.active === true)) || null; },
    async existsByEmail(email) { return U.rows.some(u => u.email === email); },
    async count() { return U.rows.length; },
    async countAdmins({ excluding } = {}) { return U.rows.filter(u => u.role === 'admin' && !(excluding && same(u._id, excluding))).length; },
    async create(data) {
      const email = String(data.email || '').trim().toLowerCase();
      if (!email) throw new DomainError('BAD_REQUEST', 'El email es obligatorio');
      if (U.rows.some(u => u.email === email) || (data.googleId && U.rows.some(u => u.googleId === data.googleId))) throw new DomainError('CONFLICT', 'Ese valor ya existe');
      return U.insert({ ...data, email });
    },
    async update(id, patch) { const u = user(id); return u ? U.patch(u, patch) : null; },
    async delete(id) { U.remove(u => same(u._id, id)); },
    async search(q, limit = 500) {
      const t = String(q || '').toLowerCase();
      const list = U.rows.filter(u => !t || u.name.toLowerCase().includes(t) || u.email.includes(t));
      return limited(list, limit).map(u => copy(Object.fromEntries(
        ['_id', 'name', 'email', 'role', 'confirmed', 'active', 'lastLogin', 'createdAt'].map(k => [k, u[k]]))));
    },
    async counters() {
      return { total: U.rows.length, admins: U.rows.filter(u => u.role === 'admin').length,
        sinConfirmar: U.rows.filter(u => u.confirmed === false).length, suspendidos: U.rows.filter(u => u.active === false).length };
    },
    async countByScenario() {
      return Object.fromEntries(Object.entries(countMap(U.rows, u => u.scenario)).sort((a, b) => b[1] - a[1]));
    }
  };

  const tasks = {
    async listByUser(userId, { limit = 0 } = {}) { return copy(limited(T.find(t => same(t.user, userId)), limit)); },
    async findOwned(userId, id) { return copy(T.rows.find(t => same(t._id, id) && same(t.user, userId))) || null; },
    async countByUser(userId) { return T.find(t => same(t.user, userId)).length; },
    async create(data) { return T.insert(data); },
    async update(userId, id, patch) { const t = T.rows.find(x => same(x._id, id) && same(x.user, userId)); return t ? T.patch(t, patch) : null; },
    async claimStatus(userId, id, from, to) {
      const t = T.rows.find(x => same(x._id, id) && same(x.user, userId) && x.status === from);
      if (!t) return false; T.patch(t, { status: to }); return true;
    },
    async deleteOwned(userId, id) {
      const t = T.rows.find(x => same(x._id, id) && same(x.user, userId));
      if (!t) return null; T.remove(x => x === t); return copy(t);
    },
    async resetDailyHabits(userId, today) {
      T.find(t => same(t.user, userId) && t.repeat === 'daily' && t.status !== 'pending' && t.statusDay < today)
        .forEach(t => T.patch(t, {
          status: 'pending', doneAt: null, grown: undefined, lostFx: undefined,
          dueDate: t.dueDate && t.dueDate < today ? today : t.dueDate      // como en Mongo: la fecha pasa a hoy
        }));
    },
    async clearLostEffect(userId, exceptId, fx) {
      const t = T.rows.find(x => same(x.user, userId) && !same(x._id, exceptId) && x.lostFx
        && x.lostFx.scenario === fx.scenario && x.lostFx.index === fx.index && x.lostFx.emoji === fx.emoji);
      if (!t) return false; T.patch(t, { lostFx: { ...t.lostFx, emoji: '' } }); return true;
    },
    async deleteFinished(userId, statuses) {
      return T.remove(t => same(t.user, userId) && statuses.includes(t.status) && t.repeat !== 'daily');
    },
    async deleteByUser(userId) { T.remove(t => same(t.user, userId)); },
    async countPending(userId) { return T.find(t => same(t.user, userId) && t.status === 'pending').length; },
    async countOverdue(userId, today) { return T.find(t => same(t.user, userId) && t.status === 'pending' && t.dueDate !== '' && t.dueDate < today).length; },
    async countAll() { return T.rows.length; },
    async countsByUser(userIds) { return countMap(T.find(t => userIds.some(i => same(i, t.user))), t => t.user); }
  };

  const worlds = {
    async findOrCreate(userId, scenario) {
      const w = W.rows.find(x => same(x.user, userId) && x.scenario === scenario);
      return w ? copy(w) : W.insert({ user: userId, scenario, cells: emptyBoard(), lost: 0, completed: 0, rev: 0 });
    },
    async compareAndSwap(id, rev, { cells, lost }) {
      const w = W.rows.find(x => same(x._id, id));
      if (!w || (rev ? w.rev !== rev : w.rev) ) return null;
      w.rev = (w.rev || 0) + 1; return W.patch(w, { cells, lost });
    },
    async reset(id, completedInc) {
      const w = W.rows.find(x => same(x._id, id)); if (!w) return null;
      w.rev = (w.rev || 0) + 1; w.completed += completedInc; return W.patch(w, { cells: emptyBoard(), lost: 0 });
    },
    async listByUser(userId) { return copy(W.find(w => same(w.user, userId))); },
    async deleteByUser(userId) { W.remove(w => same(w.user, userId)); }
  };

  const activity = {
    async create(data) { return A.insert(data); },
    async deleteLatestOfTask(userId, taskId, kind) {
      const c = A.find(a => same(a.user, userId) && same(a.task, taskId) && a.kind === kind);
      if (!c.length) return null;
      const last = c.reduce((m, a) => (a.createdAt >= m.createdAt ? a : m)); A.remove(a => a === last); return copy(last);
    },
    async totalsByKind(userId) { return countMap(A.find(a => same(a.user, userId)), a => a.kind); },
    async sinceDay(userId, day) { return copy(A.find(a => same(a.user, userId) && a.day >= day).map(a => ({ kind: a.kind, day: a.day, minutes: a.minutes }))); },
    async distinctDays(userId, kind) { return [...new Set(A.find(a => same(a.user, userId) && a.kind === kind).map(a => a.day))]; },
    async focusMinutes(userId) { return A.find(a => same(a.user, userId) && a.kind === 'focus').reduce((t, a) => t + a.minutes, 0); },
    async focusOfDay(userId, day) {
      const s = A.find(a => same(a.user, userId) && a.kind === 'focus' && a.day === day);
      return { sessions: s.length, minutes: s.reduce((t, a) => t + a.minutes, 0) };
    },
    async listByUser(userId) { return copy(A.find(a => same(a.user, userId))); },
    async deleteByUser(userId) { A.remove(a => same(a.user, userId)); },
    async focusOfTask(userId, taskId) {
      const s = A.find(a => same(a.user, userId) && a.kind === 'focus' && same(a.task, taskId));
      return { sessions: s.length, minutes: s.reduce((t, a) => t + a.minutes, 0) };
    },
    async countDoneOnDay(userId, day) { return A.find(a => same(a.user, userId) && a.kind === 'done' && a.day === day).length; },
    async bonusExists(userId, bonus, day) { return A.rows.some(a => same(a.user, userId) && a.kind === 'bonus' && a.bonus === bonus && a.day === day); },
    async deleteBonusesOfTask(userId, taskId) { return A.remove(a => same(a.user, userId) && a.kind === 'bonus' && same(a.task, taskId)); },
    async bonusTotals(userId) {
      const m = {};
      A.find(a => same(a.user, userId) && a.kind === 'bonus').forEach(a => { (m[a.bonus] ||= { bonus: a.bonus, n: 0, xp: 0 }); m[a.bonus].n++; m[a.bonus].xp += a.xp; });
      return Object.values(m);
    },
    async countKind(kind, { since } = {}) { return A.find(a => a.kind === kind && (!since || a.createdAt >= since)).length; },
    async countsByUser(userIds, kind) { return countMap(A.find(a => a.kind === kind && userIds.some(i => same(i, a.user))), a => a.user); }
  };

  const moods = {
    async create(data) { return M.insert({ date: now(), ...data }); },
    async latestOfMood(userId, mood) { const l = M.find(m => same(m.user, userId) && m.mood === mood); return copy(l.sort(byDate('date')).at(-1)) || null; },
    async latest(userId, limit) { return copy(M.find(m => same(m.user, userId)).sort(byDate('date')).reverse().slice(0, limit)); },
    async since(userId, date) { return copy(M.find(m => same(m.user, userId) && m.date >= date).sort(byDate('date'))); },
    async update(id, patch) { const m = M.rows.find(x => same(x._id, id)); return m ? M.patch(m, patch) : null; },
    async listByUser(userId) { return copy(M.find(m => same(m.user, userId))); },
    async deleteByUser(userId) { M.remove(m => same(m.user, userId)); },
    async countSince(date) { return M.find(m => m.date >= date).length; },
    async countByMoodSince(date) { return countMap(M.find(m => m.date >= date), m => m.mood); }
  };

  const phrases = {
    async poolFor(userId, mood) { return copy(P.find(p => p.mood === mood && (p.isDefault || same(p.user, userId)))); },
    async listOfUser(userId, { includeDefaults = false } = {}) { return copy(P.find(p => same(p.user, userId) || (includeDefaults && p.isDefault))); },
    async listSystem() { return copy(P.find(p => p.isDefault).sort((a, b) => a.mood.localeCompare(b.mood) || a.createdAt - b.createdAt)); },
    async listOwn(userId) { return copy(P.find(p => same(p.user, userId) && !p.isDefault)); },
    async countOwn(userId) { return P.find(p => same(p.user, userId) && !p.isDefault).length; },
    async countSystem() { return P.find(p => p.isDefault).length; },
    async countAllOwn() { return P.find(p => !p.isDefault).length; },
    async create(data) { return P.insert(data); },
    async findOwned(userId, id) { return copy(P.rows.find(p => same(p._id, id) && same(p.user, userId) && !p.isDefault)) || null; },
    async update(id, patch) { const p = P.rows.find(x => same(x._id, id)); return p ? P.patch(p, patch) : null; },
    async deleteOwned(userId, id) {
      const p = P.rows.find(x => same(x._id, id) && same(x.user, userId) && !x.isDefault);
      if (!p) return null; P.remove(x => x === p); return copy(p);
    },
    async deleteSystem(id) { const p = P.rows.find(x => same(x._id, id) && x.isDefault); if (!p) return null; P.remove(x => x === p); return copy(p); },
    async deleteByUser(userId) { P.remove(p => same(p.user, userId) && !p.isDefault); },
    async deleteSystemByText(texts) { return P.remove(p => p.isDefault && texts.includes(p.text)); },
    async anySystem() { return P.rows.some(p => p.isDefault); },
    async systemTexts() { return P.find(p => p.isDefault).map(p => p.text); },
    async insertMany(list) { list.forEach(p => P.insert(p)); }
  };

  const audit = {
    async create(data) { return AU.insert(data); },
    async latest(limit) { return copy([...AU.rows].reverse().slice(0, limit)); }
  };

  const connection = { conectar: async () => {}, desconectar: async () => {}, estaConectado: () => true };
  return { users, tasks, worlds, activity, moods, phrases, audit, connection };
}
module.exports = { crear };
