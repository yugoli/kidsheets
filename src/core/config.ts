import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { z } from "zod";
import { FamilyConfig, type SubjectId } from "./schema.js";
import { findLevel, levelsFor } from "../curriculum/ladders.js";

export const DEFAULT_CONFIG_PATH = "config/family.yaml";

function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
}

/** Parse + validate YAML text. Throws an Error with a readable message on any problem. */
export function parseFamilyConfig(text: string): FamilyConfig {
  let data: unknown;
  try {
    data = parse(text);
  } catch (error) {
    throw new Error(`Config is not valid YAML: ${(error as Error).message}`);
  }
  const result = FamilyConfig.safeParse(data);
  if (!result.success) {
    throw new Error(`Invalid family config:\n${formatZodError(result.error)}`);
  }
  const config = result.data;

  const ids = config.children.map((c) => c.id);
  const dup = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dup) throw new Error(`Invalid family config: duplicate child id "${dup}"`);

  const levelErrors = config.children.flatMap((child) =>
    Object.entries(child.subjects).flatMap(([subject, settings]) =>
      settings && !findLevel(subject as SubjectId, settings.level)
        ? [
            `  - ${child.id}.${subject}: unknown level "${settings.level}" (known: ${levelsFor(
              subject as SubjectId,
            )
              .map((l) => l.id)
              .join(", ")})`,
          ]
        : [],
    ),
  );
  if (levelErrors.length > 0) {
    throw new Error(`Invalid family config:\n${levelErrors.join("\n")}`);
  }
  return config;
}

export async function loadFamilyConfig(path: string = DEFAULT_CONFIG_PATH): Promise<FamilyConfig> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error(`Config not found at ${path}. Run "kidsheets init" to create one.`);
    }
    throw new Error(`Could not read config at ${path}: ${(error as Error).message}`);
  }
  return parseFamilyConfig(text);
}
