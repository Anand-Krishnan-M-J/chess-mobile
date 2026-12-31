import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { WEB_APP_URL as host, dailyCalendar, gameLink, sharePayload, isGameOrigin } from '../gameLinks.ts';
import { installBridge, backInGame } from '../webBridge.ts';

test('Only official HTTPS game routes can launch games', () => {
  for (const raw of [
    null,
    '',
    'https://example.com',
    'http://www.wizchess.fun/game',
    host + '.example/game',
    host + '/auth/login',
    host + '/game?gameId=BAD',
    host + '/unknown',
  ]) {
    assert.equal(gameLink(raw), null);
  }
  assert.equal(isGameOrigin('https://name@www.wizchess.fun/'), false);
  assert.equal(gameLink(host + '/game?gameId=abc234&unused=yes'), host + '/game?gameId=ABC234');
  assert.equal(gameLink(host + '/battle'), host + '/battle');
});

test('Archive shares keep the correct day and puzzle', () => {
  const url = host + '/daily?issue=125&p=puzzle-099';
  assert.equal(gameLink(url), url);
  assert.equal(sharePayload({ url, text: 'Your turn' }), 'Your turn\n' + url);
  assert.equal(sharePayload({ text: 'Your turn ' + url }), 'Your turn ' + url);
  assert.equal(sharePayload({ url, text: 'https://example.com' }), null);
  assert.equal(sharePayload({ text: 'Join me' }), null);
  assert.equal(sharePayload({ url, text: 'a'.repeat(601) }), null);
});

test('Native bridge and back scripts are valid JS', () => {
  for (const script of [installBridge, backInGame]) assert.doesNotThrow(() => new Function(script));
});

// Exercise the actual injected scripts with a stub native host and no device permissions.
function mockPage(origin = host) {
  const messages = [];
  const page = {
    location: { origin, href: origin + '/' },
    history: {
      pushState(_state, _title, path) {
        page.location.href = origin + path;
      },
      replaceState(_state, _title, path) {
        page.location.href = origin + path;
      },
    },
    navigator: {},
    ReactNativeWebView: { postMessage: (raw) => messages.push(JSON.parse(raw)) },
    setTimeout,
    clearTimeout,
    DOMException,
    CustomEvent,
    EventTarget,
    dispatchEvent() { return true; },
    Event,
    addEventListener() {},
  };
  page.window = page.top = page;
  return { page, messages };
}

test('Bridge attaches once, tracks internal routes and ignores other origins', () => {
  const { page, messages } = mockPage();
  runInNewContext(installBridge, page);
  runInNewContext(installBridge, page);
  page.history.pushState({}, '', '/daily');
  page.history.replaceState({}, '', '/game?gameId=ABC234');
  assert.deepEqual(messages.map((m) => m.url), [host + '/', host + '/daily', host + '/game?gameId=ABC234']);
  const outside = mockPage('https://example.com');
  runInNewContext(installBridge, outside.page);
  assert.equal(outside.messages.length, 0);
  assert.equal(outside.page.navigator.share, undefined);
});

test('Share bridge handles a native success, cancellation and second tap', async () => {
  const { page, messages } = mockPage();
  runInNewContext(installBridge, page);
  const data = { url: host + '/game?gameId=ABC234', text: 'Play a duel' };
  const first = page.navigator.share(data);
  const duplicate = page.navigator.share(data);
  page.__wizardShareResult(true);
  await first;
  await assert.rejects(duplicate, /in progress/);
  assert.equal(messages.filter((m) => m.type === 'SHARE').length, 1);
  assert.equal(sharePayload(messages.at(-1)), data.text + '\n' + data.url);
  const second = page.navigator.share(data);
  page.__wizardShareResult(false);
  await assert.rejects(second, { name: 'AbortError' });
});

test('Back cancels an open dialog before asking the shell to leave the board', () => {
  const { page, messages } = mockPage();
  let cancelled = false;
  page.document = {
    querySelector: () => ({ dispatchEvent: (event) => { cancelled = event.type === 'cancel'; } }),
  };
  runInNewContext(backInGame, page);
  assert.equal(cancelled, true);
  assert.equal(messages.length, 0);
  page.document.querySelector = () => null;
  runInNewContext(backInGame, page);
  assert.deepEqual(messages, [{ type: 'BACK', url: host + '/' }]);
});

