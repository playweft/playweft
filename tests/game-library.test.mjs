import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const root = new URL("../", import.meta.url);
function load(path, imports, globals) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(path, root), "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    },
  );
  const module = { exports: {} };
  vm.runInNewContext(outputText, {
    module,
    exports: module.exports,
    URL,
    Error,
    JSON,
    Map,
    Set,
    AbortController,
    TextEncoder,
    Response,
    Event,
    CustomEvent,
    ...globals,
    require: (name) => {
      assert.ok(name in imports, name);
      return imports[name];
    },
  });
  return module.exports;
}
const plain = (value) => JSON.parse(JSON.stringify(value));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const game = (name, version = "1") => ({
  manifestId: `https://games.test/${name}/`,
  manifestUrl: `https://games.test/${name}/playweft.json`,
  url: `https://games.test/${name}/`,
  name,
  version,
  description: "",
  category: "",
  modes: ["solo"],
});
function fixture({ network, manifest, policy = "cache-disabled" } = {}) {
  const values = new Map(),
    window = new EventTarget();
  Object.assign(window, {
    location: new URL("https://platform.test/"),
    setTimeout,
    clearTimeout,
  });
  let writes = 0,
    failWrites = false;
  const globals = {
    window,
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem(key, value) {
        if (failWrites) throw new Error("Quota exceeded");
        values.set(key, value);
        writes++;
      },
    },
    fetch:
      network ??
      (async () => {
        throw new Error("Unexpected fetch");
      }),
  };
  const protocol = load("packages/game-protocol/src/index.ts", {}, globals);
  const manifests = load(
    "apps/web/src/features/game/game-manifest.ts",
    {
      "@playweft/game-protocol": protocol,
      "@/app/i18n": { isGameTranslations: () => true },
      "@/app/app-load-policy": { readAppLoadPolicy: () => policy },
    },
    globals,
  );
  const list = load(
    "apps/web/src/features/library/game-list.ts",
    {
      "@/features/game/game-manifest": {
        loadGameManifest:
          manifest ??
          (async (url) => ({
            game: game(new URL(url).pathname.split("/").at(-2)),
          })),
      },
      "@/app/app-load-policy": { readAppLoadPolicy: () => policy },
    },
    globals,
  );
  const store = load(
    "apps/web/src/features/library/game-library.ts",
    {
      "@/features/game/game-manifest": manifests,
      "./game-list": list,
    },
    globals,
  );
  return {
    store,
    list,
    values,
    globals,
    get writes() {
      return writes;
    },
    failWrites() {
      failWrites = true;
    },
  };
}

test("reading and displaying dynamic presets never initializes or writes a local list", () => {
  const f = fixture(),
    s = f.store,
    a = game("a"),
    b = game("b");
  assert.deepEqual(plain(s.readLibrary()), {
    addedGames: [],
    hiddenGameIds: [],
  });
  assert.deepEqual(
    plain(s.libraryGames(s.readLibrary(), [a, b]).map((x) => x.name)),
    ["a", "b"],
  );
  assert.deepEqual(
    plain(s.libraryGames(s.readLibrary(), [b]).map((x) => x.name)),
    ["b"],
  );
  assert.equal(f.writes, 0);
});

test("removed presets stay hidden across refreshes while new presets appear automatically", () => {
  const f = fixture(),
    s = f.store,
    a = game("a"),
    b = game("b"),
    c = game("c");
  s.removeLibraryGame(a.manifestId);
  assert.deepEqual(plain(s.readLibrary()), {
    addedGames: [],
    hiddenGameIds: [a.manifestId],
  });
  assert.deepEqual(
    plain(s.libraryGames(s.readLibrary(), [a, b]).map((x) => x.name)),
    ["b"],
  );
  assert.deepEqual(
    plain(s.libraryGames(s.readLibrary(), [a, b, c]).map((x) => x.name)),
    ["b", "c"],
  );
  assert.deepEqual(plain(s.libraryGames(s.readLibrary(), [])), []);
});

