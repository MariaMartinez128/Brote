// Cifrado de contraseñas (bcrypt). El coste se puede bajar en las pruebas para que sean rápidas.
const bcrypt = require('bcryptjs');

const crearHasher = (cost = 10) => ({
  hash: password => bcrypt.hash(String(password), cost),
  compare: (password, hash) => bcrypt.compare(String(password), hash)
});
module.exports = { crearHasher };
