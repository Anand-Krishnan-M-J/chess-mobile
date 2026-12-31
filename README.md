# Wizard Chess mobile wrapper

The Expo app loads Wizard’s Chess in a WebView on Android and iOS. The website handles chess, rendering, accounts, multiplayer and WebRTC. The app provides full-screen play, native sharing, haptics, wake lock and network recovery.

## Web app URL

Edit `WEB_APP_URL` in `gameLinks.ts`. It defaults to:

```text
https://www.wizchess.fun
```

The WebView keeps the production HTTPS origin for sessions, account codes and calls. The Android plugin grants camera or microphone access only for a matching trusted top-level site and after Android grants runtime permission. Google uses the existing browser account-code exchange. Native Android speech events feed the web game's voice parser.

## Android asset pack

Run `npm run sync:assets` before prebuild or EAS Build. The default input is the sibling Wizards-Chess checkout. To choose a different checkout, use `npm run sync:assets -- /path/to/Wizards-Chess/public`. Keep its source and public files at the same revision.

The script stages public models, textures, decoders and sounds in `bundled-web/`. Git ignores this generated directory. EAS includes it through `.easignore`, then the Expo plugin validates each digest and copies the pack into Android assets. Rebuild the native app after syncing. Re-run Expo prebuild when changing the plugin, installing dependencies or upgrading react-native-webview. It targets the installed new-architecture manager and fails if an upstream integration point changes.

The web prebuild writes `/wc-assets.json`. The Android client compares the live file hashes when the index arrives and sends changed or unknown URLs to the network. Revision query strings must match exactly. During the initial index request or if it fails, the bundled index applies. For immediate invalidation, change the URL revision when changing a model. Web UI assets stay on the network.

For debug diagnostics, run `adb -s emulator-5556 logcat -s WizChessAssets` with the appropriate emulator serial. Production APKs omit the diagnostic logging and WebView inspection. Test the APK in both orientations before promoting the web deployment or building the store bundle.

`CAMERA` and `RECORD_AUDIO` are declared because this chess site supports WebRTC calls. Remove both from `app.json` if you ship a version without voice/video. `react-native-webview` handles the corresponding Android runtime requests. Expo Haptics contributes its own `VIBRATE` permission.

## Native message bridge

Copy `notifyNative.example.ts` into the web app (or paste the function below into an existing client-side utility):

```ts
type NativeChessEvent = 'MOVE' | 'CAPTURE' | 'CHECK' | 'GAME_OVER';

export function notifyNative(type: NativeChessEvent): void {
  if (typeof window === 'undefined') return;
  const bridge = (
    window as Window & {
      ReactNativeWebView?: { postMessage: (message: string) => void };
    }
  ).ReactNativeWebView;
  bridge?.postMessage(JSON.stringify({ type }));
}
```

Examples:

```ts
notifyNative('MOVE');
notifyNative('CAPTURE');
notifyNative('CHECK');
notifyNative('GAME_OVER');
```

The helper is a no-op in an ordinary browser and during Next.js server rendering. Trigger it after the corresponding chess event is accepted, not when a piece is merely selected.

## Run in development

```bash
cd /run/media/anand-krishnan-m-j/my_works_and_goals/Projects/2025/chess-mobile
npm install
npx expo start
```

Expo Go is useful for checking the shell, but test WebGL performance, WebRTC, splash behavior, and haptics on a physical device using a release/preview APK.

## Build a test APK with EAS Build (cloud)

```bash
cd /run/media/anand-krishnan-m-j/my_works_and_goals/Projects/2025/chess-mobile
npm install
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

Check `npx eas-cli@latest project:info` first. The existing project slug is `wizard-chess` and its ID is `3f547e41-62ec-4004-9282-3a487185b12e`. Stop if the project differs or asks to replace the signing key. Download the preview APK from the build page. To install it with a USB debugging device connected, run this command.

```bash
adb install -r /path/to/downloaded/app.apk
```

## Build the APK locally on Ubuntu

Prerequisites: install JDK 17 and the Android SDK (Android Studio is the simplest option), accept the SDK licenses, and make `adb`, `sdkmanager`, and the SDK platform/build tools available. Set `ANDROID_HOME` to your SDK path, commonly `$HOME/Android/Sdk`.

```bash
sudo apt update
sudo apt install -y openjdk-17-jdk
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
cd /run/media/anand-krishnan-m-j/my_works_and_goals/Projects/2025/chess-mobile
npm ci
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
```

The test APK is generated at:

```text
/run/media/anand-krishnan-m-j/my_works_and_goals/Projects/2025/chess-mobile/android/app/build/outputs/apk/release/app-release.apk
```

Install it on a connected device:

```bash
adb install -r /run/media/anand-krishnan-m-j/my_works_and_goals/Projects/2025/chess-mobile/android/app/build/outputs/apk/release/app-release.apk
```

`expo prebuild` generates the native `android/` project. Re-run it after native configuration changes; use `--clean` only when you intend to discard manual native edits. A locally assembled APK is for testing, not Play Store submission.

## Build the Play Store AAB

```bash
cd /run/media/anand-krishnan-m-j/my_works_and_goals/Projects/2025/chess-mobile
npx eas-cli@latest build --platform android --profile production
```

The production profile uses remote version increments and produces a signed Android App Bundle. Verify the package `fun.wizchess.chess`, signing key and current game host on a device. After Play Console enrollment, create the app record and upload the new bundle to internal testing. The Expo submission profile also targets the internal track as a draft. Complete the store listing, Data safety form, content rating, permissions, account deletion and applicable testing requirements before applying for production.

## Build for iOS

After Apple Developer enrollment, confirm availability of the proposed `com.anandkris.chess` identifier in the intended Apple team. Match the identifier in the Apple developer account, Expo config and App Store Connect record. Run the following from the mobile project with the verified Expo account.

```bash
npx eas-cli@latest build --platform ios --profile production
```

To upload a specific signed build for TestFlight, use `npx eas-cli@latest submit --platform ios --id BUILD_ID` with the verified build ID. Test iPhone and iPad layouts, optional camera and microphone access, account deletion, game sharing, haptics and offline recovery. Check the privacy disclosures and screenshots before submitting for App Review.

## Release checks

Run `npm test`, `npm run lint`, `npx tsc --noEmit` and `npx expo install --check`. Confirm that both platforms bundle with `npx expo export --platform android --platform ios`. Bundle checks do not sign a native app or publish it.

## Validate the JavaScript app

```bash
cd /run/media/anand-krishnan-m-j/my_works_and_goals/Projects/2025/chess-mobile
npx tsc --noEmit
npx expo config --type public
```
