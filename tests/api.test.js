process.env.NODE_ENV = 'test';
process.env.PGLITE_MEMORY = 'true';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { initDb, closeDb } = require('../src/db');
const { createApp } = require('../src/app');

let server;
let baseUrl;

async function reqJson(path, { method = 'GET', body = null, token = null } = {}) {
  const headers = {};
  if (body !== null) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

describe('Bitácora Diaria Pro - API y Base de Datos PostgreSQL', () => {
  let tokenUser1;
  let categoriasUser1;
  let actividadId;

  before(async () => {
    await initDb();
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeDb();
  });

  it('sirve la interfaz web y responde healthcheck con usuario demo sembrado', async () => {
    const home = await reqJson('/');
    assert.equal(home.status, 200);
    assert.match(home.text, /Bitácora Diaria Pro/);

    const res = await reqJson('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.status, 'ok');

    const loginDemo = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { correo: 'demo@bitacora.app', password: 'Demo2026*' },
    });
    assert.equal(loginDemo.status, 200);
    assert.ok(loginDemo.json.token);
  });

  it('registra un nuevo usuario con sp_registrar_usuario y el trigger crea 6 categorías', async () => {
    const reg = await reqJson('/api/auth/register', {
      method: 'POST',
      body: {
        nombre_completo: 'Estudiante Prueba',
        correo: 'Estudiante@Test.edu.co',
        password: 'ClaveSegura123',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.user.correo, 'estudiante@test.edu.co');
    tokenUser1 = reg.json.token;

    const cats = await reqJson('/api/categorias', { token: tokenUser1 });
    assert.equal(cats.status, 200);
    assert.equal(cats.json.categorias.length, 6);
    categoriasUser1 = cats.json.categorias;
  });

  it('rechaza correo duplicado respetando restricción UNIQUE', async () => {
    const dup = await reqJson('/api/auth/register', {
      method: 'POST',
      body: {
        nombre_completo: 'Otro Usuario',
        correo: 'estudiante@test.edu.co',
        password: 'ClaveSegura123',
      },
    });
    assert.equal(dup.status, 409);
  });

  it('valida restricciones CHECK en título y duración de actividades', async () => {
    const badTitle = await reqJson('/api/actividades', {
      method: 'POST',
      token: tokenUser1,
      body: { titulo: 'ab', fecha: '2026-12-03', duracion_minutos: 30 },
    });
    assert.equal(badTitle.status, 400);

    const badDuration = await reqJson('/api/actividades', {
      method: 'POST',
      token: tokenUser1,
      body: { titulo: 'Actividad inválida', fecha: '2026-12-03', duracion_minutos: 2000 },
    });
    assert.equal(badDuration.status, 400);
  });

  it('crea actividades vía procedimiento y el trigger bloquea superar 1440 min en un mismo día', async () => {
    const ok1 = await reqJson('/api/actividades', {
      method: 'POST',
      token: tokenUser1,
      body: {
        titulo: 'Jornada intensa de programación',
        descripcion: 'Implementando backend y SQL',
        categoria_id: categoriasUser1[0].id,
        fecha: '2026-12-03',
        hora_inicio: '08:00',
        duracion_minutos: 900,
        prioridad: 'alta',
        estado: 'en_progreso',
      },
    });
    assert.equal(ok1.status, 201);
    actividadId = ok1.json.actividad.id;

    const overflow = await reqJson('/api/actividades', {
      method: 'POST',
      token: tokenUser1,
      body: {
        titulo: 'Exceso de jornada diaria',
        fecha: '2026-12-03',
        duracion_minutos: 600,
      },
    });
    assert.equal(overflow.status, 400);
    assert.match(overflow.json.error, /1440/);
  });

  it('consulta la bandeja filtrada, cambia estado y genera auditoría automática por trigger', async () => {
    const bandeja = await reqJson('/api/actividades?q=programación', { token: tokenUser1 });
    assert.equal(bandeja.status, 200);
    assert.equal(bandeja.json.actividades.length, 1);

    const patch = await reqJson(`/api/actividades/${actividadId}/estado`, {
      method: 'PATCH',
      token: tokenUser1,
      body: { estado: 'completada' },
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.json.actividad.estado, 'completada');
    assert.ok(patch.json.actividad.completada_en);

    const audit = await reqJson('/api/dashboard/auditoria', { token: tokenUser1 });
    assert.equal(audit.status, 200);
    const acciones = audit.json.auditoria.map((a) => a.accion);
    assert.ok(acciones.includes('INSERT'));
    assert.ok(acciones.includes('UPDATE'));
  });

  it('calcula resumen estadístico con fn_resumen_usuario y descarga informes PDF y CSV', async () => {
    const dash = await reqJson('/api/dashboard/resumen', { token: tokenUser1 });
    assert.equal(dash.status, 200);
    assert.equal(Number(dash.json.resumen.completadas), 1);
    assert.equal(Number(dash.json.resumen.tasa_cumplimiento), 100);

    const csvRes = await reqJson('/api/reportes/csv', { token: tokenUser1 });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/);
    assert.match(csvRes.text, /Jornada intensa de programación/);

    const xlsxRes = await fetch(`${baseUrl}/api/reportes/xlsx`, {
      headers: { Authorization: `Bearer ${tokenUser1}` },
    });
    assert.equal(xlsxRes.status, 200);
    assert.match(xlsxRes.headers.get('content-type') || '', /spreadsheetml/);
    assert.equal(Buffer.from(await xlsxRes.arrayBuffer()).subarray(0, 2).toString(), 'PK');

    const pdfRes = await fetch(`${baseUrl}/api/reportes/pdf`, {
      headers: { Authorization: `Bearer ${tokenUser1}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get('content-type') || '', /application\/pdf/);
    const buf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-');
  });

  it('elimina actividad vía sp_eliminar_actividad y registra DELETE en auditoría', async () => {
    const del = await reqJson(`/api/actividades/${actividadId}`, {
      method: 'DELETE',
      token: tokenUser1,
    });
    assert.equal(del.status, 200);

    const audit = await reqJson('/api/dashboard/auditoria', { token: tokenUser1 });
    assert.equal(audit.json.auditoria[0].accion, 'DELETE');
  });
});
