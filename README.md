# Arise Android app

This is an Android WebView wrapper around the supplied **Arise – Level Up Fitness** HTML app.
The original HTML, styling, and JavaScript are included at `app/src/main/assets/index.html`.

## Build an APK with GitHub Actions (no Android Studio required)

1. Create a new **private** GitHub repository.
2. Upload the contents of this folder to the repository's `main` branch.
3. Open the repository's **Actions** tab.
4. Select **Build Arise APK** and press **Run workflow**.
5. When the workflow finishes, open its run and download the **Arise-debug-apk** artifact.
6. Extract it. The APK is `app-debug.apk`. Transfer it to your Android phone and install it.
   Android may ask you to allow installing apps from that file manager/browser.

## Build locally

Open this folder in Android Studio (recent version), let Gradle sync, then run
`gradle assembleDebug`. The APK is created at
`app/build/outputs/apk/debug/app-debug.apk`.

## Notes

- Minimum Android version: Android 6.0 (API 23).
- App progress is stored locally in the app's WebView storage on that device.
- The HTML uses Google Fonts, so those fonts require an internet connection; the app itself
  and its core HTML/JavaScript are bundled locally.
- This is a debug APK for personal installation, not a Play Store release.
- Clearing app storage or uninstalling the app can erase locally stored progress.
