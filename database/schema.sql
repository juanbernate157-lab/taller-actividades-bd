-- ============================================================================
-- TALLER DE BASES DE DATOS: APLICACIÓN WEB DE ACTIVIDADES DIARIAS
-- Motor: PostgreSQL 15+ (compatible con Neon, Render, Supabase, RDS y PGlite)
-- Conceptos aplicados:
--   1. Restricciones de integridad (PRIMARY KEY, FOREIGN KEY, UNIQUE, NOT NULL, CHECK)
--   2. Procedimientos almacenados y funciones PL/pgSQL (CREATE PROCEDURE / FUNCTION)
--   3. Disparadores (Triggers BEFORE y AFTER para validación, automatización y auditoría)
--   4. Vistas e índices para bandeja de actividades e informes
-- ============================================================================

-- ============================================================================
-- 1. TABLAS Y RESTRICCIONES (CONSTRAINTS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS usuarios (
    id              SERIAL PRIMARY KEY,
    nombre_completo VARCHAR(120) NOT NULL,
    correo          VARCHAR(160) NOT NULL,
    password_hash   TEXT         NOT NULL,
    rol             VARCHAR(20)  NOT NULL DEFAULT 'usuario',
    activo          BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_en       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_usuarios_correo UNIQUE (correo),
    CONSTRAINT chk_usuarios_nombre_valido CHECK (char_length(btrim(nombre_completo)) >= 2),
    CONSTRAINT chk_usuarios_correo_valido CHECK (correo ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT chk_usuarios_rol_valido CHECK (rol IN ('usuario', 'admin'))
);

CREATE TABLE IF NOT EXISTS categorias (
    id          SERIAL PRIMARY KEY,
    usuario_id  INTEGER     NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    nombre      VARCHAR(60) NOT NULL,
    color_hex   CHAR(7)     NOT NULL DEFAULT '#6366F1',
    icono       VARCHAR(30) NOT NULL DEFAULT 'tag',
    creado_en   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_categorias_usuario_nombre UNIQUE (usuario_id, nombre),
    CONSTRAINT chk_categorias_nombre_valido CHECK (char_length(btrim(nombre)) >= 2),
    CONSTRAINT chk_categorias_color_hex CHECK (color_hex ~ '^#[0-9A-Fa-f]{6}$')
);

CREATE TABLE IF NOT EXISTS actividades (
    id               SERIAL PRIMARY KEY,
    usuario_id       INTEGER      NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    categoria_id     INTEGER      REFERENCES categorias(id) ON DELETE SET NULL,
    titulo           VARCHAR(160) NOT NULL,
    descripcion      TEXT         NOT NULL DEFAULT '',
    fecha            DATE         NOT NULL DEFAULT CURRENT_DATE,
    hora_inicio      TIME,
    duracion_minutos INTEGER      NOT NULL DEFAULT 30,
    prioridad        VARCHAR(10)  NOT NULL DEFAULT 'media',
    estado           VARCHAR(20)  NOT NULL DEFAULT 'pendiente',
    calificacion     SMALLINT,
    creado_en        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    actualizado_en   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    completada_en    TIMESTAMPTZ,

    CONSTRAINT chk_actividades_titulo_valido CHECK (char_length(btrim(titulo)) >= 3),
    CONSTRAINT chk_actividades_duracion_valida CHECK (duracion_minutos BETWEEN 1 AND 1440),
    CONSTRAINT chk_actividades_prioridad_valida CHECK (prioridad IN ('baja', 'media', 'alta')),
    CONSTRAINT chk_actividades_estado_valido CHECK (estado IN ('pendiente', 'en_progreso', 'completada', 'cancelada')),
    CONSTRAINT chk_actividades_fecha_valida CHECK (fecha >= DATE '2020-01-01'),
    CONSTRAINT chk_actividades_calificacion_valida CHECK (calificacion IS NULL OR calificacion BETWEEN 1 AND 5)
);

CREATE TABLE IF NOT EXISTS auditoria_actividades (
    id              SERIAL PRIMARY KEY,
    actividad_id    INTEGER,
    usuario_id      INTEGER     NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    accion          VARCHAR(15) NOT NULL,
    titulo_anterior VARCHAR(160),
    titulo_nuevo    VARCHAR(160),
    estado_anterior VARCHAR(20),
    estado_nuevo    VARCHAR(20),
    detalle         TEXT        NOT NULL,
    fecha_evento    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_auditoria_accion_valida CHECK (accion IN ('INSERT', 'UPDATE', 'DELETE'))
);

CREATE INDEX IF NOT EXISTS idx_actividades_usuario_fecha
    ON actividades (usuario_id, fecha DESC, hora_inicio ASC);

CREATE INDEX IF NOT EXISTS idx_actividades_estado
    ON actividades (usuario_id, estado);

CREATE INDEX IF NOT EXISTS idx_auditoria_usuario_fecha
    ON auditoria_actividades (usuario_id, fecha_evento DESC);

-- ============================================================================
-- 2. FUNCIONES Y DISPARADORES (TRIGGERS)
-- ============================================================================

-- Trigger 1: Al crear un usuario nuevo, genera automáticamente sus categorías base.
CREATE OR REPLACE FUNCTION fn_trg_crear_categorias_base()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO categorias (usuario_id, nombre, color_hex, icono)
    VALUES
        (NEW.id, 'Trabajo',   '#3B82F6', 'briefcase'),
        (NEW.id, 'Estudio',   '#8B5CF6', 'book'),
        (NEW.id, 'Ejercicio', '#10B981', 'activity'),
        (NEW.id, 'Hogar',     '#F59E0B', 'home'),
        (NEW.id, 'Salud',     '#EF4444', 'heart'),
        (NEW.id, 'Personal',  '#06B6D4', 'user')
    ON CONFLICT (usuario_id, nombre) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_usuarios_categorias_default ON usuarios;
CREATE TRIGGER trg_usuarios_categorias_default
    AFTER INSERT ON usuarios
    FOR EACH ROW
    EXECUTE FUNCTION fn_trg_crear_categorias_base();

-- Trigger 2: Antes de insertar o actualizar una actividad:
--   a) Limpia espacios de título y descripción.
--   b) Verifica que la categoría (si existe) pertenezca al mismo usuario.
--   c) Valida que el tiempo total no cancelado de un día no supere 1440 minutos (24h).
--   d) Administra automáticamente las fechas actualizado_en y completada_en.
CREATE OR REPLACE FUNCTION fn_trg_validar_normalizar_actividad()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_minutos_dia INTEGER;
BEGIN
    NEW.titulo := btrim(NEW.titulo);
    NEW.descripcion := COALESCE(btrim(NEW.descripcion), '');
    NEW.actualizado_en := NOW();

    IF NEW.categoria_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM categorias
            WHERE id = NEW.categoria_id AND usuario_id = NEW.usuario_id
        ) THEN
            RAISE EXCEPTION 'La categoría seleccionada no pertenece al usuario.'
                USING ERRCODE = 'P0001';
        END IF;
    END IF;

    IF NEW.estado <> 'cancelada' THEN
        SELECT COALESCE(SUM(duracion_minutos), 0)
        INTO v_minutos_dia
        FROM actividades
        WHERE usuario_id = NEW.usuario_id
          AND fecha = NEW.fecha
          AND estado <> 'cancelada'
          AND id <> COALESCE(NEW.id, -1);

        IF v_minutos_dia + NEW.duracion_minutos > 1440 THEN
            RAISE EXCEPTION 'La suma de actividades del día % supera las 24 horas (1440 min). Llevas % min registrados.',
                NEW.fecha, v_minutos_dia
                USING ERRCODE = 'P0001';
        END IF;
    END IF;

    IF NEW.estado = 'completada' THEN
        IF TG_OP = 'INSERT' OR OLD.estado <> 'completada' OR NEW.completada_en IS NULL THEN
            NEW.completada_en := NOW();
        END IF;
    ELSE
        NEW.completada_en := NULL;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_actividades_validar_y_normalizar ON actividades;
