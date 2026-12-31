import { useNetInfo } from '@react-native-community/netinfo';
import * as Linking from 'expo-linking';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { dailyCalendar, gameLink, isGameOrigin, sharePayload, WEB_APP_URL } from './gameLinks';
import { backInGame, installBridge } from './webBridge';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

const speech = Platform.OS === 'android' ? NativeModules.WizSpeech : undefined;
const setupBridge = (speech ? "window.__wcAndroidSpeech=true;" : "") + installBridge;

const BACKGROUND = '#08090d';
const IS_REMOTE_WEB_APP = /^https?:\/\//i.test(WEB_APP_URL);
const LOAD_TIMEOUT_MS = 20_000;

type NativeMessage = {
  url?: string;
  id?: string;
  lang?: string;
  abort?: boolean;
  type?:
    | 'START_VOICE'
    | 'STOP_VOICE'
    | 'GOOGLE_SIGN_IN'
    | 'ROUTE'
    | 'BACK'
    | 'SHARE'
    | 'CONNECT_ACCOUNT'
    | 'DAILY_CALENDAR'
    | 'MOVE'
    | 'CAPTURE'
    | 'PAWN_SELECT'
    | 'PAWN_SCRAPE'
    | 'PAWN_IMPACT'
    | 'CHECK'
    | 'GAME_OVER';
};

SplashScreen.setOptions({ duration: 250, fade: true });

function LoadingOverlay({ progress }: { progress: number }) {
  return (
    <SafeAreaView style={[styles.overlay, styles.loading]}>
      <ActivityIndicator size="large" color="#d7bc78" />
      <Text style={styles.loadingTitle}>Wizard’s Chess</Text>
      <Text style={styles.loadingText}>Entering the chamber…</Text>
      {progress > 0 && progress < 1 && (
        <Text style={styles.progressText}>{Math.min(99, Math.round(progress * 100))}%</Text>
      )}
    </SafeAreaView>
  );
}

function LoadErrorScreen({ offline, onRetry }: { offline: boolean; onRetry: () => void }) {
  return (
    <SafeAreaView style={[styles.overlay, styles.errorScreen]}>
      <Text style={styles.errorIcon}>{offline ? '◌' : '!'}</Text>
      <Text style={styles.errorTitle}>
        {offline ? 'You are offline' : 'Unable to load the game'}
      </Text>
      <Text style={styles.errorText}>
        {offline
          ? 'Reconnect to the internet and try again.'
          : 'Check your connection, then retry this screen.'}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Retry loading Wizard’s Chess"
        onPress={onRetry}
        style={({ pressed }) => [styles.retryButton, pressed && styles.retryButtonPressed]}
      >
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ChessShell />
    </SafeAreaProvider>
  );
}

