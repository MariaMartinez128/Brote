// Pruebas de duración de sesión Pomodoro frente a cambios de configuración (issue #7)
const fs = require('node:fs');
const path = require('node:path');

describe('Pomodoro: duración de la sesión en curso', () => {
  let mod;

  beforeAll(async () => {
    const ruta = path.join(__dirname, '..', 'public', 'js', 'ui', 'pomodoroSession.js');
    const codigo = fs.readFileSync(ruta, 'utf8');
    mod = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(codigo)}`);
  });

  it('conserva la duración inicial (25 min) si se cambia a 15 min mientras la sesión está en marcha', () => {
    const config = { work: 25, short: 5, long: 15 };
    const { estado } = mod.iniciarEstadoPomodoro(config, null, 1000);

    expect(mod.arrancarPomodoro(estado, config, 1000)).toBeTrue();
    expect(estado.sessionMin).toBe(25);

    const nuevaConfig = { work: 15, short: 5, long: 15 };
    expect(mod.aplicarConfiguracionPomodoro(estado, nuevaConfig)).toBeFalse();
    expect(mod.duracionSesionARegistrar(estado, nuevaConfig)).toBe(25);

    // La siguiente sesión ya adopta la nueva duración de 15 minutos
    mod.reiniciarPomodoro(estado, nuevaConfig, 'work');
    expect(estado.left).toBe(15 * 60);
    expect(mod.arrancarPomodoro(estado, nuevaConfig, 5000)).toBeTrue();
    expect(mod.duracionSesionARegistrar(estado, nuevaConfig)).toBe(15);
  });

  it('conserva la duración original al recargar la página (tanto en curso como ya terminada)', () => {
    const configInicial = { work: 25, short: 5, long: 15 };
    const { estado } = mod.iniciarEstadoPomodoro(configInicial, null, 1000);
    mod.arrancarPomodoro(estado, configInicial, 1000);

    const guardado = mod.serializarEstadoPomodoro(estado, 'tarea-1', '2026-12-02');
    const nuevaConfig = { work: 15, short: 5, long: 15 };

    // Recarga antes de terminar
    const enCurso = mod.iniciarEstadoPomodoro(nuevaConfig, guardado, 10000);
    expect(enCurso.expirada).toBeNull();
    expect(mod.duracionSesionARegistrar(enCurso.estado, nuevaConfig)).toBe(25);

    // Recarga después de cumplirse endAt
    const terminada = mod.iniciarEstadoPomodoro(nuevaConfig, guardado, guardado.endAt + 500);
    expect(terminada.expirada).toEqual({ mode: 'work', taskId: 'tarea-1', minutes: 25 });
  });

  it('mantiene la duración al pausar y reanudar, pero aplica el cambio si se guarda estando pausada o reiniciada', () => {
    const config = { work: 25, short: 5, long: 15 };
    const { estado } = mod.iniciarEstadoPomodoro(config, null, 1000);
    mod.arrancarPomodoro(estado, config, 1000);
    mod.pausarPomodoro(estado, 61000);
    expect(estado.sessionMin).toBe(25);

    // Si reanuda sin haber cambiado la configuración, conserva 25 min
    mod.arrancarPomodoro(estado, config, 70000);
    expect(mod.duracionSesionARegistrar(estado, config)).toBe(25);

    // Si estando pausada se guarda nueva configuración, se reinicia el reloj a 15 min
    mod.pausarPomodoro(estado, 80000);
    const nuevaConfig = { work: 15, short: 5, long: 15 };
    expect(mod.aplicarConfiguracionPomodoro(estado, nuevaConfig)).toBeTrue();
    expect(estado.left).toBe(15 * 60);
    expect(mod.duracionSesionARegistrar(estado, nuevaConfig)).toBe(15);
  });
});