CREATE TRIGGER trg_actividades_validar_y_normalizar
    BEFORE INSERT OR UPDATE ON actividades
    FOR EACH ROW
    EXECUTE FUNCTION fn_trg_validar_normalizar_actividad();

-- Trigger 3: Auditoría automática de todas las operaciones sobre actividades.
CREATE OR REPLACE FUNCTION fn_trg_auditar_actividad()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO auditoria_actividades (
            actividad_id, usuario_id, accion,
            titulo_anterior, titulo_nuevo,
            estado_anterior, estado_nuevo, detalle
        ) VALUES (
            NEW.id, NEW.usuario_id, 'INSERT',
            NULL, NEW.titulo,
            NULL, NEW.estado,
            format('Actividad "%s" creada (%s min, fecha %s, prioridad %s).',
                   NEW.titulo, NEW.duracion_minutos, NEW.fecha, NEW.prioridad)
        );
        RETURN NEW;

    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO auditoria_actividades (
            actividad_id, usuario_id, accion,
            titulo_anterior, titulo_nuevo,
            estado_anterior, estado_nuevo, detalle
        ) VALUES (
            NEW.id, NEW.usuario_id, 'UPDATE',
            OLD.titulo, NEW.titulo,
            OLD.estado, NEW.estado,
            CASE
                WHEN OLD.estado IS DISTINCT FROM NEW.estado THEN
                    format('Estado cambiado de "%s" a "%s" en "%s".', OLD.estado, NEW.estado, NEW.titulo)
                ELSE
                    format('Actividad "%s" actualizada (%s min, prioridad %s).', NEW.titulo, NEW.duracion_minutos, NEW.prioridad)
            END
        );
        RETURN NEW;

    ELSIF TG_OP = 'DELETE' THEN
        IF EXISTS (SELECT 1 FROM usuarios WHERE id = OLD.usuario_id) THEN
            INSERT INTO auditoria_actividades (
                actividad_id, usuario_id, accion,
                titulo_anterior, titulo_nuevo,
                estado_anterior, estado_nuevo, detalle
            ) VALUES (
                OLD.id, OLD.usuario_id, 'DELETE',
                OLD.titulo, NULL,
                OLD.estado, NULL,
                format('Actividad "%s" (%s) eliminada de la bandeja.', OLD.titulo, OLD.fecha)
            );
        END IF;
        RETURN OLD;
    END IF;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_actividades_auditoria ON actividades;
