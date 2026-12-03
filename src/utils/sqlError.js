function handleSqlError(err, res) {
  const code = err && err.code ? String(err.code) : '';
  const message = err && err.message ? err.message : 'Error en la base de datos.';

  if (code === '23505') {
    return res.status(409).json({
      error: message.includes('Ya existe')
        ? message
        : 'Ya existe un registro duplicado que viola una restricción UNIQUE.',
      sqlState: code,
    });
  }

  if (code === '23514' || code === '23502' || code === '23503' || code === '22P02' || code === '22007') {
    return res.status(400).json({
      error: mapConstraintMessage(err),
      sqlState: code,
    });
  }

  if (code === 'P0001') {
    return res.status(400).json({ error: message, sqlState: code });
  }

  if (code === 'P0002') {
    return res.status(404).json({ error: message, sqlState: code });
  }

  console.error('SQL Error:', err);
  return res.status(500).json({ error: 'Error interno del servidor.' });
}

function mapConstraintMessage(err) {
  const msg = err.message || '';
  if (msg.includes('chk_usuarios_correo_valido')) return 'El formato del correo electrónico no es válido.';
  if (msg.includes('chk_usuarios_nombre_valido')) return 'El nombre completo debe tener al menos 2 caracteres.';
  if (msg.includes('chk_actividades_titulo_valido')) return 'El título de la actividad debe tener al menos 3 caracteres.';
  if (msg.includes('chk_actividades_duracion_valida')) return 'La duración debe estar entre 1 y 1440 minutos.';
  if (msg.includes('chk_actividades_prioridad_valida')) return 'Prioridad inválida (use baja, media o alta).';
  if (msg.includes('chk_actividades_estado_valido')) return 'Estado inválido (pendiente, en_progreso, completada o cancelada).';
  if (msg.includes('chk_actividades_fecha_valida')) return 'La fecha de la actividad debe ser igual o posterior a 2020-01-01.';
  if (msg.includes('chk_actividades_calificacion_valida')) return 'La calificación debe estar entre 1 y 5.';
  if (msg.includes('chk_categorias_nombre_valido')) return 'El nombre de la categoría debe tener al menos 2 caracteres.';
  if (msg.includes('chk_categorias_color_hex')) return 'El color debe ser un código hexadecimal válido (#RRGGBB).';
  return `Validación de base de datos incumplida: ${msg}`;
}

module.exports = { handleSqlError };
