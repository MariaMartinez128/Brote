// Lógica pura del estado de una sesión Pomodoro (sin DOM ni red, fácil de probar)
export const POMODORO_MODES = ['work', 'short', 'long'];

export function minutosDeModo(pomodoro, mode) {
  return Number(pomodoro?.[mode]) || 25;
}

export function iniciarEstadoPomodoro(pomodoro, saved, ahora = Date.now()) {
  const base = {
    mode: 'work',
    endAt: null,
    left: minutosDeModo(pomodoro, 'work') * 60,
    sessionMin: null,
    timer: null
  };

  if (!saved || !POMODORO_MODES.includes(saved.mode)) {
    return { estado: base, expirada: null };
  }

  const mode = saved.mode;
  const fallbackMin = minutosDeModo(pomodoro, mode);
  const sessionMin = saved.minutes || fallbackMin;

  if (saved.endAt) {
    if (saved.endAt > ahora) {
      return {
        estado: {
          mode,
          endAt: saved.endAt,
          left: saved.left || fallbackMin * 60,
          sessionMin,
          timer: null
        },
        expirada: null
      };
    }

    return {
      estado: { mode, endAt: null, left: fallbackMin * 60, sessionMin: null, timer: null },
      expirada: { mode, taskId: saved.taskId, minutes: sessionMin }
    };
  }

  return {
    estado: {
      mode,
      endAt: null,
      left: saved.left || fallbackMin * 60,
      sessionMin: saved.minutes || null,
      timer: null
    },
    expirada: null
  };
}

export function arrancarPomodoro(estado, pomodoro, ahora = Date.now()) {
  if (estado.endAt) return false;
  const fallbackMin = minutosDeModo(pomodoro, estado.mode);
  // Conserva la duración original si se reanuda desde pausa; si es nueva, fija la vigente
  if (!estado.sessionMin) estado.sessionMin = fallbackMin;
  estado.endAt = ahora + (estado.left || fallbackMin * 60) * 1000;
  return true;
}

export function pausarPomodoro(estado, ahora = Date.now()) {
  if (!estado.endAt) return false;
  estado.left = Math.max(1, Math.ceil((estado.endAt - ahora) / 1000));
  estado.endAt = null;
  return true;
}

export function reiniciarPomodoro(estado, pomodoro, mode = estado.mode) {
  estado.mode = mode;
  estado.endAt = null;
  estado.sessionMin = null;
  estado.left = minutosDeModo(pomodoro, mode) * 60;
}

export function aplicarConfiguracionPomodoro(estado, pomodoro) {
  if (estado.endAt) return false; // no reinicia ni cambia la duración de un temporizador en marcha
  estado.sessionMin = null;
  estado.left = minutosDeModo(pomodoro, estado.mode) * 60;
  return true;
}

export function duracionSesionARegistrar(estado, pomodoro) {
  return estado.sessionMin || minutosDeModo(pomodoro, estado.mode);
}

export function serializarEstadoPomodoro(estado, taskId, day) {
  return {
    mode: estado.mode,
    endAt: estado.endAt,
    left: estado.left,
    minutes: estado.sessionMin,
    taskId,
    day
  };
}
