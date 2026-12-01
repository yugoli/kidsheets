import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "ks_session";
const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 days

export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  return h === "127.0.0.1" || h === "localhost" || h === "::1";
}

function sha256(text: string): Buffer {
  return createHash("sha256").update(text, "utf8").digest();
}

/** Constant-time passcode check. */
export function verifyPasscode(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  return timingSafeEqual(sha256(candidate), sha256(expected));
}

function sign(expMs: number, secret: string): string {
  return createHmac("sha256", sha256(`kidsheets-studio:${secret}`)).update(String(expMs)).digest("hex");
}

export function createSessionToken(secret: string, nowMs = Date.now()): string {
  const expMs = nowMs + SESSION_TTL_SEC * 1000;
  return `${expMs}.${sign(expMs, secret)}`;
}

export function verifySessionToken(token: string | undefined, secret: string, nowMs = Date.now()): boolean {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expMs = Number(token.slice(0, dot));
  const sig = token.slice(dot + 1);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return false;
  const expected = sign(expMs, secret);
  if (sig.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(sig, "utf8"), Buffer.from(expected, "utf8"));
}

export function parseCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

export function isAuthenticated(cookieHeader: string | undefined, passcode: string | undefined, nowMs = Date.now()): boolean {
  if (!passcode) return true;
  return verifySessionToken(parseCookie(cookieHeader, SESSION_COOKIE), passcode, nowMs);
}

export function issueSessionCookie(passcode: string, nowMs = Date.now()): string {
  const token = createSessionToken(passcode, nowMs);
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SEC}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function renderLoginPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>kidsheets — Sign in</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f6f5f1; color: #18181b; font: 15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 20px; }
  .box { width: 100%; max-width: 360px; background: #fff; border: 1px solid #e4e3dd; border-radius: 14px; padding: 26px 24px; box-shadow: 0 4px 20px rgba(0,0,0,.04); }
  h1 { margin: 0 0 6px; font-size: 20px; }
  p { margin: 0 0 18px; color: #64646b; font-size: 13.5px; }
  input { width: 100%; font: inherit; padding: 10px 12px; border: 1.5px solid #d4d3cc; border-radius: 9px; margin-bottom: 12px; }
  input:focus { outline: none; border-color: #2563eb; }
  button { width: 100%; font: inherit; font-weight: 700; padding: 10px 14px; border: none; border-radius: 9px; background: #2563eb; color: #fff; cursor: pointer; }
  button:hover { background: #1d4ed8; }
  .err { color: #b91c1c; font-size: 13px; margin-top: 10px; min-height: 18px; }
</style>
</head>
<body>
<form class="box" id="f">
  <h1>kidsheets studio</h1>
  <p>Enter your family passcode to view sheets, grade photos, and update levels.</p>
  <input id="p" type="password" autocomplete="current-password" placeholder="Passcode" autofocus required>
  <button type="submit">Sign in</button>
  <div class="err" id="err"></div>
</form>
<script>
document.getElementById("f").onsubmit = async (e) => {
  e.preventDefault();
  const err = document.getElementById("err");
  err.textContent = "";
  const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode: document.getElementById("p").value }) });
  if (res.ok) { location.href = "/"; return; }
  const data = await res.json().catch(() => ({}));
  err.textContent = data.error || "Wrong passcode";
  document.getElementById("p").select();
};
</script>
</body>
</html>`;
}
