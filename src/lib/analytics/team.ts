/** A browser that has signed in to the CRM carries this, so the team's own visits are not counted. It opens nothing. */
export const TEAM_COOKIE = 'mmd_staff';

const SITE = 'mmdcommunitycare.com';

/**
 * The CRM and the public site have their own addresses, so on the real domain
 * the cookie covers both. Anywhere else it stays on that one host.
 */
export function teamCookieDomain(host: string | null | undefined): string | undefined {
  const h = (host ?? '').split(':')[0].trim().toLowerCase();
  return h === SITE || h.endsWith(`.${SITE}`) ? SITE : undefined;
}
