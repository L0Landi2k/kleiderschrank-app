#!/usr/bin/env bash
# Diagnose: mehrfach starten, jeweils Screenshot + Logcat. Start 1 soll ein neues Update laden und direkt damit neu starten.
set +e
PKG=app.kleiderschrank.mobile
adb install kleiderschrank-prototyp.apk
adb logcat -c
dump() {
  echo "=====LOGCAT $1====="
  adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|FATAL EXCEPTION|expo-updates|dev\.expo\.updates|Updates|ErrorRecovery" | grep -vE "Maestro|AiAiEcho|eligibility|Choreographer|AppUpdate|SystemUpdate|ConfigUpdate|PhenotypeUpdate" | cut -c1-600 | tail -120
  adb logcat -c
}
for i in 1 2 3; do
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  sleep 30
  adb exec-out screencap -p > "start$i.png"
  ls -l "start$i.png"
  dump "start$i"
  adb shell am force-stop $PKG
  sleep 2
done
maestro test .maestro/smoke.yaml
echo "MAESTRO_EXIT=$?"
adb exec-out screencap -p > final.png
dump maestro
