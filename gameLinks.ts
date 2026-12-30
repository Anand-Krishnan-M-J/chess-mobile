export const WEB_APP_URL = 'https://www.wizchess.fun';

export function isGameOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return url.origin === WEB_APP_URL && !url.username && !url.password;
  } catch {
    return false;
  }
}

const publicPaths = new Set([
  '/battle',
  '/tower',
  '/puzzles',
  '/play-with-friends',
  '/play-vs-computer',
  '/voice-controlled-chess',
  '/wizards-chess-rules',
  '/mcgonagall-chess-puzzle',
  '/rules',
  '/advanced-chess',
  '/armory',
  '/puzzles/mate-in-1',
  '/puzzles/mate-in-2',
  '/puzzles/mate-in-3',
  '/puzzles/queen-sacrifice',
]);
function isPuzzle(id: string | null) {
  return id !== null && /^puzzle-(00[1-9]|0[1-9][0-9]|100)$/.test(id);
}

// Reconstruct incoming links. Do not forward arbitrary query parameters into auth or the bridge.
export function gameLink(value: string | null): string | null {
  if (!value || !isGameOrigin(value)) return null;
  const url = new URL(value);
  const path = url.pathname.replace(/\/$/, '');
  if (path === '/game') {
    const id = url.searchParams.get('gameId')?.trim().toUpperCase();
    return id && /^[A-Z0-9]{6}$/.test(id) ? WEB_APP_URL + '/game?gameId=' + id : null;
  }
  if (path === '/daily') {
    const issue = url.searchParams.get('issue');
    const puzzle = url.searchParams.get('p');
    const dated = issue && /^\d{1,7}$/.test(issue) && isPuzzle(puzzle);
    return WEB_APP_URL + '/daily' + (dated ? '?issue=' + issue + '&p=' + puzzle : '');
  }
  if (publicPaths.has(path)) return WEB_APP_URL + path;
  if (path.startsWith('/puzzles/') && isPuzzle(path.slice('/puzzles/'.length))) return WEB_APP_URL + path;
  return null;
}

export function sharePayload(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const { text, url } = data as { text?: unknown; url?: unknown };
  if (typeof text !== 'string' || text.length > 600) return null;
  const links = text.match(/https?:\/\/\S+/gi) ?? [];
  if (links.some((link) => !gameLink(link))) return null;
  const target = typeof url === 'string' ? gameLink(url) : null;
  if (url && !target) return null;
  if (!target && !links.length) return null;
  return [text.trim(), target].filter(Boolean).join('\n');
}

// Only a fixed Calendar template may leave the app. No arbitrary external URL.
export function dailyCalendar(data: unknown) {
  if (!data || typeof data !== 'object') return null;
  const { dates, repeat } = data as { dates?: unknown; repeat?: unknown };
  const pair = /^20\d{6}T(?:[01]\d|2[0-3])[0-5]\d00\/20\d{6}T(?:[01]\d|2[0-3])[0-5]\d00$/;
  if (typeof dates !== 'string' || !pair.test(dates) || typeof repeat !== 'boolean') return null;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Wizard’s Chess · Daily Checkmate',
    details: 'https://www.wizchess.fun/daily',
    dates,
  });
  if (repeat) params.set('recur', 'RRULE:FREQ=DAILY');
  return 'https://calendar.google.com/calendar/render?' + params.toString();
}
