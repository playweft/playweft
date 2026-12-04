#!/usr/bin/env node
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { isIP } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const runtimeVariables = [
  "AUTH_SECRET",
  "OIDC_ISSUER_URL",
  "OIDC_CLIENT_ID",
  "OIDC_CLIENT_SECRET",
  "X_CLIENT_ID",
  "X_CLIENT_SECRET",
  "CLOUDFLARE_OAUTH_CLIENT_ID",
  "CLOUDFLARE_OAUTH_CLIENT_SECRET",
  "ROOM_ID_FORMAT",
  "ROOM_ID_MAX_ATTEMPTS",
];
const help = `Playweft standalone backend

Usage: playweft [options]

  --host <address>      Listen address (default: 127.0.0.1)
  --port <number>       HTTP port (default: 8787)
  --data-dir <path>     Persistent state (default: ./.playweft)
  --origin <url>        Public origin behind an HTTPS reverse proxy
  --help               Show this help
  --version            Show the package version

Environment: AUTH_SECRET, OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET,
X_CLIENT_ID, X_CLIENT_SECRET, CLOUDFLARE_OAUTH_CLIENT_ID,
CLOUDFLARE_OAUTH_CLIENT_SECRET, ROOM_ID_FORMAT, ROOM_ID_MAX_ATTEMPTS.

This command serves the API and WebSockets only. Serve the frontend separately
and proxy /api to this listener. Only one server may use a data directory.
`;

export function serverOptions(args, cwd = process.cwd()) {
  const { values } = parseArgs({
    args,
    options: {
      host: { type: "string", default: "127.0.0.1" },
      port: { type: "string", default: "8787" },
      "data-dir": { type: "string", default: ".playweft" },
      origin: { type: "string" },
      help: { type: "boolean" },
      version: { type: "boolean" },
    },
  });
  if (values.help || values.version) return values;
  if (
    !isIP(values.host) &&
    !/^(?=.{1,253}$)[a-z\d](?:[a-z\d.-]*[a-z\d])?$/i.test(values.host)
  )
    throw new Error("--host must be an IP address or hostname without a port");
  if (
    !/^\d+$/.test(values.port) ||
    Number(values.port) < 1 ||
    Number(values.port) > 65535
  )
    throw new Error("--port must be an integer between 1 and 65535");
  if (!values["data-dir"].trim())
    throw new Error("--data-dir must not be empty");
  let origin;
  if (values.origin !== undefined) {
    const url = new URL(values.origin);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    )
      throw new Error(
        "--origin must be an HTTP(S) origin without credentials, a path, query or fragment",
      );
    origin = url.origin;
  }
  return {
    host: values.host,
    port: Number(values.port),
    dataDir: resolve(cwd, values["data-dir"]),
    origin,
  };
}

function lockDirectory(dataDir) {
  const path = join(dataDir, "server.lock");
  const owner = { pid: process.pid };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeFileSync(path, JSON.stringify(owner), { flag: "wx", mode: 0o600 });
      return {
        setRuntimePid(pid) {
          owner.runtimePid = pid;
          writeFileSync(path, JSON.stringify(owner), { mode: 0o600 });
        },
        release() {
          try {
            if (readFileSync(path, "utf8") === JSON.stringify(owner))
              unlinkSync(path);
          } catch {}
        },
      };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const previous = readFileSync(path, "utf8");
      const { pid, runtimePid } = JSON.parse(previous);
      if (!Number.isInteger(pid) || pid <= 0)
        throw new Error(`Invalid lock file: ${path}`);
      for (const candidate of [pid, runtimePid].filter(
        (value) => Number.isInteger(value) && value > 0,
      )) {
        let active = true;
        try {
          process.kill(candidate, 0);
        } catch (error) {
          if (error.code === "ESRCH") active = false;
          else if (error.code !== "EPERM") throw error;
        }
        if (active)
          throw new Error(
            `Data directory is already in use by process ${candidate}: ${dataDir}`,
          );
      }
      if (readFileSync(path, "utf8") === previous) unlinkSync(path);
    }
  }
  throw new Error(`Could not lock data directory: ${dataDir}`);
}

