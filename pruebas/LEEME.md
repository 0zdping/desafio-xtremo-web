# Pruebas de la web

    node --test "pruebas/*.test.mjs"

Tardan unos 2 segundos. No hay que instalar nada (Node 24 o más nuevo), no usan la red y no tocan
producción: ejecutan las Functions de verdad contra una base de datos en memoria hecha con las
migraciones de `backend/migrations`.

| Archivo | Qué comprueba |
|---|---|
| `inscripcion` | apuntarse, invitar, papeletas, borrar los datos, descalificados |
| `sesion` | entrar con Discord, caducidad, CSRF, cerrar sesiones |
| `tienda` | cesta, avisos firmados de Tebex, pases, reembolsos, regalos, roles |
| `jugador` | racha, salmones, lo que pide el launcher, estadísticas |
| `permisos` | recorre TODAS las rutas del panel: nadie entra sin rango ni sin passkey |
| `paginas` | enlaces e imágenes que existen, menú igual en todas, nada privado a la vista |

Para que pasen solas antes de cada subida (una vez por ordenador):

    git config core.hooksPath pruebas/ganchos

Lo que no cubren: el limpiador de HTML de los anuncios (`sanitizeHtml.js` usa `HTMLRewriter`, que solo
existe en Cloudflare). Para lo que se ve en el navegador:

## Ver la web entera en local, con sesión

    node pruebas/servidor.mjs 8790 Owner

Sirve la web completa con datos inventados y te deja dentro con el rango que digas (`Owner`, `Admin`, `Mod`,
`Developer`, `Creador`, `jugador` o `nadie`). No toca producción. El TOKEN que imprime vale solo ahí, y sirve para
abrir el launcher contra ella (`DX_WEB` y `DX_PRUEBA_TOKEN`).

    node pruebas/recorrer.mjs capturas 390x844 http://localhost:8790 /jugador /admin#tienda

Abre esas páginas con Edge sin ventana, guarda una captura de cada una y apunta errores de código, textos cortados,
imágenes rotas y botones sin nombre. El launcher tiene el suyo en `dx-launcher/pruebas/recorrer.mjs`.
