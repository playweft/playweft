import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { createRequire } from "node:module";
import { serverOptions } from "../bin/playweft.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = join(root, "bin/playweft.mjs");
const require = createRequire(import.meta.url);
const workerd = require("workerd").default;
async function freePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
function processServer(command, args, env = {}) {
  const child = spawn(command, args, {
    cwd: root,
    env: { ...process.env, AUTH_SECRET: "", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (text) => (output += text));
  child.stderr.on("data", (text) => (output += text));
  const exited = once(child, "exit");
  return {
    child,
    get output() {
      return output;
    },
    async crash() {
      child.kill("SIGKILL");
      await exited;
    },
    async ready(base) {
      for (let n = 0; n < 150; n++) {
        if (child.exitCode !== null)
          throw new Error(`Server exited: ${output}`);
        try {
          if ((await fetch(base, { signal: AbortSignal.timeout(200) })).ok)
            return;
        } catch {}
        await delay(40);
      }
      throw new Error(`Server did not start: ${output}`);
    },
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill("SIGTERM");
      const timeout = setTimeout(() => child.kill("SIGKILL"), 5000);
      try {
        await exited;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
async function api(
  base,
  path,
  {
    body,
    method = body === undefined ? "GET" : "POST",
    cookie,
    origin = base,
  } = {},
) {
  return fetch(base + path, {
    method,
    headers: {
      Connection: "close",
      Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}),
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function guest(base, origin = base) {
  const response = await api(base, "/api/platform/guest", {
    origin,
    body: { name: "Tester" },
  });
  assert.equal(response.status, 200, await response.clone().text());
  return { cookie: response.headers.get("set-cookie").split(";")[0], response };
}
async function json(response) {
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}
// A real HTTP WebSocket upgrade with cookies/Origin, without a test-only client dependency.
async function connect(base, path, cookie) {
  const request = http.request(base + path, {
    headers: {
      Connection: "Upgrade",
      Upgrade: "websocket",
      Origin: base,
      Cookie: cookie,
      "Sec-WebSocket-Version": "13",
      "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
    },
  });
  const upgraded = once(request, "upgrade");
  request.once("response", (response) =>
    request.destroy(
      new Error(`WebSocket upgrade failed: ${response.statusCode}`),
    ),
  );
  request.end();
  const [, socket, head] = await upgraded;
  const messages = [];
  const waiters = new Set();
  let buffer = head;
  const read = () => {
    while (buffer.length >= 2) {
      let length = buffer[1] & 127,
        offset = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      }
      if (length === 127) {
        if (buffer.length < 10) return;
        length = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }
      if (buffer.length < offset + length) return;
      if ((buffer[0] & 15) === 1)
        messages.push(
          JSON.parse(buffer.subarray(offset, offset + length).toString()),
        );
      buffer = buffer.subarray(offset + length);
      for (const wake of waiters) wake();
    }
  };
  socket.on("data", (data) => {
    buffer = Buffer.concat([buffer, data]);
    read();
  });
  socket.on("error", () => {});
  read();
  return {
    close: () =>
      new Promise((resolve) => {
        const timeout = setTimeout(() => {
          socket.destroy();
          resolve();
        }, 500);
        socket.once("close", () => {
          clearTimeout(timeout);
          resolve();
        });
        socket.end(Buffer.from([0x88, 0x80, 0, 0, 0, 0]));
      }),
    wait(predicate) {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          waiters.delete(check);
          reject(
            new Error("WebSocket message timeout: " + JSON.stringify(messages)),
          );
        }, 5000);
        const check = () => {
          const value = messages.find(predicate);
          if (value) {
            clearTimeout(timeout);
            waiters.delete(check);
            resolve(value);
          }
        };
        waiters.add(check);
        check();
      });
    },
  };
}

test("standalone options validate origins, ports and paths without starting a runtime", () => {
  assert.deepEqual(serverOptions([], "/srv"), {
    host: "127.0.0.1",
    port: 8787,
    dataDir: "/srv/.playweft",
    origin: undefined,
  });
  assert.equal(
    serverOptions(
      ["--host", "::1", "--origin", "https://play.example:8443/"],
      "/srv",
    ).origin,
    "https://play.example:8443",
  );
  for (const args of [
    ["--port", "0"],
    ["--port", "1.5"],
    ["--port", "65536"],
    ["--host", "host:8080"],
    ["--data-dir", ""],
    ["--origin", "https://example.com/path"],
    ["--origin", "https://user@example.com"],
    ["--origin", "file:///"],
    ["--unknown"],
  ])
    assert.throws(() => serverOptions(args));
});

test(
  "standalone CLI persists rooms and sessions, preserves public-origin checks, and locks its data directory",
  { timeout: 20000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), "playweft-cli-test-"));
    const port = await freePort(),
      base = `http://127.0.0.1:${port}`,
      origin = "https://play.example.test";
    const args = [
      cli,
      "--port",
      String(port),
      "--data-dir",
      directory,
      "--origin",
      origin,
    ];
    const env = { OIDC_ISSUER_URL: "https://auth.example.test" };
    // Recover a lock left by an exited launcher.
    writeFileSync(
      join(directory, "server.lock"),
      JSON.stringify({ pid: 2147483647 }),
    );
    let server = processServer(process.execPath, args, env);
    t.after(async () => {
      await server.stop();
      rmSync(directory, { recursive: true, force: true });
    });
    await server.ready(base);
    const { cookie, response } = await guest(base, origin);
    assert.ok(response.headers.get("set-cookie").includes("; Secure"));
    assert.equal(
      (await api(base, "/api/platform/guest", { origin: base, body: {} }))
        .status,
      403,
    );
    const metadata = await json(await api(base, "/api/auth/oidc/client.json"));
    assert.equal(metadata.client_id, origin + "/api/auth/oidc/client.json");
    assert.deepEqual(metadata.redirect_uris, [
      origin + "/api/auth/oidc/callback",
    ]);
    const { roomId } = await json(
      await api(base, "/api/rooms", {
        cookie,
        origin,
        body: { manifestUrl: "https://games.example/test/playweft.json" },
      }),
    );
    const secret = readFileSync(join(directory, "auth-secret"), "utf8");
    if (process.platform !== "win32")
      assert.equal(statSync(join(directory, "auth-secret")).mode & 0o077, 0);
    const second = spawnSync(
      process.execPath,
      [cli, "--port", String(await freePort()), "--data-dir", directory],
      { encoding: "utf8", timeout: 5000 },
    );
    assert.equal(second.status, 1);
    assert.match(second.stderr, /already in use/);
    await server.stop();
    assert.equal(existsSync(join(directory, "server.lock")), false);
    server = processServer(process.execPath, args, env);
    await server.ready(base);
    assert.equal(readFileSync(join(directory, "auth-secret"), "utf8"), secret);
    assert.equal(
      (await json(await api(base, "/api/platform/session", { cookie })))
        .authenticated,
      true,
    );
    assert.equal(
      (await json(await api(base, `/api/rooms/${roomId}/launch`, { cookie })))
        .manifestUrl,
      "https://games.example/test/playweft.json",
    );
  },
);

