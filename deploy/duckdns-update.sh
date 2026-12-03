#!/usr/bin/env bash
# Actualiza un subdominio DuckDNS con la IP pública actual del VPS.
# Uso en crontab cada 5 minutos:
#   */5 * * * * DUCKDNS_DOMAIN=mi-subdominio DUCKDNS_TOKEN=tu-token /opt/bitacora/deploy/duckdns-update.sh >/dev/null 2>&1

set -euo pipefail

if [ -z "${DUCKDNS_DOMAIN:-}" ] || [ -z "${DUCKDNS_TOKEN:-}" ]; then
  echo "Define DUCKDNS_DOMAIN y DUCKDNS_TOKEN"
  exit 1
fi

curl -fsS "https://www.duckdns.org/update?domains=${DUCKDNS_DOMAIN}&token=${DUCKDNS_TOKEN}&ip="
echo ""
