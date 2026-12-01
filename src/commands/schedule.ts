import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { loadFamilyConfig } from "../core/config.js";
import { log } from "../core/log.js";
import { expandHome } from "../photos.js";

const run = promisify(execFile);
export const GRADE_LABEL = "com.kidsheets.grade";
export const REPORT_LABEL = "com.kidsheets.report";
export const SERVE_LABEL = "com.kidsheets.serve";

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const strArray = (items: readonly string[]) => `<array>${items.map((i) => `<string>${xml(i)}</string>`).join("")}</array>`;

export interface PlistSpec {
  readonly label: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly log: string;
  readonly watch?: readonly string[];
  readonly intervalSec?: number;
  readonly weekly?: { readonly weekday: number; readonly hour: number; readonly minute: number };
  readonly keepAlive?: boolean;
}

export function plist(spec: PlistSpec): string {
  const parts = [
    `<key>Label</key><string>${xml(spec.label)}</string>`,
    `<key>ProgramArguments</key>${strArray(spec.args)}`,
    `<key>WorkingDirectory</key><string>${xml(spec.cwd)}</string>`,
    `<key>StandardOutPath</key><string>${xml(spec.log)}</string>`,
    `<key>StandardErrorPath</key><string>${xml(spec.log)}</string>`,
    `<key>EnvironmentVariables</key><dict><key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string></dict>`,
    `<key>ThrottleInterval</key><integer>30</integer>`,
    spec.keepAlive ? `<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>` : "",
    spec.watch ? `<key>WatchPaths</key>${strArray(spec.watch)}` : "",
    spec.intervalSec ? `<key>StartInterval</key><integer>${spec.intervalSec}</integer>` : "",
    spec.weekly
      ? `<key>StartCalendarInterval</key><dict><key>Weekday</key><integer>${spec.weekly.weekday}</integer><key>Hour</key><integer>${spec.weekly.hour}</integer><key>Minute</key><integer>${spec.weekly.minute}</integer></dict>`
      : "",
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>${parts.join("")}</dict></plist>\n`;
}

/** Prefer a stable node symlink so `brew upgrade node` doesn't break the jobs. */
export function stableNodePath(candidates = ["/opt/homebrew/bin/node", "/usr/local/bin/node"]): string {
  return candidates.find((p) => existsSync(p)) ?? process.execPath;
}

const agentPath = (label: string) => join(homedir(), "Library", "LaunchAgents", `${label}.plist`);
const domain = () => `gui/${process.getuid?.() ?? 501}`;

async function reload(label: string): Promise<void> {
  await run("launchctl", ["bootout", domain(), agentPath(label)]).catch(() => undefined);
  await run("launchctl", ["bootstrap", domain(), agentPath(label)]);
}

export interface ScheduleInstallOptions {
  readonly config: string;
  readonly dataDir: string;
  /** Install the always-on web studio agent (`com.kidsheets.serve`). Default true. */
  readonly serve?: boolean;
  readonly port?: number;
  readonly host?: string;
}

/** Install LaunchAgents: grade on inbox changes (+ every 30 min), report Sunday 6pm, and optional always-on web studio. */
export async function runScheduleInstall(opts: ScheduleInstallOptions): Promise<void> {
  if (process.platform !== "darwin") throw new Error("schedule install uses macOS launchd");
  const root = resolve(".");
  const cli = join(root, "dist", "cli.js");
  if (!existsSync(cli)) throw new Error('Build first: "npm run build"');
  const config = await loadFamilyConfig(opts.config);
  const inbox = resolve(expandHome(config.review.inbox));
  await mkdir(inbox, { recursive: true });
  const logs = resolve(opts.dataDir, "logs");
  await mkdir(logs, { recursive: true });
  await mkdir(join(homedir(), "Library", "LaunchAgents"), { recursive: true });
  const base = [stableNodePath(), cli, "-c", resolve(opts.config), "--data", resolve(opts.dataDir)];

  await writeFile(agentPath(GRADE_LABEL), plist({ label: GRADE_LABEL, args: [...base, "grade"], cwd: root, log: join(logs, "grade.log"), watch: [inbox], intervalSec: 1800 }));
  await writeFile(agentPath(REPORT_LABEL), plist({ label: REPORT_LABEL, args: [...base, "report", "--send"], cwd: root, log: join(logs, "report.log"), weekly: { weekday: 0, hour: 18, minute: 0 } }));
  await reload(GRADE_LABEL);
  await reload(REPORT_LABEL);

  const lines = [
    `  • auto-grade when photos land in ${inbox} (and every 30 min)`,
    `  • weekly report email Sundays 6:00pm → ${config.report.to.join(", ") || "(no recipients yet — set report.to)"}`,
  ];

  if (opts.serve !== false) {
    const port = opts.port ?? 3456;
    const hasPasscode = Boolean(process.env.STUDIO_PASSCODE?.trim());
    const host = opts.host ?? (hasPasscode ? "0.0.0.0" : "127.0.0.1");
    await writeFile(
      agentPath(SERVE_LABEL),
      plist({ label: SERVE_LABEL, args: [...base, "serve", "--host", host, "--port", String(port)], cwd: root, log: join(logs, "serve.log"), keepAlive: true }),
    );
    await reload(SERVE_LABEL);
    const lanHost = hostname().endsWith(".local") ? hostname() : `${hostname()}.local`;
    lines.push(
      host === "0.0.0.0"
        ? `  • web studio (passcode protected): http://${lanHost}:${port} (and http://127.0.0.1:${port})`
        : `  • web studio (localhost only): http://${host}:${port}  (set STUDIO_PASSCODE in .env and re-run to expose on home Wi-Fi)`,
    );
  }
  log.info(`Installed:\n${lines.join("\n")}\nLogs: ${logs}`);
}

export async function runScheduleUninstall(): Promise<void> {
  for (const label of [GRADE_LABEL, REPORT_LABEL, SERVE_LABEL]) {
    await run("launchctl", ["bootout", domain(), agentPath(label)]).catch(() => undefined);
    await rm(agentPath(label), { force: true });
  }
  log.info("Removed kidsheets background jobs.");
}
