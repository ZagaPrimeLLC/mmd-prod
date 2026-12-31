/**
 * The email to CDS. Used by the page to show it and by the server to send it,
 * so what is read is what goes.
 *
 * The UserID (CDS also calls it the learner ID) and the verification code both
 * hold the last four digits of a Social Security number. They live in the open
 * page while someone types them and in the email itself. Never save, log or
 * return them.
 */
export const AGENCY = 'MMD Community Care';
export const CDS_ADDRESS = 'cdsta@rwjms.rutgers.edu';
export const MAX_PEOPLE = 25;

export type MailKind = 'request' | 'removal';
export type MailPerson = { name: string; userId: string; code: string };

export const isEmail = (v: string) => v.length <= 254 && /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(v);
export const isUserId = (v: string) => /^[A-Za-z0-9][A-Za-z0-9.'-]{3,59}$/.test(v);
export const isCode = (v: string) => /^\d{4}$/.test(v);

/** Things worth a second look before it goes. None of them stops the email. */
export function lookAgain(name: string, userId: string, code: string): string | null {
  if (!isUserId(userId) || !isCode(code)) return null;
  const digits = userId.match(/\d{4}$/)?.[0];
  if (digits && digits !== code) return 'The code is usually the last four of the UserID. These do not match.';
  const words = name.normalize('NFD').replace(/[^A-Za-z\s]/g, '').trim().split(/\s+/);
  const start = words.length > 1 ? `${words[0][0]}${words.at(-1)}` : '';
  if (start && !userId.toLowerCase().startsWith(start.toLowerCase())) return `UserIDs usually start with ${start}. Check this one.`;
  return null;
}
export const outsideCds = (to: string) => !/@([a-z0-9-]+\.)*rutgers\.edu$/i.test(to);

export function cdsMail(kind: MailKind, people: MailPerson[], signedBy: string): { subject: string; text: string } {
  const removal = kind === 'removal';
  const list = removal
    ? people.map((p, i) => `${i + 1}. ${p.name}, last four of SSN ${p.code}, CDS Learner ID ${p.userId}`).join('\n')
    : people.map((p) => `Full name: ${p.name}\nUserID: ${p.userId}\nVerification Code: ${p.code}`).join('\n\n');
  return {
    subject: removal ? 'Request for Secondary Access Removal' : 'Request for Secondary Access',
    text: [
      'Hello,',
      removal
        ? `Please remove ${AGENCY}’s secondary access to the staff listed here. They no longer work for us.`
        : `Please give ${AGENCY} secondary access to the staff listed here. Each already has a CDS account through another agency.`,
      list,
      'Thank you,',
      `${signedBy || '[Your name]'}\nCDS Administrator\n${AGENCY}`,
    ].join('\n\n'),
  };
}

export type CdsEmail = {
  id: string; kind: MailKind; names: string[]; sent_to: string; sent_from: string; signed_by: string;
  status: 'sending' | 'sent' | 'failed' | 'unsure'; error: string | null; sent_by: string | null; created_at: string;
};

/** What happened, in words. A send that never reported back may still have gone. */
export function outcome(e: Pick<CdsEmail, 'status' | 'created_at'>, now = Date.now()): { label: string; tone: string } {
  if (e.status === 'sent') return { label: 'Sent', tone: 'bg-emerald-100 text-emerald-800 ring-emerald-200' };
  if (e.status === 'failed') return { label: 'Not sent', tone: 'bg-red-100 text-red-800 ring-red-200' };
  if (e.status === 'sending' && now - Date.parse(e.created_at) < 120_000) return { label: 'Sending', tone: 'bg-sky-100 text-sky-800 ring-sky-200' };
  return { label: 'Not confirmed', tone: 'bg-amber-100 text-amber-900 ring-amber-200' };
}
