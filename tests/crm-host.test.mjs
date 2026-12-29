import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';

const { isCrmHost, crmRewrite } = loadTs('lib/crm-host.ts');

test('recognises the CRM host, with or without a port, in any case', () => {
  assert.equal(isCrmHost('crm.mmdcommunitycare.com', ''), true);
  assert.equal(isCrmHost('CRM.mmdcommunitycare.com:443', ''), true);
  assert.equal(isCrmHost('www.mmdcommunitycare.com', ''), false);
  assert.equal(isCrmHost('mmd-prod.vercel.app', ''), false);
  assert.equal(isCrmHost(null, ''), false);
  assert.equal(isCrmHost('', ''), false);
});

test('an extra host from the environment counts, an empty one does not', () => {
  assert.equal(isCrmHost('crm-staging.mmdcommunitycare.com', 'crm-staging.mmdcommunitycare.com'), true);
  assert.equal(isCrmHost('crm-staging.mmdcommunitycare.com', ''), false);
  assert.equal(isCrmHost('', ''), false);
});

test('the root and short paths map onto the dashboard', () => {
  assert.equal(crmRewrite('/'), '/dashboard');
  assert.equal(crmRewrite('/board'), '/dashboard/board');
  assert.equal(crmRewrite('/onboarding/abc-123'), '/dashboard/onboarding/abc-123');
});

test('routes the dashboard depends on pass through untouched', () => {
  for (const p of ['/dashboard', '/dashboard/board', '/login', '/auth/callback', '/auth/signout', '/api/intake', '/welcome/tok', '/_next/data/x', '/brand/logo.png', '/images/a.jpg']) {
    assert.equal(crmRewrite(p), null, p);
  }
});

test('files with an extension are left alone', () => {
  assert.equal(crmRewrite('/robots.txt'), null);
  assert.equal(crmRewrite('/sitemap.xml'), null);
  assert.equal(crmRewrite('/favicon.ico'), null);
});

test('a path that merely starts with a pass-through word is still rewritten', () => {
  assert.equal(crmRewrite('/loginx'), '/dashboard/loginx');
  assert.equal(crmRewrite('/dashboards'), '/dashboard/dashboards');
});
