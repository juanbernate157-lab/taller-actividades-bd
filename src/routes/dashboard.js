const express = require('express');
const { query, getDbEngineLabel } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { handleSqlError } = require('../utils/sqlError');
const { getUserSummary } = require('../utils/activityQueries');

const router = express.Router();
router.use(requireAuth);

router.get('/resumen', async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin } = req.query || {};
    const resumen = await getUserSummary(req.user.id, fecha_inicio, fecha_fin);

    const porCategoriaRes = await query(
      `SELECT
         COALESCE(c.nombre, 'Sin categoría') AS categoria,
         COALESCE(c.color_hex, '#64748B') AS color_hex,
         COUNT(a.id)::int AS cantidad,
         COALESCE(SUM(a.duracion_minutos), 0)::int AS minutos
       FROM actividades a
       LEFT JOIN categorias c ON c.id = a.categoria_id
       WHERE a.usuario_id = $1
         AND a.estado <> 'cancelada'
         AND ($2::date IS NULL OR a.fecha >= $2::date)
         AND ($3::date IS NULL OR a.fecha <= $3::date)
       GROUP BY COALESCE(c.nombre, 'Sin categoría'), COALESCE(c.color_hex, '#64748B')
       ORDER BY minutos DESC`,
      [req.user.id, fecha_inicio || null, fecha_fin || null]
    );

    const ultimosDiasRes = await query(
      `SELECT
         to_char(a.fecha, 'YYYY-MM-DD') AS fecha,
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE a.estado = 'completada')::int AS completadas,
         COALESCE(SUM(a.duracion_minutos) FILTER (WHERE a.estado <> 'cancelada'), 0)::int AS minutos
       FROM actividades a
       WHERE a.usuario_id = $1
         AND a.fecha >= CURRENT_DATE - INTERVAL '6 days'
       GROUP BY a.fecha
       ORDER BY a.fecha ASC`,
      [req.user.id]
    );

    const hoyRes = await query(
      `SELECT
         COUNT(*) FILTER (WHERE estado <> 'cancelada')::int AS actividades_hoy,
         COALESCE(SUM(duracion_minutos) FILTER (WHERE estado <> 'cancelada'), 0)::int AS minutos_hoy
       FROM actividades
       WHERE usuario_id = $1 AND fecha = CURRENT_DATE`,
      [req.user.id]
    );

    return res.json({
      resumen,
      hoy: hoyRes.rows[0],
      por_categoria: porCategoriaRes.rows,
      ultimos_dias: ultimosDiasRes.rows,
      motor_bd: getDbEngineLabel(),
    });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.get('/auditoria', async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 100);
    const { rows } = await query(
      `SELECT id, actividad_id, accion, titulo_anterior, titulo_nuevo,
              estado_anterior, estado_nuevo, detalle, fecha_evento
       FROM auditoria_actividades
       WHERE usuario_id = $1
       ORDER BY fecha_evento DESC, id DESC
       LIMIT $2`,
      [req.user.id, limit]
    );
    return res.json({ auditoria: rows });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

module.exports = router;
