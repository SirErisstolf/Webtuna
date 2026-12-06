# Tuna de la Universidad de Concepción

Sitio de la Tuna UdeC (tunaudec.cl) con administración para videos, cancionero,
descargas, fotos, textos (Historia, Nosotros) y datos de contacto.

- **Servidor:** Express (`server/`), páginas generadas en el servidor, compatible con Node 10.
- **Contenido:** `data/` (listas JSON, páginas en Markdown y archivos subidos en `data/uploads/`).
- **Admin:** `/admin`, una contraseña compartida (archivo `.adminkey` o variable `ADMIN_KEY`).
- `legacy/` guarda el sitio AngularJS anterior (udec.cl/~webtuna); `scripts/import-legacy.js` migró su contenido.

## Local

```
npm install
npm run local      # http://localhost:3002, admin sin contraseña
npm start          # con contraseña (.adminkey)
```

## Publicar

```
./deploy.sh              # solo código; no toca el contenido del sitio
./deploy.sh --pull-data  # baja el contenido del sitio a data/ (luego commit)
./deploy.sh --with-data  # sube data/ completo (primer deploy)
```

Configuración FTP en `.ftpconfig` (ver encabezado de `deploy.sh`).
En cPanel → Setup Node.js App: raíz de la app = `FTP_REMOTE_PATH`, archivo de inicio `server/index.js`,
dominio tunaudec.cl, y "Run NPM Install" tras el primer deploy.
