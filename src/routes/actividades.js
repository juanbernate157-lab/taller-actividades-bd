const express = require('express');
const { query } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { handleSqlError } = require('../utils/sqlError');
const { listFilteredActivities } = require('../utils/activityQueries');

const router = express.Router();
router.use(requireAuth);

function parseNullableInt(val) {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isInteger(n) ? n : NaN;
}

router.get('/', async (req, res) => {
  try {
    const actividades = await listFilteredActivities(req.user.id, req.query || {});
    return res.json({ actividades });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    const categoriaId = parseNullableInt(body.categoria_id);
    const calificacion = parseNullableInt(body.calificacion);
    const duracion = Number(body.duracion_minutos ?? 30);

    if (Number.isNaN(categoriaId) || Number.isNaN(calificacion) || Number.isNaN(duracion)) {
      return res.status(400).json({ error: 'Valores numéricos inválidos.' });
    }

    await query(
      'CALL sp_registrar_actividad($1, $2, $3, $4, $5::date, $6::time, $7, $8, $9, $10::smallint)',
      [
        req.user.id,
        categoriaId,
        String(body.titulo || ''),
        String(body.descripcion || ''),
        body.fecha || new Date().toISOString().slice(0, 10),
        body.hora_inicio || null,
        duracion,
        body.prioridad || 'media',
        body.estado || 'pendiente',
        calificacion,
      ]
    );

    const { rows } = await query(
      'SELECT * FROM vw_bandeja_actividades WHERE usuario_id = $1 ORDER BY id DESC LIMIT 1',
      [req.user.id]
    );

    return res.status(201).json({ actividad: rows[0] });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.put('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID de actividad inválido.' });
    }

    const body = req.body || {};
    const categoriaId = parseNullableInt(body.categoria_id);
    const calificacion = parseNullableInt(body.calificacion);
    const duracion = Number(body.duracion_minutos ?? 30);

    if (Number.isNaN(categoriaId) || Number.isNaN(calificacion) || Number.isNaN(duracion)) {
      return res.status(400).json({ error: 'Valores numéricos inválidos.' });
    }

    await query(
      'CALL sp_actualizar_actividad($1, $2, $3, $4, $5, $6::date, $7::time, $8, $9, $10, $11::smallint)',
      [
        id,
        req.user.id,
        categoriaId,
        String(body.titulo || ''),
        String(body.descripcion || ''),
        body.fecha || new Date().toISOString().slice(0, 10),
        body.hora_inicio || null,
        duracion,
        body.prioridad || 'media',
        body.estado || 'pendiente',
        calificacion,
      ]
    );

    const { rows } = await query(
      'SELECT * FROM vw_bandeja_actividades WHERE id = $1 AND usuario_id = $2',
      [id, req.user.id]
    );

    return res.json({ actividad: rows[0] });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.patch('/:id/estado', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID de actividad inválido.' });
    }
    const { estado } = req.body || {};
    await query('CALL sp_cambiar_estado_actividad($1, $2, $3)', [
      id,
      req.user.id,
      String(estado || ''),
    ]);

    const { rows } = await query(
      'SELECT * FROM vw_bandeja_actividades WHERE id = $1 AND usuario_id = $2',
      [id, req.user.id]
    );

    return res.json({ actividad: rows[0] });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID de actividad inválido.' });
    }

    await query('CALL sp_eliminar_actividad($1, $2)', [id, req.user.id]);
    return res.json({ ok: true });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

module.exports = router;
