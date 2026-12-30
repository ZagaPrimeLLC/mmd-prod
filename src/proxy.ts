import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { TEAM_COOKIE, teamCookieDomain } from '@/lib/analytics/team';
import { crmRewrite, isCrmHost } from '@/lib/crm-host';

type CookieToSet = { name: string; value: string; options?: CookieOptions };

const NOINDEX = 'noindex, nofollow';

export async function proxy(request: NextRequest) {
  const crm = isCrmHost(request.headers.get('host'));
  const { pathname } = request.nextUrl;
  const target = crm ? crmRewrite(pathname) : null;
  const effective = target ?? pathname;

  // Public pages never touch Supabase here.
  if (!effective.startsWith('/dashboard')) {
    const response = NextResponse.next();
    if (crm) response.headers.set('X-Robots-Tag', NOINDEX);
    return response;
  }

  const build = () => {
    if (!target) return NextResponse.next({ request });
    const url = request.nextUrl.clone();
    url.pathname = target;
    return NextResponse.rewrite(url, { request });
  };
  let response = build();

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
          response = build();
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  // Read by /api/t, so the team's own visits to the website are not counted.
  if (user && !request.cookies.has(TEAM_COOKIE)) {
    response.cookies.set(TEAM_COOKIE, '1', {
      domain: teamCookieDomain(request.headers.get('host')),
      path: '/', maxAge: 60 * 60 * 24 * 180, sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production',
    });
  }

  if (!user) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', effective);
    return NextResponse.redirect(url);
  }

  if (crm) response.headers.set('X-Robots-Tag', NOINDEX);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico).*)'],
};
