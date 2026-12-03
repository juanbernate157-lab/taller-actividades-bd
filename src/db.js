const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');

let pool = null;
let pglite = null;
let dbMode = null;

function isCloudPostgres() {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim() !== '');
}

async function getClientMode() {
  if (dbMode) return dbMode;

  if (isCloudPostgres()) {
    const useSsl = process.env.DB_SSL !== 'false';
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
    });
    dbMode = 'postgres';
  } else {
    const { PGlite } = require('@electric-sql/pglite');
    const isMemory = process.env.PGLITE_MEMORY === 'true' || process.env.NODE_ENV === 'test';
    if (isMemory) {
      pglite = new PGlite();
    } else {
      const dataDir = path.join(__dirname, '..', 'data', 'pgdata');
      fs.mkdirSync(dataDir, { recursive: true });
      pglite = new PGlite(dataDir);
    }
    await pglite.waitReady;
    dbMode = 'pglite';
  }

  return dbMode;
}

async function query(sql, params = []) {
  const mode = await getClientMode();
  if (mode === 'postgres') {
    const res = await pool.query(sql, params);
    return res;
  }
  const res = await pglite.query(sql, params);
  return res;
}

async function exec(sql) {
  const mode = await getClientMode();
  if (mode === 'postgres') {
    return pool.query(sql);
  }
  return pglite.exec(sql);
}

async function seedDemoDataIfEmpty() {
  const { rows } = await query('SELECT COUNT(*)::int AS total FROM usuarios');
  if (rows[0].total > 0) return;

  const passwordHash = await bcrypt.hash('Demo2026*', 10);
  await query('CALL sp_registrar_usuario($1, $2, $3, $4)', [
    'Juan Bernate (Demo)',
    'demo@bitacora.app',
    passwordHash,
    'usuario',
  ]);

  const userRes = await query('SELECT id FROM usuarios WHERE correo = $1', ['demo@bitacora.app']);
  const userId = userRes.rows[0].id;

  const catRes = await query('SELECT id, nombre FROM categorias WHERE usuario_id = $1', [userId]);
  const catMap = Object.fromEntries(catRes.rows.map((c) => [c.nombre, c.id]));

  const today = new Date();
  const fmtDate = (offsetDays) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  };

  const samples = [
    [
      catMap['Estudio'],
      'Repasar disparadores y procedimientos SQL',
      'Revisar triggers BEFORE/AFTER y reglas CHECK para la sustentación del taller.',
      fmtDate(0),
      '08:30',
      90,
      'alta',
      'completada',
      5,
    ],
    [
      catMap['Trabajo'],
      'Desplegar aplicación web en la nube',
      'Configurar PostgreSQL en la nube y verificar acceso responsive desde el celular.',
      fmtDate(0),
      '10:30',
      60,
      'alta',
      'en_progreso',
      null,
    ],
    [
      catMap['Ejercicio'],
      'Entrenamiento cardiovascular 5 km',
      'Trote suave en el parque y estiramiento posterior.',
      fmtDate(0),
      '17:30',
      45,
      'media',
      'pendiente',
      null,
    ],
    [
      catMap['Estudio'],
      'Documentar diagrama entidad-relación',
      'Exportar script SQL limpio con restricciones e índices.',
      fmtDate(-1),
      '14:00',
      75,
      'alta',
      'completada',
      5,
    ],
    [
      catMap['Salud'],
      'Control de hidratación y descanso activo',
      'Pausas activas cada 2 horas frente al computador.',
      fmtDate(-2),
      '11:00',
      30,
      'baja',
      'completada',
      4,
    ],
  ];

  for (const item of samples) {
    await query(
      'CALL sp_registrar_actividad($1, $2, $3, $4, $5::date, $6::time, $7, $8, $9, $10::smallint)',
      [userId, ...item]
    );
  }
}

async function initDb() {
  const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await exec(schemaSql);
  await seedDemoDataIfEmpty();
  return getClientMode();
}

async function closeDb() {
  if (pool) {
    await pool.end();
    pool = null;
  }
  if (pglite) {
    await pglite.close();
    pglite = null;
  }
  dbMode = null;
}

function getDbEngineLabel() {
  return dbMode === 'postgres' ? 'PostgreSQL (Nube)' : 'PostgreSQL (PGlite local)';
}

module.exports = {
  query,
  exec,
  initDb,
  closeDb,
  getDbEngineLabel,
};