test("imports prepend only new local games in source order and never duplicate or move existing additions", () => {
  const { store: s } = fixture(),
    a = game("a"),
    b = game("b"),
    c = game("c");
  s.addLibraryGames([a, b, a]);
  s.addLibraryGames([b, c]);
  assert.deepEqual(plain(s.readLibrary().addedGames.map((x) => x.name)), [
    "c",
    "a",
    "b",
  ]);
  assert.deepEqual(
    plain(s.libraryGames(s.readLibrary(), [a, b, c]).map((x) => x.name)),
    ["c", "a", "b"],
  );
});

test("explicit imports retain preset games locally and re-adding clears their hidden record", () => {
  const { store: s } = fixture(),
    a = game("a");
  s.addLibraryGames([a]);
  assert.deepEqual(
    plain(s.libraryGames(s.readLibrary(), []).map((x) => x.name)),
    ["a"],
  );
  s.removeLibraryGame(a.manifestId);
  assert.deepEqual(plain(s.libraryGames(s.readLibrary(), [a])), []);
  assert.deepEqual(plain(s.readLibrary().addedGames), []);
  s.addLibraryGames([a]);
  assert.deepEqual(plain(s.readLibrary().hiddenGameIds), []);
  assert.deepEqual(
    plain(s.libraryGames(s.readLibrary(), [a]).map((x) => x.name)),
    ["a"],
  );
});

test("restoring presets clears only matching hidden IDs and preserves local games, favorites and saves", () => {
  const f = fixture(),
    s = f.store,
    a = game("a"),
    b = game("b"),
    c = game("c");
  f.values.set("playweft:favorite-games:v1", JSON.stringify([a]));
  f.values.set("game-save", "unchanged");
  s.addLibraryGames([c]);
  s.removeLibraryGame(a.manifestId);
  s.removeLibraryGame(b.manifestId);
  s.restorePresetGames([a]);
  assert.deepEqual(plain(s.readLibrary().addedGames.map((x) => x.name)), ["c"]);
  assert.deepEqual(plain(s.readLibrary().hiddenGameIds), [b.manifestId]);
  assert.deepEqual(
    plain(s.libraryGames(s.readLibrary(), [a, b]).map((x) => x.name)),
    ["c", "a"],
  );
  assert.equal(f.values.get("game-save"), "unchanged");
  assert.equal(f.values.get("playweft:favorite-games:v1"), JSON.stringify([a]));
});

test("invalid records and storage failures never overwrite data or emit fake success", () => {
  const f = fixture(),
    s = f.store;
  f.values.set(s.LIBRARY_STORAGE_KEY, "{bad json");
  assert.throws(() => s.addLibraryGames([game("a")]));
  assert.equal(f.values.get(s.LIBRARY_STORAGE_KEY), "{bad json");
  f.values.delete(s.LIBRARY_STORAGE_KEY);
  s.addLibraryGames([game("a")]);
  const before = f.values.get(s.LIBRARY_STORAGE_KEY);
  let changes = 0;
  f.globals.window.addEventListener(s.LIBRARY_CHANGE_EVENT, () => changes++);
  f.failWrites();
  assert.throws(() => s.removeLibraryGame(game("a").manifestId));
  assert.equal(changes, 0);
  assert.equal(f.values.get(s.LIBRARY_STORAGE_KEY), before);
});

test("nested sources display progressively in configured order, deduplicate games and report partial failures", async () => {
  const slow = deferred(),
    updates = [],
    requests = [];
  const f = fixture({
    network: async (url, options) => {
      requests.push([url, options.credentials]);
      if (url === "https://catalog.test/root.json")
        return Response.json([
          { manifestUrl: "./a/playweft.json" },
          { listUrl: "./nested.json" },
          { manifestUrl: "./a/playweft.json" },
        ]);
      if (url === "https://catalog.test/nested.json")
        return Response.json([
          { manifestUrl: "./b/playweft.json" },
          { manifestUrl: "./bad/playweft.json" },
        ]);
      throw new Error(url);
    },
    manifest: async (url) => {
      if (url.includes("/a/")) return slow.promise;
      if (url.includes("/bad/")) throw new Error("Missing");
      return { game: game("b") };
    },
  });
  const pending = f.list.loadGameSources(
    [{ listUrl: "https://catalog.test/root.json" }],
    { onUpdate: (games) => updates.push(plain(games.map((x) => x.name))) },
  );
  for (let i = 0; i < 50; i++) await Promise.resolve();
  assert.ok(updates.some((names) => names.join(",") === "b"));
  slow.resolve({ game: game("a") });
  const result = await pending;
  assert.deepEqual(plain(result.games.map((x) => x.name)), ["a", "b"]);
  assert.equal(result.failures.length, 1);
  assert.ok(requests.every(([, credentials]) => credentials === "omit"));
});

