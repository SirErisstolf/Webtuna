#!/bin/bash
# Deploys tunaudec.cl over FTP (cPanel Node.js app). The content (data/: the
# JSON lists, the text pages and the uploaded PDFs, MP3s and photos) is edited
# on the live site through /admin, so by default this script never touches it.
#
#   ./deploy.sh              code only; the live content is left as is
#   ./deploy.sh --with-data  code, and the local data/ is uploaded over the live
#                            one. Use it for the first deploy, or after a
#                            --pull-data when nobody edited the live site since.
#   ./deploy.sh --pull-data  no deploy: download the live data/ into data/
#                            (do this before committing content changes to git)
#
# Every run first backs up the live JSON and pages to backups/live-<date>/ and
# keeps a copy of the live uploads in backups/uploads/ (not in git).
#
# .ftpconfig (not in git):
#   FTP_HOST=ftp.tunaudec.cl
#   FTP_USER=...
#   FTP_PASS=...
#   FTP_REMOTE_PATH=/tunaudec     # the Node app root set up in cPanel

set -e
cd "$(dirname "$0")"

if [ ! -f .ftpconfig ]; then
    echo "Error: falta .ftpconfig (ver el encabezado de este script)"
    exit 1
fi
if [ ! -f .adminkey ]; then
    echo "Error: falta .adminkey (una línea con la contraseña del admin)"
    exit 1
fi

MODE=code
case "$1" in
    "") ;;
    --with-data) MODE=data ;;
    --pull-data) MODE=pull ;;
    *) echo "Uso: ./deploy.sh [--with-data | --pull-data]"; exit 1 ;;
esac

source .ftpconfig

# The lftp scripts hold the password: private temp files, always removed
SCRIPT=$(mktemp -t tuna_deploy)
trap 'rm -f "$SCRIPT"' EXIT

connect() {
    cat > "$SCRIPT" << EOF
set ftp:ssl-allow no
set net:timeout 15
set net:max-retries 2
set net:reconnect-interval-base 5
open -u $FTP_USER,$FTP_PASS $FTP_HOST
cd $FTP_REMOTE_PATH || exit 1
EOF
}

# 1. Back up the live content (skipped on the very first deploy: nothing there)
BACKUP="backups/live-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP" backups/uploads
connect
cat >> "$SCRIPT" << EOF
mirror --exclude-glob .DS_Store --exclude ^uploads/ ./data $BACKUP
mirror --exclude-glob .DS_Store ./data/uploads backups/uploads
bye
EOF
echo "💾 Respaldando el contenido del sitio en $BACKUP ..."
if ! lftp -f "$SCRIPT" > /dev/null 2>&1; then
    if [ "$MODE" = data ]; then
        echo "ℹ️  No hay contenido en el servidor todavía (primer deploy)"
    else
        echo "❌ No se pudo respaldar el contenido; no se subió nada"
        exit 1
    fi
fi

if [ "$MODE" = pull ]; then
    LOCAL_BACKUP="backups/local-$(date +%Y%m%d-%H%M%S)"
    cp -R data "$LOCAL_BACKUP"
    echo "💾 Contenido local anterior guardado en $LOCAL_BACKUP"
    connect
    echo "mirror --delete --exclude-glob .DS_Store ./data ./data" >> "$SCRIPT"
    echo "bye" >> "$SCRIPT"
    lftp -f "$SCRIPT"
    echo "✅ Contenido del sitio copiado en data/ (revisa con git status)"
    exit 0
fi

echo "🚀 Subiendo a $FTP_HOST ..."
if [ "$MODE" = data ]; then
    echo "⚠️  Incluye data/: el contenido del sitio se reemplaza por el local"
    DATA_CMD="mirror --reverse --delete --verbose --exclude-glob .DS_Store --exclude-glob *.tmp ./data ./data"
else
    echo "ℹ️  Solo código: el contenido del sitio (data/) no se toca"
    DATA_CMD=""
fi

connect
cat >> "$SCRIPT" << EOF
mirror --reverse --delete --verbose --exclude-glob .DS_Store ./public ./public
mirror --reverse --delete --verbose --exclude-glob .DS_Store ./server ./server
$DATA_CMD
put package.json
put package-lock.json
put .adminkey

# Restart the Node app (Passenger watches tmp/restart.txt)
mkdir -p -f tmp
put /dev/null -o tmp/restart.txt
bye
EOF

if ! lftp -f "$SCRIPT"; then
    echo "❌ Falló el deploy"
    exit 1
fi

# Restart the app so it runs the new code (logs in with .adminkey)
SITE_URL="${SITE_URL:-https://tunaudec.cl}"
COOKIES=$(mktemp -t tuna_cookies)
trap 'rm -f "$SCRIPT" "$COOKIES"' EXIT
KEY_JSON=$(node -e 'process.stdout.write(JSON.stringify({key: require("fs").readFileSync(".adminkey", "utf8").trim()}))')
if curl -fsS -c "$COOKIES" -H 'Content-Type: application/json' -d "$KEY_JSON" "$SITE_URL/api/login" > /dev/null &&
   curl -fsS -b "$COOKIES" -X POST "$SITE_URL/api/admin/restart" > /dev/null; then
    sleep 2
    UPTIME=$(curl -fsS "$SITE_URL/api/health" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).uptime))')
    echo "✅ Listo: la app se reinició (uptime ${UPTIME}s)"
else
    echo "⚠️  Subido, pero no se pudo reiniciar la app: reiníciala en cPanel (Setup Node.js App → Restart)"
fi
