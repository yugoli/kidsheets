import { html, raw, type RawHtml } from "../core/html.js";
import { SECTIONS } from "../curriculum/binder.js";
import type { ChildWeek, WeekReport } from "./data.js";
import type { Insights } from "./insights.js";
import { accuracyLine, usd, type UsageSummary } from "../usage/summary.js";

/** Email-safe HTML: tables + inline styles only. `img(id)` returns a src (cid: for email, data: for files). */
const S = {
  body: "margin:0;padding:0;background:#f4f4f2;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#0b0b0b;",
  card: "background:#fcfcfb;border:1px solid #e4e3df;border-radius:10px;padding:18px 20px;margin:0 0 16px;",
  h1: "font-size:22px;margin:0 0 4px;",
  h2: "font-size:18px;margin:0 0 10px;",
  h3: "font-size:14px;margin:14px 0 6px;color:#52514e;text-transform:uppercase;letter-spacing:.04em;",
  muted: "color:#52514e;font-size:13px;",
  tileVal: "font-size:26px;font-weight:700;line-height:1.1;",
  tileLbl: "font-size:12px;color:#52514e;",
  li: "margin:0 0 4px;font-size:14px;line-height:1.4;",
  td: "padding:4px 8px;border-bottom:1px solid #e4e3df;font-size:13px;",
};

function tiles(c: ChildWeek): RawHtml {
  const t = (val: string, lbl: string) => html`<td style="padding:6px 14px 6px 0;vertical-align:top"><div style="${S.tileVal}">${val}</div><div style="${S.tileLbl}">${lbl}</div></td>`;
  return html`<table role="presentation" cellpadding="0" cellspacing="0"><tr>${t(String(c.assigned), "sheets printed")}${t(String(c.graded), "sheets graded")}${t(c.accuracy === null ? "–" : `${c.accuracy}%`, "accuracy")}${t(c.onTime === null ? "–" : `${c.onTime}%`, "on time")}</tr></table>`;
}

const list = (items: readonly string[]) => (items.length ? html`<ul style="margin:0;padding-left:18px">${items.map((i) => html`<li style="${S.li}">${i}</li>`)}</ul>` : html`<div style="${S.muted}">—</div>`);

