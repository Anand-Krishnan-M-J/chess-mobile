export type NativeChessEvent = 'MOVE' | 'CAPTURE' | 'PAWN_SELECT' | 'PAWN_SCRAPE' | 'PAWN_IMPACT' | 'CHECK' | 'GAME_OVER';

/** Safe to call in the normal web app: it does nothing outside the native WebView. */
export function notifyNative(type: NativeChessEvent): void {
  if (typeof window === 'undefined') return;

  const bridge = (
    window as Window & {
      ReactNativeWebView?: { postMessage: (message: string) => void };
    }
  ).ReactNativeWebView;

  bridge?.postMessage(JSON.stringify({ type }));
}
