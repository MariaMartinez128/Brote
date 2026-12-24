// CLIENTE DE LA API · transporte HTTP. Es el ÚNICO archivo del cliente que usa fetch.
// No conoce el DOM ni la interfaz: si la sesión caduca, avisa a quien se haya registrado con onUnauthorized().
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid'; } catch { return 'Europe/Madrid'; } })();

let onUnauthorized = () => {};
export const onSessionExpired = fn => { onUnauthorized = fn; };

// Hace la petición a /api, envía la zona horaria y convierte los errores en Error con el mensaje del servidor
export async function request(path, { method = 'GET', body, raw } = {}) {
  const opts = { method, headers: { 'X-Timezone': TZ }, credentials: 'same-origin' };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  let res;
  try { res = await fetch('/api' + path, opts); } catch { throw new Error('Sin conexión con el servidor. Revisa tu internet.'); }
  if (res.status === 401 && !path.startsWith('/auth/')) { onUnauthorized(); throw new Error('Tu sesión ha caducado. Inicia sesión de nuevo.'); }
  if (raw) return res;
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Error inesperado (' + res.status + ')');
  return data;
}
