#!/usr/bin/env bash
# Deploy the committed backend to the configured Aeza VPS. SSH handles authentication.
set -euo pipefail

if [[ ${1:-} != --apply ]]; then
    repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
    target=${1:-root@45.92.143.94}
    if [[ $# -gt 1 || $target == -* ]]; then
        echo "Usage: $0 [ssh-host]" >&2
        exit 2
    fi
    git -C "$repo" diff --quiet HEAD -- backend content.js || {
        echo 'Commit the backend and catalog changes before deploying.' >&2
        exit 1
    }
    git -C "$repo" archive HEAD backend content.js | ssh "$target" 'set -eu
        stage=$(mktemp -d)
        trap '\''rm -rf -- "$stage"'\'' EXIT
        tar -xf - -C "$stage"
        cd "$stage"
        bash backend/deploy.sh --apply'
    exit
fi

app=/opt/brusnikin
db=/var/lib/brusnikin/site.sqlite3
nginx_conf=/etc/nginx/conf.d/brusnikin.conf
units=/etc/systemd/system
exec 9>/run/lock/brusnikin-deploy.lock
flock -n 9 || { echo 'Another deployment is running.' >&2; exit 1; }

# This deploy updates the existing server. Fail before changing it if provisioning is incomplete.
for file in "$db" /etc/brusnikin/{admin,backup}.env /etc/letsencrypt/live/brusnikin-api/fullchain.pem; do
    [[ -s $file ]] || { echo "Missing server file: $file" >&2; exit 1; }
done
test -x "$app/venv/bin/python"
test -x "$app/certbot/bin/certbot"
/usr/bin/python3 -m compileall -q backend
(cd backend && ADMIN_SESSION_KEY=preflight /usr/bin/python3 -c 'from api import app; app.jinja_env.get_template("admin.html")')

# Preserve the previous versions of every deployed file until the health checks pass.
previous=$(mktemp -d)
sources=(backend/*.py backend/*.sql backend/templates/*.html backend/requirements.txt content.js backend/*.service backend/*.timer backend/api.nginx)
targets=()
for src in "${sources[@]}"; do
    case "$src" in
        *.service|*.timer) dst="$units/${src##*/}" ;;
        *.nginx) dst=$nginx_conf ;;
        *) dst="$app/${src#backend/}" ;;
    esac
    targets+=("$dst")
    if [[ -f $dst ]]; then cp --parents -p "$dst" "$previous"; fi
done

finish() {
    result=$?
    trap - EXIT
    if (( result != 0 )); then
        echo 'Deployment failed. Restoring previous service files.' >&2
        for dst in "${targets[@]}"; do
            if [[ -f "$previous$dst" ]]; then cp -p "$previous$dst" "$dst"; else rm -f -- "$dst"; fi
        done
        systemctl daemon-reload
        systemctl restart brusnikin-api
        nginx -t && systemctl reload nginx
    fi
    rm -rf -- "$previous"
    exit "$result"
}
trap finish EXIT

"$app/venv/bin/python" -m pip install --disable-pip-version-check -q -r backend/requirements.txt
for i in "${!sources[@]}"; do
    install -D -m 0644 "${sources[i]}" "${targets[i]}"
done
nginx -t
runuser -u brusnikin -- /usr/bin/python3 "$app/import_schedule.py" "$db" "$app/content.js"
runuser -u brusnikin -- /usr/bin/python3 - "$db" "$app/request_receipts.sql" <<'PY'
import sqlite3
import sys
from pathlib import Path
with sqlite3.connect(Path(sys.argv[1]).as_uri() + "?mode=rw", uri=True) as db:
    db.executescript("BEGIN IMMEDIATE;\n" + Path(sys.argv[2]).read_text() + "\nCOMMIT;")
PY
systemctl daemon-reload
systemctl enable --now brusnikin-api.service brusnikin-backup.timer brusnikin-cert.timer
systemctl restart brusnikin-api
systemctl reload nginx
api=https://45.92.143.94
curl -fsS --retry 5 --retry-connrefused --max-time 10 "$api/api/performances" |
    /usr/bin/python3 -c 'import json,sys; data=json.load(sys.stdin); sys.exit(0 if isinstance(data,list) else 1)'
curl -fsSL --max-time 10 "$api/admin/" | grep 'name="password"' >/dev/null
systemctl is-active brusnikin-api brusnikin-backup.timer brusnikin-cert.timer
echo 'Deployment verified.'
