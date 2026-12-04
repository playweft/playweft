# Self-host the backend

Playweft can run its API, WebSockets and SQLite-backed room Durable Objects on a
single machine using the standalone `workerd` runtime. No Cloudflare account or
frontend build is needed. This package serves the backend only; host the trusted
platform frontend separately under the same public origin.

## Start

Use Node.js 22.12 or newer, npm, and Git. From any working directory:

```sh
npx github:playweft/playweft --port 8787 --data-dir .playweft/
```

Git installs build only the backend before packaging it. The executable package
contains the bundled Worker and Lua/WASM engine, not the frontend or workspace
source dependencies. The initial Git preparation may still install development
dependencies from the monorepo. Subsequent runs can use npm's cached package.
Pin a Git tag or commit (`github:playweft/playweft#REF`) for repeatable deployments.

From a source checkout:

```sh
npm install
npm run start:server -- --port 8787 --data-dir .playweft/
```

`npm install` patches Wasmoon and builds the standalone backend automatically.
After changing backend source, run `npm run build:server` before starting it.
Visit `http://127.0.0.1:8787/` for service information.

| Option | Default | Meaning |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Listener IP or hostname; supports IPv6. |
| `--port` | `8787` | HTTP port, from 1 to 65535. |
| `--data-dir` | `.playweft` in the caller's working directory | Persistent server data. |
| `--origin` | Incoming request origin | Public HTTP(S) origin, such as `https://play.example.com`. Set this behind a TLS reverse proxy. |
| `--help` / `--version` | | Print information without starting the server. |

The backend accepts the existing authentication and room environment variables:
`AUTH_SECRET`, `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`,
`X_CLIENT_ID`, `X_CLIENT_SECRET`, `CLOUDFLARE_OAUTH_CLIENT_ID`,
`CLOUDFLARE_OAUTH_CLIENT_SECRET`, `ROOM_ID_FORMAT`, and `ROOM_ID_MAX_ATTEMPTS`.
Only these variables are passed into the Worker. See [authentication configuration](deployment.md)
for their meaning. Never put secrets in command-line arguments or Git.

When `AUTH_SECRET` is absent, the launcher generates a random secret once and
saves it as `auth-secret` in the data directory with owner-only permissions.
Restarts reuse it, keeping existing session cookies valid. If you supply the
secret through the environment, keep supplying the same value on every restart.

## Public frontend and HTTPS

Run the backend with the origin users see in their browsers:

```sh
npx github:playweft/playweft \
  --host 127.0.0.1 --port 8787 \
  --data-dir .playweft/ \
  --origin https://play.example.com
```

Serve the frontend's `apps/web/dist` from your HTTPS web server. Proxy all `/api/`
requests, including WebSocket upgrades, to this backend. Keep the original Host
and Origin headers. For Nginx, put this map in the `http` context:

```nginx
map $http_upgrade $playweft_connection {
    default upgrade;
    '' close;
}
```

Inside the HTTPS server for `play.example.com`:

```nginx
root /srv/playweft/web;

location / {
    try_files $uri $uri/ /index.html;
}

location /api/ {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $playweft_connection;
    proxy_read_timeout 300s;
}
```

`--origin` determines request URLs inside the Worker so secure cookies, OAuth
redirects and CIMD metadata use the public HTTPS address. Forwarded headers are
not trusted to choose that address. Browser mutations and WebSocket upgrades
still require an exact matching Origin; this does not enable cross-origin API
access. Keep untrusted games on separate origins.

There is no `ASSETS` binding in standalone mode. Game Lua sources are fetched
from their URLs; a same-origin source can be served by the reverse proxy's static
host. The standalone runtime's default outbound policy permits public hosts,
not private or loopback game servers. Use the existing local development setup
for localhost-hosted games.

## Data, lifecycle and upgrades

The data directory contains:

```text
.playweft/
  auth-secret       Generated session secret, when not supplied externally
  server.lock       Launcher/runtime process ownership
  state/            workerd's persistent room databases
```

This is a single-machine, single-instance deployment. The launcher refuses a data
directory already owned by a running launcher or runtime. Locks left by stopped
processes are recovered on the next start. Stop with SIGTERM or Ctrl+C; the
launcher asks workerd to drain, allows up to ten seconds, then stops any remaining
runtime and removes its lock and temporary configuration. A second signal stops
the runtime immediately.
A restarted process restores durable room metadata and state; browsers reconnect
their WebSockets. Games explicitly using `persistence: "live"` retain their
existing volatile-state behavior. Player-local saves remain in the browser.

Keep this directory outside npm's package cache. Changing package versions must
not change its path. Back up the complete directory while the server is stopped,
including its generated secret. workerd is pinned by the package; test upgrades
against a backup before replacing a deployment. Cloudflare-hosted room data is
not automatically transferred to this separate server.

For unattended operation, install a pinned Git revision into a fixed directory
and have your process supervisor execute its CLI directly. An example systemd
unit (after creating a `playweft` service user and installing under `/opt/playweft`):

```ini
[Unit]
Description=Playweft backend
After=network-online.target
Wants=network-online.target

[Service]
User=playweft
StateDirectory=playweft
WorkingDirectory=/var/lib/playweft
EnvironmentFile=-/etc/playweft.env
ExecStart=/usr/bin/node /opt/playweft/node_modules/playweft/bin/playweft.mjs --data-dir .playweft/ --origin https://play.example.com
Restart=on-failure
KillMode=control-group
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

npx is an installation and launch entry point; it does not provide daemonization,
automatic restarts, HTTPS certificates or multi-instance coordination.

In this systemd example, `.playweft/` is relative to `WorkingDirectory`, so the
runtime data is stored in `/var/lib/playweft/.playweft/`.
