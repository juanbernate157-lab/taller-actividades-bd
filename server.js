require('dotenv').config();
const { initDb, getDbEngineLabel } = require('./src/db');
const { createApp } = require('./src/app');

const PORT = Number(process.env.PORT) || 3000;

async function start() {
  try {
    await initDb();
    const app = createApp();
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Bitácora Diaria Pro activa en http://0.0.0.0:${PORT}`);
      console.log(`Motor de base de datos: ${getDbEngineLabel()}`);
    });
  } catch (err) {
    console.error('No se pudo iniciar la aplicación:', err);
    process.exit(1);
  }
}

start();
