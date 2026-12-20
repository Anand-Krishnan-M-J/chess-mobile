# Wizard Chess mobile wrapper

An Expo/React Native Android shell for the existing Wizard Chess React + React Three Fiber web app. Chess, rendering, authentication, multiplayer, and WebRTC remain in the website; the native app supplies full-screen presentation, wake lock, haptics, connectivity handling, and Android lifecycle behavior.

## Web app URL

Edit `WEB_APP_URL` near the top of `App.tsx`. It defaults to:

```text
https://chess.anandkris.com
```

A commented `file:///android_asset/web/index.html` alternative is included for a future bundled static export. The static export and asset-copying process are intentionally not enabled yet. Camera and microphone access require HTTPS when using the remote site.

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

On the first build, follow the EAS prompts to create/link the Expo project and generate an Android keystore. When the build finishes, download the `.apk` from the URL printed by EAS. With a USB-debugging device connected, install it using:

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

The `production` profile explicitly uses `app-bundle`, producing an `.aab`. Before submission, replace the placeholder Expo icons/splash artwork, update the app identity if desired, increment the Android version for later releases, and complete Play Store privacy/permission declarations for camera and microphone use.

## Validate the JavaScript app

```bash
cd /run/media/anand-krishnan-m-j/my_works_and_goals/Projects/2025/chess-mobile
npx tsc --noEmit
npx expo config --type public
```
