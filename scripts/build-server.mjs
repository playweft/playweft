import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const root = new URL("../", import.meta.url);
const output = new URL("dist/server/", root);
const require = createRequire(new URL("apps/worker/package.json", root));
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
const result = spawnSync(
  process.execPath,
  [
    fileURLToPath(
      new URL("../bin/wrangler.js", pathToFileURL(require.resolve("wrangler"))),
    ),
    "deploy",
    "--dry-run",
    "--config",
    fileURLToPath(new URL("server/wrangler.json", root)),
    "--outdir",
    fileURLToPath(output),
  ],
  {
    cwd: fileURLToPath(root),
    env: { ...process.env, CLOUDFLARE_SEND_METRICS: "false" },
    stdio: "inherit",
  },
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
const config = JSON.parse(
  readFileSync(new URL("server/wrangler.json", root), "utf8"),
);
writeFileSync(
  new URL("wrangler.json", output),
  JSON.stringify({ ...config, main: "worker.js", no_bundle: true }, null, 2) +
    "\n",
);
