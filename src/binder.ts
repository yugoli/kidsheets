import { html, type RawHtml } from "./core/html.js";
import type { Child } from "./core/schema.js";
import { binderNumber, SECTION_ORDER, SECTIONS, sectionLabel } from "./curriculum/binder.js";
import { levelsFor } from "./curriculum/ladders.js";
import type { SheetRecord } from "./progress/store.js";

const LOG_ROWS_PER_PAGE = 24;

function coverPage(child: Child): RawHtml {
  const open = SECTION_ORDER.filter((s) => child.subjects[s]);
  return html`<section class="sheet binder-cover">
    <h1 class="cover-name">${child.name}'s Learning Binder</h1>
    <p class="cover-sub">Age ${child.age} · each sheet's number shows its section, curriculum step and sheet: <b>M09-001</b> = Math, step 9, sheet 1</p>
    <div class="cover-sections">${open.map(
      (s) => html`<div class="cover-tab" style="--tab:${SECTIONS[s].color}"><span class="tab-chip">${SECTIONS[s].letter}</span>${sectionLabel(s)}<span class="cover-level">now: ${child.subjects[s]!.level}</span></div>`,
    )}</div>
    <p class="cover-how">How to use: file each finished sheet behind its section divider in number order. Log the date, score and time on the section's progress log. When the log shows 3 strong sheets in a row, it's time for the next step.</p>
  </section>`;
}

function dividerPage(child: Child, subject: (typeof SECTION_ORDER)[number]): RawHtml {
  const s = SECTIONS[subject];
  const current = child.subjects[subject]!;
  const rows = levelsFor(subject).map((l, i) => {
    const here = l.id === current.level;
    return html`<tr class="${here ? "here" : ""}"><td class="step">${s.letter}${String(i + 1).padStart(2, "0")}</td><td>${l.title}${here ? html` <b>◀ now (difficulty ${current.difficulty})</b>` : ""}</td><td>${l.skill}</td><td class="blank"></td><td class="blank"></td></tr>`;
  });
  return html`<section class="sheet divider" style="--tab:${s.color}">
    <div class="divider-band"><span class="tab-chip big">${s.letter}</span>${sectionLabel(subject)}</div>
    <h2>${child.name} · curriculum steps</h2>
    <table class="menu-table ladder"><tr><th>Step</th><th>Level</th><th>Skill</th><th>Started</th><th>Mastered</th></tr>${rows}</table>
  </section>`;
}

function logPages(child: Child, subject: (typeof SECTION_ORDER)[number], records: readonly SheetRecord[]): RawHtml[] {
  const s = SECTIONS[subject];
  const mine = records
    .filter((r) => r.subject === subject)
    .map((r) => ({ r, no: binderNumber(subject, r.code) }))
    .sort((a, b) => a.no.localeCompare(b.no));
  const filledRows = mine.map(
    ({ r, no }) => html`<tr><td class="step">${no}</td><td>${r.title}</td><td>${r.date}</td><td class="blank"></td><td class="blank"></td><td class="blank"></td><td class="blank wide"></td></tr>`,
  );
  // Pad the last page with empty rows to write in future sheets by hand.
  const blankCount = filledRows.length === 0 ? LOG_ROWS_PER_PAGE : (LOG_ROWS_PER_PAGE - (filledRows.length % LOG_ROWS_PER_PAGE)) % LOG_ROWS_PER_PAGE;
  const blankRow = html`<tr><td class="step blank"></td><td class="blank"></td><td class="blank"></td><td class="blank"></td><td class="blank"></td><td class="blank"></td><td class="blank wide"></td></tr>`;
  const all = [...filledRows, ...Array.from({ length: blankCount }, () => blankRow)];
  const pages: RawHtml[] = [];
  for (let i = 0; i < all.length; i += LOG_ROWS_PER_PAGE) {
    pages.push(html`<section class="sheet log" style="--tab:${s.color}">
      <div class="divider-band small"><span class="tab-chip">${s.letter}</span>${sectionLabel(subject)} · progress log · ${child.name}</div>
      <table class="log-table"><tr><th>Sheet #</th><th>Title</th><th>Printed</th><th>Done</th><th>Score</th><th>Time</th><th>Notes</th></tr>${all.slice(i, i + LOG_ROWS_PER_PAGE)}</table>
    </section>`);
  }
  return pages;
}

/** Cover + (divider + progress log) per open subject, in binder section order. */
export function binderPages(child: Child, records: readonly SheetRecord[]): RawHtml[] {
  const open = SECTION_ORDER.filter((s) => child.subjects[s]);
  return [coverPage(child), ...open.flatMap((s) => [dividerPage(child, s), ...logPages(child, s, records)])];
}
