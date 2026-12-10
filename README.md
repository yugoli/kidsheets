# kidsheets

Printable worksheet + coloring-sheet curriculum generator for young kids (about ages 3–8).
Kumon-style drills and Russian-math-style reasoning, plus reading, Chinese (田字格), science, philosophy and coloring. It also has a **photo feedback loop**: snap the finished sheet, get kid-friendly feedback, and the next worksheets adapt.

- **One config, many kids.** Each child opens the subjects they need, and each subject has a **level** on a ladder plus a **difficulty from 1 to 10** that you set.
- **Works offline.** Math, reading, Chinese, science, philosophy and the coloring mosaics need no API keys.
- **Optional AI.** Claude writes fresh reading passages, science variants and philosophy stories, and grades photos. Gemini draws coloring pages.
- **Private by design.** Kids' names, progress, photos and keys live only in gitignored files.

## Quick start

```bash
npm install
npx playwright install chromium      # headless browser used to print PDFs
npm run dev -- init                   # creates config/family.yaml (gitignored) — edit names/ages
npm run dev -- menu                   # browse every subject's ladder
npm run dev -- generate --days 5      # a week of sheets → output/<child>/*.pdf + answer keys
```

Optional keys go in `.env` (gitignored, see `.env.example`):

```bash
ANTHROPIC_API_KEY=...   # Claude: passages / science / philosophy + photo review
GEMINI_API_KEY=...      # Gemini coloring pages (image models need billing enabled)
```

## Commands

| Command | What it does |
|---|---|
| `init` | Create `config/family.yaml` from the example |
| `menu [--subject math] [--pdf]` | Show every ladder, with each child's current spot marked. `--pdf` prints a curriculum map |
| `set <child> <subject> --level ID --difficulty N [--style kumon\|rsm\|mixed] [--per-day N] [--off]` | Pick or change a subject. Your YAML comments are kept |
| `generate [--child id] [--days 5] [--start YYYY-MM-DD] [--subjects math,chinese] [--html] [--dry-run]` | Build worksheet PDFs plus answer-key PDFs |
| `review <child> <photo...> [--sheet CODE] [--apply]` | Claude grades photos of a finished sheet against its saved answer key |
| `feedback-import <child> <review.json> [--apply]` | Import a review written elsewhere, for example by Claude Code in chat |
| `record <child> "<CODE>" 18/20 [minutes]` | Log a score you graded by hand |
| `status [child]` | Show levels, recent scores, focus items, and move-up hints |
| `advance <child> <subject>` | Move up one level on the ladder |
| `grade [--inbox DIR]` | Grade every new photo in the inbox: read the sheet code, grade it, give feedback, auto-adjust |
| `report [--end DATE] [--send] [--to a,b]` | Weekly report with charts, insights and adjustments, as a PDF; `--send` emails it |
| `schedule install [--no-serve] [--port 3456] [--host 0.0.0.0]` | macOS background jobs: auto-grade on new photos, Sunday 6pm email report, and always-on web studio |
| `schedule uninstall` | Remove all macOS background jobs |
| `grade-fix <child> <M06-003> [--right 2,3] [--wrong 5] [--score 18/20] [--drop-focus "7+5"] [--note ...]` | Correct Claude's grade. With no options it lists the graded items with numbers |
| `usage [--days 30] [--json]` | Claude API cost, the models that actually answered, speed and reliability, from the call log |
| `serve [--port 3456] [--host 127.0.0.1]` | Start the parent web UI (snap/upload photos, fix grades, generate/download PDFs, edit levels). Set `STUDIO_PASSCODE` in `.env` with `--host 0.0.0.0` for home Wi-Fi |
| `prune [--days 90] [--include-unmatched] [--dry-run]` | Delete archived photos older than N days to free disk space |
| `binder [child]` | Print a binder cover and a divider for each section (curriculum steps, with Started and Mastered columns) |

Run with `npm run dev -- <command>`, or `npm run build` and then `node dist/cli.js <command>`.

## Binder

Every sheet carries a colored tab with its **binder number**, built from where it sits in the curriculum:

`M09-001` = **M**ath section · step **09** on the math ladder (add and subtract within 20) · sheet **001** at that step. A suffix marks companion sheets: `T` for the reasoning sheet, `S` for the break-it-apart sheet, `R` for a Chinese reading page, `P` for a coloring page.

Sections: ① Math `M` · ② Reading `R` · ③ Chinese `C` · ④ Science `S` · ⑤ Philosophy `P` · ⑥ Coloring `K`. Numbers sort correctly as text, and since ladders only grow, a number never changes once printed. Pages have a wider left margin for hole punching. Run `binder` to print the cover and the section dividers.

Use `generate --redo` to rebuild a day's sheets with the same numbers, for example after changing a level.

## Printing

