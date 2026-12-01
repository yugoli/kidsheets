import { log } from "../core/log.js";
import { createWebServer } from "../web/server.js";

export interface ServeOptions {
  readonly config: string;
  readonly dataDir: string;
  readonly port: number;
  readonly host?: string;
}

export async function runServe(opts: ServeOptions): Promise<void> {
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) {
    throw new Error("--port must be an integer between 1 and 65535");
  }
  const host = opts.host ?? "127.0.0.1";
  const server = createWebServer({ configPath: opts.config, dataDir: opts.dataDir });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, host, () => resolve());
  });
  log.info(`kidsheets studio running at http://${host}:${opts.port}  (Ctrl+C to stop)`);
  await new Promise<void>((resolve) => {
    const shutdown = () => {
      server.close(() => resolve());
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  });
}
