// The CRM lives under /dashboard inside the same app. On the CRM hostname the
// dashboard is the whole site, so "/" and short paths such as "/board" map onto
// it, while the routes the dashboard itself depends on pass through untouched.

export const CRM_HOSTS = ['crm.mmdcommunitycare.com'];

// Paths that must keep their real location on the CRM host.
const PASS_THROUGH = ['/dashboard', '/login', '/auth', '/api', '/welcome', '/design-preview', '/_next', '/brand', '/images'];

export function isCrmHost(host: string | null | undefined, extra = process.env.NEXT_PUBLIC_CRM_HOST): boolean {
  const h = (host ?? '').split(':')[0].trim().toLowerCase();
  if (!h) return false;
  if (CRM_HOSTS.includes(h)) return true;
  const more = (extra ?? '').trim().toLowerCase();
  return more.length > 0 && h === more;
}

/** On the CRM host, the dashboard path a request should be served from, or null to leave it alone. */
export function crmRewrite(pathname: string): string | null {
  if (pathname === '/' || pathname === '') return '/dashboard';
  if (PASS_THROUGH.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  // Files with an extension (robots.txt, sitemap.xml, icons) are served as they are.
  if (/\.[a-z0-9]+$/i.test(pathname)) return null;
  return `/dashboard${pathname}`;
}
