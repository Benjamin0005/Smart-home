# Casa — una sola app para todos tus dispositivos

App web (PWA) para el iPhone que reúne en una sola pantalla los aparatos de la casa, sin importar la marca
ni la app con que vinieron.

## Qué se puede conectar

| Tipo | Qué puedes hacer desde Casa | Ejemplos de marcas / apps compatibles |
|---|---|---|
| **Interruptores inteligentes** | Encender y apagar | Tuya / Smart Life, Sonoff, Shelly, TP-Link Kasa |
| **Enchufes inteligentes** | Encender y apagar | Tuya / Smart Life, TP-Link Tapo y Kasa, Meross |
| **Aires acondicionados** | Encender, temperatura, modo, velocidad, dirección y funciones (Turbo, Eco, Sueño, Luz, Salud…) | Gree / Ewpe Smart, Midea, Daikin, LG ThinQ, Tuya |
| **Televisores** | Encender y apagar | Samsung, LG webOS, Android TV / Google TV, Sony Bravia, Roku |

Cualquier aparato de estos tipos que Home Assistant reconozca aparece solo en la app, agrupado por habitación.
La app no habla con cada marca: habla con **Home Assistant**, que tiene integraciones para miles de dispositivos
([lista completa](https://www.home-assistant.io/integrations/)).

Hoy la casa tiene conectados los enchufes **Estacionamiento**, **Patio** y **Pieza benja** (Tuya) y el **AC living** (Gree).

## Probarla ya (modo demo)

```bash
npm install
npm run dev
```

Abre la URL que aparece (`http://<ip-de-tu-pc>:5173`) en el iPhone, conectado al mismo Wi‑Fi.
Sin configurar nada arranca en **modo demo** con tus dispositivos simulados.

## Conectar tus dispositivos reales

### 1. Instalar Home Assistant
Tiene que estar siempre encendido en tu red. Opciones:
- **Raspberry Pi 4/5** o un mini PC con *Home Assistant OS* (lo más estable): https://www.home-assistant.io/installation/
- **Tu PC con Windows** en una máquina virtual (VirtualBox) con Home Assistant OS.

Luego entra a `http://homeassistant.local:8123` y crea tu usuario.

### 2. Agregar los enchufes/interruptores Tuya
*Ajustes → Dispositivos y servicios → Agregar integración → **Tuya***.
Te pide el "código de usuario" (Smart Life → **Yo → ⚙️ → Cuenta y seguridad → Código de usuario**) y luego escanear un QR con la app Smart Life. No necesitas cuenta de desarrollador.

### 3. Agregar el aire Gree (Ewpe Smart)
*Agregar integración → **Gree Climate***. Lo descubre solo en la red local
(el aire tiene que estar ya configurado en el Wi‑Fi con Ewpe Smart).
- El interruptor **Salud** viene desactivado por defecto: actívalo en la página de la entidad si lo quieres ver.
- Turbo y "Calef. 8°C" aparecen como *presets* (boost / away); la app ya los traduce.

### 4. Ordenar por habitaciones
*Ajustes → Áreas*: crea **Estacionamiento, Patio, Pieza Benja, Living** y asigna cada dispositivo.
La app usa esas áreas como pestañas.

### 5. Crear el token para la app
Tu perfil (abajo a la izquierda) → **Seguridad** → *Tokens de acceso de larga duración* → **Crear token**. Cópialo.

### 6. Publicar la app dentro de Home Assistant (recomendado)
Así la app y Home Assistant comparten dirección y no hay problemas de CORS:

```bash
npm run build
```
Copia el contenido de `dist/` a la carpeta `config/www/casa/` de Home Assistant
(con el complemento *Samba share* o *File editor*). Luego en el iPhone abre:

```
http://homeassistant.local:8123/local/casa/index.html
```

Toca ⚙️ en la app, pega el token, **Guardar y conectar**.
Después en Safari: **Compartir → Añadir a pantalla de inicio**. Listo, queda como una app más.

> Si prefieres servir la app desde otro sitio, agrega su dirección a `http: cors_allowed_origins`
> en `configuration.yaml` de Home Assistant.

### Despliegue en el homelab (Docker + casa.local)

`deploy/homelab/` tiene la configuración que corre hoy en el homelab (Ubuntu):

| Archivo | Para qué |
|---|---|
| `docker-compose.yml` | Home Assistant en Docker (red del host, para descubrir el aire Gree y Tuya en la LAN) y `casa-api` |
| `casa-api/` | Servidor de privacidad: consentimientos y análisis anónimo en SQLite (puerto 8125) |
| `mdns/casa-mdns.sh` | Publica `casa.local` con la IP actual del homelab (`avahi-publish`) |
| `mdns/casa-mdns.service` | Servicio systemd que mantiene ese nombre publicado (como `nobody`; con `DynamicUser` falla por D-Bus) |

Instalación desde cero (en el homelab, con esta carpeta copiada en `~/homeassistant`):

```bash
sudo apt-get install -y docker.io docker-compose-v2 avahi-daemon avahi-utils
sudo usermod -aG docker $USER
mkdir -p ~/homeassistant/casa-api-data   # base de datos de casa-api (dueño: tu usuario, uid 1000)
cd ~/homeassistant && sudo docker compose up -d --build

sudo install -m 755 mdns/casa-mdns.sh /usr/local/bin/casa-mdns.sh
sudo install -m 644 mdns/casa-mdns.service /etc/systemd/system/casa-mdns.service
sudo systemctl daemon-reload && sudo systemctl enable --now avahi-daemon casa-mdns
```

Publicar una versión nueva de la app:

```bash
npm run build
scp -r dist/. pelaoql@casa.local:homeassistant/config/www/casa/
```

La app queda en `http://casa.local:8123/local/casa/index.html` (solo dentro del Wi‑Fi de casa).

> Si Gree Climate no encuentra el aire en la primera búsqueda, reinicia Home Assistant
> (`docker restart homeassistant`) para que vuelva a buscar.

### Privacidad y cookies

La app pregunta la primera vez qué permites, con **Rechazar** y **Aceptar todo** igual de visibles
(RGPD y Ley 21.719 de Chile). Todo se puede cambiar después en la pestaña **Privacidad**.

| Categoría | Qué guarda | Dónde | Cuánto tiempo |
|---|---|---|---|
| Necesarias | Dirección y token de HA, identificador aleatorio del dispositivo, decisión de cookies | El dispositivo | Hasta que los borres |
| Preferencias | Última pestaña y habitación | El dispositivo | Hasta que retires el permiso |
| Análisis | Nombres de eventos de uso (`device_toggle`, `tab_home`…) con fecha | `casa-api` (SQLite en el homelab) | 90 días |
| Consentimientos | Cada decisión (versión de la política, elecciones, fecha) | `casa-api` | La vigente siempre; las anteriores 2 años |

No se guardan IPs, user agent, nombres de dispositivos ni de la casa. El servidor **hace cumplir** el
consentimiento: sin «Análisis» aceptado rechaza los eventos (403). Desde la pestaña Privacidad se puede
descargar todo en JSON (acceso y portabilidad), borrarlo del servidor (supresión), borrar los datos del
dispositivo y purgar el historial de Home Assistant (`recorder.purge`).

API de `casa-api` (solo acepta peticiones desde los orígenes de `ALLOWED_ORIGINS`):

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/health` | Estado |
| POST | `/api/consents` | Registrar una decisión |
| POST | `/api/events` | Evento de análisis (403 sin consentimiento) |
| GET | `/api/subjects/:id` | Exportar los datos de un dispositivo |
| DELETE | `/api/subjects/:id` | Borrar los datos de un dispositivo |
| GET | `/api/stats?days=30` | Estadísticas agregadas, sin identificadores |

Pruebas del servidor (Node 24, sin dependencias): `npm run test:api`.

Al cambiar la política, actualiza `POLICY_VERSION` en `src/privacy/consent.ts`: la app vuelve a pedir el consentimiento.

### Fuera de casa
Por defecto solo funciona en tu Wi‑Fi. Para usarla desde la calle: Home Assistant Cloud (Nabu Casa),
Tailscale o un túnel de Cloudflare. Usa siempre HTTPS si la expones a internet.

## Estructura

```
src/
  backend/homeAssistant.ts  conexión WebSocket con Home Assistant
  backend/demo.ts           dispositivos simulados (modo demo)
  model.ts                  agrupa entidades en habitaciones y aparatos
  labels.ts                 traducciones (modos del aire, velocidades…)
  automations/              cuentas atrás, horarios y automatizaciones (se guardan en Home Assistant)
  privacy/                  consentimiento, datos del dispositivo y cliente de casa-api
  components/               interfaz (Liquid Glass): tarjetas, hojas, automatizaciones, privacidad
deploy/homelab/casa-api/    servidor de privacidad (Node + SQLite) y sus pruebas
scripts/make-icons.mjs      genera los iconos (npm run icons)
```

El token se guarda solo en el navegador del dispositivo (localStorage), nunca en el código.
