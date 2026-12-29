/** Turns what is stored into words the office uses. */

const PAGES: Record<string, string> = {
  '/': 'Home', '/about': 'About', '/mission': 'Mission', '/services': 'Services', '/careers': 'Careers',
  '/contact': 'Contact', '/contact/testimonials': 'Share your experience', '/areas': 'Areas we serve',
  '/getting-started': 'Getting started', '/privacy': 'Privacy policy', '/terms': 'Terms',
  '/accessibility': 'Accessibility', '/nondiscrimination': 'Nondiscrimination',
  '/notice-of-privacy-practices': 'Notice of privacy practices',
};
const words = (slug: string) => {
  const s = slug.replace(/-/g, ' ').replace(/\b(dsp|nj|cna|hha|rn|lpn)\b/g, (w) => w.toUpperCase());
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function pageName(path: string): string {
  if (PAGES[path]) return PAGES[path];
  const [, section, slug] = path.split('/');
  if (section === 'careers' && slug) return `Job: ${words(slug)}`;
  if (section === 'areas' && slug) return `Area: ${words(slug)}`;
  return slug ? words(slug) : path;
}

export function clickName(target: string): string {
  if (target === 'open-chat') return 'Opened the assistant';
  return target.startsWith('/') ? `To ${pageName(target)}` : words(target);
}
export const AREA_NAME: Record<string, string> = { header: 'top menu', page: 'on the page', footer: 'footer', chat: 'assistant' };
export const CONTACT_NAME: Record<string, string> = { call: 'Phone number', email: 'Email address', whatsapp: 'WhatsApp' };
export const DEVICE_NAME: Record<string, string> = { phone: 'Phone', computer: 'Computer', tablet: 'Tablet', unknown: 'Not known' };

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|yandex|baidu)(\.|$)/;
const SOCIAL = /(^|\.)(facebook|fb|instagram|linkedin|lnkd|tiktok|twitter|x|t|youtube|pinterest|reddit|nextdoor|threads|whatsapp)(\.|$)/;

export const CHANNELS = ['Typed or saved', 'Search', 'Social', 'Other sites', 'Ads and campaigns'] as const;
export type Channel = (typeof CHANNELS)[number];

/** Which of the five ways in a visit used. */
export function channel(source: string | null, medium: string | null): Channel {
  if (medium && medium !== 'organic' && medium !== 'referral') return medium === 'social' ? 'Social' : 'Ads and campaigns';
  if (!source) return 'Typed or saved';
  const s = source.toLowerCase();
  // mail.google.com and the like are mail, not a search
  if (/^(mail|outlook)\./.test(s)) return 'Other sites';
  if (SEARCH.test(s)) return 'Search';
  if (SOCIAL.test(s)) return 'Social';
  return 'Other sites';
}

const NAMES: [RegExp, string][] = [
  [/^mail\.google\./, 'Gmail'], [/(^|\.)google(\.|$)/, 'Google'], [/(^|\.)bing(\.|$)/, 'Bing'], [/duckduckgo/, 'DuckDuckGo'], [/(^|\.)yahoo(\.|$)/, 'Yahoo'],
  [/(^|\.)(facebook|fb)(\.|$)/, 'Facebook'], [/(^|\.)instagram(\.|$)/, 'Instagram'], [/(^|\.)(linkedin|lnkd)(\.|$)/, 'LinkedIn'],
  [/(^|\.)tiktok(\.|$)/, 'TikTok'], [/(^|\.)youtube(\.|$)/, 'YouTube'], [/^(t\.co|x\.com|twitter(\.com)?)$/, 'X'], [/careerplug/, 'CareerPlug'], [/(^|\.)indeed(\.|$)/, 'Indeed'],
];
export function sourceName(source: string | null): string {
  if (!source) return 'Typed or saved address';
  return NAMES.find(([re]) => re.test(source.toLowerCase()))?.[1] ?? source;
}

/** Adds up rows that share a name, largest first. */
export function group<T>(rows: T[], name: (r: T) => string, value: (r: T) => number): { k: string; n: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(name(r), (m.get(name(r)) ?? 0) + value(r));
  return [...m].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
}

const STATES: Record<string, string> = Object.fromEntries((
  'AL Alabama,AK Alaska,AZ Arizona,AR Arkansas,CA California,CO Colorado,CT Connecticut,DE Delaware,DC Washington DC,FL Florida,GA Georgia,HI Hawaii,ID Idaho,IL Illinois,IN Indiana,IA Iowa,KS Kansas,KY Kentucky,LA Louisiana,ME Maine,MD Maryland,MA Massachusetts,MI Michigan,MN Minnesota,MS Mississippi,MO Missouri,MT Montana,NE Nebraska,NV Nevada,NH New Hampshire,NJ New Jersey,NM New Mexico,NY New York,NC North Carolina,ND North Dakota,OH Ohio,OK Oklahoma,OR Oregon,PA Pennsylvania,RI Rhode Island,SC South Carolina,SD South Dakota,TN Tennessee,TX Texas,UT Utah,VT Vermont,VA Virginia,WA Washington,WV West Virginia,WI Wisconsin,WY Wyoming'
).split(',').map((s) => [s.slice(0, 2), s.slice(3)]));
export const stateName = (code: string) => STATES[code] ?? code;

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
export function countryName(code: string): string {
  try { return regions.of(code) ?? code; } catch { return code; }
}
