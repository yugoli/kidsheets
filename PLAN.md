# kidsheets — build plan & progress

Printable worksheet + coloring-sheet curriculum generator for 2 kids (ages 4 & 6).
Local CLI first, built so the same core can back a web app later.

_Last updated: 2026-11-27 — v0.1.0 shipped_

## Goals

- One family config with each child, the subjects they have open, and a **difficulty from 1 to 10** for each subject. You set the difficulty.
- **Kumon style** means short drills taken in small steps, with a timer and a score box. **Russian-math (RSM) style** means reasoning and word problems with a "show your thinking" box. **Mixed** gives one sheet of each.
- The curriculum has no end. Each subject is a ladder of small levels, and a child moves up when they are ready.
- Works offline with no API keys. Claude adds fresh reading passages and science/philosophy topics, and an image model adds coloring pages, but only when keys are present.
- Kids' names and progress stay out of git.

## Starting setup (you can change any of this)

| Child | Subject | Level | Difficulty | Style |
|---|---|---|---|---|
| 6 yo (reads well; reasoning focus) | math | M-ADD10 | 5 | rsm-heavy (mixed) |
| | reading | R-PASSAGE | 4 | — |
| | chinese | C-NATURE | 4 | — |
| | science | S-SENSES | 5 | — |
| | philosophy | P-FRIENDSHIP | 5 | — |
| | coloring | K-MATH | 5 | — |
| 4 yo (alphabet + digits) | math | M-DIGITS | 3 | kumon |
| | reading | R-UPPER | 3 | — |
| | chinese | C-NUMBERS | 2 | — |
| | coloring | K-DIGITS | 2 | — |
| | science / philosophy | S-SENSES / P-FEELINGS | 2 | — |

## Architecture

```
config/family.yaml   (gitignored)   children → subjects → {level, difficulty, style}
data/progress.json   (gitignored)   sheet counters + score log per child/subject
        │
        ▼
src/curriculum/ladders.ts     level ladders per subject (append-only)
src/generators/<subject>/     pure problem builders + sheet renderers
src/ai/                       optional Claude text + image providers
src/render/                   HTML layout (Kumon header, answer key) → PDF via Playwright
src/cli.ts                    init · generate · record · status · advance · levels
```

## Subjects & ladders

- **Math:** digits → counting → number order → more/less → add within 5 and 10 → subtract → number bonds → add/subtract to 20 → two-digit → equal groups. Each sheet also has RSM reasoning problems: word problems, balance scales, patterns, ordering logic, number-line jumps, two-step problems, counting legs, and working backwards.
- **Reading:** capital letters → lowercase → matching big and small letters → first sounds → three-letter words → sight words → sentences → stories with questions.
- **Chinese:** basic strokes → numbers → nature → body → family → animals → positions/colors → actions. Sheets use the 田字格 grid with a stroke-order strip, pinyin, gray characters to trace, and phrases at higher difficulty.
- **Science:** 10 topics: senses, living things, animals, plants, weather, body, water, forces, life cycles, space. Each has a sorting activity, a hands-on experiment, a drawing box, and questions.
- **Philosophy:** 8 themes, in the Philosophy for Children (P4C) style: a short story, big questions, an agree/disagree poll, a drawing box, and sentence starters.
- **Coloring:** color by number, by letter, or by math answer (pixel mosaics), plus theme coloring pages (AI images, your own image folder, or big outline letters).

## Progress

### Phase 1: Core — ✅ done
- [x] Research existing GitHub projects (no full match found)
- [x] Project scaffold (TypeScript, vitest, gitignore that keeps personal data out)
- [x] Seeded RNG, so every sheet can be regenerated exactly
- [x] Difficulty scaling from 1 to 10
- [x] Safe HTML builder (escapes text automatically)
- [x] Config schema and validation (catches bad levels, duplicate ids, difficulty outside 1–10)
- [x] Curriculum ladders for all 6 subjects

### Phase 2: Generators — ✅ done
- [x] Math drills (Kumon): digits, counting, sequences, comparing, add/subtract, bonds, two-digit, groups
- [x] Math reasoning (RSM): 13 problem types, unlocked as difficulty goes up
- [x] Reading: tracing, matching, first sounds, three-letter words, sight words, sentences, passages (Claude, or built-in when offline)
- [x] Chinese: 田字格 tracing, stroke-order strip, pinyin, phrases, picture matching
- [x] Science topic sheets (10 topics; Claude makes new variants once the built-in ones are used)
- [x] Philosophy discussion sheets (8 themes; story, big question, poll, "I think… because…")
- [x] Coloring: 7 original pixel-art mosaics (color by number, letter or math answer) + theme pages

