import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadTs } from './load-ts.mjs';

const { replies, mailLink, textLink } = loadTs('lib/crm/replies.ts');

test('ready answers are plain, and ask for no health details', () => {
  for (const careers of [true, false]) for (const r of replies('Pat Example', '(732) 555 0100', 'https://example.com', careers)) {
    assert.match(r.body, /^Hi Pat,\n\n/);
    assert.doesNotMatch(r.subject + r.body, /[–—]|undefined|Example/, r.key);
    assert.doesNotMatch(r.body, /diagnos|condition|medicaid|disab/i, r.key);
  }
  assert.equal(replies('', '1', 'x', true)[0].key, 'jobs');
  assert.match(replies('  ', '1', 'x', false)[0].body, /^Hi there,/);
});

test('links cannot be bent by what someone typed', () => {
  const r = { subject: 'A & B', body: 'One\nTwo & three?' };
  assert.equal(mailLink('pat@example.com', r), 'mailto:pat@example.com?subject=A%20%26%20B&body=One%0D%0ATwo%20%26%20three%3F');
  assert.match(mailLink('pat@example.com?bcc=x@example.com', r), /^mailto:pat@example\.com%3Fbcc%3Dx%40example\.com\?subject=/);
  assert.equal(textLink('+1 (732) 555-0100;x=1', 'Hi'), 'sms:+173255501001?&body=Hi');
});
