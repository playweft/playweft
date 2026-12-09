import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function fixture({mobile=true,touchPoints=mobile?1:0,userAgent=mobile?'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile':'Mozilla/5.0 (Windows NT 10.0) Chrome/130'}={}) {
  const effects=[],locks=[],unlocks=[],fullscreen=[],listeners=new Map(),updates=new Map();let exits=0;
  const query={matches:false,addEventListener(){},removeEventListener(){}};
  const orientation={lock(value){let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});locks.push({value,resolve,reject});return promise;},unlock(){unlocks.push(true);},addEventListener(){},removeEventListener(){}};
  const document={documentElement:{requestFullscreen(){let resolve;const promise=new Promise(done=>resolve=done);fullscreen.push({resolve(){document.fullscreenElement=document.documentElement;resolve();}});return promise;}},visibilityState:'visible',fullscreenElement:null,
    exitFullscreen:async()=>{exits++;document.fullscreenElement=null;},addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type){listeners.delete(type);}};
  const window={matchMedia:()=>query,setTimeout,clearTimeout};
  let stateIndex=0;
  const react={useCallback:fn=>fn,useRef:value=>({current:value}),useState:value=>{const index=stateIndex++;return [typeof value==='function'?value():value,next=>updates.set(index,next)];},useEffect:fn=>effects.push(fn)};
  const navigator={maxTouchPoints:touchPoints,userAgent};
  const policy={exports:{}};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../apps/web/src/features/game/game-viewport-policy.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:policy,exports:policy.exports,navigator});
  const source=readFileSync(new URL('../apps/web/src/features/game/use-game-viewport.ts',import.meta.url),'utf8');
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  const module={exports:{}};
  vm.runInNewContext(outputText,{module,exports:module.exports,window,document,screen:{orientation},navigator,console:{warn(){}},require:name=>{if(name==='./game-viewport-policy')return policy.exports;assert.equal(name,'react');return react;}});
  const mount=()=>{stateIndex=0;const controller=module.exports.useGameViewport(true,{orientation:'landscape'});return {controller,start:effects.at(-1)};};
  return {...mount(),mount,locks,unlocks,fullscreen,document,orientation,listeners,navigator,query,updates,api:module.exports,get exits(){return exits;}};
}
test('exiting before a hook-started orientation lock resolves still unlocks the screen',async()=>{
  const f=fixture();const cleanup=f.start();assert.equal(f.locks.length,1);
  cleanup();await flush();
  assert.equal(f.unlocks.length,1,"unlock must not wait for the native promise");
  f.locks[0].resolve();await flush();
  assert.equal(f.unlocks.length,2,"a late successful lock must also be released");
});
test('an immediately restarted effect retains the lock for the replacement session',async()=>{
  const f=fixture();const first=f.start();first();const second=f.start();
  f.locks[0].resolve();f.locks[1].resolve();await flush();
  assert.equal(f.unlocks.length,0);
  second();await flush();assert.equal(f.unlocks.length,1);
});

test('cleanup of a previous component cannot unlock a newer game component',async()=>{
  const f=fixture();const old=f.start();old();const fresh=f.mount().start();
  f.locks[1].resolve();await flush();
  f.locks[0].resolve();await flush();assert.equal(f.unlocks.length,0);
  fresh();await flush();assert.equal(f.unlocks.length,1);
});
test('fullscreen requests completing after game exit are also retired',async()=>{
  const f=fixture({mobile:false});const cleanup=f.start();
  const pending=f.controller.enterPreferredOrientation();assert.equal(f.fullscreen.length,1);
  cleanup();await flush();f.fullscreen[0].resolve();await pending;await flush();
  assert.equal(f.exits,1);assert.equal(f.document.fullscreenElement,null);
});
test('fullscreenchange does not make retirement skip orientation unlock',async()=>{
  const f=fixture();const cleanup=f.start();f.locks[0].resolve();await flush();
  f.listeners.get('fullscreenchange')();cleanup();await flush();
  assert.equal(f.unlocks.length,1);
});
test('unlock errors do not prevent owned fullscreen from being released',async()=>{
  const f=fixture();const pending=f.api.prepareGameOrientation('landscape');
  f.locks[0].reject({name:'SecurityError'});await flush();f.fullscreen[0].resolve();await flush();
  f.locks[1].resolve();await pending;
  f.orientation.unlock=()=>{throw new Error('hidden document');};
  await f.api.releaseGameFullscreen();assert.equal(f.exits,1);assert.equal(f.document.fullscreenElement,null);
});

