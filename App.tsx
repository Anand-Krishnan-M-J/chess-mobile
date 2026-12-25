import { useNetInfo } from '@react-native-community/netinfo';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

// Change this one value when pointing the wrapper at another deployed build.
const WEB_APP_URL = 'https://chess.anandkris.com';

// For a future bundled static build, copy the exported site to
// android/app/src/main/assets/web, then replace the constant above with:
// const WEB_APP_URL = 'file:///android_asset/web/index.html';

const BACKGROUND = '#08090d';
const IS_REMOTE_WEB_APP = /^https?:\/\//i.test(WEB_APP_URL);
const READY_PROGRESS = 0.9;
const LOAD_TIMEOUT_MS = 20_000;

type NativeMessage = {
  type?: 'MOVE' | 'CAPTURE' | 'PAWN_SELECT' | 'PAWN_SCRAPE' | 'PAWN_IMPACT' | 'CHECK' | 'GAME_OVER';
};

SplashScreen.setOptions({ duration: 250, fade: true });

function LoadingOverlay({ progress }: { progress: number }) {
  return (
    <SafeAreaView style={[styles.overlay, styles.loading]}>
      <ActivityIndicator size="large" color="#d7bc78" />
      <Text style={styles.loadingTitle}>Wizard Chess</Text>
      <Text style={styles.loadingText}>Entering the chamber…</Text>
      {progress > 0 && <Text style={styles.progressText}>{Math.round(progress * 100)}%</Text>}
    </SafeAreaView>
  );
}

function LoadErrorScreen({ offline, onRetry }: { offline: boolean; onRetry: () => void }) {
  return (
    <SafeAreaView style={[styles.overlay, styles.errorScreen]}>
      <Text style={styles.errorIcon}>{offline ? '◌' : '!'}</Text>
      <Text style={styles.errorTitle}>{offline ? 'You are offline' : 'Unable to load the game'}</Text>
      <Text style={styles.errorText}>
        {offline
          ? 'Connect to the internet, then try again. Your game will open when the connection is ready.'
          : 'The chess chamber could not be opened. Check your connection and try again.'}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Retry loading Wizard Chess"
        onPress={onRetry}
        style={({ pressed }) => [styles.retryButton, pressed && styles.retryButtonPressed]}
      >
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </SafeAreaView>
  );
}

export default function App() {
  useKeepAwake();

  const { isConnected, isInternetReachable } = useNetInfo();
  const [isLoading, setIsLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const exitPromptVisible = useRef(false);

  const offline =
    IS_REMOTE_WEB_APP && (isConnected === false || isInternetReachable === false);
  // After a successful load, a temporary network drop must not destroy an active game.
  const showErrorScreen = loadFailed || (offline && isLoading);

  const retry = useCallback(() => {
    setLoadFailed(false);
    setLoadProgress(0);
    setIsLoading(true);
    // Remount to retry even when Android is currently displaying its error page.
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  const finishLoading = useCallback(() => {
    setLoadProgress(1);
    setIsLoading(false);
  }, []);

  const handleLoadFailure = useCallback(() => {
    setIsLoading(false);
    setLoadFailed(true);
  }, []);

  useEffect(() => {
    if (!isLoading || loadFailed) return;

    // Never leave the native overlay up indefinitely when WebView callbacks stall.
    const timeout = setTimeout(handleLoadFailure, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [handleLoadFailure, isLoading, loadAttempt, loadFailed]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    let message: NativeMessage | null;

    try {
      message = JSON.parse(event.nativeEvent.data) as NativeMessage | null;
    } catch {
      return;
    }

    if (!message || typeof message.type !== 'string') return;

    switch (message.type) {
      case 'PAWN_SELECT':
        void Haptics.selectionAsync().catch(() => undefined);
        break;
      case 'PAWN_IMPACT':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
        break;
      case 'PAWN_SCRAPE':
      case 'MOVE':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        break;
      case 'CAPTURE':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
        break;
      case 'CHECK':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
          () => undefined,
        );
        break;
      case 'GAME_OVER':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => undefined,
        );
        break;
    }
  }, []);

  useEffect(() => {
    const onBackPress = () => {
      if (exitPromptVisible.current) return true;
      exitPromptVisible.current = true;

      Alert.alert(
        'Exit game?',
        'Are you sure you want to close Wizard Chess?',
        [
          {
            text: 'Keep playing',
            style: 'cancel',
            onPress: () => {
              exitPromptVisible.current = false;
            },
          },
          {
            text: 'Exit',
            style: 'destructive',
            onPress: () => BackHandler.exitApp(),
          },
        ],
        {
          cancelable: true,
          onDismiss: () => {
            exitPromptVisible.current = false;
          },
        },
      );

      return true;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar hidden />
      <WebView
        key={loadAttempt}
        source={{ uri: WEB_APP_URL }}
        style={styles.webView}
        containerStyle={styles.webViewContainer}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        allowsInlineMediaPlayback={true}
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo={true}
        overScrollMode="never"
        bounces={false}
        originWhitelist={['*']}
        androidLayerType="hardware"
        webviewDebuggingEnabled={__DEV__}
        injectedJavaScript="window.__vigilHaptics = true; true;"
        onMessage={handleMessage}
        onLoadStart={() => {
          setLoadFailed(false);
          setLoadProgress(0);
          setIsLoading(true);
        }}
        onLoad={finishLoading}
        onLoadEnd={finishLoading}
        onLoadProgress={(event) => {
          const progress = event.nativeEvent.progress;
          setLoadProgress(progress);
          // Android progress can reach the page before onLoadEnd is delivered.
          if (progress >= READY_PROGRESS) finishLoading();
        }}
        onError={(event) => {
          if (__DEV__) console.warn('[WebView] Load error:', event.nativeEvent);
          handleLoadFailure();
        }}
        onRenderProcessGone={handleLoadFailure}
        onHttpError={(event) => {
          const withoutTrailingSlash = (url: string) => url.replace(/\/$/, '');
          if (
            event.nativeEvent.statusCode >= 400 &&
            withoutTrailingSlash(event.nativeEvent.url) === withoutTrailingSlash(WEB_APP_URL)
          ) {
            handleLoadFailure();
          }
        }}
      />
      {isLoading && !showErrorScreen && <LoadingOverlay progress={loadProgress} />}
      {showErrorScreen && <LoadErrorScreen offline={offline} onRetry={retry} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },
  webViewContainer: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },
  webView: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  loading: {
    gap: 12,
  },
  loadingTitle: {
    marginTop: 12,
    color: '#f5ead0',
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: 1.5,
  },
  loadingText: {
    color: '#aaa69d',
    fontSize: 15,
  },
  progressText: {
    color: '#77746d',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  errorScreen: {
    zIndex: 2,
  },
  errorIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: '#695d3d',
    color: '#d7bc78',
    fontSize: 36,
    lineHeight: 60,
    textAlign: 'center',
  },
  errorTitle: {
    marginTop: 24,
    color: '#f5ead0',
    fontSize: 26,
    fontWeight: '600',
    textAlign: 'center',
  },
  errorText: {
    maxWidth: 420,
    marginTop: 12,
    color: '#b7b3aa',
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
  retryButton: {
    minWidth: 160,
    marginTop: 28,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 8,
    backgroundColor: '#d7bc78',
    alignItems: 'center',
  },
  retryButtonPressed: {
    opacity: 0.75,
  },
  retryText: {
    color: '#18150e',
    fontSize: 16,
    fontWeight: '700',
  },
});
