const { withAndroidManifest } = require('expo/config-plugins');

/** Keep GPU rendering enabled for the WebView/R3F activity in every native build. */
module.exports = function withAndroidHardwareAcceleration(config) {
  return withAndroidManifest(config, (androidConfig) => {
    const application = androidConfig.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:hardwareAccelerated'] = 'true';
      application.$['android:usesCleartextTraffic'] = 'false';
    }
    return androidConfig;
  });
};
