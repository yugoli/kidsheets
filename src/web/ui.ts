/**
 * Self-contained single-page parent dashboard for `kidsheets serve`.
 * Zero external assets or build step — talks to the local JSON API on 127.0.0.1.
 */
export function renderWebUi(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>kidsheets — Parent Studio</title>
<style>
  :root {
    --bg: #f6f5f1; --card: #ffffff; --ink: #18181b; --muted: #64646b;
    --line: #e4e3dd; --accent: #2563eb; --accent-soft: #eff6ff;
    --ok: #15803d; --ok-soft: #f0fdf4; --warn: #b45309; --warn-soft: #fffbeb;
    --bad: #b91c1c; --bad-soft: #fef2f2;
    --radius: 12px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  header { position: sticky; top: 0; z-index: 20; background: rgba(255,255,255,.94); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); padding: 10px 20px; display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  .brand { font-weight: 800; font-size: 17px; letter-spacing: -.02em; display: flex; align-items: center; gap: 8px; }
  .brand small { font-weight: 500; font-size: 12px; color: var(--muted); }
  nav { display: flex; gap: 6px; flex-wrap: wrap; }
  .tab { border: 1px solid transparent; background: transparent; color: var(--muted); font: inherit; font-weight: 600; padding: 7px 13px; border-radius: 999px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
  .tab:hover { background: var(--bg); color: var(--ink); }
  .tab.active { background: var(--ink); color: #fff; }
  .badge { display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; min-width: 19px; height: 19px; padding: 0 6px; border-radius: 999px; background: var(--bad); color: #fff; }
  .spacer { flex: 1; }
  main { max-width: 1280px; margin: 0 auto; padding: 18px 20px 48px; }
  .panel { display: none; }
  .panel.active { display: block; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 16px; }
  .btn { border: 1px solid var(--line); background: #fff; color: var(--ink); font: inherit; font-weight: 600; padding: 6px 12px; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
  .btn:hover { background: #f9f9f7; border-color: #cbc9c0; }
  .btn:disabled { opacity: .5; cursor: not-allowed; }
  .btn-primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  .btn-primary:hover { background: #1d4ed8; border-color: #1d4ed8; }
  .btn-danger { color: var(--bad); border-color: #fecaca; background: var(--bad-soft); }
  .btn-danger:hover { background: #fee2e2; }
  .btn-sm { padding: 4px 9px; font-size: 12.5px; }
  .pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--bg); color: var(--ink); border: 1px solid var(--line); }
  .pill.ok { background: var(--ok-soft); color: var(--ok); border-color: #bbf7d0; }
  .pill.warn { background: var(--warn-soft); color: var(--warn); border-color: #fde68a; }
  .pill.bad { background: var(--bad-soft); color: var(--bad); border-color: #fecaca; }
  .chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: 12.5px; background: var(--accent-soft); color: #1e40af; border: 1px solid #bfdbfe; }
  .chip button { border: none; background: transparent; color: inherit; cursor: pointer; font-weight: 700; padding: 0 2px; line-height: 1; }
  .chip button:hover { color: var(--bad); }
  .muted { color: var(--muted); }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

  /* Reviews split layout */
  .filters { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; align-items: center; }
  .filters select, .filters input { border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; font: inherit; background: #fff; }
  .split { display: grid; grid-template-columns: 340px 1fr; gap: 16px; align-items: start; }
  @media (max-width: 900px) { .split { grid-template-columns: 1fr; } }
  .rev-list { display: flex; flex-direction: column; gap: 8px; max-height: calc(100vh - 170px); overflow-y: auto; padding-right: 4px; }
  .rev-item { text-align: left; width: 100%; background: var(--card); border: 1.5px solid var(--line); border-radius: 10px; padding: 10px 12px; cursor: pointer; font: inherit; display: flex; flex-direction: column; gap: 4px; }
  .rev-item:hover { border-color: #bdbbb2; }
  .rev-item.selected { border-color: var(--accent); background: var(--accent-soft); }
  .rev-top { display: flex; align-items: center; gap: 8px; justify-content: space-between; }
  .binder { font-family: ui-monospace, Menlo, monospace; font-weight: 700; font-size: 12px; color: #fff; padding: 2px 7px; border-radius: 6px; }
  .detail-grid { display: grid; grid-template-columns: minmax(260px, 1fr) minmax(300px, 1.15fr); gap: 16px; align-items: start; }
  @media (max-width: 1080px) { .detail-grid { grid-template-columns: 1fr; } }
  .photo-wrap { background: #111; border-radius: 10px; overflow: hidden; border: 1px solid var(--line); text-align: center; }
  .photo-wrap img { display: block; width: 100%; max-height: 620px; object-fit: contain; cursor: zoom-in; background: #18181b; }
  .photo-empty { padding: 48px 16px; color: var(--muted); text-align: center; background: var(--bg); border-radius: 10px; border: 1px dashed var(--line); }
  .fb-box { border-radius: 10px; padding: 10px 12px; margin: 10px 0; font-size: 13.5px; }
  .fb-kid { background: #fefce8; border: 1px solid #fde047; }
  .fb-parent { background: var(--bg); border: 1px solid var(--line); }
  .items-list { display: flex; flex-direction: column; gap: 6px; margin: 10px 0; }
  .item-row { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--line); border-radius: 8px; background: #fff; }
  .item-row.changed { border-color: var(--accent); background: var(--accent-soft); }
  .mark-btn { width: 30px; height: 28px; border-radius: 7px; border: 1px solid var(--line); font-weight: 800; cursor: pointer; flex: none; }
  .mark-btn.right { background: var(--ok-soft); color: var(--ok); border-color: #86efac; }
  .mark-btn.wrong { background: var(--bad-soft); color: var(--bad); border-color: #fca5a5; }
  .fix-bar { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
  .fix-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .fix-row input { border: 1px solid var(--line); border-radius: 8px; padding: 6px 9px; font: inherit; }
  details.key-box { margin-top: 10px; border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; background: #fafaf8; }
  details.key-box summary { cursor: pointer; font-weight: 600; font-size: 13px; }
  details.key-box ul { margin: 6px 0 0; padding-left: 18px; font-size: 12.5px; columns: 2; }

  /* Kids & Curriculum */
  .kid-card { margin-bottom: 18px; }
  .table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  .sub-table { width: 100%; border-collapse: collapse; margin-top: 10px; }
  .sub-table th, .sub-table td { text-align: left; padding: 9px 8px; border-bottom: 1px solid var(--line); vertical-align: middle; }
  .sub-table th { font-size: 11.5px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
  .sub-table select, .sub-table input[type=number] { border: 1px solid var(--line); border-radius: 7px; padding: 5px 7px; font: inherit; background: #fff; }
  .diff-wrap { display: inline-flex; align-items: center; gap: 8px; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
  @media (max-width: 860px) { .two-col { grid-template-columns: 1fr; } }

  /* Unmatched grid */
  .unm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px; }
  .unm-card img { width: 100%; height: 280px; object-fit: contain; background: #18181b; border-radius: 8px; cursor: zoom-in; }

  /* Stats */
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 16px; }
  .tile { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 14px; }
  .tile .val { font-size: 24px; font-weight: 800; line-height: 1.15; }
  .tile .lbl { font-size: 12px; color: var(--muted); margin-top: 2px; }
  table.simple { width: 100%; border-collapse: collapse; font-size: 13px; }
  table.simple th, table.simple td { padding: 7px 8px; border-bottom: 1px solid var(--line); text-align: left; }
  table.simple th { font-size: 11.5px; text-transform: uppercase; color: var(--muted); }

  /* Modals */
  .modal-bg { position: fixed; inset: 0; background: rgba(15,15,20,.65); display: none; align-items: center; justify-content: center; z-index: 50; padding: 20px; }
  .modal-bg.open { display: flex; }
  .modal { background: #fff; border-radius: 14px; width: min(980px, 96vw); height: min(92vh, 960px); display: flex; flex-direction: column; overflow: hidden; }
  .modal-head { padding: 10px 14px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 10px; }
  .modal iframe { flex: 1; border: none; width: 100%; background: #e5e5e5; }
  .zoom-bg { position: fixed; inset: 0; background: rgba(0,0,0,.88); display: none; align-items: center; justify-content: center; z-index: 60; padding: 16px; cursor: zoom-out; }
  .zoom-bg.open { display: flex; }
  .zoom-bg img { max-width: 96vw; max-height: 94vh; object-fit: contain; border-radius: 6px; }
  .toast { position: fixed; bottom: 18px; right: 18px; background: var(--ink); color: #fff; padding: 10px 14px; border-radius: 10px; font-size: 13px; font-weight: 600; opacity: 0; pointer-events: none; transition: opacity .2s; z-index: 70; }
  .toast.show { opacity: 1; }
</style>
</head>
<body>
<header>
  <div class="brand">kidsheets <small>local studio</small></div>
  <nav>
    <button class="tab active" data-tab="reviews">Reviews</button>
    <button class="tab" data-tab="unmatched">Unmatched <span class="badge" id="unm-badge" style="display:none">0</span></button>
    <button class="tab" data-tab="kids">Kids &amp; Sheets</button>
    <button class="tab" data-tab="usage">Usage &amp; Storage</button>
  </nav>
  <div class="spacer"></div>
  <input type="file" id="upload-input" accept="image/*" multiple style="display:none">
  <button class="btn btn-primary btn-sm" id="upload-btn">📷 Snap / Upload</button>
  <button class="btn btn-sm" id="refresh-btn">Refresh</button>
  <button class="btn btn-sm" id="logout-btn" style="display:none">Sign out</button>
</header>

<main>
  <section id="tab-reviews" class="panel active">
    <div class="filters">
      <select id="f-child"><option value="">All kids</option></select>
      <select id="f-subject"><option value="">All subjects</option></select>
      <select id="f-flag">
        <option value="">All reviews</option>
        <option value="low">Low / medium confidence</option>
        <option value="wrong">Has wrong items</option>
        <option value="corrected">Corrected by grown-up</option>
      </select>
      <input id="f-search" type="search" placeholder="Search code, title, feedback…" style="min-width:220px">
      <span class="muted" id="rev-count"></span>
    </div>
    <div class="split">
      <div class="rev-list" id="rev-list"></div>
      <div class="card" id="rev-detail"><div class="muted">Select a graded sheet to inspect the photo, answer key, and fix any misread items.</div></div>
    </div>
  </section>

  <section id="tab-unmatched" class="panel">
    <div id="unm-wrap"></div>
  </section>

  <section id="tab-kids" class="panel">
    <div id="kids-wrap"></div>
  </section>

  <section id="tab-usage" class="panel">
    <div id="usage-wrap"></div>
  </section>
</main>

<div class="modal-bg" id="preview-modal">
  <div class="modal">
    <div class="modal-head">
      <strong id="preview-title">Sheet preview</strong>
      <span class="muted" style="font-size:12px">(Does not consume sheet numbers or print until you click Print)</span>
      <div class="spacer"></div>
      <button class="btn btn-primary btn-sm" id="preview-print">Print</button>
      <button class="btn btn-sm" id="preview-close">Close</button>
    </div>
    <iframe id="preview-frame" title="Worksheet preview"></iframe>
  </div>
</div>

<div class="zoom-bg" id="zoom-modal"><img id="zoom-img" alt="Zoomed worksheet"></div>
<div class="toast" id="toast"></div>

<script>
let STATE = null;
let selectedKey = null;
/** Must match the .split single-column breakpoint in the CSS. */
const NARROW_QUERY = "(max-width: 900px)";
let pendingFlips = new Map(); // 1-based item index -> target boolean

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtBytes = (b) => b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : b >= 1024 ? Math.round(b / 1024) + " KB" : b + " B";
const usd = (n) => n == null ? "–" : n < 0.01 && n > 0 ? "$" + n.toFixed(4) : "$" + n.toFixed(2);

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

async function api(url, body) {
  const res = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  if (res.status === 401) { location.href = "/login"; throw new Error("Sign in required"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
  return data;
}

/** Resize camera photos to max 1600px JPEG on the phone/browser when supported; falls back to raw base64 (e.g. HEIC on desktop). */
function readUploadFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        try {
          const maxEdge = 1600;
          const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          const jpg = canvas.toDataURL("image/jpeg", 0.82);
          resolve({ filename: file.name.replace(/\.[^.]+$/, "") + ".jpg", dataBase64: jpg });
        } catch {
          resolve({ filename: file.name, dataBase64: rawUrl });
        }
      };
      img.onerror = () => resolve({ filename: file.name, dataBase64: rawUrl });
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

function zoomPhoto(src) {
  $("zoom-img").src = src;
  $("zoom-modal").classList.add("open");
}
$("zoom-modal").onclick = () => $("zoom-modal").classList.remove("open");

function openPreview(url, title) {
  $("preview-title").textContent = title;
  $("preview-frame").src = url;
  $("preview-modal").classList.add("open");
}
$("preview-close").onclick = () => { $("preview-modal").classList.remove("open"); $("preview-frame").src = "about:blank"; };
$("preview-print").onclick = () => { try { $("preview-frame").contentWindow.print(); } catch {} };

document.querySelectorAll(".tab").forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + btn.dataset.tab));
  };
});

async function loadState() {
  STATE = await api("/api/state");
  populateFilters();
  $("logout-btn").style.display = STATE.authEnabled ? "inline-flex" : "none";
  const badge = $("unm-badge");
  badge.textContent = String(STATE.unmatched.length);
  badge.style.display = STATE.unmatched.length ? "inline-flex" : "none";
  renderReviews();
  renderUnmatched();
  renderKids();
  renderUsage();
}

function populateFilters() {
  const fc = $("f-child"), fs = $("f-subject");
  const curC = fc.value, curS = fs.value;
  fc.innerHTML = '<option value="">All kids</option>' + STATE.children.map((c) => '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>').join("");
  fs.innerHTML = '<option value="">All subjects</option>' + Object.entries(STATE.sections).map(([id, s]) => '<option value="' + esc(id) + '">' + esc(s.name) + '</option>').join("");
  fc.value = curC;
  fs.value = curS;
}

function filteredReviews() {
  const c = $("f-child").value, s = $("f-subject").value, fl = $("f-flag").value, q = $("f-search").value.trim().toLowerCase();
  return STATE.reviews.filter((r) => {
    if (c && r.childId !== c) return false;
    if (s && r.subject !== s) return false;
    if (fl === "low" && r.confidence === "high") return false;
    if (fl === "wrong" && r.correct >= r.total) return false;
    if (fl === "corrected" && !r.correction) return false;
    if (q && ![r.binderNo, r.code, r.title, r.childName, r.kidFeedback, r.parentSummary].join(" ").toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderReviews() {
  const list = filteredReviews();
  $("rev-count").textContent = list.length + " graded sheet" + (list.length === 1 ? "" : "s");
  if (!list.length) {
    $("rev-list").innerHTML = '<div class="card muted">No graded sheets match this filter yet.</div>';
    $("rev-detail").innerHTML = '<div class="muted">Drop finished worksheet photos into your inbox or run <code>kidsheets review</code> to see graded sheets here.</div>';
    return;
  }
  if (!list.some((r) => r.key === selectedKey)) {
    selectedKey = list[0].key;
    pendingFlips.clear();
  }
  $("rev-list").innerHTML = list.map((r) => {
    const pct = r.total ? Math.round((r.correct / r.total) * 100) : 0;
    const tone = pct >= 90 ? "ok" : pct < 60 ? "bad" : "warn";
    const sec = STATE.sections[r.subject] || { color: "#444" };
    return '<button class="rev-item' + (r.key === selectedKey ? " selected" : "") + '" data-key="' + esc(r.key) + '">'
      + '<div class="rev-top"><span class="binder" style="background:' + esc(sec.color) + '">' + esc(r.binderNo) + '</span>'
      + '<span class="pill ' + tone + '">' + r.correct + '/' + r.total + ' (' + pct + '%)</span></div>'
      + '<div><strong>' + esc(r.childName) + '</strong> · ' + esc(r.title || r.code) + '</div>'
      + '<div class="muted" style="font-size:12px;display:flex;gap:8px;flex-wrap:wrap"><span>' + esc(r.gradedAt) + '</span>'
      + (r.confidence && r.confidence !== "high" ? '<span class="pill warn">' + esc(r.confidence) + ' conf</span>' : '')
      + (r.correction ? '<span class="pill ok">fixed</span>' : '')
      + '</div></button>';
  }).join("");
  document.querySelectorAll(".rev-item").forEach((el) => {
    el.onclick = () => { selectedKey = el.dataset.key; pendingFlips.clear(); renderReviews(); revealDetailOnNarrow(); };
  });
  const current = list.find((r) => r.key === selectedKey);
  if (current) renderReviewDetail(current);
}

/** On phones the detail card stacks below the list; bring it into view (clear of the sticky header) after a tap. */
function revealDetailOnNarrow() {
  if (!window.matchMedia(NARROW_QUERY).matches) return;
  const header = document.querySelector("header");
  const top = $("rev-detail").getBoundingClientRect().top + window.scrollY - (header ? header.offsetHeight : 0) - 8;
  window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}

function renderReviewDetail(r) {
  const sec = STATE.sections[r.subject] || { color: "#444", name: r.subject };
  const items = r.items || [];
  let delta = 0;
  pendingFlips.forEach((to, idx) => { const orig = items[idx - 1]; if (orig && orig.correct !== to) delta += to ? 1 : -1; });
  const previewCorrect = Math.max(0, Math.min(r.total, r.correct + delta));
  const photoHtml = r.photoUrl
    ? '<div class="photo-wrap"><img src="' + esc(r.photoUrl) + '" alt="Completed worksheet" id="detail-photo"></div>'
    : '<div class="photo-empty">No archived photo found for this sheet.</div>';
  const itemsHtml = items.length
    ? '<div class="items-list">' + items.map((it, i) => {
        const n = i + 1;
        const val = pendingFlips.has(n) ? pendingFlips.get(n) : it.correct;
        const changed = pendingFlips.has(n) && pendingFlips.get(n) !== it.correct;
        return '<div class="item-row' + (changed ? " changed" : "") + '">'
          + '<button class="mark-btn ' + (val ? "right" : "wrong") + '" data-flip="' + n + '" title="Click to toggle right/wrong">' + (val ? "✓" : "✗") + '</button>'
          + '<div style="flex:1"><div class="mono" style="font-size:12.5px"><strong>' + n + '. ' + esc(it.item) + '</strong> → wrote "' + esc(it.childAnswer) + '"</div>'
          + (it.note ? '<div class="muted" style="font-size:12px">' + esc(it.note) + '</div>' : '') + '</div></div>';
      }).join("") + '</div>'
    : '<div class="muted" style="margin:8px 0">Item-by-item breakdown was not saved for this sheet — use the manual score box below.</div>';

  const focusHtml = (r.currentFocus || []).length
    ? '<div style="margin-top:10px"><div class="muted" style="font-size:12px;margin-bottom:4px">Active practice focus for ' + esc(r.childName) + ' (' + esc(sec.name) + ') — click × to remove:</div><div style="display:flex;gap:6px;flex-wrap:wrap">'
      + r.currentFocus.map((tok) => '<span class="chip">' + esc(tok) + '<button data-drop-focus="' + esc(tok) + '" title="Remove from practice list">×</button></span>').join("")
      + '</div></div>'
    : '';

  const keyHtml = (r.answers || []).length
    ? '<details class="key-box" open><summary>Answer key (' + r.answers.length + ')</summary><ul>' + r.answers.map((a) => '<li>' + esc(a) + '</li>').join("") + '</ul></details>'
    : '';

  $("rev-detail").innerHTML =
    '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">'
    + '<span class="binder" style="background:' + esc(sec.color) + ';font-size:14px">' + esc(r.binderNo) + '</span>'
    + '<div><div style="font-weight:700;font-size:16px">' + esc(r.childName) + ' · ' + esc(r.title || r.code) + '</div>'
    + '<div class="muted" style="font-size:12px">' + esc(r.code) + ' · graded ' + esc(r.gradedAt) + (r.confidence ? ' · confidence: ' + esc(r.confidence) : '') + '</div></div>'
    + '<div class="spacer"></div>'
    + '<span class="pill" style="font-size:14px">' + previewCorrect + ' / ' + r.total + (delta ? ' (was ' + r.correct + ')' : '') + '</span>'
    + '</div>'
    + '<div class="detail-grid">'
    + '<div>' + photoHtml + keyHtml + '</div>'
    + '<div>'
    + '<div class="fb-box fb-kid"><strong>For ' + esc(r.childName) + ':</strong> ' + esc(r.kidFeedback) + '</div>'
    + '<div class="fb-box fb-parent"><strong>For grown-ups:</strong> ' + esc(r.parentSummary) + '</div>'
    + focusHtml
    + '<h4 style="margin:12px 0 4px">Graded items <span class="muted" style="font-weight:400;font-size:12px">(click ✓ / ✗ to fix Claude)</span></h4>'
    + itemsHtml
    + '<div class="fix-bar">'
    + '<div class="fix-row">'
    + '<label class="muted" style="font-size:12px">Override score:</label>'
    + '<input id="fix-score" placeholder="' + previewCorrect + '/' + r.total + '" style="width:90px">'
    + '<input id="fix-note" placeholder="Optional note (teaches Claude next time, e.g. 4 looks like 9)" style="flex:1;min-width:180px">'
    + '<button class="btn btn-primary" id="save-fix-btn">Save Fix</button>'
    + '</div></div>'
    + '</div></div>';

  const photo = $("detail-photo");
  if (photo) photo.onclick = () => zoomPhoto(r.photoUrl);

  document.querySelectorAll("[data-flip]").forEach((btn) => {
    btn.onclick = () => {
      const n = Number(btn.dataset.flip);
      const orig = items[n - 1].correct;
      const cur = pendingFlips.has(n) ? pendingFlips.get(n) : orig;
      const next = !cur;
      if (next === orig) pendingFlips.delete(n); else pendingFlips.set(n, next);
      renderReviewDetail(r);
    };
  });

  document.querySelectorAll("[data-drop-focus]").forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api("/api/focus/drop", { childId: r.childId, subject: r.subject, token: btn.dataset.dropFocus });
        toast("Removed " + btn.dataset.dropFocus + " from practice list");
        await loadState();
      } catch (e) { toast("Error: " + e.message); }
    };
  });

  $("save-fix-btn").onclick = async () => {
    const right = [], wrong = [];
    pendingFlips.forEach((to, n) => (to ? right : wrong).push(n));
    const score = $("fix-score").value.trim() || undefined;
    const note = $("fix-note").value.trim() || undefined;
    if (!score && !right.length && !wrong.length) { toast("Flip an item or enter a score first"); return; }
    try {
      await api("/api/grade-fix", { childId: r.childId, code: r.code, right, wrong, score, note });
      pendingFlips.clear();
      toast("Saved grade fix");
      await loadState();
    } catch (e) { toast("Error: " + e.message); }
  };
}

function renderUnmatched() {
  if (!STATE.unmatched.length) {
    $("unm-wrap").innerHTML = '<div class="card muted">All clear — no unmatched photos waiting in <code>data/photos/unmatched/</code>.</div>';
    return;
  }
  $("unm-wrap").innerHTML = '<div class="unm-grid">' + STATE.unmatched.map((u, idx) => {
    const childOpts = STATE.children.map((c) => '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>').join("");
    return '<div class="card unm-card">'
      + '<img src="' + esc(u.photoUrl) + '" alt="' + esc(u.filename) + '" data-zoom="' + esc(u.photoUrl) + '">'
      + '<div style="margin-top:8px;font-weight:700" class="mono">' + esc(u.filename) + '</div>'
      + '<div class="pill bad" style="margin:4px 0 10px">' + esc(u.reason) + '</div>'
      + '<div class="fix-row">'
      + '<select id="unm-child-' + idx + '">' + childOpts + '</select>'
      + '<select id="unm-sheet-' + idx + '" style="flex:1;min-width:140px"></select>'
      + '</div>'
      + '<div class="fix-row" style="margin-top:8px">'
      + (STATE.hasClaude ? '<button class="btn btn-primary btn-sm" data-unm-grade="' + idx + '" data-file="' + esc(u.filename) + '">Grade this sheet</button>' : '<span class="muted" style="font-size:12px">Set ANTHROPIC_API_KEY to grade here</span>')
      + '<div class="spacer"></div>'
      + '<button class="btn btn-danger btn-sm" data-unm-dismiss="' + esc(u.filename) + '">Dismiss</button>'
      + '</div></div>';
  }).join("") + '</div>';

  const populateSheets = (idx) => {
    const cid = $("unm-child-" + idx).value;
    const child = STATE.children.find((c) => c.id === cid);
    $("unm-sheet-" + idx).innerHTML = (child?.sheets || []).map((s) =>
      '<option value="' + esc(s.code) + '">' + esc(s.binderNo) + ' · ' + esc(s.title) + ' (' + esc(s.date) + ')</option>'
    ).join("");
  };
  STATE.unmatched.forEach((_, idx) => {
    populateSheets(idx);
    $("unm-child-" + idx).onchange = () => populateSheets(idx);
  });
  document.querySelectorAll("[data-zoom]").forEach((img) => { img.onclick = () => zoomPhoto(img.dataset.zoom); });
  document.querySelectorAll("[data-unm-dismiss]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Delete unmatched photo " + btn.dataset.unmDismiss + "?")) return;
      try {
        await api("/api/unmatched/dismiss", { filename: btn.dataset.unmDismiss });
        toast("Dismissed photo");
        await loadState();
      } catch (e) { toast("Error: " + e.message); }
    };
  });
  document.querySelectorAll("[data-unm-grade]").forEach((btn) => {
    btn.onclick = async () => {
      const idx = btn.dataset.unmGrade;
      const childId = $("unm-child-" + idx).value;
      const sheetCode = $("unm-sheet-" + idx).value;
      if (!sheetCode) { toast("No saved sheet found for this child"); return; }
      btn.disabled = true; btn.textContent = "Grading…";
      try {
        const res = await api("/api/unmatched/grade", { filename: btn.dataset.file, childId, sheetCode });
        toast("Graded " + res.binderNo + ": " + res.correct + "/" + res.total);
        await loadState();
      } catch (e) { toast("Error: " + e.message); btn.disabled = false; btn.textContent = "Grade this sheet"; }
    };
  });
}

/** PDFs shown as buttons up front; the rest sit under "Older PDFs". */
const RECENT_PDFS = 6;

function renderKids() {
  $("kids-wrap").innerHTML = STATE.children.map((c) => {
    const rows = c.subjects.map((s) => {
      const ladder = STATE.ladders[s.subject] || [];
      const sec = STATE.sections[s.subject] || { name: s.subject, color: "#444" };
      const key = c.id + "-" + s.subject;
      const levelOpts = ladder.map((l) => '<option value="' + esc(l.id) + '"' + (l.id === s.level ? " selected" : "") + '>' + esc(l.id) + ' — ' + esc(l.title) + '</option>').join("");
      const styleSel = s.subject === "math"
        ? '<select id="st-' + key + '">' + ["mixed", "kumon", "rsm"].map((v) => '<option value="' + v + '"' + (v === s.style ? " selected" : "") + '>' + v + '</option>').join("") + '</select>'
        : '<span class="muted">—</span>';
      const tipTone = s.suggestion.kind === "advance" ? "ok" : s.suggestion.kind === "easier" ? "bad" : "";
      const focusChips = s.focus.map((tok) => '<span class="chip">' + esc(tok) + '<button data-kdrop="' + esc(c.id) + '|' + esc(s.subject) + '|' + esc(tok) + '">×</button></span>').join(" ");
      return '<tr>'
        + '<td><span class="binder" style="background:' + esc(sec.color) + '">' + esc(sec.name) + '</span></td>'
        + '<td><select id="lv-' + key + '">' + levelOpts + '</select></td>'
        + '<td><div class="diff-wrap"><input type="range" min="1" max="10" value="' + s.difficulty + '" id="df-' + key + '" oninput="document.getElementById(\\'dfv-' + key + '\\').textContent=this.value"><strong id="dfv-' + key + '">' + s.difficulty + '</strong></div></td>'
        + '<td>' + styleSel + '</td>'
        + '<td><input type="number" min="1" max="10" value="' + s.sheetsPerDay + '" id="pd-' + key + '" style="width:58px"></td>'
        + '<td><div class="pill ' + tipTone + '" title="' + esc(s.suggestion.reason) + '">' + esc(s.suggestion.kind) + '</div><div style="margin-top:4px">' + focusChips + '</div></td>'
        + '<td style="white-space:nowrap">'
        + '<button class="btn btn-primary btn-sm" data-save-sub="' + esc(c.id) + '|' + esc(s.subject) + '">Save</button> '
        + '<button class="btn btn-sm" data-preview="' + esc(c.id) + '|' + esc(s.subject) + '">Preview sheet</button>'
        + '</td></tr>';
    }).join("");
    const pdfs = c.pdfs || [];
    const pdfLink = (p) => '<a class="btn btn-sm" href="' + esc(p.url) + '" target="_blank" rel="noopener" style="text-decoration:none">📄 ' + esc(p.filename) + '</a>';
    const olderPdfs = pdfs.slice(RECENT_PDFS);
    const pdfLinks = pdfs.length
      ? '<div class="fix-row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)"><span class="muted" style="font-size:12px">Generated PDFs (tap to print/save):</span> '
        + pdfs.slice(0, RECENT_PDFS).map(pdfLink).join(" ")
        + (olderPdfs.length ? '<details style="width:100%;margin-top:6px"><summary class="muted" style="font-size:12px;cursor:pointer">Older PDFs (' + olderPdfs.length + ')</summary><div class="fix-row" style="margin-top:6px">' + olderPdfs.map(pdfLink).join(" ") + '</div></details>' : '')
        + '</div>'
      : '';
    return '<div class="card kid-card">'
      + '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'
      + '<h2 style="margin:0">' + esc(c.name) + ' <span class="muted" style="font-weight:400;font-size:14px">age ' + c.age + (c.reads ? '' : ' · pre-reader') + '</span></h2>'
      + '<div class="spacer"></div>'
      + '<select id="gen-days-' + esc(c.id) + '" style="border:1px solid var(--line);border-radius:7px;padding:4px 7px;font:inherit"><option value="1">1 day</option><option value="3">3 days</option><option value="5" selected>5 days</option></select>'
      + '<label class="muted" style="font-size:12px;display:inline-flex;align-items:center;gap:4px"><input type="checkbox" id="gen-redo-' + esc(c.id) + '"> redo</label>'
      + '<button class="btn btn-primary btn-sm" data-gen-pdf="' + esc(c.id) + '">Generate PDF</button>'
      + '<button class="btn btn-sm" data-preview-day="' + esc(c.id) + '">Preview day</button>'
      + '</div>'
      + '<div class="table-scroll"><table class="sub-table"><thead><tr><th>Subject</th><th>Level</th><th>Difficulty</th><th>Style</th><th>/day</th><th>Status &amp; Focus</th><th>Actions</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      + pdfLinks
      + '</div>';
  }).join("");

  document.querySelectorAll("[data-save-sub]").forEach((btn) => {
    btn.onclick = async () => {
      const [childId, subject] = btn.dataset.saveSub.split("|");
      const key = childId + "-" + subject;
      const body = {
        childId,
        subject,
        level: $("lv-" + key).value,
        difficulty: Number($("df-" + key).value),
        sheetsPerDay: Number($("pd-" + key).value),
      };
      if ($("st-" + key)) body.style = $("st-" + key).value;
      try {
        await api("/api/subject", body);
        toast("Updated " + childId + " " + subject);
        await loadState();
      } catch (e) { toast("Error: " + e.message); }
    };
  });
  document.querySelectorAll("[data-kdrop]").forEach((btn) => {
    btn.onclick = async () => {
      const [childId, subject, token] = btn.dataset.kdrop.split("|");
      try {
        await api("/api/focus/drop", { childId, subject, token });
        toast("Removed " + token);
        await loadState();
      } catch (e) { toast("Error: " + e.message); }
    };
  });
  document.querySelectorAll("[data-preview]").forEach((btn) => {
    btn.onclick = () => {
      const [childId, subject] = btn.dataset.preview.split("|");
      openPreview("/api/preview?child=" + encodeURIComponent(childId) + "&subject=" + encodeURIComponent(subject), childId + " · next " + subject + " sheet");
    };
  });
  document.querySelectorAll("[data-preview-day]").forEach((btn) => {
    btn.onclick = () => {
      const childId = btn.dataset.previewDay;
      openPreview("/api/preview?child=" + encodeURIComponent(childId), childId + " · next day's packet");
    };
  });
  document.querySelectorAll("[data-gen-pdf]").forEach((btn) => {
    btn.onclick = async () => {
      const childId = btn.dataset.genPdf;
      const days = Number($("gen-days-" + childId).value);
      const redo = $("gen-redo-" + childId).checked;
      btn.disabled = true; btn.textContent = "Generating…";
      try {
        const res = await api("/api/generate", { childId, days, redo });
        toast("Generated " + res.sheets + " sheet(s): " + res.filename);
        await loadState();
        window.open(res.pdfUrl, "_blank", "noopener");
      } catch (e) {
        toast("Error: " + e.message);
      } finally {
        btn.disabled = false; btn.textContent = "Generate PDF";
      }
    };
  });
}

function renderUsage() {
  const u = STATE.usage, st = STATE.storage;
  const models = (u.byModel || []).map((m) =>
    '<tr><td class="mono">' + esc(m.key) + '</td><td>' + m.calls + '</td><td>' + usd(m.costUsd) + '</td><td>' + (m.p50Ms == null ? '–' : (m.p50Ms / 1000).toFixed(1) + 's') + '</td><td>' + (m.errors + m.refusals) + '</td></tr>'
  ).join("") || '<tr><td colspan="5" class="muted">No Claude calls in the last 30 days.</td></tr>';
  const adjs = (STATE.adjustments || []).map((a) =>
    '<tr><td>' + esc(a.date) + '</td><td>' + esc(a.childId) + '</td><td>' + esc(a.subject) + '</td><td class="mono">' + esc(a.from.level) + ' d' + a.from.difficulty + ' → ' + esc(a.to.level) + ' d' + a.to.difficulty + '</td><td>' + esc(a.reason) + (a.applied ? '' : ' (suggested)') + '</td></tr>'
  ).join("") || '<tr><td colspan="5" class="muted">No adjustments logged yet.</td></tr>';

  $("usage-wrap").innerHTML =
    '<div class="tiles">'
    + '<div class="tile"><div class="val">' + usd(u.total.costUsd) + '</div><div class="lbl">Claude cost (30d · ' + u.total.calls + ' calls)</div></div>'
    + '<div class="tile"><div class="val">' + usd(u.photos.avgCostUsd) + '</div><div class="lbl">Avg cost / photo (' + u.photos.graded + ' graded)</div></div>'
    + '<div class="tile"><div class="val">' + (u.accuracy.acceptedPct == null ? '–' : u.accuracy.acceptedPct + '%') + '</div><div class="lbl">Grader accepted (' + u.accuracy.corrected + '/' + u.accuracy.graded + ' fixed)</div></div>'
    + '<div class="tile"><div class="val">' + fmtBytes(st.totalBytes) + '</div><div class="lbl">Photo archive (' + (st.graded.files + st.duplicates.files + st.unmatched.files) + ' files)</div></div>'
    + '</div>'
    + '<div class="two-col">'
    + '<div class="card"><h3 style="margin:0 0 8px">Models (last 30 days)</h3><div class="table-scroll"><table class="simple"><thead><tr><th>Model</th><th>Calls</th><th>Cost</th><th>Median</th><th>Fail</th></tr></thead><tbody>' + models + '</tbody></table></div></div>'
    + '<div class="card"><h3 style="margin:0 0 8px">Photo storage</h3>'
    + '<table class="simple"><tbody>'
    + '<tr><td>Graded archive</td><td>' + st.graded.files + ' photos</td><td>' + fmtBytes(st.graded.bytes) + '</td></tr>'
    + '<tr><td>Duplicates</td><td>' + st.duplicates.files + ' photos</td><td>' + fmtBytes(st.duplicates.bytes) + '</td></tr>'
    + '<tr><td>Unmatched</td><td>' + st.unmatched.files + ' photos</td><td>' + fmtBytes(st.unmatched.bytes) + '</td></tr>'
    + '</tbody></table>'
    + '<div class="fix-row" style="margin-top:12px">'
    + '<label class="muted" style="font-size:12.5px">Prune graded &amp; duplicates older than</label>'
    + '<input id="prune-days" type="number" min="0" value="90" style="width:72px"> <span class="muted">days</span>'
    + '<button class="btn btn-sm" id="prune-dry">Check</button>'
    + '<button class="btn btn-danger btn-sm" id="prune-go">Prune</button>'
    + '</div><div id="prune-msg" class="muted" style="margin-top:8px;font-size:12.5px"></div></div>'
    + '</div>'
    + '<div class="card"><h3 style="margin:0 0 8px">Recent adjustments</h3><table class="simple"><thead><tr><th>Date</th><th>Child</th><th>Subject</th><th>Change</th><th>Reason</th></tr></thead><tbody>' + adjs + '</tbody></table></div>';

  const runPruneUi = async (dryRun) => {
    const days = Number($("prune-days").value);
    if (!dryRun && !confirm("Delete archived graded & duplicate photos older than " + days + " days?")) return;
    try {
      const r = await api("/api/prune", { days, dryRun });
      $("prune-msg").textContent = r.files === 0 ? "Nothing to prune." : (dryRun ? "Would remove " : "Removed ") + r.files + " photo(s) (" + r.formatted + ").";
      if (!dryRun) await loadState();
    } catch (e) { toast("Error: " + e.message); }
  };
  $("prune-dry").onclick = () => runPruneUi(true);
  $("prune-go").onclick = () => runPruneUi(false);
}

["f-child", "f-subject", "f-flag"].forEach((id) => { $(id).onchange = renderReviews; });
$("f-search").oninput = renderReviews;
$("refresh-btn").onclick = () => loadState().then(() => toast("Refreshed"));
$("logout-btn").onclick = async () => { await api("/api/logout", {}); location.href = "/login"; };
$("upload-btn").onclick = () => $("upload-input").click();
$("upload-input").onchange = async (e) => {
  const files = [...(e.target.files || [])];
  e.target.value = "";
  if (!files.length) return;
  const btn = $("upload-btn");
  btn.disabled = true;
  let graded = 0, unmatched = 0, queued = 0, dupes = 0;
  try {
    for (let i = 0; i < files.length; i++) {
      btn.textContent = "Grading " + (i + 1) + "/" + files.length + "…";
      const payload = await readUploadFile(files[i]);
      const res = await api("/api/upload", { ...payload, gradeNow: true });
      if (res.status === "graded") { graded++; selectedKey = res.childId + "|" + res.code; }
      else if (res.status === "unmatched") unmatched++;
      else if (res.status === "duplicate") dupes++;
      else if (res.status === "queued") queued++;
    }
    const parts = [];
    if (graded) parts.push(graded + " graded");
    if (unmatched) parts.push(unmatched + " unmatched");
    if (queued) parts.push(queued + " saved to inbox");
    if (dupes) parts.push(dupes + " duplicate skipped");
    toast(parts.join(" · ") || "Done");
    await loadState();
    if (!graded && unmatched) document.querySelector('[data-tab="unmatched"]').click();
  } catch (err) {
    toast("Upload failed: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "📷 Snap / Upload";
  }
};
loadState().catch((e) => { $("rev-detail").textContent = "Failed to load: " + e.message; });
</script>
</body>
</html>`;
}