### Phase 3: Output — ✅ done
- [x] Print stylesheet and Kumon header (name, date, start/end time, score, sheet code)
- [x] Packet builder: child × days × subjects → one PDF per child, plus an answer-key PDF
- [x] PDF rendering through Playwright
- [x] Visual check of the PDFs (every sheet fits one Letter page)

### Phase 4: Progress tracking & CLI — ✅ done
- [x] Progress store: sheet counters, score log, saved answer key for every generated sheet
- [x] Commands: `init`, `generate`, `record`, `status`, `advance`, `set`, `menu`, `review`, `feedback-import`
- [x] Mastery hint: suggest moving up after 3 scores of 90% or more within the target time

### Phase 4b: Subject menu (your request) — ✅ done
- [x] `kidsheets menu`: every subject's ladder with each kid's current level marked
- [x] `kidsheets set <child> <subject> --level --difficulty --style`: change settings without losing YAML comments
- [x] Printable curriculum map (PDF), so you can browse and pick levels on paper

### Phase 4c: Photo feedback loop (your request) — ✅ done
- [x] The sheet code and child id are printed in each header, so a photo can be matched to its saved answer key
- [x] `kidsheets review <child> <photos...>`: Claude vision grades the photos against the answer key and returns:
  - a score and a right/wrong mark for each item
  - kid-friendly feedback (a printable "feedback card")
  - a summary for you
  - a suggested difficulty change (up, same, or down) and whether to move up a level
  - a **focus list** (missed facts, shaky letters, characters to repeat)
- [x] The next worksheets mix focus items back in (Kumon-style repetition), and reasoning problem types she struggled with come up more often
- [x] `--apply` flag to accept the suggested difficulty or level change. Otherwise nothing changes until you say so.
- [x] No API key? Share the photos with Claude Code in chat, and it writes the same feedback JSON → `kidsheets feedback import`

### Phase 5: Optional AI — ✅ done
- [x] Claude text provider (`claude-opus-5-5`, structured JSON output checked against a schema, built-in content as fallback)
- [x] **Gemini** image provider (`gemini-3.1-flash-image`, change it with `GEMINI_IMAGE_MODEL`), cached on disk, stops calling after a quota error
- [x] Your own image folder `assets/coloring/` (public-domain or purchased pages), matched to the theme by filename
- [x] Key saved in `.env` (gitignored, readable only by you)
- [x] Billing on → verified: Gemini makes clean line-art pages. A bonus AI page is added every other day alongside the mosaics.

