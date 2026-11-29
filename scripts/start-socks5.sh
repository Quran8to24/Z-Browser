#!/bin/sh
set -eu

: "${SOCKS_USERNAME:=proxyuser}"
: "${SOCKS_BIND_HOST:=127.0.0.1}"
: "${SOCKS_EXTERNAL_INTERFACE:=eth0}"

case "$SOCKS_USERNAME" in
  *[!a-zA-Z0-9_.-]*|'')
    echo "SOCKS_USERNAME may contain only letters, digits, dot, underscore, and dash" >&2
    exit 1
    ;;
esac

case "$SOCKS_BIND_HOST" in
  *[!0-9.]*|'')
    echo "SOCKS_BIND_HOST must be an IPv4 address" >&2
    exit 1
    ;;
esac

case "$SOCKS_EXTERNAL_INTERFACE" in
  *[!a-zA-Z0-9_.:-]*|'')
    echo "SOCKS_EXTERNAL_INTERFACE contains invalid characters" >&2
    exit 1
    ;;
esac

if [ ! -r /run/secrets/socks_password ]; then
  echo "Missing Docker secret: /run/secrets/socks_password" >&2
  exit 1
fi

SOCKS_PASSWORD=$(cat /run/secrets/socks_password)
if [ -z "$SOCKS_PASSWORD" ] || [ "$(printf '%s' "$SOCKS_PASSWORD" | wc -l)" -ne 0 ]; then
  echo "SOCKS password must be non-empty and on one line" >&2
  exit 1
fi

if ! getent passwd "$SOCKS_USERNAME" >/dev/null; then
  useradd --no-create-home --shell /usr/sbin/nologin "$SOCKS_USERNAME"
fi

PASSWORD_HASH=$(printf '%s' "$SOCKS_PASSWORD" | openssl passwd -6 -stdin)
unset SOCKS_PASSWORD
usermod --password "$PASSWORD_HASH" "$SOCKS_USERNAME"
unset PASSWORD_HASH

sed \
  -e "s|@SOCKS_BIND_HOST@|$SOCKS_BIND_HOST|g" \
  -e "s|@SOCKS_EXTERNAL_INTERFACE@|$SOCKS_EXTERNAL_INTERFACE|g" \
  /etc/danted.conf.template > /etc/danted.conf

exec /usr/sbin/danted -f /etc/danted.conf