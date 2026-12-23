#!/bin/sh
# Publica casa.local -> IP actual del homelab (mDNS), para abrir la app Casa sin escribir la IP.
IFACE=eno1
IP=$(ip -4 -o addr show "$IFACE" | awk "{print \$4}" | cut -d/ -f1 | head -n1)
[ -n "$IP" ] || { echo "sin IP en $IFACE" >&2; exit 1; }
exec /usr/bin/avahi-publish -a -R casa.local "$IP"
