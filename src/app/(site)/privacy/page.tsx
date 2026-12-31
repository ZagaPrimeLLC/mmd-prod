import type { Metadata } from 'next';
import Link from 'next/link';
import LegalLayout, { Section } from '@/components/site/LegalLayout';
import { site, legal } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How MMD Community Care handles information collected through this website, what we store, who processes it, and the choices you have.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return (
    <LegalLayout
      title="Website Privacy Policy"
      intro="This policy covers the information this website collects. It is separate from our Notice of Privacy Practices, which covers health information we hold as a care provider."
      effective={legal.privacyEffective}
    >
      <Section heading="What this policy covers">
        <p>
          This policy applies to {site.legalName} and to this website only. It explains what we
          collect when you visit, fill in a form, request an appointment, apply for a job, join our
          email list, or use the chat assistant on this site.
        </p>
        <p>
          If you are a client or the family of a client, the health information we hold about care
          you receive is governed by a separate notice. Please read our{' '}
          <Link href="/notice-of-privacy-practices" className="font-semibold text-crest-ink underline">
            Notice of Privacy Practices
          </Link>
          .
        </p>
      </Section>

      <Section heading="Please do not send health information through this website">
        <p>
          This website is not a secure channel for health information. Do not type a diagnosis,
          medication, treatment detail, insurance or Medicaid identification number, or any other
          health or medical detail into any form or into the chat assistant on this site.
        </p>
        <p>
          The chat assistant follows a fixed script. It cannot take health information, it is not a
          clinician, and it does not give medical advice. If you need to discuss care details, call
          us at{' '}
          <a href={site.phoneHref} className="font-semibold text-crest-ink underline">
            {site.phone}
          </a>{' '}
          so we can talk with you directly.
        </p>
      </Section>

      <Section heading="What we collect">
        <p>What you type or attach:</p>
        <ul className="list-disc space-y-2 pl-6">
          <li>
            <strong>Call back requests.</strong> Your name, a phone number or an email address, and
            the best time to call if you choose one. The form has no message box, so that nobody has
            to write about health or care needs here.
          </li>
          <li>
            <strong>Appointment requests.</strong> Your name, phone number, email address, and the
            date and time you picked.
          </li>
          <li>
            <strong>Chat assistant.</strong> Your name, a phone number or an email address, and
            whether you are asking about work or as a support coordinator. We do not save the other
            choices you make in the chat.
          </li>
          <li>
            <strong>Job applications.</strong> Your name, email address, phone number, the town or
            area you give, your availability, whether you hold CPR and First Aid certification,
            whether you drive, what you write about your experience, and a resume if you attach one.
          </li>
          <li>
            <strong>Email updates.</strong> Your email address, if you join the list. To leave it,
            call or email us and we will take you off.
          </li>
        </ul>
        <p>
          We do not buy personal information about you from anyone, and we do not ask for a Social
          Security number, a date of birth, or a payment card number anywhere on this website.
        </p>
      </Section>

      <Section heading="How we learn where visitors come from">
        <p>
          The first time you open this website, it saves a short note in your own browser. The note
          holds the date, the first page you opened, the website that sent you here, and any
          campaign or advertising reference that was in the link you followed. It does not hold your
          name. If you send us a form, the note is saved with it, so that we know which outreach is
          working. You can remove it at any time by clearing this website&apos;s data in your
          browser.
        </p>
        <p>
          When you send a form, we also save which button or page on this website led you to it.
        </p>
      </Section>

      <Section heading="How we count visits">
        <p>
          We count visits to this website ourselves, so that we can see which pages are useful. For
          each visit we keep the pages opened, the links pressed, whether a form was started, how
          long a page was on screen and how far it was scrolled, the website or campaign link that
          led here, the type of device, and an estimated town and state.
        </p>
        <p>
          We do not keep your name, your internet address, or anything you type or choose in a form
          or in the chat with these counts, and we do not match a visit to a form you send us. A
          random number, kept in your browser only until you close the tab, tells us which pages
          belong to the same visit. We do not share the counts with advertisers or with any other
          website.
        </p>
        <p>
          If your browser sends a Global Privacy Control or Do Not Track signal, we do not count
          your visit. We delete the counts after 13 months.
        </p>
      </Section>

      <Section heading="Cookies">
        <p>
          The public pages of this website set no cookies. There is no advertising network, no
          social media pixel, no session recording, and no tracking of what you do on other
          websites. If your browser sends a Global Privacy Control or Do Not Track signal, we do not
          count your visit.
        </p>
        <p>
          Cookies are used only for MMD staff who sign in to the private staff area. One keeps them
          signed in, and one tells us not to count their visits.
        </p>
        <p>
          Our hosting provider keeps standard server logs, which include the internet address of the
          request and the page requested. These are used to keep the site running and secure.
        </p>
      </Section>

      <Section heading="How we use what you send">
        <p>We use the information you submit to:</p>
        <ul className="list-disc space-y-2 pl-6">
          <li>Call or email you back.</li>
          <li>Schedule and confirm a consultation or an office appointment.</li>
          <li>Review and progress a job application, including contacting you about the role.</li>
          <li>Send occasional updates, if you joined the email list.</li>
          <li>Keep a record of the request so that nothing is missed.</li>
          <li>Meet our obligations as a New Jersey approved provider.</li>
        </ul>
        <p>
          We do not sell personal information. We do not share it with advertisers. We do not use it
          for targeted advertising or for automated decision making that produces a legal or
          similarly significant effect.
        </p>
      </Section>

      <Section heading="Who else handles the information">
        <p>
          We use a small number of service providers to run this site. They process information on
          our instructions only:
        </p>
        <ul className="list-disc space-y-2 pl-6">
          <li>
            <strong>Vercel</strong> hosts and serves this website.
          </li>
          <li>
            <strong>Supabase</strong> stores call back requests, appointment requests, job
            applications, resumes, the email list and our visit counts.
          </li>
        </ul>
        <p>
          We may also disclose information when the law requires it, when we must protect the safety
          of a person, or to our professional advisors where they are bound to keep it
          confidential.
        </p>
      </Section>

      <Section heading="How it is protected">
        <p>
          The site is served only over an encrypted connection. Submissions travel encrypted and are
          stored encrypted at rest. Access to the records is restricted to authorized MMD staff who
          sign in, and the database refuses to return records to anyone who is not signed in as an
          authorized member of our team. Resume files are held in private storage that is not
          reachable from the public internet.
        </p>
        <p>
          No method of transmission or storage is perfect, so we cannot promise absolute security,
          but we review these controls and correct what needs correcting.
        </p>
      </Section>

      <Section heading="How long we keep it">
        <p>
          We keep an inquiry or appointment request for as long as we need it to respond and to keep
          an accurate record of our operations. We keep job applications and resumes for as long as we
          need them for hiring and to meet employment and provider record keeping rules. You can ask
          us to delete yours, and we will unless one of those rules requires us to keep it.
        </p>
      </Section>

      <Section heading="Your choices">
        <p>
          You can ask us what you have sent us, ask us to correct it, or ask us to delete it. Call{' '}
          <a href={site.phoneHref} className="font-semibold text-crest-ink underline">
            {site.phone}
          </a>{' '}
          or email{' '}
          <a href={`mailto:${site.email}`} className="font-semibold text-crest-ink underline">
            {site.email}
          </a>
          . We will confirm your identity before acting so that we do not hand your information to
          someone else.
        </p>
        <p>
          The New Jersey Data Privacy Act gives New Jersey residents rights over personal data held
          by businesses that meet the size thresholds in that law. We do not believe we meet those
          thresholds, and health information we hold as a care provider is governed by HIPAA rather
          than by that law. We will still honor a reasonable request of the kind described above.
        </p>
      </Section>

      <Section heading="Children">
        <p>
          This website is intended for adults. We do not knowingly collect information from children
          under 13 through this site. If you believe a child has sent us information here, contact
          us and we will delete it.
        </p>
      </Section>

      <Section heading="Changes to this policy">
        <p>
          If we change this policy we will post the new version here and update the effective date
          at the top of the page.
        </p>
      </Section>
    </LegalLayout>
  );
}
