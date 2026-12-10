# Changelog

All notable changes to `kidsheets` are documented here.

## 2026-12-09 — Measured "too easy" / "too hard"
- **Difficulty no longer follows Claude's opinion** (`src/review/challenge.ts`, `src/review/adjust.ts`): two sheet sets in a row with no mistakes (20+ items) count as too easy, and two under 70% (10+ items) as too hard. `difficultyChange` is gone from the grading prompt and schema; older review files that include it still import.
- **Low-confidence grades are tracked** (`src/progress/store.ts`, `src/review/apply.ts`): each score keeps the grader's confidence, and a low-confidence one doesn't count as too easy or too hard until corrected with `grade-fix`.

## 2026-12-03 — Expanded Upper-Elementary Math Curriculum (Steps 12–17) & RSM Reasoning
- **6 new math levels appended to the ladder** (`src/curriculum/ladders.ts`, `src/generators/math/advanced.ts`, `src/generators/math/advanced-sheets.ts`, `src/generators/math/index.ts`, `src/render/styles.ts`):
  - `M-3DIGIT` (`M12`): 3-digit column addition & subtraction to 999, introducing regrouping at d6 and multi-column / borrow-across-zero at d8+.
  - `M-MULT` (`M13`): dot-array visual multiplication (d1–3), facts up to ×12, missing factors at d7+, and focus repetition (`6x7`, `6×7`).
  - `M-DIV` (`M14`): equal-sharing visuals (d1–3), division facts, missing dividend/divisor (d7–8), remainders (`R`, d9–10), and focus repetition (`56/7`).
  - `M-TIME` (`M15`): B&W-crisp SVG analog clocks from whole/half/quarter hours to 5-min, 1-min, "in X minutes", and two-clock elapsed time.
  - `M-MONEY` (`M16`): B&W-crisp SVG coins (`1¢`, `5¢`, `10¢`, `25¢`) and `$1` bills, counting mixed coins, and making change from `$1/$2/$5`.
  - `M-FRACTIONS` (`M17`): B&W-crisp SVG fraction pies and bars — identify shaded fractions, shade a fraction, compare (`> < =`), equivalent fractions, and fraction of a set.
- **6 new RSM reasoning templates** (`src/generators/math/reasoning.ts`, `src/review/review.ts`): `equal-share` (d6), `money-puzzle` (d7), `elapsed-time` (d7), `balance-system` (d8), `grid-perimeter` (d8), and `venn` overlapping-sets (d9), plus raised `REASONING_MAX` for `M-GROUPS` (30 → 50) and the new levels (60–100).
- **Quiet background grader logs & test stability** (`src/commands/grade.ts`, `tests/e2e.test.ts`): skip writing idle `"No new photos"` / overlap-skip lines when stdout is non-TTY (`launchd`), and pin `e2e.test.ts` report end date to `today()`.

## 2026-12-01 — Home Server & Co-Parent Mode (Tier 2)
- **Passcode auth & LAN safety** (`src/web/auth.ts`, `src/commands/serve.ts`, `.env.example`): set `STUDIO_PASSCODE` in `.env` to protect the web UI with a 30-day HttpOnly HMAC-signed session cookie (`GET /login`, `POST /api/login`, `POST /api/logout`). Binding to a non-localhost address (`--host 0.0.0.0`) refuses to start without a passcode unless `--allow-no-auth` is explicitly passed.
- **Phone camera upload & instant grading** (`POST /api/upload`, `src/web/ui.ts`): new **📷 Snap / Upload** button in the studio header opens the phone camera or roll, resizes images to 1600px JPEG client-side, and grades immediately (with duplicate detection and unmatched fallback).
- **Generate & AirPrint PDFs from the browser** (`POST /api/generate`, `GET /api/pdf/:child/:file`, `src/web/ui.ts`): generate 1/3/5-day packets directly from the **Kids & Sheets** tab and tap any recent PDF link to open/AirPrint from a phone or iPad.
- **Cross-process + in-process write lock** (`src/core/lock.ts`, `src/web/server.ts`, `src/commands/grade.ts`): shared stale-aware file lock + async mutex serializes concurrent parent edits cleanly without colliding with `launchd` grading.
- **Always-on web studio in `schedule install`** (`src/commands/schedule.ts`, `src/cli.ts`): installs `com.kidsheets.serve` (`RunAtLoad` + `KeepAlive`, binding to `0.0.0.0` automatically when `STUDIO_PASSCODE` is set) alongside `com.kidsheets.grade` and `com.kidsheets.report`.

## 2026-11-30 — Quality, Cost, Local Studio UI & Storage Hygiene

