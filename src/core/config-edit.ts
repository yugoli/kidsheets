import { readFile, writeFile } from "node:fs/promises";
import { isMap, isSeq, parseDocument, type YAMLMap } from "yaml";
import { parseFamilyConfig } from "./config.js";
import type { Style, SubjectId } from "./schema.js";

export interface SubjectPatch {
  readonly level?: string;
  readonly difficulty?: number;
  readonly style?: Style;
  readonly sheetsPerDay?: number;
}

/**
 * Change one child's subject settings in the YAML text, preserving comments and layout.
 * `patch: null` removes the subject. The result is re-validated before returning.
 */
export function editSubject(text: string, childId: string, subject: SubjectId, patch: SubjectPatch | null): string {
  const doc = parseDocument(text);
  const children = doc.get("children");
  if (!isSeq(children)) throw new Error("config has no children list");
  const child = children.items.find((c): c is YAMLMap => isMap(c) && c.get("id") === childId);
  if (!child) throw new Error(`No child with id "${childId}"`);

  if (patch === null) {
    child.deleteIn(["subjects", subject]);
  } else {
    if (!child.has("subjects") || !isMap(child.get("subjects"))) child.set("subjects", doc.createNode({}));
    const existing = child.getIn(["subjects", subject]);
    if (!isMap(existing)) {
      if (!patch.level || patch.difficulty === undefined) {
        throw new Error(`Adding ${subject} for ${childId} needs both --level and --difficulty`);
      }
      child.setIn(["subjects", subject], doc.createNode({ level: patch.level, difficulty: patch.difficulty }));
    }
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) child.setIn(["subjects", subject, key], value);
    }
  }
  const out = doc.toString();
  parseFamilyConfig(out); // throws with a readable message if the edit made it invalid
  return out;
}

export async function editSubjectFile(path: string, childId: string, subject: SubjectId, patch: SubjectPatch | null): Promise<void> {
  const text = await readFile(path, "utf8");
  await writeFile(path, editSubject(text, childId, subject, patch));
}
