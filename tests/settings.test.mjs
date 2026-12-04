import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function settingsFixture(initial) {
  const values = new Map(initial ? [['playweft:settings:v1', JSON.stringify(initial)]] : []);
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const source = readFileSync(new URL('../apps/web/src/app/settings.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, { module, exports: module.exports, window: { localStorage } });
  return { ...module.exports, stored: () => JSON.parse(values.get('playweft:settings:v1') ?? 'null') };
}

test('reading unset or invalid appearance leaves the system preference implicit', () => {
  const empty = settingsFixture();
  assert.equal(empty.readSettings().colorScheme, undefined);
  assert.equal(empty.stored(), null);
  const invalid = settingsFixture({ colorScheme: 'system', locale: 'zh-CN' });
  assert.equal(invalid.readSettings().colorScheme, undefined);
  assert.equal(invalid.readSettings().locale, 'zh-CN');
});

test('appearance changes preserve language and game cache settings', () => {
  const f = settingsFixture({ locale: 'zh-CN', appLoadPolicy: 'local-only' });
  for (const colorScheme of ['dark', 'light']) {
    f.updateSettings({ colorScheme });
    assert.deepEqual(f.stored(), { locale: 'zh-CN', appLoadPolicy: 'local-only', colorScheme });
    f.updateSettings({ locale: 'en' });
    assert.equal(f.readSettings().colorScheme, colorScheme);
    f.updateSettings({ locale: 'zh-CN' });
  }
});

test('following the system removes only the saved appearance override', () => {
  const f = settingsFixture({ locale: 'en', appLoadPolicy: 'network-first', colorScheme: 'dark' });
  f.updateSettings({ colorScheme: undefined });
  assert.deepEqual(f.stored(), { locale: 'en', appLoadPolicy: 'network-first' });
  assert.equal(f.readSettings().colorScheme, undefined);
});