function sessionSecret(dataDir, env) {
  if (env.AUTH_SECRET) return env.AUTH_SECRET;
  const path = join(dataDir, "auth-secret");
  try {
    writeFileSync(path, randomBytes(32).toString("hex") + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const secret = readFileSync(path, "utf8").trim();
  if (!/^[a-f\d]{64}$/.test(secret))
    throw new Error(`Invalid saved session secret: ${path}`);
  return secret;
}

export async function runServer(options, env = process.env) {
  const distribution = new URL("../dist/server/", import.meta.url);
  let config;
  try {
    config = JSON.parse(
      readFileSync(new URL("wrangler.json", distribution), "utf8"),
    );
  } catch (error) {
    if (error.code === "ENOENT")
      throw new Error(
        "Backend build is missing. Run npm run build:server in the source checkout.",
      );
    throw error;
  }
  mkdirSync(options.dataDir, { recursive: true, mode: 0o700 });
  const lock = lockDirectory(options.dataDir);
  let temporary;
  try {
    const require = createRequire(import.meta.url);
    const workerd = require("workerd").default;
    config.main = fileURLToPath(new URL(config.main, distribution));
    config.vars = Object.fromEntries(
      runtimeVariables.filter((key) => env[key]).map((key) => [key, env[key]]),
    );
    config.vars.AUTH_SECRET = sessionSecret(options.dataDir, env);
    if (options.origin) config.vars.SELF_HOST_ORIGIN = options.origin;
    temporary = mkdtempSync(join(tmpdir(), "playweft-"));
    const path = join(temporary, "wrangler.json");
    writeFileSync(path, JSON.stringify(config), { mode: 0o600 });
    const address =
      isIP(options.host) === 6 ? `[${options.host}]` : options.host;
    const localUrl = `http://${address}:${options.port}`;
    const child = spawn(
      workerd,
      [
        "serve",
        path,
        "--data-dir",
        join(options.dataDir, "state"),
        "--socket-addr",
        `http=${address}:${options.port}`,
        "--control-fd",
        "3",
      ],
      {
        stdio: ["inherit", "inherit", "inherit", "pipe"],
        // Let the launcher forward terminal signals once, requesting a graceful stop.
        detached: process.platform !== "win32",
        env,
      },
    );
    if (child.pid) lock.setRuntimePid(child.pid);
    child.stdio[3].once("data", () => {
      console.log(`Playweft backend listening on ${localUrl}`);
      console.log(`Data directory: ${options.dataDir}`);
      if (options.origin) console.log(`Public origin: ${options.origin}`);
    });
    let stopping = false,
      shutdownTimer;
    const stop = () => {
      if (stopping) {
        child.kill("SIGKILL");
        return;
      }
      stopping = true;
      child.kill("SIGTERM");
      shutdownTimer = setTimeout(() => child.kill("SIGKILL"), 10_000);
      shutdownTimer.unref();
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    try {
      return await new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", (code, signal) =>
          resolve(stopping ? 0 : (code ?? (signal ? 1 : 0))),
        );
      });
    } finally {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      clearTimeout(shutdownTimer);
    }
  } finally {
    if (temporary) rmSync(temporary, { recursive: true, force: true });
    lock.release();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  try {
    const options = serverOptions(process.argv.slice(2));
    if ("help" in options && options.help) console.log(help);
    else if ("version" in options && options.version)
      console.log(
        JSON.parse(
          readFileSync(new URL("../package.json", import.meta.url), "utf8"),
        ).version,
      );
    else process.exitCode = await runServer(options);
  } catch (error) {
    console.error(`Playweft: ${error.message}`);
    process.exitCode = 1;
  }
}
