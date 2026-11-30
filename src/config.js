// Configuración leída del entorno (variables de entorno / .env). Se lee en el momento de usarla, no al importar.
module.exports = {
  isProd: () => process.env.NODE_ENV === 'production',
  isTest: () => process.env.NODE_ENV === 'test',
  jwtSecret: () => process.env.JWT_SECRET,
  // La cookie solo viaja por HTTPS en producción. COOKIE_SECURE=false permite probar la imagen Docker en http://localhost
  cookieSecure: () => (process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production'),
  adminEmail: () => (process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.trim().toLowerCase() : ''),
  hashCost: 10
};
