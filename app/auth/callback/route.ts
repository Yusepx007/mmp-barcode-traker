import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const requestedNext = request.nextUrl.searchParams.get("next") ?? "/admin/reset-password";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/admin/reset-password";
  const destination = new URL(next, request.url);
  let cookieResponse = NextResponse.next({ request });

  if (code) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) {
      destination.searchParams.set("error", "supabase-config");
    } else {
      const supabase = createServerClient(url, key, {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            cookieResponse = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) => cookieResponse.cookies.set(name, value, options));
          },
        },
      });
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) destination.searchParams.set("error", "link-expired");
    }
  } else {
    destination.searchParams.set("error", "link-expired");
  }

  const response = NextResponse.redirect(destination);
  cookieResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}
