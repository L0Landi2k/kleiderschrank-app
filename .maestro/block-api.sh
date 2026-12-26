#!/bin/sh
# Rauchtest ohne KI-Kosten (Andreas, 13.12.2026): Der Emulator erreicht unseren Server nicht.
# Die App läuft dann wie offline (kein Konto, keine Anpassung, keine Anprobe).
# Auch der Update-Server von Expo ist gesperrt: Sonst lädt die App beim Start den neuesten Stand von main
# nach, und der Test prüft den statt der gebauten APK (26.12.2026, Lauf 51966280921).
# Schlägt eine Sperre fehl, bricht der Lauf ab, statt Geld auszugeben (der Workflow ruft das vor Maestro auf).
set -u

block() {
  HOST=$1
  IPS4=$(getent ahostsv4 "$HOST" | awk '{print $1}' | sort -u)
  IPS6=$(getent ahostsv6 "$HOST" | awk '{print $1}' | grep ':' | sort -u)
  [ -n "$IPS4" ] || { echo "::error::Adresse $HOST nicht auflösbar, Rauchtest abgebrochen"; exit 1; }
  for ip in $IPS4; do
    adb shell iptables -I OUTPUT -d "$ip" -j REJECT || { echo "::error::iptables-Sperre fehlgeschlagen"; exit 1; }
  done
  for ip in $IPS6; do adb shell ip6tables -I OUTPUT -d "$ip" -j REJECT || true; done
  # Zusätzlich über den Namen im TLS-Handshake, falls der Emulator andere Adressen bekommt (wenn der Kernel es kann).
  adb shell iptables -I OUTPUT -p tcp --dport 443 -m string --string "$HOST" --algo bm -j REJECT || true
  adb shell ip6tables -I OUTPUT -p tcp --dport 443 -m string --string "$HOST" --algo bm -j REJECT || true
  # Gegenprobe im Emulator: Der Server darf nicht erreichbar sein.
  for ip in $IPS4; do
    if adb shell "toybox nc -z -w 3 $ip 443" >/dev/null 2>&1; then echo "::error::$HOST trotz Sperre erreichbar ($ip)"; exit 1; fi
  done
  echo "$HOST im Emulator gesperrt"
}

block u.expo.dev
if [ -n "${EXPO_PUBLIC_API_URL:-}" ]; then
  block "$(echo "$EXPO_PUBLIC_API_URL" | sed -E 's#^[a-z]+://##; s#[/:].*$##')"
else
  echo "Kein Server konfiguriert, nichts weiter zu sperren"
fi
adb shell iptables -S OUTPUT
