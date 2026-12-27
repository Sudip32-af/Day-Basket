# DayBasket Android app — v1.7.0

[Download the release-signed APK](https://raw.githubusercontent.com/Sudip32-af/Day-Basket/main/android/release/DayBasket_v1.7.0_Android.apk)

- Package: `com.daybasket.market`, version name 1.7.0, version code 170.
- Android 7.0 (API 24) or newer; target Android 15 (API 35).
- Internet-connected Android WebView wrapper for https://day-basket.netlify.app/. The same online store and admin backend are used; no backend credentials or customer data are bundled. Web store versions update automatically as Netlify publishes them. The current Netlify production site may show an older release until v1.7.0 is deployed.
- Allows location permission only on request from the exact DayBasket HTTPS origin, and blocks untrusted in-app navigation, cleartext and file access; shows a retry screen when offline. App storage and web browser guest sessions can be separate. No payments, delivery booking, push notifications, or offline ordering have been activated.

## Install

Download the APK on an Android device, open the file, review Android's app installation prompt, and install if you trust the publisher. Android may require permission to install from the specific download app. Keep Play Protect enabled; this is a sideloaded APK, not a Google Play Store release. Location is optional. Android devices and iPhones use different app formats; see [iPhone PWA instructions](../ios/README.md).

## Verification

Compiled against official Android API 35; release APK signatures v2/v3 and ZIP alignment validated with Android Build Tools 35.0.1. The APK contents list has no signing key or credentials. Twenty-three HTTPS URL/host and external-navigation policy checks passed. Physical Android installation was not run in the build environment.

- SHA-256 APK: `53a5bf470a9e452bb60ccc1f08879c9c30bba20cc872a5b300423f6d506765e3`
- Signing certificate SHA-256: `fa258ab7c70a4df4c9f9fc421f2fd231f9b795be453211e9105ba024a35c9662`

## Source and build (Linux)

Require Java 21 runtime, keytool, Python 3, and unzip. Read and accept applicable Android SDK licenses before downloading. Run from this folder:

```sh
python3 bootstrap-toolchain.py
./build-apk.sh
```

The toolchain bootstrap pins and verifies the official platform and build tools archives and the Eclipse Java compiler. Build scripts do not include a private key. A first build creates a private signing keystore under the ignored `signing/` folder. To sign compatible updates, use the original protected release keystore and password; a new key will require uninstalling the older app and can erase local app data. Never commit the keystore or password, upload them publicly, or place them in an APK.
