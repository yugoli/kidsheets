/** Print stylesheet. One .sheet = one printed page. */
export const FONT_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Andika:wght@400;700&display=swap" rel="stylesheet">';

/** Monochrome line-art emoji (Noto Emoji, OFL) so pictures print crisply in black and white. */
export const BW_FONT_LINK =
  '<link href="https://fonts.googleapis.com/css2?family=Noto+Emoji:wght@500&display=swap" rel="stylesheet">';

export const CSS = String.raw`
:root { --ink:#1b1b1b; --soft:#9e9e9e; --trace:#c9c9c9; --line:#b0bec5; --accent:#3949ab; --paper:#fff; }
* { box-sizing: border-box; }
html, body { margin:0; background:var(--paper); color:var(--ink); }
body { font-family: Andika, "Chalkboard SE", "Comic Sans MS", "Avenir Next", sans-serif; font-size: 13pt; }
.sheet { page-break-after: always; break-after: page; padding: 0; position: relative; }
.sheet:last-child { page-break-after: auto; break-after: auto; }
h1 { font-size: 19pt; margin: 3px 0 1px; }
h2 { font-size: 16pt; margin: 4px 0; }
h3.sub, .sec h3 { font-size: 13pt; margin: 10px 0 4px; color: var(--accent); }
.hint { color: var(--soft); font-weight: normal; font-size: 10pt; }

/* Binder tab + Kumon-style header */
.hdr-row { display:flex; gap:8px; align-items:stretch; }
.hdr-row .hdr { flex:1; }
.hdr-qr { width:0.62in; height:0.62in; flex:none; align-self:center; border:1px solid #ddd; border-radius:4px; }
.btab { background: var(--tab); color:#fff; border-radius:8px; padding:4px 10px; min-width:1.25in; display:flex; flex-direction:column; justify-content:center; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.btab-sec { font-size:9pt; font-weight:700; letter-spacing:0.02em; }
.btab-no { font-size:19pt; font-weight:700; font-family: ui-monospace, Menlo, monospace; line-height:1.1; }
.tab-chip { display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; border-radius:6px; background: var(--tab); color:#fff; font-weight:700; margin-right:8px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tab-chip.big { width:56px; height:56px; font-size:30pt; border-radius:12px; }
.binder-cover .cover-name { font-size: 34pt; margin-top: 0.6in; }
.cover-sub, .cover-how { font-size: 13pt; color:#444; }
.cover-sections { display:flex; flex-direction:column; gap:10px; margin: 0.4in 0; }
.cover-tab { display:flex; align-items:center; font-size: 18pt; border-left: 10px solid var(--tab); padding: 6px 12px; background:#fafafa; border-radius: 6px; }
.cover-level { margin-left:auto; font-size: 11pt; color:#555; font-family: ui-monospace, Menlo, monospace; }
.divider-band { display:flex; align-items:center; background: color-mix(in srgb, var(--tab) 14%, white); border-left: 12px solid var(--tab); padding: 10px 14px; font-size: 26pt; font-weight: 700; border-radius: 8px; margin-bottom: 10px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.divider-band.small { font-size: 14pt; padding: 6px 10px; }
.ladder td.step { font-family: ui-monospace, Menlo, monospace; font-weight:700; white-space:nowrap; }
.ladder td.blank { width: 0.9in; border-bottom: 1px solid #999; }
.hdr { display:grid; grid-template-columns: 2.2fr 1.2fr 1.6fr 1fr; gap:6px; border:2px solid var(--ink); border-radius:8px; padding:6px 8px; font-size:10.5pt; }
.hdr .f { border-bottom:1px solid var(--soft); min-height:20px; }
.hdr .lbl { color:#555; font-size:9pt; }
.meta { display:flex; justify-content:space-between; font-size:9pt; color:#555; margin-top:3px; font-family: ui-monospace, Menlo, monospace; }
.instructions { background:#f3f5ff; border-left:4px solid var(--accent); padding:4px 8px; margin:4px 0 6px; font-size:11.5pt; }
.parent-note { font-size:9pt; color:#555; border-top:1px dashed var(--soft); margin-top:8px; padding-top:3px; }

/* Generic layout */
.grid { display:grid; grid-template-columns: repeat(var(--cols), 1fr); gap: 8px 14px; }
.prob { padding:6px 4px; border-bottom:1px dotted #ddd; break-inside: avoid; }
.prob.big, .prob.fact { font-size: 17pt; }
.pnum { color: var(--soft); font-size: 9pt; margin-right: 2px; }
.ans { display:inline-block; width: 0.55in; height: 0.4in; border:1.6px solid var(--ink); border-radius:6px; vertical-align: middle; }
.ans-wide { width: 1.4in; }
.big-emoji { font-size: 30pt; line-height: 1.1; }
.choices { display:inline-flex; gap:12px; margin-left:10px; flex-wrap: wrap; }
.choice { font-size:18pt; padding:0 6px; }
.work { border:1.4px dashed var(--line); border-radius:8px; position:relative; margin:4px 0; }
.draw { border:2px solid var(--line); border-radius:10px; position:relative; margin:8px 0; }
.work-label { position:absolute; top:2px; left:8px; font-size:9pt; color:var(--soft); }
.lines .line { height: 0.42in; border-bottom: 1.4px solid var(--line); }
.frame { color:#555; margin:4px 0; }
.reflect { margin-top: 10px; font-size: 11pt; }
.tick { display:inline-block; width:16px; height:16px; border:1.6px solid var(--ink); border-radius:3px; margin-right:4px; vertical-align: middle; }

/* Handwriting cells */
.trace-row { display:flex; gap:4px; margin:6px 0; }
.glyph { display:inline-flex; align-items:flex-end; justify-content:center; width:0.82in; height:0.95in; border-top:1.2px solid var(--line); border-bottom:1.6px solid #78909c; position:relative; font-size:54pt; line-height:1; }
.glyph::after { content:""; position:absolute; left:0; right:0; top:50%; border-top:1.2px dashed var(--line); }
.glyph-md { width:0.6in; height:0.7in; font-size:38pt; }
.glyph-model span { color: var(--ink); }
.glyph-trace span { color: transparent; -webkit-text-stroke: 1.6px var(--trace); }
.word { display:inline-flex; align-items:flex-end; min-width: calc(var(--chars) * 0.42in + 0.3in); height:0.75in; border-bottom:1.6px solid #78909c; border-top:1.2px solid var(--line); position:relative; font-size:36pt; padding:0 6px; margin-right:10px; line-height:1; }
.word::after { content:""; position:absolute; left:0; right:0; top:50%; border-top:1.2px dashed var(--line); }
.word-trace span { color: transparent; -webkit-text-stroke: 1.4px var(--trace); }

/* Math */
.emoji-group { display:inline-flex; flex-direction:column; gap:1px; font-size:17pt; line-height:1.15; }
.tenframes { display:inline-flex; gap:6px; vertical-align: middle; }
.tenframe { display:inline-grid; grid-template-columns: repeat(5, 13px); grid-template-rows: repeat(2, 13px); border:1.4px solid var(--ink); }
.tf-cell { border:0.6px solid #999; display:flex; align-items:center; justify-content:center; }
.dot { width:9px; height:9px; border-radius:50%; background: var(--ink); }
.count-prob { display:flex; justify-content:space-between; align-items:center; min-height:1.15in; }
.fact-pic { font-size: 10pt; margin-top: 3px; }
.seq-row { display:flex; gap:8px; margin:8px 0; }
.seq-cell { display:inline-flex; align-items:center; justify-content:center; width:0.75in; height:0.55in; border:1.6px solid var(--ink); border-radius:8px; font-size:17pt; }
.seq-blank { background: #fafafa; }
.cmp-pic { display:flex; justify-content:space-around; }
.cmp-side { border:1.2px solid var(--line); border-radius:10px; padding:6px 10px; }
.cmp-circle { display:inline-block; width:0.45in; height:0.45in; border:1.6px solid var(--ink); border-radius:50%; vertical-align: middle; margin: 0 8px; }
.bond { text-align:center; }
.bond-node { display:inline-flex; align-items:center; justify-content:center; width:0.55in; height:0.55in; border:1.8px solid var(--ink); border-radius:50%; font-size:17pt; margin: 0 10px; }
.bond-lines { width:1.4in; height:0.35in; display:block; margin:0 auto; stroke: var(--ink); stroke-width:2; }
.bond-bottom { display:flex; justify-content:center; gap: 0.25in; }
.col-math { font-size: 18pt; font-family: ui-monospace, Menlo, monospace; margin-left: 10px; border-collapse: collapse; }
.col-math td { padding: 0 3px; text-align: right; }
.col-ans td { border-top: 2px solid var(--ink); height: 0.45in; }
.group-ring { display:inline-block; border:1.4px solid var(--line); border-radius:50%; padding:6px 8px; margin:2px; }
.prob.split { display:flex; align-items:flex-start; gap: 0.15in; break-inside: avoid; padding: 3px 0 4px; border-bottom: 1px dotted #bbb; }
.split-label { width: 0.45in; padding-top: 4px; }
.split-pic { flex: none; }
.split-lines { flex: 1; padding-top: 0.12in; }
.bond-svg { display:block; width:auto; }
.bond-n { font-weight:700; font-size:17px; text-anchor: middle; }
.bond-c { fill: #fff; stroke: var(--ink, #000); stroke-width: 1.6; }
.bond-t { font-weight:700; font-size:16px; text-anchor: middle; }
.bond-l { stroke: var(--ink, #000); stroke-width: 1.4; }
.split-line { display:flex; align-items:center; gap:5px; margin: 2px 0; font-size: 14pt; }
.split-op { min-width: 0.15in; text-align:center; }
.split-box { display:inline-block; width: 0.5in; height: 0.3in; border:1.6px solid var(--ink); border-radius:6px; }
.split-num { display:inline-block; min-width: 0.5in; text-align:center; font-weight:700; }
.split-example { border:1.4px dashed #999; border-radius:10px; padding:2px 10px; margin-bottom:4px; background:#fafafa; }
.split-example .prob.split { border-bottom:none; }
.reason { border:1.4px solid #e0e0e0; border-radius:10px; padding:4px 10px; margin-bottom:6px; break-inside: avoid; }
.reason-q { font-size: 13.5pt; }
.reason-pic { display:flex; gap:20px; margin:4px 0; }
.reason-row { display:flex; gap:10px; align-items:flex-end; }
.reason-row .work { flex:1; margin:2px 0; }
.spacer { flex:1; }
.reason-ans { white-space: nowrap; margin-top:3px; }

/* Upper math: arrays, sharing, clocks, coins, fractions */
.arr-prob, .share-prob { text-align:center; }
.arr-wrap { display:flex; justify-content:center; margin:4px 0; min-height:0.65in; align-items:center; }
.arr-dot { fill: var(--ink); }
.arr-eq { font-size:15pt; margin-top:4px; }
.share-row { display:flex; flex-wrap:wrap; justify-content:center; gap:6px; margin:6px 0; }
.share-box { display:inline-flex; flex-wrap:wrap; gap:3px; align-items:center; justify-content:center; border:1.4px solid var(--ink); border-radius:8px; padding:4px 6px; min-width:0.5in; max-width:0.95in; }
.share-dot { display:inline-block; width:8px; height:8px; border-radius:50%; background: var(--ink); }
.rem-r { font-weight:700; margin:0 3px; font-size:14pt; }

.clk-prob { text-align:center; padding:4px 4px 8px; }
.clk-wrap { display:flex; justify-content:center; margin:2px 0 4px; }
.clk-pair { display:flex; justify-content:center; align-items:center; gap:6px; margin:2px 0 4px; }
.clk-arrow { font-size:18pt; font-weight:700; }
.clk-prompt { font-size:11.5pt; margin:2px 0 4px; }
.clk-ans { font-size:15pt; font-weight:700; }
.clk-ans .ans { width:0.45in; height:0.34in; }
.clk-face { fill:#fff; stroke: var(--ink); stroke-width:2.5; }
.clk-tick-h { stroke: var(--ink); stroke-width:2; }
.clk-tick-m { stroke: #888; stroke-width:1; }
.clk-num { font-size:11px; font-weight:700; fill: var(--ink); text-anchor:middle; dominant-baseline:central; }
.clk-min { stroke: var(--ink); stroke-width:2.2; stroke-linecap:round; }
.clk-hour { stroke: var(--ink); stroke-width:4; stroke-linecap:round; }
.clk-pin { fill: var(--ink); }

.money-prob { padding:6px 6px 8px; }
.coin-row { display:flex; flex-wrap:wrap; gap:5px; align-items:center; margin:6px 0 8px; min-height:0.55in; }
.money-q { font-size:12.5pt; line-height:1.4; margin:4px 0 8px; min-height:0.5in; }
.money-ans { font-size:14pt; }
.coin-outer { fill:#f5f5f5; stroke: var(--ink); stroke-width:1.8; }
.coin-inner { fill:none; stroke:#888; stroke-width:0.9; stroke-dasharray:2 1.5; }
.coin-txt { font-size:10px; font-weight:700; fill: var(--ink); text-anchor:middle; dominant-baseline:central; }
.bill-rect { fill:#f1f8e9; stroke: var(--ink); stroke-width:1.8; }
.bill-inner { fill:none; stroke: var(--ink); stroke-width:0.9; }
.bill-txt { font-size:14px; font-weight:700; fill: var(--ink); text-anchor:middle; dominant-baseline:central; }

.frac-prob, .frac-cmp, .frac-cmp-num, .frac-eq { text-align:center; padding:6px 4px; }
.frac-vis { display:flex; justify-content:center; align-items:center; min-height:0.8in; margin:4px 0; }
.frac-q { font-size:13.5pt; margin-top:4px; }
.frac-fill { fill:#90a4ae; stroke: var(--ink); stroke-width:1.8; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.frac-empty { fill:#fff; stroke: var(--ink); stroke-width:1.8; }
.frac-inline { display:inline-flex; flex-direction:column; align-items:center; vertical-align:middle; margin:0 4px; line-height:1.05; font-size:15pt; font-weight:700; }
.frac-n { border-bottom:1.8px solid var(--ink); padding:0 5px 1px; min-width:0.32in; text-align:center; }
.frac-d { padding:1px 5px 0; min-width:0.32in; text-align:center; }
.frac-box { display:inline-block; width:0.36in; height:0.3in; border:1.5px solid var(--ink); border-radius:4px; vertical-align:middle; margin:1px 0; }
.frac-cmp-row { display:flex; justify-content:center; align-items:center; gap:8px; margin:4px 0; }
.frac-side { display:flex; flex-direction:column; align-items:center; gap:4px; }

/* Reading */
.letter-block { margin-bottom: 6px; }
.letter-pic { display:flex; align-items:center; gap:10px; }
.match { display:flex; flex-direction:column; gap: 0.1in; margin: 6px 0.3in; }
.match-row { display:flex; justify-content:space-between; align-items:center; }
.match-item { display:inline-flex; align-items:center; gap:10px; font-size: 30pt; min-width: 1in; }
.match-row .match-item:last-child { justify-content: flex-end; }
.match-dot { width:12px; height:12px; border-radius:50%; background: var(--ink); }
.sound { display:flex; align-items:center; }
.cvc { display:flex; align-items:center; gap:14px; }
.letter-boxes { display:inline-flex; gap:6px; }
.letter-box { display:inline-flex; align-items:center; justify-content:center; width:0.55in; height:0.62in; border:1.6px solid var(--ink); border-radius:6px; font-size: 26pt; }
.sight-row { border-bottom: 1px dotted #ddd; padding: 6px 0 8px; }
.sight-find { font-size: 12pt; margin-top: 4px; }
.sight-find .choice { font-size: 15pt; }
.sentence-row { padding: 6px 0; border-bottom:1px dotted #ddd; }
.sentence { font-size: 18pt; }
.passage { border:1.4px solid #e0e0e0; border-radius:10px; padding: 4px 14px; font-size: 14pt; line-height: 1.45; }
.passage p { margin: 6px 0; }
.passage h2 { margin: 4px 0 2px; }
.questions .q, .q { margin: 8px 0; }

/* Chinese 田字格 */
.tzg { width: 0.78in; height: 0.78in; display:inline-block; }
.tzg-sm { width: 0.42in; height: 0.42in; }
.tzg-border { fill:none; stroke:#c62828; stroke-width: 14; }
.tzg-guide { stroke:#ef9a9a; stroke-width: 7; stroke-dasharray: 36 26; }
.tzg-model path { fill: var(--ink); }
.tzg-trace path { fill: #d5d5d5; }
.so-done { fill: #bdbdbd; }
.so-new { fill: #c62828; }
.hz-block { margin-bottom: 8px; break-inside: avoid; }
.hz-head { display:flex; gap: 10px; align-items:center; }
.hz-info { min-width: 1.3in; font-size: 11pt; }
.hz-pinyin { font-size: 17pt; font-weight: 700; }
.hz-count { color: var(--soft); font-size: 9pt; }
.stroke-strip { display:flex; flex-wrap: wrap; gap: 2px; }
.hz-row { display:flex; gap: 2px; margin-top: 3px; }
.hz-phrase-label { font-size: 11pt; color:#555; }
.hz-big { font-size: 26pt; }
.hz-match .match-item { font-size: 24pt; }
.hz-match .big-emoji { font-size: 24pt; }
.hz-zuci { display:inline-flex; align-items:center; gap: 2px; margin-left: 8px; font-size: 11pt; }
.hz-zuci .tzg { width: 0.56in; height: 0.56in; }
.hz-gap { width: 6px; }
.hz-bank { font-size: 12pt; margin: 2px 0 6px; }
.hz-fill-grid { display:grid; grid-template-columns: repeat(4, 1fr); gap: 8px 10px; }
.hz-fill { break-inside: avoid; text-align:center; }
.hz-fill .hz-row { justify-content:center; }
.hz-fill-py { font-size: 12pt; }
.hz-fill-en { font-size: 9pt; color:#555; }
.zh-sentence { display:flex; align-items:center; justify-content:space-between; gap: 10px; margin: 8px 0; font-size: 18pt; break-inside: avoid; }
.zh-blank { letter-spacing: 0.4em; }
.zh-passage { font-size: 18pt; line-height: 2.1; }
.zh-q { font-size: 16pt; line-height: 1.9; }
ruby rt { font-size: 0.5em; color:#444; }

/* Science & philosophy */
.big-idea, .big-question { background:#fff8e1; border-radius:10px; padding:8px 12px; font-size: 13.5pt; }
.big-question { background:#ede7f6; font-size: 16pt; font-weight:700; margin: 8px 0; }
.sort-item { text-align:center; }
.sort-boxes { display:flex; justify-content:center; gap:10px; font-size: 10pt; margin-top: 2px; }
.sort-item .big-emoji { font-size: 24pt; }
.sort-item { padding: 3px 2px; }
.experiment { border:1.4px solid #c5e1a5; background:#f9fbe7; border-radius:10px; padding:6px 12px; margin:8px 0; font-size: 12pt; }
.experiment ol { margin: 4px 0 0 0; padding-left: 20px; }
.story { display:flex; gap: 12px; align-items:flex-start; border:1.4px solid #e0e0e0; border-radius:10px; padding:8px 12px; }
.story-emoji { font-size: 30pt; }
.story p { font-size: 14pt; line-height: 1.5; margin: 2px 0; }
.poll { width:100%; border-collapse: collapse; font-size: 12pt; }
.poll th { font-weight: normal; font-size: 11pt; }
.poll td, .poll th { border-bottom:1px dotted #ccc; padding: 6px 4px; text-align:center; }
.poll td:first-child { text-align:left; }

/* Pre-reader picks */
.pick-row { display:flex; justify-content:center; gap: 14px; margin-top: 4px; }
.pick { font-size: 22pt; border: 1.6px dashed var(--line); border-radius: 50%; padding: 2px 6px; }
.faces { display:flex; justify-content:space-around; margin: 6px 0 10px; }
.face { font-size: 44pt; }

/* Coloring */
.mz-key { display:flex; flex-wrap: wrap; gap: 10px 18px; margin: 4px 0 10px; font-size: 13pt; }
.swatch { display:inline-block; width: 18px; height: 18px; border-radius: 4px; border:1px solid #555; vertical-align: middle; margin-right: 4px; }
.mosaic { display:grid; grid-template-columns: repeat(var(--cols), 1fr); width: 7.2in; margin: 0 auto; border: 2px solid var(--ink); }
.mz-cell { aspect-ratio: 1; border: 1px solid #555; display:flex; align-items:center; justify-content:center; font-size: 13pt; }
.mz-blank { border-color: #ddd; }
.outline-page { text-align:center; }
.outline-letter { font-size: 260pt; line-height: 1; color: transparent; -webkit-text-stroke: 5px var(--ink); font-weight: 700; }
.outline-caption { font-size: 15pt; margin: 6px 0 10px; }
.outline-hanzi .tzg { width: 2.4in; height: 2.4in; }
.outline-hanzi .tzg-trace path { fill: none; stroke: var(--ink); stroke-width: 12; }
.page-img img { display:block; max-width: 100%; max-height: 8.1in; margin: 0 auto; }

/* Answer key / feedback / menu pages */
.key-sheet { font-size: 11pt; columns: 2; column-gap: 0.4in; }
.key-block { break-inside: avoid; margin-bottom: 10px; }
.key-block h3 { margin: 0 0 2px; font-size: 11.5pt; color: var(--accent); }
.key-block ul { margin: 0; padding-left: 16px; }
.menu-subject { break-inside: avoid; margin-bottom: 10px; }
.menu-table { width:100%; border-collapse: collapse; font-size: 10.5pt; }
.menu-table td, .menu-table th { border-bottom: 1px solid #e0e0e0; padding: 3px 4px; text-align:left; vertical-align: top; }
.menu-table .here { background: #fff59d; font-weight: 700; }
.card { border: 3px solid var(--accent); border-radius: 16px; padding: 12px 16px; margin-bottom: 14px; break-inside: avoid; }
.card .stars { font-size: 26pt; }
.card .kid-msg { font-size: 17pt; line-height: 1.45; }
.bw-only { display: none; }
`;

