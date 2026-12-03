const express = require('express');
const { query } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { handleSqlError } = require('../utils/sqlError');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const { rows } = await query(
      'SELECT id, nombre, color_hex, icono, creado_en FROM categorias WHERE usuario_id = $1 ORDER BY nombre ASC',
      [req.user.id]
    );
    return res.json({ categorias: rows });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.post('/', async (req, res) => {
  try {
    const { nombre, color_hex, icono } = req.body || {};
    const { rows } = await query(
      `INSERT INTO categorias (usuario_id, nombre, color_hex, icono)
       VALUES ($1, btrim($2), COALESCE($3, '#6366F1'), COALESCE($4, 'tag'))
       RETURNING id, nombre, color_hex, icono, creado_en`,
      [req.user.id, String(nombre || ''), color_hex || '#6366F1', icono || 'tag']
    );
    return res.status(201).json({ categoria: rows[0] });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'ID de categoría inválido.' });
    }
    const { rowCount } = await query(
      'DELETE FROM categorias WHERE id = $1 AND usuario_id = $2',
      [id, req.user.id]
    );
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Categoría no encontrada.' });
    }
    return res.json({ ok: true });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

module.exports = router;