test('Android links cover guides and puzzle collections without forwarding arbitrary data', () => {
  const { expo } = JSON.parse(readFileSync(new URL('../app.json', import.meta.url)));
  const [filter] = expo.android.intentFilters;
  assert.equal(filter.autoVerify, true);
  for (const rule of filter.data) {
    assert.equal(rule.scheme + '://' + rule.host, host);
    if (rule.path && rule.path !== '/game') assert.equal(gameLink(host + rule.path), host + rule.path);
  }
  for (const path of ['/puzzles/puzzle-001', '/puzzles/puzzle-100', '/puzzles/mate-in-1',
    '/puzzles/mate-in-2', '/puzzles/mate-in-3', '/puzzles/queen-sacrifice', '/play-with-friends',
    '/play-vs-computer', '/wizards-chess-rules', '/voice-controlled-chess', '/mcgonagall-chess-puzzle']) {
    assert.ok(filter.data.some(rule => rule.path === path || (rule.pathPrefix && path.startsWith(rule.pathPrefix))));
    assert.equal(gameLink(host + path + '/?returnTo=profile#invite'), host + path);
  }
  for (const path of ['/puzzles/puzzle-101','/puzzles/puzzle-000','/puzzles/mate-in-5','/auth/signup','/profile']) {
    assert.equal(gameLink(host + path), null);
  }
  assert.equal(gameLink(host + '/daily?issue=42&p=puzzle-999'),host + '/daily');
});

test('Only an explicit calendar template can leave the app', () => {
  const dates = '20270101T180000/20270101T181000';
  const target = new URL(dailyCalendar({ dates, repeat: true }));
  assert.equal(target.origin, 'https://calendar.google.com');
  assert.equal(target.searchParams.get('details'), host + '/daily');
  assert.equal(target.searchParams.get('recur'), 'RRULE:FREQ=DAILY');
  assert.equal(new URL(dailyCalendar({ dates, repeat: false })).searchParams.has('recur'), false);
  for (const input of ['https://example.org', dates + '&text=oops', '20269932T290000']) {
    assert.equal(dailyCalendar({ dates: input, repeat: false }), null);
  }
});

test('In-game history changes do not start another native loading timeout', () => {
  const shell = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(shell, /onLoadStart\s*=/);
  assert.match(shell, /onLoad=\{finishLoading\}/);
  assert.match(shell, /onRenderProcessGone=[\s\S]*recoveries\.current\+\+ === 0\) retry\(\);\s*else handleLoadFailure\(\)/);
});

test('Android Back prefers the focused dialog over an earlier open dialog', () => {
  const { page, messages } = mockPage();
  let closed = false;
  page.document = {
    activeElement: { closest: () => ({ dispatchEvent: (event) => {closed = event.type === 'cancel';} }) },
    querySelector: () => assert.fail('Dismiss only the top dialog'),
  };
  runInNewContext(backInGame, page);
  assert.ok(closed);
  assert.deepEqual(messages, []);
});

test('Account Back is handled by the web form before leaving the WebView', () => {
  const { page, messages } = mockPage();
  page.location.pathname = '/auth/signup';
  page.document = { querySelector: () => null };
  page.dispatchEvent = (event) => {
    assert.equal(event.type, 'wc:account-back');
    event.preventDefault();
    return false;
  };
  runInNewContext(backInGame, page);
  assert.deepEqual(messages, []);
});
test('Voice partials, final results and cancel use the active recognition session', () => {
  const { page, messages } = mockPage();
  page.__wcAndroidSpeech = true;
  runInNewContext(installBridge, page);
  const rec = new page.SpeechRecognition();
  const results = [];
  rec.onresult = ({results: [r]}) => results.push([r[0].transcript,r.isFinal]);
  rec.onend = () => results.push('end');
  rec.start();
  const {id,type} = messages.at(-1);
  assert.equal(type,'START_VOICE');
  page.__wcVoice({type:'VOICE_RESULT',id,text:'knight',isFinal:false});
  page.__wcVoice({type:'VOICE_RESULT',id,text:'knight f3',isFinal:true});
  rec.start();
  page.__wcVoice({type:'VOICE_RESULT',id,text:'late',isFinal:true});
  rec.abort();
  assert.deepEqual(results,[['knight',false],['knight f3',true],'end','end']);
  assert.equal(messages.at(-1).type,'STOP_VOICE');
});