The default `output.printer: bw` is tuned for black-and-white laser printers:
- emoji print as black line art, using Noto Emoji
- tracing gray is solid and dark enough that halftoning doesn't break it up
- grids and rules are black, with no background tints
- coloring-key boxes print empty, so a grown-up can color them with the right crayon first

Set `printer: color` for a color printer. Print at 100% ("Actual size"); the 0.75" left margin leaves room for a hole punch.

## How difficulty works

The **level** is *what* is being learned (e.g. `M-ADD10`, adding within 10). The **difficulty from 1 to 10** is *how hard* each sheet at that level is:

- **Math:** number range, problem count, picture support (ten-frames at the low end), missing-number forms from difficulty 7.
- **Reasoning (RSM):** which problem types appear. It starts with joining and separating, then adds balance scales and ordering logic at 4–5, two-step problems, equal sharing, money, elapsed time and counting legs at 6–7, two-scale algebra and perimeter at 8, and working backwards and overlapping sets (Venn) at 9.
- **Reading and Chinese:** how many gray copies to trace versus blank cells to write in, how many letters or characters per sheet, and phrases from difficulty 6.
- **Science and philosophy:** pictures only at the low end, written answers from 4–5, and predictions or "I think… because…" at the high end.

**Style** (math): `kumon` gives timed drills only, `rsm` gives reasoning only, and `mixed` gives one drill sheet and one reasoning sheet each day.

**Break it apart** (math, every style, from `M-ADDSUB20` on): one extra sheet a day (set `splitPerDay: 0-4` on math for more or none; extra sheets are coded `-SPLIT2`, binder `S2`) that splits numbers into easy pieces, with a worked example on top. Each problem has a number-bond picture (branches down to circles the child fills in; the two ones digits join into their sum, which splits into a ten and the rest) next to the equation lines. `47 + 57 = 40 + 50 + 7 + 7 = 40 + 50 + 10 + 4 = 104`, `8 + 7 = 8 + 2 + 5 = 10 + 5`, `15 − 7 = 15 − 5 − 2 = 10 − 2`, `64 − 27 = 64 − 20 − 7 = 44 − 7 = 40 − 3`. Within 20 it starts with making ten; two-digit splits come in at difficulty 6–7, subtraction with regrouping at the two-digit step. Missed facts like `12-9` come back here too.

Moving up: `status` suggests **advance** after 3 sheets in a row at 90% or better, within the target time when you recorded one. It suggests **easier** after 2 sheets under 60%.

## Hands-off mode (photo inbox → auto-grade → weekly email)

1. In `config/family.yaml`, set `review.inbox` to a folder your phone can save into, such as an iCloud Drive folder, and set `report.to` to your email list.
2. Add `ANTHROPIC_API_KEY`, `GMAIL_USER` and `GMAIL_APP_PASSWORD` to `.env`. The last one is a Gmail App Password.
3. Run `npm run build && node dist/cli.js schedule install`.