test('a native orientation lock that never settles cannot prevent fullscreen cleanup',async()=>{
  const f=fixture();const pending=f.api.prepareGameOrientation('landscape');
  f.locks[0].reject({name:'SecurityError'});await flush();f.fullscreen[0].resolve();await flush();
  assert.equal(f.locks.length,2);
  // Android Chrome can rotate successfully while this second promise hangs.
  const cleanup=f.start();cleanup();await flush();
  assert.equal(f.unlocks.length,1);
  assert.equal(f.exits,1);assert.equal(f.document.fullscreenElement,null);
  void pending;
});

test('a stuck lock cannot delay cleanup of a separately completed fullscreen request',async()=>{
  const f=fixture();const cleanup=f.start(); // First hook lock never settles.
  void f.controller.enterPreferredOrientation();
  f.locks[1].reject({name:'SecurityError'});await flush();
  assert.equal(f.fullscreen.length,1);
  cleanup();await flush();assert.equal(f.unlocks.length,1);
  f.fullscreen[0].resolve();await flush();
  assert.equal(f.exits,1);assert.equal(f.document.fullscreenElement,null);
});

test('touch-capable desktop browsers and unknown environments never attempt native orientation locking',async()=>{
  for(const userAgent of ['Mozilla/5.0 (Windows NT 10.0) Chrome/130','Mozilla/5.0 (X11; Linux x86_64) MicroMessenger/4.0','unknown']){
    const f=fixture({mobile:false,touchPoints:10,userAgent});
    assert.equal(await f.api.prepareGameOrientation('landscape'),'failed');
    const cleanup=f.start();await flush();assert.equal(f.locks.length,0);assert.equal(f.updates.get(0),undefined);
    const enter=f.controller.enterPreferredOrientation();assert.equal(f.fullscreen.length,1);f.fullscreen[0].resolve();await enter;
    assert.equal(f.locks.length,0);assert.equal(f.updates.get(0),undefined);cleanup();await flush();
  }
});

test('unsupported native locking stays nonblocking, stops retries and preserves fullscreen controls',async()=>{
  const f=fixture();const cleanup=f.start();f.locks[0].reject({name:'NotSupportedError'});await flush();
  assert.equal(f.updates.get(0),undefined);assert.equal(f.exits,0);
  f.listeners.get('visibilitychange')();await flush();assert.equal(f.locks.length,1);
  f.query.matches=true;f.listeners.get('fullscreenchange')();assert.equal(f.updates.get(1),true);
  const enter=f.controller.enterPreferredOrientation();assert.equal(f.fullscreen.length,1);f.fullscreen[0].resolve();await enter;
  assert.equal(f.locks.length,1);assert.equal(f.updates.get(0),undefined);cleanup();await flush();
});

test('WeChat guidance requires a mobile environment, a landscape game and a portrait viewport',()=>{
  const f=fixture({userAgent:'Mozilla/5.0 (Linux; Android 14) MicroMessenger/8.0'});
  assert.equal(f.api.shouldShowWeChatLandscapeGuidance('landscape'),true);
  assert.equal(f.api.shouldShowWeChatLandscapeGuidance('portrait'),false);
  f.query.matches=true;assert.equal(f.api.shouldShowWeChatLandscapeGuidance('landscape'),false);
  const desktop=fixture({mobile:false,touchPoints:10,userAgent:'Mozilla/5.0 (Windows NT 10.0) MicroMessenger/4.0'});
  assert.equal(desktop.api.shouldShowWeChatLandscapeGuidance('landscape'),false);
});

test('orientation failures from a previous device environment cannot poison desktop controls',async()=>{
  const f=fixture();const cleanup=f.start();
  f.navigator.userAgent='Mozilla/5.0 (Windows NT 10.0) Chrome/130';
  assert.equal(await f.api.prepareGameOrientation('landscape'),'failed');
  f.locks[0].reject({name:'NotSupportedError'});await flush();
  const desktop=f.mount();const replacement=desktop.start();await flush();
  const enter=desktop.controller.enterPreferredOrientation();assert.equal(f.fullscreen.length,1);f.fullscreen[0].resolve();await enter;
  assert.equal(f.updates.get(0),undefined);assert.equal(f.locks.length,1);
  cleanup();replacement();await flush();
});
