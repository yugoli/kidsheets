# kidsheets — Agent Notes

Printable worksheet + coloring-sheet curriculum generator for kids, with a photo-grading feedback loop. Human guide: [README.md](README.md); roadmap: `PLAN.md`; history: `CHANGELOG.md`.

## Privacy (hard rule)

Kids' names, ages, progress, photos and API keys are personal data. They live only in gitignored paths: `config/family.yaml`, `data/`, `output/`, `inbox/` contents, `assets/coloring/*`, `.env`. Never commit them, paste them into issues/PRs/tests/fixtures, or send them to services other than the configured Claude/Gemini/email calls. Tests use synthetic children only.

## Stack & commands

- TypeScript (ESM) on Node, `commander` CLI (`src/cli.ts`), Playwright (Chromium) for PDF rendering, `@anthropic-ai/sdk` for passages/grading, vitest.
- Dev: `npm run dev -- <command>` (tsx, no build)
- Typecheck: `npm run typecheck` · Tests: `npm test`
- Build: `npm run build` → `dist/`. **LaunchAgents run `dist/cli.js`, so code changes are not live until you build.**
- Layout: `src/commands/` (CLI verbs), `src/curriculum/` (ladders), `src/generators/` (sheet content), `src/render/` (HTML→PDF), `src/review/` + `grading.ts` (photo grading), `src/report/` (weekly report), `src/web/` (parent studio UI), `src/ai/` (model clients).

## athena deployment

Installed via `npm run dev -- schedule install` (writes the plists; `schedule uninstall` removes them). All run `/usr/local/bin/node dist/cli.js -c config/family.yaml --data data <cmd>`; logs in `data/logs/<job>.log`.

| LaunchAgent | Command | Trigger |
|---|---|---|
| `com.kidsheets.serve` | `serve --host 0.0.0.0 --port 3456` | always on (KeepAlive) — parent web studio `athena:3456` |
| `com.kidsheets.grade` | `grade` | `WatchPaths` on `inbox/` + every 30 min |
| `com.kidsheets.report` | `report --send` | Sundays 18:00 — emails weekly PDF report |

- After code changes: `npm run build && launchctl kickstart -k gui/$(id -u)/com.kidsheets.serve`
- `serve` on `0.0.0.0` requires `STUDIO_PASSCODE` in `.env`. Don't remove the passcode check or widen what the studio exposes without asking.
- `grade` and `report` call paid APIs / send email — don't trigger them manually against real data unless asked (neither has a dry-run); test with vitest fixtures. `report` without `--send` only writes the PDF.