After that, every photo saved to the inbox is graded within a minute, with HEIC converted automatically. The photo is filed under `data/photos/graded/`, and any photo it can't read goes to `data/photos/unmatched/` with a note explaining why. Adjustments only happen after steady evidence:
- 3 sheets in a row at 90% or better → move up a level
- 2 sheets under 60% → easier
- 2 sheet sets in a row that measure too easy or too hard → change difficulty by one (a set is one day's sheets in a subject)
  - **too easy:** no mistakes, over at least 20 items across the two sets. Shorter sheets move up by the 3-in-a-row rule instead.
  - **too hard:** under 70% right, over at least 10 items across the two sets
  - a set with a low-confidence grade doesn't count until you correct it with `grade-fix`

Every change is logged. On Sunday evening an email goes out with the charts, Claude's insights, the adjustments made and the sheets not turned in, plus a PDF copy.

## The photo feedback loop

Every sheet prints `sheet <CODE> · kid:<id>` in its header, and its answer key is saved to `data/sheets/`.

1. Photograph the finished sheet (JPG, PNG or WebP, under 5 MB).
2. Run `kidsheets review sam photo1.jpg photo2.jpg`. Claude reads the code from the header, grades each item against the key, and returns:
   - a score, plus notes on each wrong item
   - a 2–3 sentence message for your child, as a printable **feedback card** (`output/<child>/feedback/`)
   - a summary for you, describing the error patterns it saw
   - a **focus list**: missed math facts (`7+5`), reasoning types (`kind:balance`), shaky letters (`b`), sight words, Chinese characters
   Scores then decide any difficulty or level change, using the rules above.
3. The next `generate` mixes focus items back in, Kumon-style. Mastered items drop out.
4. Config changes happen only with `--apply`. Otherwise the review just prints the suggestion.

### Cost and model tracking

Every Claude call (identify, grade, weekly insights, reading passages) is appended to `data/usage.jsonl` with:
- the model asked for and the model that answered (they differ when the server falls back after a refusal)
- tokens (input, output including thinking, cache read/write) for each attempt, and the estimated cost from list prices in `src/usage/pricing.ts`
- latency, stop reason, outcome (`ok`, `refusal`, `max_tokens`, `invalid_json`, `schema_mismatch`, `error`) and the request id
- the photo, child and sheet it was for, plus the grader's confidence and whether the header was readable

`grade` and `review` print a receipt per photo (`Claude: 2 calls · $0.04 · 9.8s · claude-opus-5-5`). `kidsheets usage` totals cost per photo, by model, purpose and day, with p50/p95 latency, output tokens/s, fallback and failure rates, and grader confidence. The weekly email has a short "Claude usage this week" card. Costs are estimates; your Anthropic Console bill is the source of truth. Photos graded by Claude Code in chat (`feedback-import`) run on your Claude Code plan and are not counted.

### Fixing a wrong grade

`kidsheets grade-fix sam M06-003` lists what Claude marked on that sheet (use the binder number on the tab). Then fix it, e.g. `--right 2,3` (items it marked wrong that are right), `--wrong 5`, or a whole `--score 9/10`. The score that drives difficulty changes is updated, the original grade is kept, and the fix is logged to `data/corrections.jsonl`. `usage` and the weekly email then show grader accuracy: the share of sheets accepted as graded, how far off the fixed ones were, and how that varies with Claude's own confidence.

### Keeping API costs down

- Photos are shrunk to 1600 px on the long edge before upload (about 2,500 image tokens instead of about 4,700 for a full-size phone photo), which is still sharp enough for handwriting.
- The sheet code is read from a cropped header strip at low effort (about 560 image tokens). The full photo is only sent for that step if the strip can't be read.
- When several photos are graded in one run, the grading instructions are cached, so later photos pay 5% of the normal price for them.
- A photo that was already graded (same file, e.g. an iCloud duplicate) is skipped with no API call.
- Claude-written reading passages and science/philosophy variants are saved per sheet in `.cache/text`, so `generate --redo` reuses them. Delete that folder to get fresh ones.
- Coloring pages are generated once per theme and age band (2-3, 4-5, 6-8) and kept in `.cache/images`. They are reused across birthdays, image-model changes and both kids, and two sheets that want the same picture at the same moment share one request.

**No Anthropic key?** Share the photos with Claude Code in chat and ask it to grade them into the `ReviewResult` format (`src/review/review.ts`). Then run `kidsheets feedback-import <child> review.json`.

## Curriculum

| Subject | Ladder |
|---|---|
| Math | digits → counting → number order → more/less → add within 5 and 10 → subtract within 10 → number bonds → add/subtract within 20 → two-digit → equal groups → three-digit → multiplication facts → division → telling time → coins & money → fractions |
| Reading | capital letters → lowercase → matching → first sounds → three-letter words → sight words (Dolch) → sentences → stories with comprehension questions |
| Chinese | basic strokes → numbers → nature → body → family → animals → positions/colors → actions (田字格, stroke order, pinyin) → **words & sentences** → **short stories** |
| Science | senses, living things, animals, plants, weather, body, water, forces, life cycles, space |
| Philosophy | feelings, friendship, fairness, honesty, sameness, real vs. pretend, animal minds, rules |
| Coloring | color by number, by letter, or by math answer (pixel mosaics), plus theme pages (Gemini, your `assets/coloring/` folder, or outline letters) |

### Chinese from a school character list

If your child is in an immersion program, copy the class character lists into the child's `chinese` settings and use the top two levels:

```yaml
chinese:
  level: C-WORDS        # or C-READ for stories
  difficulty: 6
  known: 一二三十人口个大小 …      # characters your child can read
  learning: 如果但从到请问 …       # the next ones, in class order
```

- **C-WORDS** prints two pages. The first (`C09-001`) teaches the next 2–3 characters from `learning`, with stroke order and 组词 boxes. The second (`C09-001R`) has fill-in-the-missing-character words and sentences to read. Every word and sentence uses only `known` characters plus the ones already taught. Claude writes fresh items; anything with a character outside the list is dropped, and built-in items fill the gaps.
- **C-READ** is a short story with questions in Chinese. At most 3 unlisted characters are allowed, and each gets pinyin printed above it.
- Without `known`, both levels assume the characters from the earlier ladder levels.

Ladders live in `src/curriculum/ladders.ts` and only ever grow: add new levels at the end, and existing progress keeps working.

## Development

```bash
npm test              # vitest (unit + e2e with real Chromium)
npm run test:coverage # 80% threshold
npm run typecheck
```

Layout: `src/generators/<subject>/` hold pure problem builders and sheet renderers, `src/render/` turns HTML into PDF, `src/ai/` has optional providers, `src/review/` runs the photo loop, `src/progress/` is the JSON store, and `src/commands/` holds the CLI.

## Credits & licenses

- Chinese stroke data: [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) (Make Me a Hanzi; Arphic Public License).
- Pinyin: [pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT).
- Pictures are system emoji, and the mosaics are original pixel art.
- Code: MIT.