CREATE TRIGGER trg_actividades_auditoria
    AFTER INSERT OR UPDATE OR DELETE ON actividades
    FOR EACH ROW
    EXECUTE FUNCTION fn_trg_auditar_actividad();

-- ============================================================================
-- 3. PROCEDIMIENTOS ALMACENADOS (STORED PROCEDURES) Y FUNCIONES
-- ============================================================================

-- Procedimiento 1: Registrar un usuario nuevo validando correo único.
CREATE OR REPLACE PROCEDURE sp_registrar_usuario(
    p_nombre        VARCHAR,
    p_correo        VARCHAR,
    p_password_hash TEXT,
    p_rol           VARCHAR DEFAULT 'usuario'
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_correo_norm VARCHAR(160);
BEGIN
    v_correo_norm := lower(btrim(p_correo));

    IF EXISTS (SELECT 1 FROM usuarios WHERE correo = v_correo_norm) THEN
        RAISE EXCEPTION 'Ya existe una cuenta registrada con el correo %.', v_correo_norm
            USING ERRCODE = '23505';
    END IF;

    INSERT INTO usuarios (nombre_completo, correo, password_hash, rol)
    VALUES (btrim(p_nombre), v_correo_norm, p_password_hash, COALESCE(p_rol, 'usuario'));
END;
$$;

-- Procedimiento 2: Registrar una actividad diaria.
CREATE OR REPLACE PROCEDURE sp_registrar_actividad(
    p_usuario_id       INTEGER,
    p_categoria_id     INTEGER,
    p_titulo           VARCHAR,
    p_descripcion      TEXT,
    p_fecha            DATE,
    p_hora_inicio      TIME,
    p_duracion_minutos INTEGER,
    p_prioridad        VARCHAR DEFAULT 'media',
    p_estado           VARCHAR DEFAULT 'pendiente',
    p_calificacion     SMALLINT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM usuarios WHERE id = p_usuario_id AND activo = TRUE) THEN
        RAISE EXCEPTION 'Usuario no válido o inactivo.' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO actividades (
        usuario_id, categoria_id, titulo, descripcion,
        fecha, hora_inicio, duracion_minutos, prioridad, estado, calificacion
    ) VALUES (
        p_usuario_id,
        p_categoria_id,
        p_titulo,
        COALESCE(p_descripcion, ''),
        COALESCE(p_fecha, CURRENT_DATE),
        p_hora_inicio,
        COALESCE(p_duracion_minutos, 30),
        COALESCE(p_prioridad, 'media'),
        COALESCE(p_estado, 'pendiente'),
        p_calificacion
    );
END;
$$;

-- Procedimiento 3: Actualizar una actividad verificando propiedad del usuario.
CREATE OR REPLACE PROCEDURE sp_actualizar_actividad(
    p_actividad_id     INTEGER,
    p_usuario_id       INTEGER,
    p_categoria_id     INTEGER,
    p_titulo           VARCHAR,
    p_descripcion      TEXT,
    p_fecha            DATE,
    p_hora_inicio      TIME,
    p_duracion_minutos INTEGER,
    p_prioridad        VARCHAR,
    p_estado           VARCHAR,
    p_calificacion     SMALLINT DEFAULT NULL
)
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE actividades
    SET
        categoria_id     = p_categoria_id,
        titulo           = p_titulo,
        descripcion      = COALESCE(p_descripcion, ''),
        fecha            = p_fecha,
        hora_inicio      = p_hora_inicio,
        duracion_minutos = p_duracion_minutos,
        prioridad        = p_prioridad,
        estado           = p_estado,
        calificacion     = p_calificacion
    WHERE id = p_actividad_id AND usuario_id = p_usuario_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Actividad no encontrada o no pertenece al usuario.'
            USING ERRCODE = 'P0002';
    END IF;
END;
$$;

-- Procedimiento 4: Cambio rápido de estado en la bandeja.
CREATE OR REPLACE PROCEDURE sp_cambiar_estado_actividad(
    p_actividad_id INTEGER,
    p_usuario_id   INTEGER,
    p_nuevo_estado VARCHAR
)
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE actividades
    SET estado = p_nuevo_estado
    WHERE id = p_actividad_id AND usuario_id = p_usuario_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Actividad no encontrada o no pertenece al usuario.'
            USING ERRCODE = 'P0002';
    END IF;
END;
$$;

-- Procedimiento 5: Eliminar una actividad verificando propiedad del usuario.
CREATE OR REPLACE PROCEDURE sp_eliminar_actividad(
    p_actividad_id INTEGER,
    p_usuario_id   INTEGER
)
LANGUAGE plpgsql
AS $$
BEGIN
    DELETE FROM actividades
    WHERE id = p_actividad_id AND usuario_id = p_usuario_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Actividad no encontrada o no pertenece al usuario.'
            USING ERRCODE = 'P0002';
    END IF;
END;
$$;

-- Función: Resumen estadístico del usuario para el dashboard y los informes.
CREATE OR REPLACE FUNCTION fn_resumen_usuario(
    p_usuario_id   INTEGER,
    p_fecha_inicio DATE DEFAULT NULL,
    p_fecha_fin    DATE DEFAULT NULL
)
RETURNS TABLE (
    total_actividades  BIGINT,
    completadas        BIGINT,
    en_progreso        BIGINT,
    pendientes         BIGINT,
    canceladas         BIGINT,
    total_minutos      BIGINT,
    minutos_completos  BIGINT,
    promedio_duracion  NUMERIC(10, 1),
    tasa_cumplimiento  NUMERIC(5, 1)
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        COUNT(*)::BIGINT AS total_actividades,
        COUNT(*) FILTER (WHERE a.estado = 'completada')::BIGINT AS completadas,
        COUNT(*) FILTER (WHERE a.estado = 'en_progreso')::BIGINT AS en_progreso,
        COUNT(*) FILTER (WHERE a.estado = 'pendiente')::BIGINT AS pendientes,
        COUNT(*) FILTER (WHERE a.estado = 'cancelada')::BIGINT AS canceladas,
        COALESCE(SUM(a.duracion_minutos) FILTER (WHERE a.estado <> 'cancelada'), 0)::BIGINT AS total_minutos,
        COALESCE(SUM(a.duracion_minutos) FILTER (WHERE a.estado = 'completada'), 0)::BIGINT AS minutos_completos,
        COALESCE(ROUND(AVG(a.duracion_minutos)::NUMERIC, 1), 0.0) AS promedio_duracion,
        CASE
            WHEN COUNT(*) FILTER (WHERE a.estado <> 'cancelada') = 0 THEN 0.0
            ELSE ROUND(
                (COUNT(*) FILTER (WHERE a.estado = 'completada')::NUMERIC * 100.0) /
                COUNT(*) FILTER (WHERE a.estado <> 'cancelada')::NUMERIC,
                1
            )
        END AS tasa_cumplimiento
    FROM actividades a
    WHERE a.usuario_id = p_usuario_id
      AND (p_fecha_inicio IS NULL OR a.fecha >= p_fecha_inicio)
      AND (p_fecha_fin IS NULL OR a.fecha <= p_fecha_fin);
END;
$$;

-- ============================================================================
-- 4. VISTA DE BANDEJA DE ACTIVIDADES
-- ============================================================================

CREATE OR REPLACE VIEW vw_bandeja_actividades AS
SELECT
    a.id,
    a.usuario_id,
    u.nombre_completo AS usuario_nombre,
    u.correo          AS usuario_correo,
    a.categoria_id,
    COALESCE(c.nombre, 'Sin categoría') AS categoria_nombre,
    COALESCE(c.color_hex, '#64748B')    AS categoria_color,
    COALESCE(c.icono, 'tag')            AS categoria_icono,
    a.titulo,
    a.descripcion,
    to_char(a.fecha, 'YYYY-MM-DD')      AS fecha,
    to_char(a.hora_inicio, 'HH24:MI')   AS hora_inicio,
    a.duracion_minutos,
    a.prioridad,
    a.estado,
    a.calificacion,
    a.creado_en,
    a.actualizado_en,
    a.completada_en
FROM actividades a
INNER JOIN usuarios u ON u.id = a.usuario_id
LEFT JOIN categorias c ON c.id = a.categoria_id;
