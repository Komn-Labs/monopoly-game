#!/usr/bin/env bash
# Makes the key that signs the Android app, once, for the owner (docs/ANDROID.md).
# Needs only openssl, which Linux, a Mac and Git Bash on Windows have.
# Nothing is written inside this project, and nothing is sent anywhere.
set -euo pipefail
umask 077
folder="${1:-$HOME/spinit-android-key}"
if [ -e "$folder" ]; then
  echo "$folder is there already. A second key can't update the app the first one signed, so nothing was changed." >&2
  exit 1
fi
mkdir -p "$folder"
password="$(openssl rand -hex 24)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# 10,000 days: Google Play wants a key that lasts past October 2033.
MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:4096 -sha256 -days 10000 -nodes -subj "/CN=Komn Labs/O=Komn Labs/C=LK" \
  -keyout "$work/key.pem" -out "$work/certificate.pem" 2>/dev/null
KEY_PASSWORD="$password" openssl pkcs12 -export -name spinit -inkey "$work/key.pem" -in "$work/certificate.pem" \
  -passout env:KEY_PASSWORD -out "$folder/spinit.keystore"
openssl base64 -A -in "$folder/spinit.keystore" > "$folder/ANDROID_KEYSTORE_BASE64.txt"
printf '%s' "$password" > "$folder/ANDROID_KEYSTORE_PASSWORD.txt"
cat <<DONE
Made in $folder:
  ANDROID_KEYSTORE_BASE64.txt     the GitHub secret of that name
  ANDROID_KEYSTORE_PASSWORD.txt   the GitHub secret of that name
  spinit.keystore                 the key itself
Copy the whole folder somewhere safe (a password manager or a USB stick). Never commit or send it.
DONE
