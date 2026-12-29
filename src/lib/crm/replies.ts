/**
 * Ready answers for the inbox. Staff open one in their own mail or messages,
 * change what they like and send it themselves. Nothing is sent from here and
 * the words are not kept. An answer never asks for health details, and never
 * repeats what the person wrote.
 */
/** Where families read the website. Not site.url, which can be the CRM's own address. */
export const PUBLIC_SITE = 'https://www.mmdcommunitycare.com';

export type Reply = { key: string; label: string; subject: string; body: string };

export function replies(name: string, phone: string, site: string, careers: boolean): Reply[] {
  const hi = `Hi ${name.trim().split(/\s+/)[0] || 'there'},`;
  const end = (line = '') => `${line}\n\nThank you,\nMMD Community Care\n${phone}`;
  const list: Reply[] = [
    { key: 'call', label: 'Ask for a good time to call', subject: 'Your request to MMD Community Care',
      body: `${hi}\n\nThank you for getting in touch with MMD Community Care. What is a good day and time to call you? You can also reach us at ${phone}.` + end('\n\nPlease keep health details out of email. We can talk about those by phone.') },
    { key: 'book', label: 'Offer a consultation', subject: 'A consultation with MMD Community Care',
      body: `${hi}\n\nThank you for getting in touch with MMD Community Care. You can choose a time for a free consultation here: ${site}/contact#book` + end('\n\nIf none of those times suit you, tell us what does.') },
    { key: 'missed', label: 'We tried to call', subject: 'We tried to call you',
      body: `${hi}\n\nWe tried to call you about your request and could not reach you. When is a better time? You can also call us at ${phone}.` + end() },
  ];
  const jobs: Reply = { key: 'jobs', label: 'Point to the open jobs', subject: 'Working at MMD Community Care',
    body: `${hi}\n\nThank you for your interest in working at MMD Community Care. Our open jobs are here, and you can apply on the page: ${site}/careers` + end() };
  return careers ? [jobs, ...list.filter((r) => r.key !== 'book')] : [...list, jobs];
}

export const mailLink = (to: string, r: Pick<Reply, 'subject' | 'body'>) =>
  `mailto:${encodeURIComponent(to).replace('%40', '@')}?subject=${encodeURIComponent(r.subject)}&body=${encodeURIComponent(r.body.replaceAll('\n', '\r\n'))}`;
/** Only digits and a leading plus reach the phone app. */
export const textLink = (to: string, body: string) => `sms:${to.replace(/(?!^\+)\D/g, '')}?&body=${encodeURIComponent(body)}`;
