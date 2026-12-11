# Android Native Build Guide — HyperCode Smart Retail POS Mobile

**Date:** 2026-12-09  
**Application Name:** `HyperCode Smart Retail OS`  
**Android Package Identifier:** `in.hypercode.smartretail.pos` (already configured in `app.json`)  
**Version / Version Code:** `1.0.0` (`versionCode: 1`)

---

## 1. Configured Build Profiles (`eas.json`)
- `development`: Dev client APK (`DEMO`, production locked)
- `preview`: Standalone internal APK (`DEMO`, production locked)
- `staging`: Standalone internal APK (`STAGING`, production locked)
- `production`: Play Store AAB (`PRODUCTION` locked via `EXPO_PUBLIC_PRODUCTION_ENABLED=false`)

## 2. Generating a Standalone Preview APK (EAS Build)
1. Authenticate with an authorized Expo account:
   ```bash
   npx eas-cli login
   ```
2. Build the isolated DEMO preview APK:
   ```bash
   npx eas-cli build --platform android --profile preview
   ```
3. Or build the STAGING APK (after configuring `EXPO_PUBLIC_STAGING_API_URL` in `.env` or EAS secrets):
   ```bash
   npx eas-cli build --platform android --profile staging
   ```

## 3. Local Android Studio & Gradle Alternative
1. Ensure JDK 17, Android SDK (`ANDROID_HOME`), and platform tools (`adb`) are installed.
2. Generate the native `android/` project:
   ```bash
   npx expo prebuild --platform android
   ```
3. Build the release/preview APK locally:
   ```bash
   cd android && ./gradlew assembleRelease
   ```
   Output APK: `android/app/build/outputs/apk/release/app-release.apk`

## 4. Security Configuration Verified
- `android.allowBackup: false` is set in `app.json` to prevent insecure cloud backups of local financial SQLite databases.
- Camera and Bluetooth (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN`) permissions are declared explicitly.
