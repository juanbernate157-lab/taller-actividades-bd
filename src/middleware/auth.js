const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'bitacora_token';

function getJwtSecret() {
  return process.env.JWT_SECRET || 'dev-secret-taller-bases-datos-2026';
}

function signUserToken(user) {
  return jwt.sign(
    {
      id: user.id,
      correo: user.correo,
      nombre_completo: user.nombre_completo,
      rol: user.rol,
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  return null;
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Sesión no iniciada. Por favor inicia sesión.' });
  }
  try {
    const payload = jwt.verify(token, getJwtSecret());
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Sesión expirada o inválida.' });
  }
}

function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd && process.env.COOKIE_SECURE !== 'false',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME);
}

module.exports = {
  COOKIE_NAME,
  signUserToken,
  requireAuth,
  setAuthCookie,
  clearAuthCookie,
};
