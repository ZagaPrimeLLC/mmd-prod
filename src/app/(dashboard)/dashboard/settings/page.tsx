import PageHeader from '@/components/crm/PageHeader';
import SettingsClient, { type Invite } from '@/components/crm/SettingsClient';
import type { Member } from '@/components/crm/TeamAccess';
import IntakeKeys, { type IntakeKey } from '@/components/crm/IntakeKeys';
import { Card, CardHead } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { site } from '@/lib/site';
import type { Board } from '@/lib/crm/board';
import { CRM_HOSTS } from '@/lib/crm-host';
import { cleanAreas } from '@/lib/crm/access';
import { alertMail, cleanGroups } from '@/lib/crm/alert-mail';
import AlertEmails, { type AlertEmailSetup } from '@/components/crm/AlertEmails';
import { Bell, Building2, ShieldCheck, Database } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const { supabase, user, role } = await getSession();

  if (!canWrite(role)) {
    return (
      <>
        <PageHeader title="Settings" />
        <div className="p-5 sm:p-8">
          <Card>
            <div className="p-6">
              <ShieldCheck className="h-7 w-7 text-slate-400" />
              <h2 className="mt-3 font-bold text-navy-deep">Settings are for the operations team</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Your role can use the CRM but not configure it. Ask an administrator if something
                needs changing.
              </p>
            </div>
          </Card>
        </div>
      </>
    );
  }

  const isAdmin = role === 'admin';
  const [boardsRes, teamRes, keysRes, invitesRes, rolesRes, mailRes] = await Promise.all([
    supabase.from('boards').select('*').eq('archived', false).order('position'),
    supabase.rpc('team_list'),
    isAdmin
      ? supabase.from('intake_keys').select('id, label, source, key_prefix, created_at, last_used_at, revoked_at').order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as IntakeKey[] }),
    isAdmin
      ? supabase.from('team_invites').select('id, email, role, job_title, created_at')
          .is('accepted_at', null).is('revoked_at', null).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as Invite[] }),
    supabase.from('team_roles').select('user_id, areas_off, email_alerts'),
    isAdmin
      ? supabase.from('alert_email_setup').select('key_made_at, last_sent_at, last_error, last_error_at').maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const boards = (boardsRes.data ?? []) as Board[];
  const roles = new Map((rolesRes.data ?? []).map((r) => [r.user_id, r]));
  const team = ((teamRes.data ?? []) as Member[]).map((m) => ({
    ...m, areas_off: cleanAreas(roles.get(m.user_id)?.areas_off), email_alerts: cleanGroups(roles.get(m.user_id)?.email_alerts),
  }));
  const example = alertMail([{ kind: 'request', n: 1 }], `https://${CRM_HOSTS[0]}`);

  return (
    <>
      <PageHeader
        title="Settings"
        lead="Who is on the team and what they can do, boards and who can open them, and the applicant feed."
      />

      <SettingsClient
        boards={boards}
        team={team}
        invites={(invitesRes.data ?? []) as Invite[]}
        isAdmin={isAdmin}
        meId={user?.id ?? null}
      />

      {isAdmin && (
        <div id="intake" className="scroll-mt-6 px-5 pb-6 sm:px-8">
          <IntakeKeys keys={(keysRes.data ?? []) as IntakeKey[]} endpoint={`${site.url}/api/intake`} />
        </div>
      )}

      <div className="grid gap-6 px-5 pb-8 sm:px-8 xl:grid-cols-2">
        <Card className="xl:col-span-2">
          <CardHead title="Alerts" sub="Who is told when something comes in" icon={Bell} />
          <div className="grid gap-6 p-5 lg:grid-cols-2">
            <div className="space-y-5">
            <dl className="space-y-3 text-sm">
              {[
                ['The bell, on now', 'Administrators, operations and leadership see new requests, appointments, and anything left waiting more than a business day. Administrators and operations also see job applications, licenses, state courses, late onboarding packs, exclusion checks and how many follow ups are due each morning.'],
                ['Email, for the people you tick above', 'The same alerts, sent from MMD’s own Microsoft 365 within a minute or so. Several at once arrive as one email. Whatever someone cannot open in the CRM is never emailed to them.'],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="font-semibold text-navy-deep">{k}</dt>
                  <dd className="mt-0.5 leading-relaxed text-slate-600">{v}</dd>
                </div>
              ))}
            </dl>
            {isAdmin && <AlertEmails setup={(mailRes.data ?? null) as AlertEmailSetup | null} ticked={team.filter((m) => m.email_alerts.length > 0).length} />}
            </div>
            <figure>
              <figcaption className="text-xs font-semibold text-slate-700">What the email will say</figcaption>
              <div className="mt-1.5 rounded-lg bg-slate-50 p-4 text-sm text-slate-700 ring-1 ring-slate-200">
                <p className="font-semibold text-navy-deep">{example.subject}</p>
                <p className="mt-2 whitespace-pre-line break-words">{example.text}</p>
              </div>
            </figure>
          </div>
        </Card>
        <Card>
          <CardHead title="Agency details" sub="Shown across the public website" icon={Building2} />
          <dl className="divide-y divide-slate-100 text-sm">
            {[
              ['Legal name', site.legalName],
              ['Phone', site.phone],
              ['Email', site.email],
              ['Office', `${site.address.street}, ${site.address.city}, ${site.address.state} ${site.address.zip}`],
              ['Walk-in hours', site.walkIn],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-3 px-5 py-3">
                <dt className="text-slate-600">{k}</dt>
                <dd className="text-right font-medium text-navy-deep">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            These live in the site content file and change with a deploy, so the website and the
            CRM can never disagree about them.
          </p>
        </Card>

        <Card>
          <CardHead title="How access works" sub="What each role can do" icon={Database} />
          <dl className="divide-y divide-slate-100 text-sm">
            {[
              ['Administrator', 'Everything, including changing roles and creating boards.'],
              ['Operations', 'Runs the boards, recruitment, onboarding and training. Cannot change roles.'],
              ['Leadership', 'Opens the boards shared with leadership. Changes nothing.'],
              ['Viewer', 'Read only, and only boards explicitly shared with viewers.'],
            ].map(([k, v]) => (
              <div key={k} className="px-5 py-3">
                <dt className="font-semibold text-navy-deep">{k}</dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-slate-600">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-slate-100 px-5 py-3 text-xs leading-relaxed text-slate-500">
            A role is checked by the database on every request, so restricting a board actually
            withholds its cards rather than hiding a link. An administrator can also switch off website
            requests, applicants or staff records for one person. Someone new must sign in once before a
            role can be given to them.
          </p>
        </Card>
      </div>
    </>
  );
}
