#!/usr/bin/env bash
# Kalıntı, karantina ve büyük dosya mantığını bilgisayarda dener.
set -euo pipefail; cd "$(dirname "$0")"; O=$(mktemp -d)
javac -encoding UTF-8 -d "$O" ../java/com/riva/uninstaller/Leftovers.java ../java/com/riva/uninstaller/BigFiles.java LeftoversTest.java BigFilesTest.java
java -Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8 -cp "$O" com.riva.uninstaller.LeftoversTest
java -Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8 -cp "$O" com.riva.uninstaller.BigFilesTest