### Phase 6: Ship — ✅ done
- [x] README with usage
- [x] Test coverage ≥ 80%
- [x] Code review pass
- [x] Public GitHub repo, pushed after a secret scan (no keys, no kids' names, no progress data)

## Test status

| Suite | Tests |
|---|---|
| core | 16 ✅ |
| math (+ focus) | 18 ✅ |
| reading (+ focus) | 11 ✅ |
| chinese (+ focus) | 10 ✅ |
| science + philosophy | 7 ✅ |
| coloring | 9 ✅ |
| AI providers | 10 ✅ |
| progress, packet, config edit, menu, review loop, layout | 20 ✅ |
| end-to-end (real PDFs → review import → adapted next sheet) | 1 ✅ |
| **total** | **102 ✅**, 89% line coverage |

## Decisions log

- **TypeScript + Node:** the same code can move into a Next.js app on Vercel later.
- **HTML → PDF with Playwright:** best print layout, and the same templates can show in a browser.
- **Stroke data from `hanzi-writer-data`:** Chinese tracing doesn't depend on installed fonts.
- **Emoji as pictures:** no image licensing problems, and they print in color.
- **No API keys found on this machine:** everything works offline, and AI is an add-on.
- **Gemini for images** (your choice). Claude stays as the text and vision model.
- **Photo review uses a structured, schema-checked output from Claude (`claude-opus-5-5`):** the feedback is saved as data and steers the next sheets. It never rewrites your config unless you pass `--apply`.

## Changelog

- **2026-11-27, feedback round 1**
  - 6-year-old's math moved up to M-ADDSUB20 at difficulty 7.
  - New `reads: false` setting for children who can't read yet:
    - picture-pick science (circle 👀 / 👂)
    - philosophy uses faces and drawing instead of a written poll
    - "🔊 Grown-up reads" marker on every sheet
    - questions moved into the grown-up note
  - New `generate --redo`: regenerates a day's sheets with the same sheet numbers.

- **2026-11-27, binder**
  - Every sheet has a colored section tab with a binder number from the curriculum (`M09-001` = Math step 9, sheet 1; `T` = reasoning, `P` = coloring page).
  - New `binder` command: cover, section dividers with the ladder and Started/Mastered columns, and progress logs.
  - 0.75" left margin for hole punching.
  - `--redo` now drops answer keys for sheets that no longer exist.

- **2026-11-27, black-and-white laser tuning** (now the default, `output.printer: bw`)
  - Outline emoji (Noto Emoji) in place of color emoji.
  - Darker, solid tracing gray; black 田字格 grids and stroke order.
  - Background tints removed; section tabs use a black outline.
  - Coloring-key swatches are empty boxes for a grown-up to pre-color.
  - `printer: color` restores full color.

- **2026-11-27, hands-off mode**
  - Answer-key PDFs off; the keys are still saved internally for grading.
  - Photos saved to an iCloud Drive inbox are graded automatically (launchd watches the folder).
  - Steady auto-adjustments, each one logged.
  - Weekly email every Sunday at 6pm: charts, Claude insights, adjustments, sheets not turned in, and a PDF copy.

- **2026-11-27, grader fix**
  - A grader killed mid-run no longer blocks later runs: a stale lock (dead process, or unreadable and over 2 hours old) is cleared automatically.
  - Photo inbox auto-grading verified under launchd.

- **2026-11-27, Claude cost & performance tracking**
  - Every Claude call is logged to `data/usage.jsonl`: requested vs answering model, tokens per attempt, estimated cost, latency, outcome, photo/child/sheet, grader confidence.
  - A cost receipt for each photo in `grade` / `review`; new `usage` command; "Claude usage this week" card in the weekly email.
  - Verified with a live call ($0.001).

- **2026-11-27, grade-fix + cost pass**
  - New `grade-fix`: correct Claude's grade by item or score. Corrections are logged and give a grader accuracy figure in `usage` and the weekly email.
  - Photos are shrunk to 1600 px and the header is read from a cropped strip at low effort: about 9,500 → 3,060 image tokens per photo (measured with `count_tokens`). Reading the header went from about $0.02 to $0.0046 (measured live).
  - Grading instructions are cached when several photos are graded in one run; duplicate photos are skipped with no API call.
  - Claude text is cached per sheet (`--redo` no longer pays again). Coloring images are cached per theme and age band, reused across birthdays and model changes, and requests for the same picture are shared.

- **2026-11-30, quality, QR headers, local web UI & storage hygiene** (full details in `CHANGELOG.md`)
  - Bug fixes: B&W-safe geometric shapes in reasoning patterns, explicit `--apply` on `review`/`feedback-import`, subject-scoped `generate --redo --subjects`, persistent `C-WORDS` character tracking across difficulty changes, epoch-based & companion-aware auto-adjust, item-count score reconciliation, and accurate weekly `missed` list.
  - Cost & reliability: header SVG QR codes decoded locally (\$0 identify), per-purpose Claude model tiering (Haiku/Sonnet/Opus), `grade-fix` hints fed back into grading prompts, single-Chromium `report`, concurrent packet AI generation, and active unmatched-photo surfacing (macOS notification + weekly email card).
  - Paper & storage: per-sheet feedback PDFs off by default (`output.feedbackCards: false`), compact 1600px JPEG archiving, `kidsheets prune`, and the local parent studio web UI (`kidsheets serve`).

## Your next steps

1. Add your Anthropic key to `.env` yourself (choose "your own machine" when you create it): `echo 'ANTHROPIC_API_KEY=sk-ant-...' >> .env`
2. `npm run dev -- menu` to look over the ladders, then `npm run dev -- set <child> <subject> ...` to adjust.
3. `npm run dev -- generate --days 5`, print, and let them work.
4. Photos → `npm run dev -- review <child> photo.jpg`, or share the photos with Claude Code in chat.

## Ideas for later

- A web app (Next.js on Vercel) built on the same `src/` core
- More levels: telling time, money, 3-digit numbers, a Chinese reading ladder
- QR code on each sheet for one-tap phone review
