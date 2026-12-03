-- ============================================================================
-- DATOS DE PRUEBA OPCIONALES (Ejecutar después de database/schema.sql)
-- ============================================================================
-- Contraseña de ejemplo (hash bcrypt de "Demo2026*"):
-- $2a$10$wX5q0vN5bQ2sJ6xL3dP9kO7V1vV3zG5X9u9x5y0hT8mX7mZ1zK2mO (generado por la app al iniciar)

DO $$
DECLARE
    v_user_id INTEGER;
    v_cat_estudio INTEGER;
    v_cat_trabajo INTEGER;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM usuarios WHERE correo = 'profesor.prueba@universidad.edu.co') THEN
        CALL sp_registrar_usuario(
            'Usuario Prueba SQL',
            'profesor.prueba@universidad.edu.co',
            '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
            'usuario'
        );

        SELECT id INTO v_user_id FROM usuarios WHERE correo = 'profesor.prueba@universidad.edu.co';
        SELECT id INTO v_cat_estudio FROM categorias WHERE usuario_id = v_user_id AND nombre = 'Estudio';
        SELECT id INTO v_cat_trabajo FROM categorias WHERE usuario_id = v_user_id AND nombre = 'Trabajo';

        CALL sp_registrar_actividad(
            v_user_id, v_cat_estudio,
            'Prueba directa de procedimiento SQL',
            'Actividad insertada mediante CALL sp_registrar_actividad.',
            CURRENT_DATE, '09:00'::time, 45, 'alta', 'completada', 5::smallint
        );

        CALL sp_registrar_actividad(
            v_user_id, v_cat_trabajo,
            'Revisión de triggers de auditoría',
            'Verificación de la tabla auditoria_actividades.',
            CURRENT_DATE, '11:00'::time, 60, 'media', 'pendiente', NULL
        );
    END IF;
END;
$$;
