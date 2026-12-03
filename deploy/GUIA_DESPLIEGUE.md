# Guía de Despliegue en la Nube (Celular + URL Pública HTTPS)

Este repositorio está preparado para **dos formas de despliegue**:

---

## Opción 1 (Recomendada para hoy - Gratis, sin tarjeta y con HTTPS automático): Render + PostgreSQL

Esta es la opción más rápida y estable para abrir la aplicación desde cualquier celular antes de la entrega.

1. Entra a [https://render.com](https://render.com) e inicia sesión con tu cuenta de **GitHub (`juanbernate157-lab`)**.
2. Haz clic en **New +** → **Blueprint**.
3. Selecciona este repositorio de GitHub. Render leerá automáticamente el archivo `render.yaml`, que crea:
   - Un servidor web Node.js (`bitacora-actividades-bd`).
   - Una base de datos **PostgreSQL** (`bitacora-postgres`).
4. Haz clic en **Apply** y espera ~2 minutos a que termine el despliegue.
5. Al finalizar, Render te entregará una URL HTTPS pública (ej. `https://bitacora-actividades-bd.onrender.com`) que funciona directamente desde cualquier celular o computador.

> **Nota:** La aplicación ejecuta automáticamente `database/schema.sql` al arrancar, creando todas las tablas, restricciones, procedimientos almacenados, disparadores y el usuario demo (`demo@bitacora.app` / `Demo2026*`).

---

## Opción 2 (Para futuros proyectos o si usas un VPS): AWS EC2 / DigitalOcean + DuckDNS + Docker

Si quieres usar tu propio servidor Linux con IP pública y un subdominio gratuito de **DuckDNS** (`tu-proyecto.duckdns.org`) con certificado HTTPS automático:

1. Crea un subdominio gratis en [https://www.duckdns.org](https://www.duckdns.org) apuntando a la **IP pública** de tu VPS (EC2 / DigitalOcean) y copia tu `TOKEN`.
2. Abre los puertos `80` y `443` (y `22` para SSH) en el firewall / Security Group del VPS.
3. En el VPS, instala Docker y Docker Compose y clona el repositorio:
   ```bash
   git clone https://github.com/juanbernate157-lab/taller-actividades-bd.git /opt/bitacora
   cd /opt/bitacora
   ```
4. Configura el dominio y claves, y levanta todo el stack (App + PostgreSQL 16 + Caddy HTTPS):
   ```bash
   export APP_DOMAIN=tu-subdominio.duckdns.org
   export POSTGRES_PASSWORD=una_clave_segura
   export JWT_SECRET=un_secreto_largo_y_seguro
   docker compose up -d --build
   ```
5. (Opcional si la IP es dinámica) Programa el script `deploy/duckdns-update.sh` en `crontab -e`:
   ```cron
   */5 * * * * DUCKDNS_DOMAIN=tu-subdominio DUCKDNS_TOKEN=tu-token /opt/bitacora/deploy/duckdns-update.sh >/dev/null 2>&1
   ```
6. Abre `https://tu-subdominio.duckdns.org` desde tu celular: Caddy emite automáticamente el certificado SSL con Let's Encrypt.