/**
 * Black-and-white laser layer: no tints or color-coding, solid black rules, darker filled
 * tracing gray (thin light-gray outlines break up when halftoned), outline emoji.
 */
export const BW_CSS = String.raw`
:root { --ink:#000; --soft:#555; --trace:#a6a6a6; --line:#777; --accent:#000; }
body { font-family: Andika, "Noto Emoji", "Chalkboard SE", "Comic Sans MS", "Avenir Next", sans-serif; }
.meta, .cover-level { font-family: ui-monospace, Menlo, "Noto Emoji", monospace; }
.bw-only { display: inline; }
.hint, .work-label, .pnum, .hz-count, .hdr .lbl { color: #444; }

.btab { background:#fff; color:#000; border:2.5px solid #000; }
.tab-chip { background:#000; color:#fff; }
.cover-tab { background:none; border:1.5px solid #000; border-left:10px solid #000; }
.divider-band { background:none; border:2px solid #000; border-left:12px solid #000; }
.instructions { background:none; border:1.5px solid #000; border-left:5px solid #000; }
.big-idea, .big-question, .experiment { background:none; border:1.6px solid #000; }
.big-question { border-width: 2.5px; }
.menu-table .here { background:none; outline: 2.5px solid #000; }
.menu-table td, .menu-table th, .poll td, .poll th { border-bottom-color:#888; }
.prob, .sight-row, .sentence-row { border-bottom-color:#999; }
.reason, .passage, .story, .cmp-side, .group-ring { border-color:#666; }
.work { border-color:#666; }
.draw { border-color:#444; }
.lines .line { border-bottom-color:#666; }
.seq-blank { background:none; }

.glyph, .word { border-top-color:#888; border-bottom: 1.8px solid #000; }
.glyph::after, .word::after { border-top: 1.2px dashed #888; }
.glyph-trace span, .word-trace span { color: var(--trace); -webkit-text-stroke: 0; }
.tf-cell { border-color:#555; }

.tzg-border { stroke:#000; stroke-width: 12; }
.tzg-guide { stroke:#888; stroke-width: 8; stroke-dasharray: 40 30; }
.tzg-trace path { fill:#b0b0b0; }
.so-done { fill:#bdbdbd; }
.so-new { fill:#000; }

.swatch { background:#fff !important; width: 0.5in; height: 0.32in; border:2px solid #000; border-radius: 6px; }
.mz-key { align-items: center; font-size: 15pt; }
.mosaic { width: 6.6in; }
.mz-cell { border-color:#000; }
.mz-blank { border-color:#aaa; }
.card { border-color:#000; }
.coin-outer, .bill-rect { fill:#fff; stroke:#000; }
.coin-inner { stroke:#666; }
.frac-fill { fill:#777; stroke:#000; }
.frac-empty { fill:#fff; stroke:#000; }
.clk-tick-m { stroke:#555; }
`;