test(
  "standalone Worker executes Lua, broadcasts WebSockets, and restores pending alarms and state after restart",
  { timeout: 20000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), "playweft-room-test-"));
    const port = await freePort(),
      base = `http://127.0.0.1:${port}`;
    const distribution = join(root, "dist/server");
    const wasm = readdirSync(distribution).find((name) =>
      name.endsWith(".wasm"),
    );
    const lua = `function setup(c) return {state={n=0},events={},timerOps={{op='schedule',id='tick',afterMs=4000}}} end
function on_action(s,a,c) s.n=s.n+1 return {accepted=true,state=s,events={}} end
function on_timer(s,t,c) s.n=s.n+10 return {state=s,events={}} end
function view(s,e,c) return {state=s,events=e} end`;
    copyFileSync(join(distribution, "worker.js"), join(directory, "worker.js"));
    copyFileSync(join(distribution, wasm), join(directory, wasm));
    mkdirSync(join(directory, "state"));
    const fixture = join(directory, "source.js");
    writeFileSync(
      fixture,
      `export default {fetch(){return new Response(${JSON.stringify(lua)})}}`,
    );
    // Replace outbound network with a fixture Worker, keeping tests offline while
    // exercising the same bundled backend, Wasm, WebSockets and SQLite runtime.
    const config = join(directory, "config.capnp");
    writeFileSync(
      config,
      `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
 services = [
  (name = "main", worker = (
   modules = [(name="worker.js", esModule=embed ${JSON.stringify("worker.js")}), (name=${JSON.stringify(wasm)}, wasm=embed ${JSON.stringify(wasm)})],
   compatibilityDate="2026-09-10", compatibilityFlags=["nodejs_compat", "enable_request_signal", "global_fetch_strictly_public"],
   bindings=[(name="AUTH_SECRET",text="test-session-secret"),(name="GAME_ROOMS",durableObjectNamespace=(className="GameRoom"))],
   globalOutbound="game-source", durableObjectNamespaces=[(className="GameRoom",uniqueKey="selfhost-test-room",enableSql=true)], durableObjectStorage=(localDisk="storage")
  )),
  (name="game-source",worker=(modules=[(name="source.js",esModule=embed ${JSON.stringify("source.js")})],compatibilityDate="2026-09-10")),
  (name="storage",disk=(path=${JSON.stringify(join(directory, "state"))},writable=true))
 ], sockets=[(name="http",address="127.0.0.1:${port}",http=(),service="main")]
);`,
    );
    let server = processServer(workerd, ["serve", config]),
      ws;
    const waitMessage = (predicate) =>
      ws.wait(predicate).catch((error) => {
        throw new Error(error.message + "\n" + server.output);
      });
    t.after(async () => {
      await ws?.close();
      await server.stop();
      rmSync(directory, { recursive: true, force: true });
    });
    await server.ready(base);
    const { cookie } = await guest(base);
    const { roomId } = await json(
      await api(base, "/api/rooms", {
        cookie,
        body: {
          manifestUrl: "https://games.example/test/playweft.json",
          initialization: {
            gameId: "https://games.example/test/",
            gameVersion: "1.0.0",
            runtime: "lua",
            serverUrl: "https://games.example/test/game.lua",
            minPlayers: 1,
            maxPlayers: 2,
            liveRoom: false,
          },
        },
      }),
    );
    await json(
      await api(base, `/api/rooms/${roomId}/join`, { cookie, body: {} }),
    );
    ws = await connect(base, `/api/rooms/${roomId}/connect`, cookie);
    await waitMessage((message) => message.type === "room.presence");
    const started = await json(
      await api(base, `/api/rooms/${roomId}/start`, { cookie, body: {} }),
    );
    assert.equal(started.snapshot.state.n, 0);
    const action = { requestId: "first", action: { type: "increment" } };
    await json(
      await api(base, `/api/rooms/${roomId}/actions`, { cookie, body: action }),
    );
    await waitMessage(
      (message) => message.type === "state" && message.state.n === 1,
    );
    await json(
      await api(base, `/api/rooms/${roomId}/actions`, { cookie, body: action }),
    );
    assert.equal(
      (await json(await api(base, `/api/rooms/${roomId}/state`, { cookie })))
        .state.n,
      1,
    );
    await ws.close();
    await server.crash();
    server = processServer(workerd, ["serve", config]);
    await server.ready(base);
    ws = await connect(base, `/api/rooms/${roomId}/connect`, cookie);
    await waitMessage(
      (message) => message.type === "snapshot" && message.state.n === 1,
    );
    await waitMessage(
      (message) => message.type === "state" && message.state.n === 11,
    );
    assert.equal(
      (await json(await api(base, `/api/rooms/${roomId}/state`, { cookie })))
        .state.n,
      11,
    );
  },
);
