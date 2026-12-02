#!/bin/sh
set -eu
# Run from a complete release directory: dist/, server/, deploy/, sciverse-server.
release=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
base=$(dirname "$(dirname "$release")")
if [ -f "$base/runtime.env" ]; then
  set -a
  . "$base/runtime.env"
  set +a
fi
mkdir -p "$base/data"
docker network inspect sciverse-net >/dev/null 2>&1 || docker network create sciverse-net
if docker container inspect sciverse-api >/dev/null 2>&1; then docker stop sciverse-api; docker rm sciverse-api; fi
if docker container inspect sciverse-web >/dev/null 2>&1; then docker stop sciverse-web; docker rm sciverse-web; fi
docker run -d --name sciverse-api --restart unless-stopped --network sciverse-net \
  --user 1000:1000 --cap-drop ALL --security-opt no-new-privileges \
  --read-only --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  -e SCIVERSE_BIND_ADDR=0.0.0.0:3001 -e SCIVERSE_DATABASE_PATH=/data/sciverse.db \
  -e "SCIVERSE_ALLOWED_ORIGINS=${SCIVERSE_ALLOWED_ORIGINS:-http://192.168.31.164:8088}" \
  -e "SCIVERSE_COOKIE_SECURE=${SCIVERSE_COOKIE_SECURE:-0}" \
  -v "$base/data:/data" -v "$release/sciverse-server:/app/sciverse-server:ro" \
  -w /app rust:1-slim-bookworm /app/sciverse-server
docker run -d --name sciverse-web --restart unless-stopped --network sciverse-net \
  --security-opt no-new-privileges -p 8088:80 \
  -v "$release/dist:/usr/share/nginx/html:ro" \
  -v "$release/deploy/nginx.conf:/etc/nginx/conf.d/default.conf:ro" nginx:alpine
printf 'SciVerse is listening on port 8088. Persistent data: %s/data\n' "$base"
