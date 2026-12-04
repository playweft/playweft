import platform from "../apps/worker/src/index";
import type { Env } from "../apps/worker/src/env";

export { GameRoom } from "../apps/worker/src/index";

export default {
  fetch(request: Request, env: Env & { SELF_HOST_ORIGIN?: string }) {
    // The configured public origin is trusted; forwarded headers are not.
    // This preserves HTTPS cookies, OAuth callbacks and strict Origin checks
    // when a reverse proxy terminates TLS in front of workerd's HTTP listener.
    if (env.SELF_HOST_ORIGIN) {
      const url = new URL(request.url);
      const origin = new URL(env.SELF_HOST_ORIGIN);
      url.protocol = origin.protocol;
      url.host = origin.host;
      url.port = origin.port;
      request = new Request(url, request);
    }
    return platform.fetch(request, env);
  },
};
