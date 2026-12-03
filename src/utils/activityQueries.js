const { query } = require('../db');

function buildActivityFilterSql(userId, filters = {}) {
  const conditions = ['usuario_id = $1'];
  const params = [userId];
  let idx = 2;

  if (filters.fecha_inicio) {
    conditions.push(`fecha >= $${idx}`);
    params.push(String(filters.fecha_inicio));
    idx += 1;
  }

  if (filters.fecha_fin) {
    conditions.push(`fecha <= $${idx}`);
    params.push(String(filters.fecha_fin));
    idx += 1;
  }

  if (filters.estado && filters.estado !== 'todos') {
    conditions.push(`estado = $${idx}`);
    params.push(String(filters.estado));
    idx += 1;
  }

  if (filters.prioridad && filters.prioridad !== 'todas') {
    conditions.push(`prioridad = $${idx}`);
    params.push(String(filters.prioridad));
    idx += 1;
  }

  if (filters.categoria_id && filters.categoria_id !== 'todas') {
    const catId = Number(filters.categoria_id);
    if (Number.isInteger(catId)) {
      conditions.push(`categoria_id = $${idx}`);
      params.push(catId);
      idx += 1;
    }
  }

  if (filters.q && String(filters.q).trim() !== '') {
    conditions.push(`(titulo ILIKE $${idx} OR descripcion ILIKE $${idx})`);
    params.push(`%${String(filters.q).trim()}%`);
    idx += 1;
  }

  return {
    whereClause: conditions.join(' AND '),
    params,
  };
}

async function listFilteredActivities(userId, filters = {}) {
  const { whereClause, params } = buildActivityFilterSql(userId, filters);
  const { rows } = await query(
    `SELECT * FROM vw_bandeja_actividades
     WHERE ${whereClause}
     ORDER BY fecha DESC, hora_inicio ASC NULLS LAST, id DESC`,
    params
  );
  return rows;
}

async function getUserSummary(userId, fechaInicio = null, fechaFin = null) {
  const { rows } = await query(
    'SELECT * FROM fn_resumen_usuario($1, $2::date, $3::date)',
    [userId, fechaInicio || null, fechaFin || null]
  );
  return rows[0];
}

module.exports = {
  listFilteredActivities,
  getUserSummary,
};
