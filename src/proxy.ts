import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

type CookieToSet = { name: string; value: string; options?: CookieOptions };

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  // The test copy has no database and no accounts, only example people.
  if (process.env.NEXT_PUBLIC_MMD_TEST_COPY === '1') return response;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet: CookieToSet[]) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  // Marks a signed in team browser, so the team's own visits to the website are not
  // counted. /api/t reads it, and it opens nothing.
  if (user && !request.cookies.has('mmd_staff')) {
    response.cookies.set('mmd_staff', '1', { path: '/', maxAge: 60 * 60 * 24 * 180, sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production' });
  }

  if (!user && request.nextUrl.pathname.startsWith('/dashboard')) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = { matcher: ['/dashboard/:path*'] };
