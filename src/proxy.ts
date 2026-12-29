import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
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
