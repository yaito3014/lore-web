#!/bin/sh
# Run the dev servers against kaguya's loreserver and kaguya-auth. kaguya-auth
# has no published port, so both are reached through an SSH tunnel to their
# containers. The OIDC issuer and client ID come from kaguya's .env.
# Sign-in returns to http://localhost:5173/auth/callback, which must be
# registered at the OIDC provider.
#
#   KAGUYA_SSH  ssh destination of the VPS        (default: kaguya)
#   KAGUYA_DIR  kaguya checkout on the VPS        (default: /home/ubuntu/kaguya)
set -eu

ssh_host=${KAGUYA_SSH:-kaguya}
kaguya_dir=${KAGUYA_DIR:-/home/ubuntu/kaguya}
auth_port=18080
lore_port=18337
root=$(cd "$(dirname "$0")/.." && pwd)

remote() {
    # shellcheck disable=SC2029 # the remote command is meant to be built here
    ssh "$ssh_host" "cd '$kaguya_dir' && $1"
}

container_ip() {
    ip=$(remote "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' \$(docker compose ps -q $1)")
    ip=${ip%% *}
    [ -n "$ip" ] || { echo "error: no running $1 container on $ssh_host" >&2; exit 1; }
    echo "$ip"
}

# Read like kaguya's ops/update.sh does: literally, with one pair of single
# quotes stripped.
env_value() {
    val=$(remote "sed -n 's/^$1=//p' .env")
    case $val in
        \'*\') val=${val#\'}; val=${val%\'} ;;
    esac
    [ -n "$val" ] || { echo "error: $1 is not set in $kaguya_dir/.env" >&2; exit 1; }
    echo "$val"
}

auth_ip=$(container_ip auth)
lore_ip=$(container_ip lore)
issuer=$(env_value OIDC_ISSUER)
client_id=$(env_value LORE_OIDC_CLIENT_ID)

work=$(mktemp -d)
sock=$work/ssh
pids=
cleanup() {
    # shellcheck disable=SC2086 # pids is a list
    [ -z "$pids" ] || kill $pids 2>/dev/null || true
    [ ! -S "$sock" ] || ssh -S "$sock" -O exit "$ssh_host" 2>/dev/null || true
    rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

ssh -f -N -M -S "$sock" -o ExitOnForwardFailure=yes \
    -L "127.0.0.1:$auth_port:$auth_ip:8080" \
    -L "127.0.0.1:$lore_port:$lore_ip:41337" \
    "$ssh_host"

cd "$root"
# These start the dev:server and dev:web commands without npm run, which does
# not pass signals on to them. The backend holds real sessions, so it listens
# on loopback only.
LORE_WEB_OIDC_ISSUER=$issuer \
LORE_WEB_CLIENT_ID=$client_id \
LORE_WEB_REDIRECT_URI=http://localhost:5173/auth/callback \
LORE_WEB_AUTH_GRPC=http://127.0.0.1:$auth_port \
LORE_WEB_LORE_GRPC=http://127.0.0.1:$lore_port \
LORE_WEB_LISTEN=127.0.0.1:8090 \
    node --watch src/server/main.ts &
pids=$!
# In the background too, so that a signal reaches the traps above while we wait.
node_modules/.bin/vite &
pids="$pids $!"
wait $!