test("bad root lists, cyclic lists and unsafe URLs fail without executing games or pretending an empty import succeeded", async () => {
  for (const body of [
    { bad: "not an array" },
    [{ listUrl: "https://catalog.test/root.json" }],
    [{ manifestUrl: "javascript:alert(1)" }],
  ]) {
    let loads = 0;
    const f = fixture({
      network: async () => Response.json(body),
      manifest: async () => {
        loads++;
        return { game: game("a") };
      },
    });
    const result = await f.list.loadGameSources([
      { listUrl: "https://catalog.test/root.json" },
    ]);
    assert.equal(result.games.length, 0);
    assert.equal(result.failures.length, 1);
    assert.equal(loads, 0);
  }
});

test("a canceled preview cannot publish late results or write local library data", async () => {
  const pending = deferred(),
    f = fixture({ manifest: () => pending.promise });
  const controller = new AbortController(),
    updates = [];
  const result = f.list.loadGameSources(
    [{ manifestUrl: "https://games.test/a/playweft.json" }],
    { signal: controller.signal, onUpdate: (value) => updates.push(value) },
  );
  controller.abort();
  pending.resolve({ game: game("a") });
  await assert.rejects(result);
  assert.equal(updates.length, 0);
  assert.equal(f.writes, 0);
});

test("collection links are origin-aware, encode nested query parameters and retain significant source queries", () => {
  const { list: l } = fixture();
  assert.equal(
    l.collectionUrl(" https://catalog.test/list.json?key=a%26b#ignored "),
    "https://catalog.test/list.json?key=a%26b",
  );
  const path = `/?${new URLSearchParams({ collection: "https://catalog.test/list.json?key=a%26b" })}`;
  assert.equal(
    l.collectionFromLocation(path),
    "https://catalog.test/list.json?key=a%26b",
  );
  assert.equal(
    l.collectionFromLocation(
      "https://other.test/?collection=https://catalog.test/list.json",
    ),
    undefined,
  );
  assert.equal(l.collectionFromLocation("/?collection="), "");
  for (const url of [
    "javascript:alert(1)",
    "data:text/plain,[]",
    "http://example.com/list.json",
    "https://user:pass@example.com/list.json",
  ])
    assert.throws(() => l.collectionUrl(url));
});

test("launch metadata refresh never adds presets, restores removed games or interrupts launch", () => {
  const f = fixture(),
    s = f.store,
    a = game("a"),
    b = game("b");
  s.refreshKnownLibraryGame(a);
  assert.equal(f.writes, 0);
  s.addLibraryGames([a, b]);
  s.refreshKnownLibraryGame({ ...a, name: "Updated", version: "2" });
  assert.deepEqual(plain(s.readLibrary().addedGames.map((x) => x.name)), [
    "Updated",
    "b",
  ]);
  s.removeLibraryGame(a.manifestId);
  s.refreshKnownLibraryGame(a);
  assert.deepEqual(plain(s.readLibrary().addedGames.map((x) => x.name)), ["b"]);
  assert.deepEqual(plain(s.readLibrary().hiddenGameIds), [a.manifestId]);
  f.failWrites();
  assert.doesNotThrow(() => s.refreshKnownLibraryGame({ ...b, name: "New" }));
  assert.equal(s.readLibrary().addedGames[0].name, "b");
});
