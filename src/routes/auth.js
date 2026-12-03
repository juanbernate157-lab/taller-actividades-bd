const express = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { signUserToken, requireAuth, setAuthCookie, clearAuthCookie } = require('../middleware/auth');
const { handleSqlError } = require('../utils/sqlError');

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const { nombre_completo, correo, password } = req.body || {};

    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }
    if (!nombre_completo || !correo) {
      return res.status(400).json({ error: 'Nombre completo y correo son obligatorios.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);

    await query('CALL sp_registrar_usuario($1, $2, $3, $4)', [
      String(nombre_completo),
      String(correo),
      passwordHash,
      'usuario',
    ]);

    const { rows } = await query(
      'SELECT id, nombre_completo, correo, rol, creado_en FROM usuarios WHERE correo = $1',
      [String(correo).trim().toLowerCase()]
    );

    const user = rows[0];
    const token = signUserToken(user);
    setAuthCookie(res, token);

    return res.status(201).json({ user, token });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.post('/login', async (req, res) => {
  try {
    const { correo, password } = req.body || {};
    if (!correo || !password) {
      return res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
    }

    const { rows } = await query(
      'SELECT id, nombre_completo, correo, password_hash, rol, activo, creado_en FROM usuarios WHERE correo = $1',
      [String(correo).trim().toLowerCase()]
    );

    const user = rows[0];
    if (!user || !user.activo) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const valid = await bcrypt.compare(String(password), user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }

    const safeUser = {
      id: user.id,
      nombre_completo: user.nombre_completo,
      correo: user.correo,
      rol: user.rol,
      creado_en: user.creado_en,
    };

    const token = signUserToken(safeUser);
    setAuthCookie(res, token);

    return res.json({ user: safeUser, token });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  return res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const { rows } = await query(
      'SELECT id, nombre_completo, correo, rol, creado_en FROM usuarios WHERE id = $1',
      [req.user.id]
    );
    if (!rows[0]) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }
    return res.json({ user: rows[0] });
  } catch (err) {
    return handleSqlError(err, res);
  }
});

module.exports = router;
