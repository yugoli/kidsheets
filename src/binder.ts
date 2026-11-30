import { html, type RawHtml } from "./core/html.js";
import type { Child } from "./core/schema.js";
import { SECTION_ORDER, SECTIONS, sectionLabel } from "./curriculum/binder.js";
import { levelsFor } from "./curriculum/ladders.js";

function coverPage(child: Child): RawHtml {
  const open = SECTION_ORDER.filter((s) => child.subjects[s]);
  return html`<section class="sheet binder-cover">
    <h1 class="cover-name">${child.name}'s Learning Binder</h1>
    <p class="cover-sub">Age ${child.age} · each sheet's number shows its section, curriculum step and sheet: <b>M09-001</b> = Math, step 9, sheet 1</p>
    <div class="cover-sections">${open.map(
      (s) => html`<div class="cover-tab" style="--tab:${SECTIONS[s].color}"><span class="tab-chip">${SECTIONS[s].letter}</span>${sectionLabel(s)}<span class="cover-level">now: ${child.subjects[s]!.level}</span></div>`,
    )}</div>
    <p class="cover-how">How to use: file each finished sheet behind its section divider in number order. Write the date in Started when a step begins and in Mastered when it's done.</p>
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

/** Cover + one divider per open subject, in binder section order. */
export function binderPages(child: Child): RawHtml[] {
  const open = SECTION_ORDER.filter((s) => child.subjects[s]);
  return [coverPage(child), ...open.map((s) => dividerPage(child, s))];
}
