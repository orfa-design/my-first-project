import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "./lib/session";

export async function proxy(request: NextRequest) {
  const ok = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();

  const login = new URL("/login", request.url);
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/") login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export const config = {
  // Усе, крім сторінки входу, вебхука Monobank (захищений ключем в адресі), публічних сторінок (/w/<ключ> — вішліст, /s/<ключ> — розклад, /n/<ключ> — новини) та статичних файлів.
  matcher: ["/((?!login|api/hub|api/mono/hook|w/|s/|n/|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