function childSection(c: ChildWeek, ins: Insights["children"][number] | undefined, img: (id: string) => string): RawHtml {
  const adjustments = c.adjustments.length
    ? html`<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${c.adjustments.map(
        (a) => html`<tr><td style="${S.td}"><b>${SECTIONS[a.subject].name}</b></td><td style="${S.td}">${a.from.level} d${a.from.difficulty} → <b>${a.to.level} d${a.to.difficulty}</b></td><td style="${S.td}">${a.reason}${a.applied ? "" : " (suggested)"}</td></tr>`,
      )}</table>`
    : html`<div style="${S.muted}">No changes this week — not enough graded sheets yet, or still building mastery.</div>`;
  const focus = c.focus.length ? html`<div style="${S.muted}">${c.focus.map((f) => html`<div><b>${SECTIONS[f.subject].name}:</b> ${f.items.join(", ")}</div>`)}</div>` : html`<div style="${S.muted}">Nothing flagged.</div>`;
  return html`<div style="${S.card}">
    <h2 style="${S.h2}">${c.name} <span style="${S.muted}">· age ${c.age}</span></h2>
    ${tiles(c)}
    <h3 style="${S.h3}">Accuracy by subject this week</h3>
    ${raw(`<img src="${img(`acc-${c.id}`)}" width="600" alt="Accuracy by subject for ${c.name.replace(/"/g, "")}" style="max-width:100%;height:auto;display:block"/>`)}
    <h3 style="${S.h3}">Weekly trend (last 6 weeks, % correct)</h3>
    ${raw(`<img src="${img(`trend-${c.id}`)}" width="600" alt="Six-week accuracy trend by subject for ${c.name.replace(/"/g, "")}" style="max-width:100%;height:auto;display:block"/>`)}
    ${ins ? html`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="vertical-align:top;width:33%;padding-right:10px"><h3 style="${S.h3}">Wins</h3>${list(ins.wins)}</td>
      <td style="vertical-align:top;width:33%;padding-right:10px"><h3 style="${S.h3}">Watch</h3>${list(ins.watch)}</td>
      <td style="vertical-align:top;width:34%"><h3 style="${S.h3}">Next week</h3>${list(ins.nextWeek)}</td></tr></table>` : ""}
    <h3 style="${S.h3}">Adjustments made</h3>${adjustments}
    <h3 style="${S.h3}">Practicing next (from graded mistakes)</h3>${focus}
    <h3 style="${S.h3}">Current levels</h3>
    <div style="${S.muted}">${c.levels.map((l) => html`<div>${SECTIONS[l.subject].name}: ${l.title} (${l.level}, difficulty ${l.difficulty})</div>`)}</div>
    ${c.missed.length ? html`<h3 style="${S.h3}">Not turned in yet</h3><div style="${S.muted}">${c.missed.join(", ")} — snap a photo into the inbox to grade them.</div>` : ""}
  </div>`;
}

/** Small card: what grading cost this week and how the models performed. */
function usageCard(u: UsageSummary | undefined): RawHtml | string {
  if (!u || u.total.calls === 0) return "";
  const t = u.total;
  const p = u.photos;
  const rows = u.byModel.map(
    (m) => html`<tr><td style="${S.td}">${m.key}</td><td style="${S.td}">${String(m.calls)} calls</td><td style="${S.td}">${usd(m.costUsd)}</td><td style="${S.td}">median ${m.p50Ms === null ? "–" : `${(m.p50Ms / 1000).toFixed(1)}s`}</td></tr>`,
  );
  return html`<div style="${S.card}"><h2 style="${S.h2}">Claude usage this week</h2>
    <div style="font-size:14px;margin:0 0 8px"><b>${usd(t.costUsd)}</b> for ${String(t.calls)} calls${p.photos ? html` · ${usd(p.avgCostUsd)} per photo (${String(p.graded)} graded, ${String(p.unreadable)} unreadable)` : ""}</div>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${rows}</table>
    <div style="${S.muted};margin-top:8px">Grader confidence: ${String(u.confidence.high)} high · ${String(u.confidence.medium)} medium · ${String(u.confidence.low)} low · ${String(t.errors + t.refusals)} failed · ${String(t.fallbacks)} via fallback model. Estimated from list prices (${u.pricesAsOf}).<br>${accuracyLine(u.accuracy)}.</div>
  </div>`;
}

/** Card listing any photos moved to data/photos/unmatched/ this week so failures aren't silently missed. */
function unmatchedCard(week: WeekReport): RawHtml | string {
  if (week.unmatched.length === 0) return "";
  const rows = week.unmatched.map(
    (u) => html`<tr><td style="${S.td}"><b>${u.filename}</b></td><td style="${S.td}">${u.reason}</td></tr>`,
  );
  return html`<div style="${S.card}"><h2 style="${S.h2}">Photos needing a quick look (${String(week.unmatched.length)})</h2>
    <div style="${S.muted};margin:0 0 8px">These photos in <code>data/photos/unmatched/</code> couldn't be graded automatically. Re-snap or run <code>kidsheets review &lt;child&gt; &lt;photo&gt; --sheet &lt;CODE&gt;</code>.</div>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${rows}</table>
  </div>`;
}

export function reportHtml(week: WeekReport, insights: Insights, img: (id: string) => string, usage?: UsageSummary): string {
  const byName = new Map(insights.children.map((c) => [c.name, c]));
  const body = html`<div style="max-width:680px;margin:0 auto;padding:20px 12px">
    <div style="${S.card}"><h1 style="${S.h1}">Weekly learning report</h1><div style="${S.muted}">${week.start} → ${week.end}</div><p style="font-size:15px;margin:10px 0 0">${insights.headline}</p></div>
    ${week.children.map((c) => childSection(c, byName.get(c.name), img))}
    ${insights.forParents.length ? html`<div style="${S.card}"><h2 style="${S.h2}">For you two</h2>${list(insights.forParents)}</div>` : ""}
    ${unmatchedCard(week)}
    ${usageCard(usage)}
    <div style="${S.muted};text-align:center">Sent by kidsheets · graded from your photos · reply-all to discuss</div>
  </div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="${S.body}">${String(body)}</body></html>`;
}

export function reportSubject(week: WeekReport): string {
  const parts = week.children.map((c) => `${c.name} ${c.accuracy === null ? "–" : `${c.accuracy}%`}`);
  return `Kids' weekly learning report ${week.start} → ${week.end}: ${parts.join(" · ")}`;
}
