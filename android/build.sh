#!/usr/bin/env bash
# RivaUninstaller.apk üretir (Gradle'sız). Gerekenler: JDK 17+, curl, unzip, zip.
# İmza: ANDROID_KEYSTORE + ANDROID_KEYSTORE_PASS. Güncellemelerin kurulabilmesi için hep AYNI anahtar kullanılmalıdır.
# DENEME=1: geçici anahtarla imzalar ve hata ayıklamayı açar (emülatör denemesi için, yayımlanmaz).
set -euo pipefail
cd "$(dirname "$0")"; ROOT=$PWD; OUT=$ROOT/out; SDK=${RIVA_SDK:-$HOME/.riva-android}
BT=$SDK/build-tools; JAR=$SDK/platform/android.jar
VERSION=${APP_VERSION:-$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' ../RivaUninstaller.csproj)}
IFS=. read -r A B C <<< "$VERSION"; CODE=$((A * 1000000 + B * 1000 + C))
if [ ! -x "$BT/aapt2" ] || [ ! -f "$JAR" ]; then
  mkdir -p "$SDK"; T=$(mktemp -d)
  for z in build-tools_r35.0.1_linux platform-34-ext7_r03; do curl -fsSL --retry 3 -o "$T/$z.zip" "https://dl.google.com/android/repository/$z.zip"; unzip -q "$T/$z.zip" -d "$T"; done
  rm -rf "${SDK:?}/build-tools" "${SDK:?}/platform"; mv "$T/android-15" "$BT"; mv "$T/android-34" "$SDK/platform"; rm -rf "${T:?}"
fi
LIB=$SDK/shizuku-13.1.5   # telefonla gelen uygulamaları kaldırmak için (MIT); özetler sabittir
if [ ! -f "$LIB/tamam" ]; then
  mkdir -p "$LIB"
  for a in aidl api provider shared; do curl -fsSL --retry 3 -o "$LIB/$a.aar" "https://maven-central.storage-download.googleapis.com/maven2/dev/rikka/shizuku/$a/13.1.5/$a-13.1.5.aar"; done
  (cd "$LIB" && sha256sum -c - <<'X'
33fe7191cdd69fcb66d649264f3b0c47acb2f3d6343afc05b98dbbff6f221963  aidl.aar
4def9bde498ef8626614c2fc5db9af4749c86f16f6c33e3f5658d35e70bab59b  api.aar
b0f18cd9812464ec171c53cac93a819fe411718a3965c311f01eb4de265381b3  provider.aar
4659642c9339be0a26e9c65bb8648f7ad6d8f4a465f557993ccbc78802381635  shared.aar
X
  )
  for a in aidl api provider shared; do unzip -qp "$LIB/$a.aar" classes.jar > "$LIB/$a.jar"; done; touch "$LIB/tamam"
fi
rm -rf "${ROOT:?}/out"; mkdir -p "$OUT/classes" "$OUT/gen"
DBG=(); SERVER=; cp AndroidManifest.xml "$OUT/AndroidManifest.xml"
if [ "${DENEME:-0}" = 1 ]; then
  DBG=(--debug-mode); SERVER=http://127.0.0.1:8765   # güncelleme denemesi için bilgisayardaki sahte sürüm sunucusu
  sed -i 's/usesCleartextTraffic="false"/usesCleartextTraffic="true"/' "$OUT/AndroidManifest.xml"
fi
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link "${DBG[@]}" -o "$OUT/app.apk" -I "$JAR" --manifest "$OUT/AndroidManifest.xml" -A assets "$OUT/res.zip" --min-sdk-version 26 --target-sdk-version 34 --version-code "$CODE" --version-name "$VERSION"
echo "package com.riva.uninstaller; final class BuildInfo { static final String VERSION = \"$VERSION\", TEST_SERVER = \"$SERVER\"; }" > "$OUT/gen/BuildInfo.java"
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -sourcepath stubs -implicit:none -bootclasspath "$JAR" -classpath "$BT/core-lambda-stubs.jar:$LIB/aidl.jar:$LIB/api.jar:$LIB/provider.jar:$LIB/shared.jar" -d "$OUT/classes" $(find java "$OUT/gen" -name '*.java')
mkdir "$OUT/stubs"; javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$JAR" -d "$OUT/stubs" $(find stubs -name '*.java')
"$BT/d8" --classpath "$OUT/stubs" --release --min-api 26 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class') "$LIB"/*.jar
(cd "$OUT" && zip -q app.apk classes.dex)
"$BT/zipalign" -f -p 4 "$OUT/app.apk" "$OUT/aligned.apk"
if [ "${DENEME:-0}" = 1 ] && [ -z "${ANDROID_KEYSTORE:-}" ]; then
  ANDROID_KEYSTORE=$OUT/deneme.keystore; ANDROID_KEYSTORE_PASS=deneme123
  keytool -genkeypair -keystore "$ANDROID_KEYSTORE" -storepass deneme123 -alias riva -keyalg RSA -keysize 2048 -validity 100 -dname CN=Deneme 2>/dev/null
fi
: "${ANDROID_KEYSTORE:?imza dosyası}" "${ANDROID_KEYSTORE_PASS:?imza parolası}"; export ANDROID_KEYSTORE_PASS
"$BT/apksigner" sign --ks "$ANDROID_KEYSTORE" --ks-pass env:ANDROID_KEYSTORE_PASS --ks-key-alias riva --out "$OUT/RivaUninstaller.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$OUT/RivaUninstaller.apk"; rm -f "${OUT:?}/RivaUninstaller.apk.idsig"
echo "Hazır: $OUT/RivaUninstaller.apk ($VERSION, $CODE)"
