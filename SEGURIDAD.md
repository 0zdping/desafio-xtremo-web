# Seguridad de la web (Seguridad 3.0, 2026-12-19)

Resumen de cómo está protegida la web y por qué. Si cambias algo de esto, actualiza este archivo.

## Sesiones
- Cookie `__Host-dx_sesion`: `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, sin `Domain`. El prefijo
  `__Host-` impide que un subdominio la pise.
- En D1 (`sesiones`, migración 0025) solo está el **sha256 del id**: con un volcado de la base de datos
  no se puede usar ninguna sesión. Antes vivían en KV con el id en claro.
- Caducidad absoluta de 30 días y cierre a los 7 días sin uso. Cada login estrena id y cierra la
  sesión anterior de ese navegador. Confirmar la passkey también cambia el id (fijación de sesión).
- Cada usuario ve sus sesiones (navegador, país, fechas) y puede cerrarlas: Panel > Seguridad.
- El token de Discord se revoca justo después del login: no queda ningún token de Discord vivo.
- Las sesiones de antes de 0025 dejan de valer: toca volver a entrar una vez.

## CSRF y origen
- Token CSRF sincronizado y **ligado a la sesión** (`sesiones.csrf`), comparado en tiempo constante.
  Antes era una cookie de doble envío sin firmar.
- `functions/api/_middleware.js` rechaza cualquier escritura con cookie de sesión que no venga de
  este mismo origen (`Sec-Fetch-Site`, o `Origin` si falta). Ni subdominios.
- Respuestas con sesión: `Cache-Control: private, no-store`. Cerrar sesión manda `Clear-Site-Data`.

## Passkey obligatoria para el staff
- Cualquier rango de staff/equipo (no Creador) necesita confirmar su passkey en esa sesión cada
  12 horas para el panel, Dev Zone, sanciones y el Staff del launcher (`backend/lib/mfa.js`).
- Borrar y los permisos peligrosos (rangos, sorteo, sanciones, equipo, juego limpio) piden passkey
  de los últimos 10 minutos.
- Primera passkey: los owners la crean directamente; el resto con un **código de alta** de un solo
  uso (24 h) que da un owner en Panel > Seguridad. Con el Discord robado no se puede registrar una.
- Verificación propia sin dependencias (`backend/lib/webauthn.js`): reto de un solo uso por sesión,
  origen y rpId exactos, presencia + verificación del usuario obligatorias, ES256/EdDSA/RS256,
  contador contra clones. Solo se guarda la clave pública.
- Un owner puede **reiniciar** el acceso de alguien (dispositivo perdido o cuenta comprometida):
  quita sus passkeys y cierra sus sesiones de la web y del launcher.
- Cambiar los rangos de alguien obliga a sus sesiones a confirmar la passkey otra vez.
- Staff del launcher: se abre si la persona confirmó su passkey en la web en las últimas 12 h.
  Responde 403 (no 401): el launcher borra su sesión al recibir un 401.

## Launcher
- Sesiones con el sha256 del token; ahora caducan a los 90 días sin uso.
- Billetes firmados Ed25519 de 60 s; peticiones del proxy firmadas con Ed25519 (ver `launcher.js`).

## Cabeceras (`frontend/_headers`)
- CSP solo de este dominio (más avatares de Discord, renders de skins, YouTube y MEDIA). Fuentes,
  marked, DOMPurify 3.5.1 y Quill 2.0.3 se sirven desde aquí: sin Google Fonts ni cdnjs.
- `base-uri 'none'`, `object-src 'none'`, `frame-ancestors 'none'`, `upgrade-insecure-requests`.
- COOP `same-origin`, `Origin-Agent-Cluster`, Permissions-Policy cerrada (passkeys solo aquí), HSTS.
- `/launcher` tiene la CSP de DX TV (Twitch). Antes no la tenía y el reproductor salía bloqueado.
- `/.well-known/security.txt` para avisar de fallos.
- Web 3.0 (2026-12-20), páginas públicas: `style-src 'self'` (ni `<style>` ni hojas de fuera; solo
  atributos `style="..."` con `style-src-attr`) y Trusted Types (`require-trusted-types-for 'script'`).
  `js/tt.js` crea la política por defecto: todo el HTML que se mete desde JS pasa por DOMPurify y los
  scripts y workers solo pueden venir de `/js/` (más el reproductor de Twitch en DX TV).
  Las filas de tabla y las piezas de SVG sueltas se envuelven en su contenedor antes de limpiarlas
  (si no, DOMPurify las descartaba en silencio).
- Panel 3.0 (2026-12-20): el panel y Dev Zone tienen ya la misma CSP estricta y Trusted Types que la web
  pública. Allí (`<html data-panel>`) la política no aplica la protección de DOMPurify contra el
  "clobbering", porque sus formularios usan nombres como `name="title"`; el HTML lo genera el panel.

## Racha diaria (Web 3.0)
- `POST /api/racha` con sesión + CSRF, límite de 6 por minuto, una escritura al día por persona.
- Hay que estar inscrito, en el Discord y sin descalificar. El día es el de Madrid, calculado en el
  servidor (cambiar la hora del ordenador no sirve de nada).
- La escritura comprueba el `ultimo_dia` anterior (`WHERE racha.ultimo_dia IS ?`): dos pestañas
  reclamando a la vez no suman dos días.

## Pendiente (decisiones del organizador o fases siguientes)
- Quitar también `style-src-attr 'unsafe-inline'` (hay unos 150 `style="..."` en las plantillas del panel).
- HSTS `preload`: difícil de deshacer, afecta a todos los subdominios. Sin activar a propósito.
- Device Bound Session Credentials (Chrome 146+ en Windows): atar la cookie al TPM del equipo.
- Endurecer el launcher (fuses de Electron, permisos) en su fase.
