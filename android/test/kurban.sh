#!/usr/bin/env bash
# Denemede kaldırılacak boş uygulama: android/out/kurban.apk (önce DENEME=1 android/build.sh)
set -euo pipefail; cd "$(dirname "$0")/../out"; SDK=${RIVA_SDK:-$HOME/.riva-android}
cat > kurban.xml <<'X'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.riva.kurban"><application android:label="Kurban Uygulama" android:hasCode="false"/></manifest>
X
"$SDK/build-tools/aapt2" link -o kurban0.apk -I "$SDK/platform/android.jar" --manifest kurban.xml --min-sdk-version 26 --target-sdk-version 34
"$SDK/build-tools/zipalign" -f 4 kurban0.apk kurban1.apk
"$SDK/build-tools/apksigner" sign --ks deneme.keystore --ks-pass pass:deneme123 --out kurban.apk kurban1.apk
