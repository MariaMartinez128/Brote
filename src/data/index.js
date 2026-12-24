// CAPA DE ACCESO A DATOS (fachada). Devuelve el conjunto de repositorios del tipo pedido.
// La capa lógica solo conoce esta interfaz, nunca MongoDB: cambiar de base de datos = cambiar este argumento.
//   crearRepositorios('mongo')   -> MongoDB con Mongoose (producción)
//   crearRepositorios('memory')  -> en memoria (pruebas unitarias)
function crearRepositorios(tipo = 'mongo') {
  if (tipo === 'mongo') return require('./mongo').crear();
  if (tipo === 'memory') return require('./memory').crear();
  throw new Error(`Tipo de almacenamiento desconocido: ${tipo}`);
}
module.exports = { crearRepositorios };
