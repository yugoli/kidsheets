/** Tiny safe HTML builder: interpolations are escaped unless already built by `html`. */
const RAW = Symbol("raw-html");

export interface RawHtml {
  readonly [RAW]: true;
  readonly value: string;
  toString(): string;
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

export function raw(value: string): RawHtml {
  return { [RAW]: true, value, toString: () => value };
}

function isRaw(v: unknown): v is RawHtml {
  return typeof v === "object" && v !== null && RAW in v;
}

function render(v: unknown): string {
  if (v === null || v === undefined || v === false) return "";
  if (Array.isArray(v)) return v.map(render).join("");
  if (isRaw(v)) return v.value;
  return esc(v);
}

/** Tagged template; returns a string marked as safe for nesting. */
export function html(strings: TemplateStringsArray, ...values: unknown[]): RawHtml {
  const out = strings.reduce((acc, s, i) => acc + s + (i < values.length ? render(values[i]) : ""), "");
  return raw(out);
}
