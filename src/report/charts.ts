import { esc } from "../core/html.js";
import type { ChildWeek } from "./data.js";

/** Static email charts (no hover possible in email). Single series → one hue, no legend. */
export const CHART = {
  surface: "#fcfcfb",
  series: "#2a78d6",
  track: "#ececea",
  grid: "#e4e3df",
  textPrimary: "#0b0b0b",
  textSecondary: "#52514e",
  font: "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
} as const;

const W = 600;

/** Horizontal bar: square at the baseline, 4px rounded data end. */
function barPath(x: number, y: number, w: number, h: number): string {
  if (w <= 0) return "";
  const r = Math.min(4, w, h / 2);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

/** Accuracy by subject this week: a meter list (name · bar · value), bars share one 0-100% scale. */
export function accuracyBarsSvg(child: Pick<ChildWeek, "subjects">): string {
  const rowH = 34;
  const labelW = 120;
  const barX = labelW + 8;
  const barW = 330;
  const barH = 14;
  const top = 8;
  const h = top + rowH * child.subjects.length + 6;
  const rows = child.subjects.map((s, i) => {
    const y = top + i * rowH;
    const cy = y + rowH / 2;
    const value =
      s.pct === null
        ? `<text x="${barX}" y="${cy + 4}" fill="${CHART.textSecondary}" font-size="12">not graded yet</text>`
        : `<rect x="${barX}" y="${cy - barH / 2}" width="${barW}" height="${barH}" rx="4" fill="${CHART.track}"/>` +
          `<path d="${barPath(barX, cy - barH / 2, (barW * s.pct) / 100, barH)}" fill="${CHART.series}"/>` +
          `<text x="${barX + barW + 10}" y="${cy + 5}" fill="${CHART.textPrimary}" font-size="14" font-weight="600">${s.pct}%</text>` +
          `<text x="${barX + barW + 52}" y="${cy + 5}" fill="${CHART.textSecondary}" font-size="12">${s.graded} sheet${s.graded === 1 ? "" : "s"}</text>`;
    return `<text x="0" y="${cy + 5}" fill="${CHART.textPrimary}" font-size="14">${esc(s.name)}</text>${value}`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="${CHART.font}"><rect width="100%" height="100%" fill="${CHART.surface}"/>${rows.join("")}</svg>`;
}

/** Small multiples: one panel per subject, weekly accuracy for the last N weeks (0-100%). */
export function trendSvg(child: Pick<ChildWeek, "trend">, weekLabels: readonly string[]): string {
  const cols = 3;
  const pw = 190;
  const ph = 104;
  const gap = 15;
  const plot = { l: 30, r: 34, t: 24, b: 20 };
  const rows = Math.ceil(child.trend.length / cols);
  const h = rows * (ph + gap);
  const panels = child.trend.map((t, i) => {
    const ox = (i % cols) * (pw + gap);
    const oy = Math.floor(i / cols) * (ph + gap);
    const iw = pw - plot.l - plot.r;
    const ih = ph - plot.t - plot.b;
    const x = (k: number) => ox + plot.l + (t.points.length === 1 ? iw / 2 : (iw * k) / (t.points.length - 1));
    const y = (v: number) => oy + plot.t + ih - (ih * v) / 100;
    const grid = [0, 50, 100]
      .map((v) => `<line x1="${ox + plot.l}" x2="${ox + plot.l + iw}" y1="${y(v)}" y2="${y(v)}" stroke="${CHART.grid}" stroke-width="1"/><text x="${ox + plot.l - 5}" y="${y(v) + 4}" text-anchor="end" fill="${CHART.textSecondary}" font-size="10">${v}</text>`)
      .join("");
    // Break the line at weeks with no graded sheets.
    const segments: string[][] = [[]];
    t.points.forEach((p, k) => (p === null ? segments.push([]) : segments[segments.length - 1]!.push(`${x(k)},${y(p)}`)));
    const lines = segments.filter((s) => s.length > 1).map((s) => `<polyline points="${s.join(" ")}" fill="none" stroke="${CHART.series}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join("");
    const dots = t.points
      .map((p, k) => (p === null ? "" : `<circle cx="${x(k)}" cy="${y(p)}" r="${k === t.points.length - 1 ? 4.5 : 3}" fill="${CHART.series}" stroke="${CHART.surface}" stroke-width="2"/>`))
      .join("");
    const lastIdx = t.points.map((p, k) => (p === null ? -1 : k)).reduce((a, b) => Math.max(a, b), -1);
    const endLabel = lastIdx >= 0 ? `<text x="${x(lastIdx) + 8}" y="${y(t.points[lastIdx]!) + 4}" fill="${CHART.textPrimary}" font-size="11" font-weight="600">${t.points[lastIdx]}%</text>` : `<text x="${ox + plot.l + iw / 2}" y="${oy + plot.t + ih / 2}" text-anchor="middle" fill="${CHART.textSecondary}" font-size="11">no data yet</text>`;
    const axis = `<text x="${ox + plot.l}" y="${oy + ph - 4}" fill="${CHART.textSecondary}" font-size="9">${esc(weekLabels[0] ?? "")}</text><text x="${ox + plot.l + iw}" y="${oy + ph - 4}" text-anchor="end" fill="${CHART.textSecondary}" font-size="9">${esc(weekLabels[weekLabels.length - 1] ?? "")}</text>`;
    return `<text x="${ox}" y="${oy + 13}" fill="${CHART.textPrimary}" font-size="12" font-weight="600">${esc(t.name)}</text>${grid}${lines}${dots}${endLabel}${axis}`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="${CHART.font}"><rect width="100%" height="100%" fill="${CHART.surface}"/>${panels.join("")}</svg>`;
}
