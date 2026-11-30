const mongoose = require('mongoose');

const conectar = uri => mongoose.connect(uri);
const desconectar = () => mongoose.connection.close();
const estaConectado = () => mongoose.connection.readyState === 1;

module.exports = { conectar, desconectar, estaConectado };
