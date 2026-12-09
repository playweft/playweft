import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function fixture() {
  let time = 0, sequence = 0, activations = 0;
  const frames = new Map(), effects = [], windowListeners = new Map(), documentListeners = new Map();
  const document = { visibilityState: 'visible', activeElement: null,
    addEventListener: (type, fn) => documentListeners.set(type, fn),
    removeEventListener: type => documentListeners.delete(type) };
  const window = {
    addEventListener: (type, fn) => windowListeners.set(type, fn),
    removeEventListener: type => windowListeners.delete(type) };
  const pads = [{ index: 0, id: 'pad', connected: true, mapping: 'standard', buttons: [{ pressed: false }] }];
  const captured = new Set();
  let gamepadFocus = false;
  const button = { isConnected: true, dataset: {},
    classList: { contains: name => name === 'gamepad-focus' && gamepadFocus },
    focus() { document.activeElement = button; },
    setPointerCapture: id => captured.add(id),
    hasPointerCapture: id => captured.has(id),
    releasePointerCapture: id => captured.delete(id),
    getBoundingClientRect: () => ({ left: 0, right: 240, top: 0, bottom: 48 }) };
  const progress = { style: { transform: 'scaleX(0)' } };
  const react = { useRef: value => ({ current: value }), useCallback: fn => fn, useEffect: fn => effects.push(fn) };
  const jsx = (type, props) => ({ type, props });
  const { outputText } = ts.transpileModule(readFileSync(new URL('../apps/web/src/features/game/SimulatedLandscapeButton.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, { module, exports: module.exports, window, document,
    performance: { now: () => time }, navigator: { getGamepads: () => pads },
    requestAnimationFrame: fn => (frames.set(++sequence, fn), sequence), cancelAnimationFrame: id => frames.delete(id),
    require(name) {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (name === 'lucide-react') return { Smartphone() {} };
      if (name === '@/app/i18n') return { useI18n: () => ({ t: key => key }) };
      throw new Error(name);
    },
  });
  const tree = module.exports.default({ className: 'dialog-action', onEnable: () => activations++ });
  tree.props.ref.current = button;
  tree.props.children[0].props.ref.current = progress;
  const cleanups = effects.map(fn => fn());
  const event = (overrides = {}) => ({ currentTarget: button, pointerId: 1, button: 0, isPrimary: true, preventDefault() {}, ...overrides });
  const call = (name, overrides) => tree.props[name](event(overrides));
  const tick = elapsed => { time += elapsed; for (const [id, fn] of [...frames]) { frames.delete(id); fn(time); } };
  return { button, progress, document, pads, frames, windowListeners, documentListeners, call, tick,
    get activations() { return activations; },
    setGamepadFocus(value) { gamepadFocus = value; },
    dispose() { button.isConnected = false; for (const cleanup of cleanups) cleanup(); } };
}

test('only a complete hold confirms once; clicks and repeated short holds cannot accumulate', () => {
  const f = fixture();
  f.call('onClick'); f.tick(1500); assert.equal(f.activations, 0);
  for (let attempt = 0; attempt < 3; attempt++) {
    f.call('onPointerDown'); f.tick(600);
    assert.equal(f.progress.style.transform, 'scaleX(0.6)');
    f.call('onPointerUp'); assert.equal(f.progress.style.transform, 'scaleX(0)');
    f.call('onClick'); f.tick(300);
  }
  assert.equal(f.activations, 0);
  f.call('onPointerDown'); f.tick(999); assert.equal(f.activations, 0);
  f.tick(1); assert.equal(f.activations, 1); assert.equal(f.progress.style.transform, 'scaleX(1)');
  f.tick(2000); assert.equal(f.activations, 1); f.dispose();
});

test('release, leaving the button, pointer cancellation and lost capture cancel pending activation', () => {
  for (const cancel of [
    f => f.call('onPointerUp'), f => f.call('onPointerMove', { clientX: 300, clientY: 20 }),
    f => f.call('onPointerCancel'), f => f.call('onLostPointerCapture'), f => f.call('onBlur'),
  ]) {
    const f = fixture(); f.call('onPointerDown'); f.tick(500); cancel(f); f.tick(2000);
    assert.equal(f.activations, 0); assert.equal(f.frames.size, 0);
    assert.equal(f.button.dataset.holding, undefined); assert.equal(f.progress.style.transform, 'scaleX(0)'); f.dispose();
  }
});

test('right clicks and secondary pointers cannot start or complete a hold', () => {
  const f = fixture(); f.call('onPointerDown', { button: 2 }); f.tick(1200);
  f.call('onPointerDown', { isPrimary: false }); f.tick(1200); assert.equal(f.activations, 0);
  f.call('onPointerDown'); f.tick(400);
  f.call('onPointerDown', { pointerId: 2, isPrimary: false });
  f.call('onPointerUp', { pointerId: 2 }); f.tick(600); assert.equal(f.activations, 1); f.dispose();
});

test('keyboard requires a held Enter or Space, ignores repeat, and cancels on release or Escape', () => {
  for (const key of ['Enter', ' ']) {
    const f = fixture();
    f.call('onKeyDown', { key }); f.tick(400); f.call('onKeyUp', { key }); f.tick(1000);
    assert.equal(f.activations, 0);
    f.call('onKeyDown', { key }); f.tick(500); f.call('onKeyDown', { key, repeat: true });
    f.tick(500); assert.equal(f.activations, 1); f.call('onKeyUp', { key }); f.dispose();
    const cancelled = fixture(); cancelled.call('onKeyDown', { key }); cancelled.tick(500);
    cancelled.call('onKeyDown', { key: 'Escape' }); cancelled.tick(1000); assert.equal(cancelled.activations, 0); cancelled.dispose();
  }
});

test('backgrounding, window blur and unmount discard pending holds and animation callbacks', () => {
  for (const cancel of [
    f => f.windowListeners.get('blur')(),
    f => { f.document.visibilityState = 'hidden'; f.documentListeners.get('visibilitychange')(); },
    f => f.dispose(),
  ]) {
    const f = fixture(); f.call('onPointerDown'); f.tick(900); cancel(f); f.tick(1000);
    assert.equal(f.activations, 0); assert.equal(f.frames.size, 0); f.dispose();
    assert.equal(f.windowListeners.size, 0); assert.equal(f.documentListeners.size, 0);
  }
});

test('gamepad activation follows the same physical confirm button and cancels when released or disconnected', () => {
  for (const cancel of [f => { f.pads[0].buttons[0].pressed = false; }, f => { f.pads[0].connected = false; }, f => f.setGamepadFocus(false)]) {
    const f = fixture(); f.button.focus(); f.setGamepadFocus(true); f.pads[0].buttons[0].pressed = true;
    f.call('onClick'); f.tick(400); cancel(f); f.tick(700); assert.equal(f.activations, 0); f.dispose();
  }
  const f = fixture(); f.button.focus(); f.setGamepadFocus(true);
  f.call('onClick'); f.tick(1200); assert.equal(f.activations, 0);
  f.pads[0].buttons[0].pressed = true; f.call('onClick'); f.tick(999); assert.equal(f.activations, 0);
  f.tick(1); assert.equal(f.activations, 1); f.dispose();
});
