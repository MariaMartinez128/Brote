// Registro (log) de la actividad relevante: una línea por evento, con fecha, nivel, evento y datos.
// En los tests (NODE_ENV=test) no escribe nada. Cloud Run recoge la salida estándar como logs.
const crearLogger = ({ silencioso = process.env.NODE_ENV === 'test', salida = console } = {}) => {
  const escribir = (nivel, metodo) => (evento, datos) => {
    if (silencioso) return;
    salida[metodo](`${new Date().toISOString()} ${nivel} ${evento}${datos ? ' ' + JSON.stringify(datos) : ''}`);
  };
  return { info: escribir('INFO', 'log'), warn: escribir('WARN', 'warn'), error: escribir('ERROR', 'error') };
};
module.exports = { crearLogger };
