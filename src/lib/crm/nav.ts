import {
  LayoutDashboard, KanbanSquare, UserCheck, Inbox, Users,
  GraduationCap, KeyRound, BadgeCheck, CalendarClock, Route, History, CircleUser, Settings, Contact2, Briefcase, Signpost, SearchCheck, FolderOpen, NotebookPen, ClipboardCheck, FileUp, UserCog, BarChart3, Network,
} from 'lucide-react';

import type { Area } from './access';

/**
 * Roles come from hub.memberships.role. Everything here is deliberately blunt:
 * ops and admin run the business, leadership watches it.
 */
export type Role = 'admin' | 'ops' | 'leadership' | 'viewer';

export const WRITERS: Role[] = ['admin', 'ops'];
export function canWrite(role: Role | null): boolean {
  return role !== null && WRITERS.includes(role);
}

export type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: Role[];
  hint?: string;
  /** Hidden when any of these is switched off for this person. */
  areas?: Area[];
};

export type NavSection = { title: string; items: NavItem[] };

const ALL: Role[] = ['admin', 'ops', 'leadership', 'viewer'];
const OPS: Role[] = ['admin', 'ops'];

export const NAV: NavSection[] = [
  {
    title: 'Work',
    items: [
      { href: '/dashboard',          label: 'Overview',   icon: LayoutDashboard, roles: ALL },
      { href: '/dashboard/board',    label: 'Work board', icon: KanbanSquare,    roles: ALL },
      { href: '/dashboard/my-work',  label: 'My work',    icon: CircleUser,      roles: OPS },
      { areas: ['requests', 'applicants'], href: '/dashboard/follow-ups', label: 'Follow ups', icon: CalendarClock, roles: ['admin', 'ops', 'leadership'] },
      { areas: ['requests', 'applicants'], href: '/dashboard/sources', label: 'Sources',     icon: Signpost,       roles: ['admin', 'ops', 'leadership'] },
    ],
  },
  {
    title: 'Office',
    items: [
      { href: '/dashboard/systems', label: 'Systems', icon: Network, roles: ALL },
      { href: '/dashboard/documents', label: 'Documents', icon: FolderOpen, roles: ALL },
      { href: '/dashboard/reports', label: 'Daily reports', icon: NotebookPen, roles: ['admin', 'ops', 'leadership'] },
    ],
  },
  {
    title: 'Recruitment',
    items: [
      { href: '/dashboard/jobs',        label: 'Jobs',       icon: Briefcase, roles: ALL },
      { areas: ['applicants'], href: '/dashboard/recruitment', label: 'Applicants', icon: UserCheck, roles: ALL },
      { areas: ['applicants'], href: '/dashboard/recruitment/import', label: 'Import applicants', icon: FileUp, roles: OPS,
        hint: 'CareerPlug, Indeed, CSV' },
      { areas: ['requests'], href: '/dashboard/inbox',       label: 'Inbox',      icon: Inbox,     roles: ALL,
        hint: 'from the website' },
      { areas: ['requests'], href: '/dashboard/contacts',    label: 'Contacts',   icon: Contact2,  roles: ALL },
    ],
  },
  {
    title: 'People',
    items: [
      { areas: ['staff'], href: '/dashboard/people',     label: 'Employees',  icon: Users,          roles: ALL },
      { areas: ['staff'], href: '/dashboard/onboarding', label: 'Onboarding', icon: Route,          roles: OPS },
      { areas: ['staff'], href: '/dashboard/cds',        label: 'CDS access', icon: KeyRound,       roles: ['admin', 'ops', 'leadership'] },
      { areas: ['staff'], href: '/dashboard/licenses',   label: 'Licenses',   icon: BadgeCheck,     roles: ['admin', 'ops', 'leadership'] },
      { areas: ['staff'], href: '/dashboard/exclusions', label: 'Exclusion checks', icon: SearchCheck, roles: ['admin', 'ops', 'leadership'] },
      { areas: ['staff'], href: '/dashboard/audit', label: 'Audit pack', icon: ClipboardCheck, roles: ['admin', 'ops', 'leadership'] },
      { areas: ['staff'], href: '/dashboard/training',   label: 'Training',   icon: GraduationCap,  roles: ALL },
    ],
  },
  {
    title: 'Website',
    items: [
      { href: '/dashboard/analytics', label: 'Website analytics', icon: BarChart3, roles: ['admin', 'ops', 'leadership'] },
    ],
  },
  {
    title: 'Record',
    items: [
      { href: '/dashboard/profile',  label: 'My profile', icon: UserCog,  roles: ALL },
      { href: '/dashboard/activity', label: 'Activity', icon: History,  roles: ALL },
      { href: '/dashboard/settings', label: 'Settings', icon: Settings, roles: OPS },
    ],
  },
];

const longest = (path: string) => NAV.flatMap((s) => s.items)
  .filter((i) => path === i.href || (i.href !== '/dashboard' && path.startsWith(`${i.href}/`)))
  .sort((a, b) => b.href.length - a.href.length)[0];

/** Whether this address belongs to an area that is switched off for this person. */
export const shutOut = (path: string, off: Area[]) => Boolean(longest(path)?.areas?.some((a) => off.includes(a)));

export function navFor(role: Role | null, off: Area[] = []): NavSection[] {
  const r = role ?? 'viewer';
  return NAV
    .map((s) => ({ ...s, items: s.items.filter((i) => i.roles.includes(r) && !i.areas?.some((a) => off.includes(a))) }))
    .filter((s) => s.items.length > 0);
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrator',
  ops: 'Operations',
  leadership: 'Leadership',
  viewer: 'Viewer',
};
