// A feature-detected share fallback for Android System WebView. No credentials cross this bridge.
export const installBridge = `
(function () {
  if (location.origin !== 'https://www.wizchess.fun' || window.top !== window || window.__wizardInstalled) return;
  window.__wizardInstalled = true;
  window.__vigilHaptics = true;
  window.__wcConnect = true;
  window.__wcCalendar = true;
  window.__wcHistoryNavigation = true;
  const send = data => window.ReactNativeWebView.postMessage(JSON.stringify(data));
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
  window.ReactNativeWebView.postMessage(JSON.stringify({type:'BACK'}));
})();true;`;
