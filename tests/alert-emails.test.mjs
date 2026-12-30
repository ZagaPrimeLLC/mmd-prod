import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

const { alertMail, cleanGroups, emailGroup } = loadTs('lib/crm/alert-mail.ts');
const { mailSetup, microsoftToken, sendMail } = loadTs('lib/crm/microsoft-mail.ts');
const CRM = 'https://crm.example';
const setup = { tenant: 't', client: 'c', from: 'alerts@mmd.example' };
const answer = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });

test('one alert names what came in, several arrive as one email', () => {
  const one = alertMail([{ kind: 'request', n: 1 }], CRM);
  assert.equal(one.subject, 'MMD: New request from the website');
  assert.match(one.text, /Open it in the CRM: https:\/\/crm\.example\/dashboard\/inbox\n/);
  const two = alertMail([{ kind: 'request', n: 3 }, { kind: 'license', n: 2 }], CRM);
  assert.equal(two.subject, 'MMD: 2 things need a look');
  assert.match(two.text, /^3 new requests from the website\.\nhttps:\/\/crm\.example\/dashboard\/inbox\n\n2 licenses or certificates need a look\.\nhttps:\/\/crm\.example\/dashboard\/licenses\n\nThis email leaves out/);
  assert.match(alertMail([{ kind: 'test', n: 1 }], CRM).subject, /Test/);
  assert.doesNotMatch(two.text + one.text, /[\u2013\u2014]/);
});

test('the ticks are only the two that exist', () => {
  assert.deepEqual(cleanGroups(['morning', 'x', 'new']), ['new', 'morning']);
  assert.deepEqual(cleanGroups('new'), []);
  assert.equal(emailGroup('booking'), 'new');
  assert.equal(emailGroup('exclusion'), 'morning');
});

test('Microsoft is asked with the token Vercel signed, and no secret', async () => {
  let asked;
  const r = await microsoftToken(setup, 'vercel.jwt', async (url, init) => { asked = { url, body: Object.fromEntries(init.body) }; return answer(200, { access_token: 'abc' }); });
  assert.deepEqual(r, { ok: true, value: 'abc' });
  assert.equal(asked.url, 'https://login.microsoftonline.com/t/oauth2/v2.0/token');
  assert.equal(asked.body.client_assertion, 'vercel.jwt');
  assert.equal(asked.body.client_secret, undefined);
});

test('an email goes from the one mailbox to one person', async () => {
  let asked;
  const r = await sendMail(setup, 'abc', 'hr@mmd.example', { subject: 's', text: 't' }, async (url, init) => { asked = { url, body: JSON.parse(init.body) }; return answer(202); });
  assert.equal(r.ok, true);
  assert.equal(asked.url, 'https://graph.microsoft.com/v1.0/users/alerts%40mmd.example/sendMail');
  assert.deepEqual(asked.body.message.toRecipients, [{ emailAddress: { address: 'hr@mmd.example' } }]);
  assert.equal(asked.body.message.body.contentType, 'Text');
});

test('a refusal keeps the code and drops the rest', async () => {
  const no = await sendMail(setup, 'abc', 'x@mmd.example', { subject: 's', text: 't' }, async () => answer(403, { error: { code: 'ErrorAccessDenied', message: 'x@mmd.example is not allowed' } }));
  assert.equal(no.error, 'Microsoft did not send the email (403 ErrorAccessDenied)');
  const bad = await microsoftToken(setup, 'j', async () => answer(400, { error: 'invalid_request', error_codes: [70021], error_description: 'long text' }));
  assert.equal(bad.error, 'Microsoft did not accept the website (400 AADSTS70021)');
  const down = await microsoftToken(setup, 'j', async () => { throw new Error('offline'); });
  assert.equal(down.ok, false);
});

test('nothing counts as set up until every setting is there, and only the live site sends', () => {
  assert.equal(mailSetup({ MMD_MAIL_TENANT_ID: 't', MMD_MAIL_CLIENT_ID: 'c' }), null);
  assert.deepEqual(mailSetup({ MMD_MAIL_TENANT_ID: ' t ', MMD_MAIL_CLIENT_ID: 'c', MMD_MAIL_FROM: 'a@b.c' }), { tenant: 't', client: 'c', from: 'a@b.c' });
  const route = readFileSync(new URL('../src/app/api/alert-emails/route.ts', import.meta.url), 'utf8');
  assert.match(route, /VERCEL_ENV !== 'production'\) return done\(\)/);
});
