const {
  AndroidConfig, withAndroidManifest, withAppBuildGradle, withDangerousMod,
  withMainActivity, withMainApplication,
} = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');
const { installAssets } = require('./installAssets');

// Fail a prebuild on upstream changes rather than shipping without the origin guard.
function insert(text, before, after) {
  if (text.includes(after)) return text;
  if (text.split(before).length !== 2) throw Error('Review Android integration at ' + before);
  return text.replace(before, after);
}

function installClient(root) {
  const src = path.join(root, 'node_modules/react-native-webview/android/src');
  const pkg = 'com/reactnativecommunity/webview';
  const dir = path.join(src, 'main/java', pkg);
  const manager = path.join(src, 'newarch', pkg, 'RNCWebViewManager.java');
  const chrome = path.join(dir, 'RNCWebChromeClient.java');
  const bridge = path.join(dir, 'RNCWebView.java');
  const post = 'RNCWebView.this.onMessage(message.getData(), sourceOrigin.toString());';
  fs.writeFileSync(bridge, insert(fs.readFileSync(bridge, 'utf8'), post,
    'if (isMainFrame && WizChessClient.trusted(sourceOrigin)) ' + post));
  fs.copyFileSync(require.resolve('./android/WizChessClient.java'), path.join(dir, 'WizChessClient.java'));
  fs.writeFileSync(manager, insert(fs.readFileSync(manager, 'utf8'),
    'new RNCWebViewClient()', 'new WizChessClient(view.getWebView())'));
  const hook = 'public void onPermissionRequest(final PermissionRequest request) {';
  fs.writeFileSync(chrome, insert(fs.readFileSync(chrome, 'utf8'), hook,
    hook + '\n        if (!WizChessClient.permits(mWebView, request)) { request.deny(); return; }'));
}

module.exports = function withAndroidHardwareAcceleration(config) {
  config = withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.$['android:hardwareAccelerated'] = 'true';
    app.$['android:usesCleartextTraffic'] = 'false';
    AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults).$['android:hardwareAccelerated'] = 'true';
    const manifest = c.modResults.manifest;
    manifest.queries ??= [{}];
    const intents = manifest.queries[0].intent ??= [];
    const action = 'android.speech.RecognitionService';
    if (!intents.some(i => i.action?.[0]?.$?.['android:name'] === action))
      intents.push({ action: [{ $: { 'android:name': action } }] });
    return c;
  });
  config = withAppBuildGradle(config, c => {
    const marker = '// WizChess binary assets';
    if (!c.modResults.contents.includes(marker))
      c.modResults.contents += '\n' + marker +
        '\nandroid { androidResources { noCompress += ["glb", "gltf", "ktx2", "wasm", "bin", "hdr", "mp3", "wav", "ogg"] } }\n';
    return c;
  });
  config = withMainApplication(config, c => {
    const hook = 'PackageList(this).packages.apply {';
    c.modResults.contents = insert(c.modResults.contents, hook,
      hook + '\n          add(com.wizchess.bridge.WizSpeechPackage())');
    return c;
  });
  config = withMainActivity(config, c => {
    const hook = 'class MainActivity : ReactActivity() {';
    c.modResults.contents = insert(c.modResults.contents, hook, hook + `
  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      val controller = androidx.core.view.WindowCompat.getInsetsController(window, window.decorView)
      controller.systemBarsBehavior =
        androidx.core.view.WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      controller.hide(androidx.core.view.WindowInsetsCompat.Type.systemBars())
    }
  }
`);
    return c;
  });
  return withDangerousMod(config, ['android', async c => {
    const root = c.modRequest.projectRoot;
    const main = path.join(c.modRequest.platformProjectRoot, 'app/src/main');
    installAssets(root, path.join(main, 'assets'));
    installClient(root);
    const dir = path.join(main, 'java/com/wizchess/bridge');
    fs.mkdirSync(dir, {recursive:true});
    fs.copyFileSync(require.resolve('./android/WizSpeechPackage.kt'), path.join(dir, 'WizSpeechPackage.kt'));
    return c;
  }]);
};
