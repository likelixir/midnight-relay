#!/usr/bin/env bash
# Usage: bash android/build.sh [web-dist] [output.apk]
# Requires JDK 17+ and Android SDK Platform 35 / Build Tools 35.0.0.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
project="$(dirname "$here")"
assets="${1:-$project/dist}"
output="${2:-$project/MidnightRelay.apk}"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[[ -n "$sdk" ]] || { echo "Set ANDROID_HOME to your Android SDK directory" >&2; exit 1; }
tools="$sdk/build-tools/${BUILD_TOOLS_VERSION:-35.0.0}"
android="$sdk/platforms/android-35/android.jar"
if [[ -n "${JAVA_HOME:-}" ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
[[ -s "$assets/index.html" ]] || { echo "Build the web game first. Expected $assets/index.html" >&2; exit 1; }
[[ -r "$android" && -x "$tools/aapt2" ]] || { echo "Check ANDROID_HOME and BUILD_TOOLS_VERSION" >&2; exit 1; }
for command in javac jar keytool; do
    command -v "$command" >/dev/null || { echo "Missing $command. Set JAVA_HOME to a JDK" >&2; exit 1; }
done
scratch="$(mktemp -d "${TMPDIR:-/tmp}/midnight-build.XXXXXXXX")"
trap 'rm -rf -- "$scratch"' EXIT
mkdir -p "$scratch"/{generated,classes,dex} "$(dirname "$output")"
"$tools/aapt2" compile --dir "$here/res" -o "$scratch/res.zip"
"$tools/aapt2" link -I "$android" -A "$assets" \
    --manifest "$here/AndroidManifest.xml" --java "$scratch/generated" \
    -o "$scratch/base.apk" "$scratch/res.zip"
javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$android:$tools/core-lambda-stubs.jar" \
    -d "$scratch/classes" "$here/src/studio/relay/midnight/MainActivity.java" \
    "$scratch/generated/studio/relay/midnight/R.java"
"$tools/d8" --release --min-api 26 --lib "$android" --output "$scratch/dex" \
    "$scratch/classes/studio/relay/midnight/"*.class
jar --update --file "$scratch/base.apk" --no-manifest --no-compress -C "$scratch/dex" classes.dex
"$tools/zipalign" -p -f 4 "$scratch/base.apk" "$scratch/aligned.apk"

# Each checkout gets a separate local testing identity. Keep both files outside
# the distributed source. Reuse the same directory for in-place APK updates.
identity="${MIDNIGHT_SIGNING_DIR:-$(dirname "$project")/.midnight-relay-test}"
keystore="$identity/test.p12"
password="$identity/password"
if [[ ! -f "$keystore" ]]; then
    (
        umask 077
        mkdir -p "$identity"
        if [[ ! -s "$password" ]]; then
            od -An -N24 -tx1 /dev/urandom | tr -d ' \n' > "$password"
            printf '\n' >> "$password"
        fi
        keytool -genkeypair -storetype PKCS12 -keystore "$keystore" -alias midnight \
            -keyalg RSA -keysize 3072 -validity 10000 \
            -dname "CN=Midnight Relay Local Test, O=Midnight Relay" \
            -storepass:file "$password" -keypass:file "$password" -noprompt
    )
fi
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias midnight \
    --ks-pass "file:$password" --v1-signing-enabled false --v4-signing-enabled false \
    --out "$scratch/game.apk" "$scratch/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$scratch/game.apk"
"$tools/zipalign" -c -p 4 "$scratch/game.apk"
"$tools/aapt" dump badging "$scratch/game.apk" | grep -E "^ *(package|sdkVersion|targetSdkVersion|launchable-activity|application-label-ko|uses-gl-es):"
cp "$scratch/game.apk" "$output"
echo "APK: $output"
