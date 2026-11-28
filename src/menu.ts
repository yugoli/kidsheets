import { html, type RawHtml } from "./core/html.js";
import { SUBJECTS, type FamilyConfig, type SubjectId } from "./core/schema.js";
import { levelsFor } from "./curriculum/ladders.js";

const SUBJECT_NAMES: Readonly<Record<SubjectId, string>> = {
  math: "🔢 Math (Kumon drills + Russian-math reasoning)",
  reading: "📖 Reading (letters → phonics → stories)",
  chinese: "🀄 Chinese (田字格, stroke order, pinyin)",
  science: "🔬 Science (sort, experiment, predict)",
  philosophy: "💭 Philosophy (P4C big questions)",
  coloring: "🎨 Coloring (color-by-answer mosaics, pages)",
};

export const STYLE_HELP = "style: kumon = drills only · rsm = reasoning only · mixed = one of each (math)";
export const DIFFICULTY_HELP =
  "difficulty 1-10 tunes the sheet inside a level: number range, problem count, how much tracing vs. writing, and which reasoning types appear.";

function whoIsHere(config: FamilyConfig, subject: SubjectId, levelId: string): string[] {
  return config.children.flatMap((c) => {
    const s = c.subjects[subject];
    return s?.level === levelId ? [`${c.name} (d${s.difficulty}${subject === "math" ? `, ${s.style}` : ""})`] : [];
  });
}

/** Plain-text menu for the terminal. */
export function menuText(config: FamilyConfig, only?: SubjectId): string {
  const subjects = only ? [only] : SUBJECTS;
  const lines: string[] = [];
  for (const subject of subjects) {
    lines.push("", SUBJECT_NAMES[subject], "─".repeat(60));
    levelsFor(subject).forEach((l, i) => {
      const here = whoIsHere(config, subject, l.id);
      const marker = here.length ? `  ◀ ${here.join(", ")}` : "";
      lines.push(`${String(i + 1).padStart(2)}. ${l.id.padEnd(13)} ${l.title} — ${l.skill}${marker}`);
    });
  }
  lines.push("", DIFFICULTY_HELP, STYLE_HELP, "", "Change: kidsheets set <child> <subject> --level <ID> --difficulty <1-10> [--style kumon|rsm|mixed]");
  return lines.join("\n");
}

/** Printable curriculum map (one HTML page per subject group). */
export function menuPages(config: FamilyConfig): RawHtml {
  const blocks = SUBJECTS.map(
    (subject) => html`<div class="menu-subject"><h2>${SUBJECT_NAMES[subject]}</h2><table class="menu-table"><tr><th>#</th><th>Level</th><th>Skill</th><th>Who's here</th></tr>${levelsFor(subject).map((l, i) => {
      const here = whoIsHere(config, subject, l.id);
      return html`<tr class="${here.length ? "here" : ""}"><td>${i + 1}</td><td>${l.id}<br>${l.title}</td><td>${l.skill}</td><td>${here.join(", ")}</td></tr>`;
    })}</table></div>`,
  );
  return html`<section class="sheet"><h1>Curriculum menu</h1><div class="instructions">${DIFFICULTY_HELP}<br>${STYLE_HELP}</div>${blocks}</section>`;
}
