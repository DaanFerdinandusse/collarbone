// A password page in front of a hosted demo. Unset SITE_PASSWORD (local runs, tests): no gate at all.
// Set it and every page and API route asks for the password once, then remembers the visitor with a cookie.
// Left open on purpose: the Workflow callbacks under /.well-known/ (the platform calls them, not a visitor)
// and /d/<docId>/print, which the PDF route opens in a headless browser on this same host.
import { NextResponse, type NextRequest } from "next/server"

const COOKIE = "collarbone_gate"
const THIRTY_DAYS = 60 * 60 * 24 * 30

async function tokenFor(password: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`collarbone-gate:${password}`))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("")
}

function page(next: string, wrong: boolean): NextResponse {
  const safeNext = next.replace(/[^\w\-./?=&%]/g, "")
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Password</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5efe6;color:#1f1b16;font:16px/1.5 ui-sans-serif,system-ui,sans-serif}
form{width:min(22rem,calc(100vw - 3rem));display:grid;gap:.75rem}h1{font:600 1.5rem/1.2 ui-serif,Georgia,serif;margin:0}
p{margin:0;color:#6b6257}input{font:inherit;padding:.7rem .8rem;border:1px solid #cfc5b6;border-radius:.6rem;background:#fffdf9}
button{font:inherit;font-weight:600;padding:.7rem .8rem;border:0;border-radius:.6rem;background:#1f1b16;color:#fff;cursor:pointer}
.wrong{color:#a8321f}</style></head><body><form method="post" action="/gate">
<h1>This demo is password protected</h1><p>Enter the password from the testing instructions.</p>
${wrong ? '<p class="wrong" role="alert">That password is not right.</p>' : ""}
<input type="hidden" name="next" value="${safeNext}">
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" autofocus required>
<button type="submit">Open the demo</button></form></body></html>`
  return new NextResponse(html, { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } })
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const password = process.env.SITE_PASSWORD
  if (!password) return NextResponse.next()
  const { pathname, search } = request.nextUrl
  if (pathname.startsWith("/.well-known/") || /^\/d\/[^/]+\/print$/.test(pathname)) return NextResponse.next()

  const token = await tokenFor(password)
  if (request.cookies.get(COOKIE)?.value === token) {
    return pathname === "/gate" ? NextResponse.redirect(new URL("/", request.url), 303) : NextResponse.next()
  }

  if (pathname === "/gate" && request.method === "POST") {
    const form = await request.formData()
    const next = String(form.get("next") ?? "/")
    if (String(form.get("password") ?? "") !== password) return page(next, true)
    const target = next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/gate") ? next : "/"
    const response = NextResponse.redirect(new URL(target, request.url), 303)
    response.cookies.set(COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: THIRTY_DAYS })
    return response
  }

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Password required." }, { status: 401 })
  return page(pathname === "/gate" ? "/" : pathname + search, false)
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico).*)"] }
