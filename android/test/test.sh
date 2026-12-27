#!/usr/bin/env bash
# Kalıntı ve karantina mantığını bilgisayarda dener.
set -euo pipefail; cd "$(dirname "$0")"; O=$(mktemp -d)
javac -encoding UTF-8 -d "$O" ../java/com/riva/uninstaller/Leftovers.java LeftoversTest.java
java -Dfile.encoding=UTF-8 -Dsun.jnu.encoding=UTF-8 -cp "$O" com.riva.uninstaller.LeftoversTest