### Bug fixes & correctness
- **B&W-safe shape patterns** (`src/generators/math/reasoning.ts`): replaced color-only circle emojis (`🔴 🔵 🟡`) with monochrome-distinct geometric shapes (`● ○ ▲ ■ ★ ◆`) so `pattern-shapes` problems stay solvable on black-and-white laser printers.
- **Explicit `--apply` on `review` / `feedback-import`** (`src/commands/review.ts`): `review` and `feedback-import` now only modify `config/family.yaml` when `--apply` is explicitly passed; temp files in `data/.tmp` are cleaned up in `finally`; feedback PDFs (when enabled) use binder-number filenames matching `grade`.
- **Safe `generate --redo --subjects <subset>`** (`src/commands/generate.ts`): rewinding and pruning saved answer keys is now scoped to the requested subjects, and subset PDFs get a subject suffix (e.g. `2026-12-01_math.pdf`) so full packets aren't overwritten.
- **Persistent Chinese `C-WORDS` character tracking** (`src/generators/chinese/school.ts`, `src/progress/store.ts`, `src/packet.ts`): taught characters are persisted in `SubjectProgress` and `SheetRecord` (with legacy fallback and `--redo` rollback), so difficulty changes (`2 ↔ 3` characters/sheet) never skip or repeat school characters.
- **Oscillation-free & companion-aware auto-adjust** (`src/review/adjust.ts`, `src/grading.ts`, `src/review/apply.ts`):
  - Tracks an adjustment `epoch` per subject so reverting to an earlier difficulty starts fresh instead of replaying stale scores.
  - Groups companion math sheets (`001`, `001S`, `001T`) into one day's sheet set so a single strong day can't trigger 3-in-a-row advancement, and a weak companion sheet blocks premature advancement.
  - Honors each sheet's own `targetMinutes` (e.g. 15 min reasoning vs. 10 min drill).
- **Score reconciliation** (`src/review/review.ts`): reconciles Claude's top-level `correct`/`total` against its `items` array when they disagree.
- **Weekly report `missed` accuracy** (`src/report/data.ts`): checks all graded sheets (not just inside the 7-day window) and excludes non-gradable `coloring` sheets.

### Cost, speed & grading reliability
- **Header QR codes + local decoding** (`src/qr.ts`, `src/render/layout.ts`, `src/render/styles.ts`, `src/review/review.ts`): prints a compact monochrome SVG QR code (`ks|<childId>|<sheetCode>`) in every sheet header and decodes it locally in Node (\$0, instant), falling back to Claude only if unreadable.
- **Per-purpose Claude model tiering** (`src/ai/claude.ts`): `identify` → `claude-haiku-5-5`, `text` & `insights` → `claude-sonnet-5-5`, `grade` → `claude-opus-5-5`.
- **`grade-fix` feedback loop** (`src/review/fix.ts`, `src/review/review.ts`, `src/commands/grade.ts`): injects up to 3 recent parent corrections for that child + subject into future grading prompts while keeping the system prompt cacheable.
- **Faster reports & packet generation** (`src/render/pdf.ts`, `src/commands/report.ts`, `src/packet.ts`): `report` reuses a single Chromium instance for chart PNGs and PDF output; `buildPacket` runs independent subject/day generators with bounded concurrency (4).
- **Active unmatched-photo surfacing & cross-volume safety** (`src/photos.ts`, `src/commands/grade.ts`, `src/report/email.ts`): fires a macOS notification when inbox photos fail, adds a "Photos needing a quick look" card with filenames and reasons to the weekly email, and falls back to copy+remove on `EXDEV`.

### Paper savings, local web UI & storage hygiene
- **Per-sheet feedback PDFs off by default** (`src/core/schema.ts`, `src/commands/grade.ts`, `src/commands/review.ts`): added `output.feedbackCards` (default `false`) to avoid 1-card-per-page paper waste and skip launching Chromium during `grade`. All feedback stays saved in `data/reviews/` and readable in the web UI.
- **Local parent web UI (`kidsheets serve`)** (`src/web/server.ts`, `src/web/ui.ts`, `src/commands/serve.ts`, `src/cli.ts`): localhost-only (`127.0.0.1`) studio with four tabs:
  - **Reviews:** inspect archived photos + answer keys side by side, read kid/parent feedback, click ✓/✗ to fix grades, and drop focus items.
  - **Unmatched:** preview failed inbox photos with reasons, assign a child + sheet to grade on the spot, or dismiss.
  - **Kids & Sheets:** edit levels, difficulty sliders, math style, and sheets/day (preserving YAML comments), plus live in-browser sheet previews before printing.
  - **Usage & Storage:** 30-day Claude cost & accuracy, recent adjustments, archive disk usage, and one-click prune.
- **Compact photo archiving & `kidsheets prune`** (`src/commands/grade.ts`, `src/commands/prune.ts`, `src/cli.ts`): graded photos archive the compact 1600px JPEG (~90% smaller, browser-ready) and remove the raw inbox original; `kidsheets prune [--days 90] [--include-unmatched] [--dry-run]` cleans older archived photos.

---

## 2026-11-27 — Earlier Milestones
- School-list Chinese (`C-WORDS`, `C-READ`), Break-it-apart math (`-SPLIT`), and automatic one-page PDF fit.
- `grade-fix` command, API cost optimizations (1600px resize, header strip crop, prompt caching, duplicate photo index, text & image caching).
- Claude usage, model, latency, and accuracy tracking (`data/usage.jsonl`, `kidsheets usage`).
- Hands-off photo inbox auto-grading (`launchd`), steady auto-adjust, and Sunday weekly email reports.
- Black-and-white laser printer defaults (`output.printer: bw`).
- Binder numbering (`M09-001`), section tabs, and `kidsheets binder` setup pages.
- Pre-reader mode (`reads: false`) and `generate --redo`.
- Initial `kidsheets` v0.1.0 release.
