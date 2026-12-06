#!/bin/sh
# Automatic updates (docs/operations/deployment.md#automatic-updates). Runs on the host as root,
# started by systemd (judge26-update.path) whenever the update webhook (docker/update-webhook.mjs)
# leaves a request in update-requests/. The installer sets it up when AUTO_UPDATE=1.
#
# The request says nothing but "check": this script asks GitHub for the latest release, waits
# until its images are published (they take a while to build after the tag is pushed), then runs
# that release's installer, which takes a backup first and upgrades.
#
#   AUTO_UPDATE=1 in .env   enables it; set AUTO_UPDATE=0 to pause (e.g. on competition days)
#   UPDATE_WAIT_MINUTES     how long to wait for the images (default 120)
#   JUDGE26_DIR             installation directory (default: the one above this script)
#   JUDGE26_SOURCE          for tests, like the installer: base URL or directory of the repository

set -eu

REPO=JesseB0rn/Judge26
IMAGE_REPO=ghcr.io/jesseb0rn/judge26
MAIL_RELAY_IMAGE_REPO=ghcr.io/jesseb0rn/judge26-mail-relay

log() { printf '%s\n' "$*"; }
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

dir=${JUDGE26_DIR:-$(cd "$(dirname "$0")/.." && pwd)}
cd "$dir" || die "no installation in $dir"
[ -f .env ] || die "no .env in $dir"

get_env() { sed -n "s/^$1=//p" .env | tail -n 1; }
fetch_stdout() {
  if command -v curl >/dev/null 2>&1; then curl -fsSL --retry 3 "$1"; else wget -q -O - "$1"; fi
}
latest_version() {
  fetch_stdout "https://api.github.com/repos/$REPO/releases/latest" 2>/dev/null |
    sed -n 's/.*"tag_name": *"v\{0,1\}\([^"]*\)".*/\1/p' | head -n 1
}
is_version() { printf '%s' "$1" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; }
newer() { # newer <a> <b>: a is a later version than b
  [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -n 1)" = "$1" ]
}
published() { docker manifest inspect "$1" >/dev/null 2>&1; }

# Take every pending request: deliveries that arrive while this runs start it again afterwards.
for request in update-requests/*; do
  [ -e "$request" ] || continue
  log "Request: $(basename "$request")"
  rm -f "$request"
done

if [ "$(get_env AUTO_UPDATE)" != 1 ]; then
  log "AUTO_UPDATE is not 1 in $dir/.env: no update."
  exit 0
fi

current=$(get_env APP_VERSION)
latest=$(latest_version)
is_version "$latest" || die "could not determine the latest release (got '$latest')"
if ! is_version "$current"; then
  log "Installed version '$current' is not a release: automatic updates only upgrade releases."
  exit 0
fi
if ! newer "$latest" "$current"; then
  log "Judge26 $current is up to date (latest release: $latest)."
  exit 0
fi

# The release can be published before the release workflow has pushed the images.
images="$IMAGE_REPO:$latest"
case ",$(get_env COMPOSE_PROFILES)," in *,mail-oauth,*) images="$images $MAIL_RELAY_IMAGE_REPO:$latest" ;; esac
deadline=$(($(date +%s) + ${UPDATE_WAIT_MINUTES:-120} * 60))
for image in $images; do
  until published "$image"; do
    [ "$(date +%s)" -lt "$deadline" ] ||
      die "$image was not published within ${UPDATE_WAIT_MINUTES:-120} minutes; not updating."
    log "Waiting for $image to be published …"
    sleep 30
  done
  log "Published: $image"
done

# Paused while waiting?
if [ "$(get_env AUTO_UPDATE)" != 1 ]; then
  log "AUTO_UPDATE was turned off while waiting: no update."
  exit 0
fi

# The installer of the new release: it may know steps the installed one does not.
installer=$(mktemp)
trap 'rm -f "$installer"' EXIT
source=${JUDGE26_SOURCE:-https://raw.githubusercontent.com/$REPO/v$latest}
case $source in
  http://* | https://*) fetch_stdout "$source/scripts/install.sh" >"$installer" || die "could not download the installer of $latest" ;;
  *) cp "$source/scripts/install.sh" "$installer" ;;
esac

log "Updating Judge26 $current → $latest"
# REQUIRE_BACKUP: no upgrade (and no migrations) without a backup to roll back to.
JUDGE26_DIR=$dir JUDGE26_VERSION=$latest NONINTERACTIVE=1 INSTALL_DOCKER=0 REQUIRE_BACKUP=1 \
  sh "$installer"
