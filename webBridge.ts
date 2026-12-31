// A feature-detected share fallback for Android System WebView. No credentials cross this bridge.
export const installBridge = `
(function () {
  if (location.origin !== 'https://www.wizchess.fun' || window.top !== window || window.__wizardInstalled) return;
  window.__wizardInstalled = true;
  window.__IS_NATIVE_APP__ = true;
  window.__vigilHaptics = true;
  window.__wcConnect = true;
  window.__wcCalendar = true;
  window.__wcHistoryNavigation = true;
  const send = data => window.ReactNativeWebView.postMessage(JSON.stringify(data));
  // Present the existing game's Web Speech API with Android recognition events.
  if (window.__wcAndroidSpeech) {
    let current;
    let sequence = 0;
    class AndroidSpeech extends EventTarget {
      lang = 'en-US';
      start() {
        if (current) throw new DOMException('Already listening', 'InvalidStateError');
        this.id = String(++sequence);
        current = this;
        send({type:'START_VOICE', id:this.id, lang:this.lang});
      }
      stop() {
        if (current === this) send({type:'STOP_VOICE',id:this.id});
      }
      abort() {
        if (current !== this) return;
        current = null;
        send({type:'STOP_VOICE',id:this.id,abort:true});
        this.onend?.(new Event('end'));
      }
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = AndroidSpeech;
    window.__wcVoice = data => {
      const rec = current;
      if (!rec || rec.id !== data.id) return;
      if (data.type === 'VOICE_READY') return rec.onstart?.(new Event('start'));
      if (data.type === 'VOICE_ERROR') {
        current = null;
        rec.onerror?.({error:data.text});
      } else if (data.type === 'VOICE_RESULT') {
        const result = [{transcript:data.text, confidence:1}];
        result.isFinal = data.isFinal;
        if (data.isFinal) current = null;
        rec.onresult?.({resultIndex:0, results:[result]});
        if (!data.isFinal) return;
      } else return;
      rec.onend?.(new Event('end'));
    };
    addEventListener('pagehide', () => current?.abort());
  }
  if (typeof navigator.share !== 'function') {
    let current;
    Object.defineProperty(navigator, 'share', {configurable:true, value: data => new Promise((resolve,reject)=>{
      if (current) return reject(new Error('Sharing in progress'));
      const timer = setTimeout(()=>{current=null;reject(new Error('Share timeout'))}, 60000);
      current = success => {
        clearTimeout(timer); current=null;
        if(success) resolve();
        else reject(new DOMException('Cancelled','AbortError'));
      };
      send({type:'SHARE',text:String(data.text || ''),url:String(data.url || '')});
    })});
    window.__wizardShareResult = value => { if(current) current(value); };
  }
  const locationChanged = () => send({type:'ROUTE',url:location.href});
  addEventListener('popstate', locationChanged);
  for(const method of ['pushState','replaceState']){
    const native = history[method];
    history[method]=function(...args){const result=native.apply(this,args);locationChanged();return result};
  }
  locationChanged();
})(); true;`;

export const backInGame = `
(function(){
  const modal=document.activeElement?.closest?.('dialog[open]') || document.querySelector('dialog[open]');
  if (modal) {modal.dispatchEvent(new Event('cancel',{cancelable:true})); return;}
  if (location.pathname && location.pathname.startsWith('/auth/') &&
      !window.dispatchEvent(new Event('wc:account-back',{cancelable:true}))) return;
  if (!window.dispatchEvent(new CustomEvent('wc:hardware-back', {cancelable:true, detail:{type:'HARDWARE_BACK'}}))) return;
  window.ReactNativeWebView.postMessage(JSON.stringify({type:'BACK',url:location.href}));
})();true;`;
