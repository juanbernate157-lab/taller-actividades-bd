# Bitácora Diaria Pro — Taller de Bases de Datos

Aplicación web **mobile-first** para el registro y control de actividades diarias, diseñada aplicando **Disparadores (Triggers)**, **Procedimientos Almacenados (Stored Procedures)** y **Restricciones de Integridad (Constraints)** en **PostgreSQL**.

## Funcionalidades principales (Rúbrica del Taller)

1. **Login y registro multiusuario (1 pt):** Autenticación con contraseñas encriptadas (`bcryptjs`), sesiones seguras JWT y registro libre de múltiples usuarios + botón de acceso rápido con usuario demo (`demo@bitacora.app` / `Demo2026*`).
2. **Base de datos relacional completa (1 pt):** Script entregable en [`database/schema.sql`](database/schema.sql) con:
   - **Restricciones:** `PRIMARY KEY`, `FOREIGN KEY` (`ON DELETE CASCADE` / `SET NULL`), `UNIQUE`, `NOT NULL` y múltiples `CHECK` (`duracion_minutos BETWEEN 1 AND 1440`, estados, prioridades, formato de correo, calificación 1–5).
   - **Procedimientos Almacenados (`CREATE PROCEDURE`) y Función (`CREATE FUNCTION`):** `sp_registrar_usuario`, `sp_registrar_actividad`, `sp_actualizar_actividad`, `sp_cambiar_estado_actividad`, `sp_eliminar_actividad` y `fn_resumen_usuario`.
   - **Disparadores (`CREATE TRIGGER`):**
     - `trg_usuarios_categorias_default`: crea 6 categorías iniciales al registrar un usuario.
     - `trg_actividades_validar_y_normalizar`: normaliza textos, gestiona `completada_en` y bloquea superar 1440 minutos (24h) en un mismo día.
     - `trg_actividades_auditoria`: registra automáticamente cada `INSERT`, `UPDATE` y `DELETE` en `auditoria_actividades`.
3. **Bandeja de actividades (1 pt):** Filtros por estado, fecha, categoría, prioridad y buscador en tiempo real.
4. **Interfaz gráfica responsive (1 pt):** Diseño adaptable a celular (barra inferior fija + botón flotante) y escritorio, con modo oscuro/claro.
5. **Descarga de informes (1 pt):** Generación y descarga real de informes en **PDF** y **Excel (.xlsx)**.
6. **Extras ("Impresióname" - 0,5 pt):** Dashboard con gráficas interactivas (`Chart.js`), barra de progreso de jornada diaria (24h) y visor en vivo de la tabla `auditoria_actividades` generada por los triggers SQL.

## Ejecución local rápida

```bash
npm install
npm test
npm start
```

Luego abre `http://localhost:3000`. Si no defines `DATABASE_URL`, usa PostgreSQL embebido (`PGlite`) en `./data/pgdata` ejecutando el mismo script `database/schema.sql`.

## Despliegue en la nube

Consulta [`deploy/GUIA_DESPLIEGUE.md`](deploy/GUIA_DESPLIEGUE.md) para desplegar gratis en **Render + PostgreSQL** (vía `render.yaml`) o en un **VPS (EC2 / DigitalOcean) + DuckDNS + Docker**.
