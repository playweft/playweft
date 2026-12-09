import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const module={exports:{}};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../apps/web/src/features/game/game-viewport-policy.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports});
const {gameDeviceEnvironment:device,gameDeviceEnvironmentKey:key,gameOrientationRecovery:recovery}=module.exports;

test('device classification keeps touch desktops separate from mobile operating systems',()=>{
  for(const identity of [
    {userAgent:'Mozilla/5.0 (Windows NT 10.0) Chrome/130',maxTouchPoints:10},
    {userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130',maxTouchPoints:0},
    {userAgent:'Mozilla/5.0 (X11; Linux x86_64) Chrome/130',maxTouchPoints:10},
    {userAgent:'Mozilla/5.0 (X11; CrOS x86_64) Chrome/130',maxTouchPoints:10},
    {userAgent:'test',maxTouchPoints:10,userAgentData:{mobile:false,platform:'Windows'}},
    {userAgent:'Mozilla/5.0 (Windows NT 10.0) MicroMessenger/4.0',maxTouchPoints:10},
  ]) assert.equal(device(identity),'desktop');
  for(const identity of [
    {userAgent:'Mozilla/5.0 (Linux; Android 14) Mobile',maxTouchPoints:0},
    {userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',maxTouchPoints:5},
    {userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)',maxTouchPoints:5},
    {userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605',maxTouchPoints:5},
    {userAgent:'test',maxTouchPoints:5,userAgentData:{mobile:false,platform:'Android'}},
    {userAgent:'test',maxTouchPoints:0,userAgentData:{mobile:true,platform:''}},
  ]) assert.equal(device(identity),'mobile');
  assert.equal(device({userAgent:'unknown',maxTouchPoints:10}),'unknown');
});

test('orientation recovery follows an unmet mobile requirement and capabilities, not an API error alone',()=>{
  const base={mobile:true,orientationMatches:false,nativeLockAvailable:true,nativeLockUnsupported:false,externalBrowserRequired:false};
  assert.equal(recovery(base),'native');
  assert.equal(recovery({...base,nativeLockAvailable:false}),'manual');
  assert.equal(recovery({...base,nativeLockUnsupported:true}),'manual');
  assert.equal(recovery({...base,externalBrowserRequired:true}),'external');
  for(const nativeLockUnsupported of [false,true]){
    assert.equal(recovery({...base,mobile:false,nativeLockUnsupported,externalBrowserRequired:true}),'none');
    assert.equal(recovery({...base,orientationMatches:true,nativeLockUnsupported,externalBrowserRequired:true}),'none');
  }
});

test('environment identity changes when device emulation or browser identity changes',()=>{
  const desktop={userAgent:'Mozilla/5.0 (Windows NT 10.0)',maxTouchPoints:10};
  const mobile={userAgent:'Mozilla/5.0 (Linux; Android 14)',maxTouchPoints:5};
  assert.notEqual(key(desktop),key(mobile));
  assert.equal(key(desktop),key({...desktop,maxTouchPoints:0}));
});
