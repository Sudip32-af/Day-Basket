#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="$PWD/toolchain/platform/android-35/android.jar"
BT="$PWD/toolchain/build-tools/android-15"
ECJ="$PWD/toolchain/ecj.jar"
mkdir -p build/{gen,classes,dex,test-classes} release signing
chmod 700 signing
"$BT/aapt2" compile --dir src/main/res -o build/resources.zip
"$BT/aapt2" link -I "$SDK" --manifest src/main/AndroidManifest.xml --java build/gen -o build/resources.apk --min-sdk-version 24 --target-sdk-version 35 build/resources.zip
mapfile -t java_files < <(find src/main/java build/gen -name '*.java')
java -jar "$ECJ" -source 1.8 -target 1.8 -bootclasspath "$SDK" -encoding UTF-8 -d build/classes "${java_files[@]}"
python - <<'PY'
import zipfile,pathlib
with zipfile.ZipFile('build/classes.jar','w',compression=zipfile.ZIP_DEFLATED) as z:
 for p in pathlib.Path('build/classes').rglob('*.class'):z.write(p,p.relative_to('build/classes'))
PY
"$BT/d8" --release --min-api 24 --lib "$SDK" --output build/dex build/classes.jar
cp build/resources.apk build/unsigned.apk
python - <<'PY'
import zipfile,pathlib
with zipfile.ZipFile('build/unsigned.apk','a',compression=zipfile.ZIP_STORED) as z:
 for p in pathlib.Path('build/dex').glob('classes*.dex'):z.write(p,p.name)
PY
"$BT/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk
if [ ! -f signing/daybasket-release.p12 ]; then
  umask 077
  python - <<'PY'
import secrets
from pathlib import Path
Path('signing/password.txt').write_text(secrets.token_urlsafe(35)+'\n')
PY
  keytool -genkeypair -alias daybasket-release -keystore signing/daybasket-release.p12 -storetype PKCS12 -storepass:file signing/password.txt -keypass:file signing/password.txt -keyalg RSA -keysize 3072 -validity 9125 -dname 'CN=DayBasket Android Release, O=DayBasket, C=IN' >/dev/null
fi
"$BT/apksigner" sign --ks signing/daybasket-release.p12 --ks-key-alias daybasket-release --ks-pass file:signing/password.txt --out release/DayBasket_v1.7.0_Android.apk build/aligned.apk
"$BT/apksigner" verify --verbose --print-certs release/DayBasket_v1.7.0_Android.apk
"$BT/zipalign" -c -v 4 release/DayBasket_v1.7.0_Android.apk | tail -1
"$BT/aapt2" dump badging release/DayBasket_v1.7.0_Android.apk | head -20
java -jar "$ECJ" -source 1.8 -target 1.8 -bootclasspath "$SDK" -d build/test-classes src/main/java/com/daybasket/market/OriginPolicy.java tests/OriginPolicyTest.java
java -cp build/test-classes com.daybasket.market.OriginPolicyTest
sha256sum release/DayBasket_v1.7.0_Android.apk
