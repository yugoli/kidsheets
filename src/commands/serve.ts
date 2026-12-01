import { hostname } from "node:os";
import { log } from "../core/log.js";
import { isLoopbackHost } from "../web/auth.js";
import { createWebServer } from "../web/server.js";

export interface ServeOptions {
  readonly config: string;
  readonly dataDir: string;
  readonly port: number;
  readonly host?: string;
  readonly passcode?: string;
  readonly allowNoAuth?: boolean;
}

export async function runServe(opts: ServeOptions): Promise<void> {
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) {
    throw new Error("--port must be an integer between 1 and 65535");
  }
  const host = opts.host ?? "127.0.0.1";
  const passcode = (opts.passcode ?? process.env.STUDIO_PASSCODE)?.trim() || undefined;
  if (!isLoopbackHost(host) && !passcode && !opts.allowNoAuth) {
    throw new Error(`Refusing to bind to ${host} without STUDIO_PASSCODE in .env (protects kids' data on Wi-Fi). Set STUDIO_PASSCODE in .env, or pass --allow-no-auth.`);
  }
  const server = createWebServer({ configPath: opts.config, dataDir: opts.dataDir, passcode });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, host, () => resolve());
  });
  const authNote = passcode ? "passcode protected" : "no passcode (localhost only)";
  if (host === "0.0.0.0") {
    const lanHost = hostname().endsWith(".local") ? hostname() : `${hostname()}.local`;
    log.info(`kidsheets studio running (${authNote}):\n  • this Mac:  http://127.0.0.1:${opts.port}\n  • home Wi-Fi: http://${lanHost}:${opts.port}\n(Ctrl+C to stop)`);
  } else {
    log.info(`kidsheets studio running at http://${host}:${opts.port} (${authNote}; Ctrl+C to stop)`);
  }
  await new Promise<void>((resolve) => {
    const shutdown = () => {
      server.close(() => resolve());
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  });
}