function ChessShell() {
  const web = useRef<WebView<object>>(null);
  const current = useRef(WEB_APP_URL);
  const canGoBack = useRef(false);
  const [uri, setUri] = useState<string | null>(null);
  useKeepAwake();

  const { isConnected, isInternetReachable } = useNetInfo();
  const [isLoading, setIsLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const exitPromptVisible = useRef(false);

  const openLink = useCallback((url: string) => {
    const next = gameLink(url);
    if (!next || next === current.current) return;
    const open = () => {
      current.current = next;
      canGoBack.current = false;
      setLoadProgress(0);
      setUri(next);
      setLoadAttempt((attempt) => attempt + 1);
      setTimedOut(false);
      setLoadFailed(false);
      setIsLoading(true);
    };
    if (current.current.startsWith(WEB_APP_URL + '/game')) {
      Alert.alert('Leave this board?', 'Open the new challenge instead?', [
        { text: 'Keep playing', style: 'cancel' },
        { text: 'Open', onPress: open },
      ]);
    } else open();
  }, []);
  useEffect(() => {
    let active = true;
    const sub = Linking.addEventListener('url', ({ url }) => openLink(url));
    void Linking.getInitialURL()
      .then((url) => {
        if (!active || current.current !== WEB_APP_URL) return;
        current.current = gameLink(url) ?? WEB_APP_URL;
        setUri(current.current);
      })
      .catch(() => {
        if (active) setUri(WEB_APP_URL);
      });
    return () => {
      active = false;
      sub.remove();
    };
  }, [openLink]);
  const offline = IS_REMOTE_WEB_APP && (isConnected === false || isInternetReachable === false);
  // After a successful load, a temporary network drop must not destroy an active game.
  const showErrorScreen = loadFailed || (isLoading && (offline || timedOut));

  const retry = useCallback(() => {
    canGoBack.current = false;
    setUri(current.current);
    setTimedOut(false);
    setLoadFailed(false);
    setLoadProgress(0);
    setIsLoading(true);
    // Remount to retry even when Android is currently displaying its error page.
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  const finishLoading = useCallback(() => {
    // A late success may recover a slow connection. A document HTTP error
    // can also emit load-finish and must remain visible until a real retry.
    setTimedOut(false);
    setLoadProgress(1);
    setIsLoading(false);
  }, []);

  const handleLoadFailure = useCallback(() => {
    setIsLoading(false);
    setLoadFailed(true);
  }, []);

  useEffect(() => {
    if (!uri || offline || !isLoading || loadFailed) return;

    // Never leave the native overlay up indefinitely when WebView callbacks stall.
    const timeout = setTimeout(() => setTimedOut(true), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [isLoading, loadAttempt, loadFailed, offline, uri]);

  const confirmBack = useCallback(() => {
    if (exitPromptVisible.current) return;
    const path = new URL(current.current).pathname;
    const lobby = () => {
      current.current = WEB_APP_URL;
      canGoBack.current = false;
      setLoadProgress(0);
      setUri(WEB_APP_URL);
      setTimedOut(false);
      setLoadFailed(false);
      setIsLoading(true);
      setLoadAttempt((x) => x + 1);
    };
    if (path !== '/' && path !== '/game') {
      if (canGoBack.current && web.current && !loadFailed) web.current.goBack();
      else lobby();
      return;
    }
    exitPromptVisible.current = true;
    const dismiss = () => {
      exitPromptVisible.current = false;
    };
    const game = path === '/game';
    Alert.alert(
      game ? 'Leave this board?' : 'Exit Wizard’s Chess?',
      game ? 'Return to the lobby?' : 'Close the app?',
      [
        { text: 'Stay', style: 'cancel', onPress: dismiss },
        {
          text: game ? 'Lobby' : 'Exit',
          onPress: () => {
            dismiss();
            if (game && web.current && !loadFailed && !isLoading)
              web.current.injectJavaScript("window.dispatchEvent(new Event('wc:lobby'));true;");
            else if (game) lobby();
            else BackHandler.exitApp();
          },
        },
      ],
      { cancelable: true, onDismiss: dismiss },
    );
  }, [loadFailed, isLoading]);

  const activeVoice = useRef<string | null>(null);
  const recoveries = useRef(0);
  const cancelVoice = useCallback(() => {
    activeVoice.current = null;
    speech?.stop(true);
  }, []);

  const deliverVoice = useCallback((data: {type: string; id: string; text: string; isFinal: boolean}) => {
    if (!data.id || activeVoice.current !== data.id) return;
    if (data.isFinal || data.type === 'VOICE_ERROR') activeVoice.current = null;
    web.current?.injectJavaScript(
      "if(location.origin==='https://www.wizchess.fun')window.__wcVoice?.(" +
        JSON.stringify(data) + ");true;",
    );
  }, []);

  useEffect(() => {
    if (!speech) return;
    const sub = DeviceEventEmitter.addListener('WizVoice', deliverVoice);
    return () => { sub.remove(); cancelVoice(); };
  }, [cancelVoice, deliverVoice, loadAttempt]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (!isGameOrigin(event.nativeEvent.url) || event.nativeEvent.data.length > 2048) return;
      let message: NativeMessage | null;

      try {
        message = JSON.parse(event.nativeEvent.data) as NativeMessage | null;
      } catch {
        return;
      }

      if (!message || typeof message.type !== 'string') return;

      switch (message.type) {
        case 'ROUTE':
          if (message.url && isGameOrigin(message.url)) current.current = message.url;
          break;
        case 'START_VOICE': {
          const { id, lang } = message;
          if (!speech || typeof id !== 'string' || !/^\d{1,10}$/.test(id)) return;
          activeVoice.current = id;
          const denied = () => deliverVoice({ type: 'VOICE_ERROR', id, text: 'not-allowed', isFinal: true });
          void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)
            .then(status => {
              if (activeVoice.current !== id) return;
              if (status !== PermissionsAndroid.RESULTS.GRANTED) return denied();
              speech.start(id, typeof lang === 'string' && /^[a-zA-Z-]{2,24}$/.test(lang) ? lang : 'en-US');
            }).catch(denied);
          break;
        }
        case 'STOP_VOICE':
          if (activeVoice.current === message.id) {
            if (message.abort) cancelVoice();
            else speech?.stop(false);
          }
          break;
        case 'GOOGLE_SIGN_IN':
        case 'CONNECT_ACCOUNT':
          // Android WebMessageListener supplies only the sender origin. ROUTE
          // follows Next.js history, including client-side login navigation.
          if (/^\/auth\/(login|signup)\/?$/.test(new URL(current.current).pathname)) {
            void Linking.openURL(WEB_APP_URL + '/auth/connect').catch(() =>
              Alert.alert('Open your browser', 'Visit www.wizchess.fun/auth/connect for an app code.'),
            );
          }
          break;
        case 'DAILY_CALENDAR': {
          const calendar = dailyCalendar(message);
          if (calendar)
            void Linking.openURL(calendar).catch(() =>
              Alert.alert('Calendar unavailable', 'You can add wizchess.fun/daily in your calendar.'),
            );
          break;
        }
        case 'SHARE': {
          const content = sharePayload(message);
          const reply = (ok: boolean) =>
            web.current?.injectJavaScript('window.__wizardShareResult?.(' + String(ok) + ');true;');
          if (!content) {
            reply(false);
            break;
          }
          void Share.share({ message: content })
            .then((result) => reply(result.action === Share.sharedAction))
            .catch(() => reply(false));
          break;
        }
        case 'BACK':
          if (!message.url || !isGameOrigin(message.url)) return;
          current.current = message.url;
          confirmBack();
          break;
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
    },
    [confirmBack, cancelVoice, deliverVoice],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!web.current || showErrorScreen || isLoading) confirmBack();
      else web.current.injectJavaScript(backInGame);
      return true;
    });
    return () => sub.remove();
  }, [showErrorScreen, isLoading, confirmBack]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar hidden />
      {uri && (
        <WebView<object>
          ref={web}
          key={loadAttempt}
          source={{ uri }}
          style={styles.webView}
          containerStyle={styles.webViewContainer}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          cacheEnabled={true}
          pullToRefreshEnabled={false}
          allowsInlineMediaPlayback={true}
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo={true}
          overScrollMode="never"
          bounces={false}
          originWhitelist={['*']}
          mixedContentMode="never"
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          geolocationEnabled={false}
          thirdPartyCookiesEnabled={false}
          javaScriptCanOpenWindowsAutomatically={false}
          injectedJavaScript={setupBridge}
          injectedJavaScriptBeforeContentLoaded={setupBridge}
          onNavigationStateChange={(state) => {
            if (isGameOrigin(state.url)) {
              current.current = state.url;
              canGoBack.current = state.canGoBack;
            }
          }}
          onShouldStartLoadWithRequest={(request) => {
            if (isGameOrigin(request.url)) return true;
            if (/^mailto:anandkrishmj@gmail\.com(?:\?|$)/i.test(request.url))
              void Linking.openURL(request.url).catch(() => undefined);
            return false;
          }}
          onOpenWindow={({ nativeEvent }) => {
            const link = gameLink(nativeEvent.targetUrl);
            if (link) openLink(link);
            else if (nativeEvent.targetUrl === WEB_APP_URL + '/privacy#conduct') {
              web.current?.injectJavaScript("location.assign('/privacy#conduct');true;");
            }
          }}
          onContentProcessDidTerminate={handleLoadFailure}
          androidLayerType="hardware"
          webviewDebuggingEnabled={__DEV__}
          onMessage={handleMessage}
          // Android emits load-start for pushState too, without a matching
          // finish. Only mounting a new WebView should arm the boot timeout.
          onLoad={finishLoading}
          onLoadProgress={(event) => {
            const progress = event.nativeEvent.progress;
            setLoadProgress(progress);
          }}
          onError={(event) => {
            if (__DEV__) console.warn('[WebView] Load error:', event.nativeEvent);
            handleLoadFailure();
          }}
          onRenderProcessGone={() => {
            cancelVoice();
            if (recoveries.current++ === 0) retry();
            else handleLoadFailure();
          }}
          onHttpError={(event) => {
            const withoutTrailingSlash = (url: string) => url.replace(/\/$/, '');
            if (
              event.nativeEvent.statusCode >= 400 &&
              withoutTrailingSlash(event.nativeEvent.url) === withoutTrailingSlash(current.current)
            ) {
              handleLoadFailure();
            }
          }}
        />
      )}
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
