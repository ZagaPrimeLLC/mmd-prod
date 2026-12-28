import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './load-ts.mjs';

const cds = loadTs('lib/crm/cds.ts');
const { cleanRow, findMatch, planColumns, readDate } = loadTs('lib/crm/staff-import.ts');

const today = '2026-12-28'; // a Monday
const person = (over = {}) => ({ employment: 'onboarding', approved_on: null, start_date: null, ended_on: null, created_at: '2026-12-01T15:00:00Z', ...over });
const access = (over = {}) => ({ prior_login: null, other_agency: null, requested_on: null, granted_on: null, removal_requested_on: null, ...over });

test('someone approved today is due a CDS check today, and is late after a week', () => {
  assert.deepEqual(cds.cdsAlert(person({ approved_on: today }), null, today), { kind: 'check', dueOn: today, late: false });
  assert.equal(cds.cdsAlert(person({ approved_on: '2026-12-22' }), null, today).late, false);
  assert.equal(cds.cdsAlert(person({ approved_on: '2026-12-21' }), null, today).late, true);
});

test('nothing is due before approval, for applicants, or once access is granted or not needed', () => {
  assert.equal(cds.cdsAlert(person({ approved_on: '2026-12-29' }), null, today), null);
  assert.equal(cds.cdsAlert(person({ employment: 'applicant' }), null, today), null);
  assert.equal(cds.cdsAlert(person(), access({ prior_login: 'no' }), today), null);
  assert.equal(cds.cdsAlert(person(), access({ prior_login: 'yes', requested_on: '2026-12-01', granted_on: '2026-12-04' }), today), null);
});

test('a login means send the request, then chase after three business days', () => {
  const e = person({ approved_on: '2026-12-23' });
  assert.equal(cds.cdsAlert(e, access({ prior_login: 'yes' }), today).kind, 'send');
  // Wednesday plus three business days is Monday.
  assert.equal(cds.addBusinessDays('2026-12-23', 3), today);
  assert.equal(cds.cdsAlert(e, access({ prior_login: 'yes', requested_on: '2026-12-23' }), today).kind, 'chase');
  assert.equal(cds.cdsAlert(e, access({ prior_login: 'yes', requested_on: '2026-12-24' }), today), null);
});

test('leaving MMD asks for removal only when access was requested or granted', () => {
  const left = person({ employment: 'inactive', ended_on: '2026-12-21' });
  assert.deepEqual(cds.cdsAlert(left, access({ granted_on: '2026-01-05' }), today), { kind: 'remove', dueOn: '2026-12-21', late: true });
  assert.equal(cds.cdsAlert(left, access({ prior_login: 'no' }), today), null);
  assert.equal(cds.cdsAlert(left, access({ granted_on: '2026-01-05', removal_requested_on: today }), today), null);
});

test('requests go out Monday, Wednesday or Friday before noon, New Jersey time', () => {
  assert.deepEqual(cds.nextSendDay(new Date('2026-12-28T16:59:00Z')), { day: '2026-12-28', today: true });
  assert.deepEqual(cds.nextSendDay(new Date('2026-12-28T17:00:00Z')), { day: '2026-12-30', today: false });
  assert.deepEqual(cds.nextSendDay(new Date('2027-01-01T18:00:00Z')), { day: '2027-01-04', today: false });
  assert.equal(cds.officeDay('2026-12-29T03:00:00Z'), today);
});

test('the email leaves the private numbers as blanks', () => {
  const email = cds.cdsEmail('request', ['Avery Example']);
  assert.match(cds.cdsEmail('request', ['Avery Example', 'Blake Example']),
    /\n\nFull name: Avery Example\nUserID: \nVerification Code: \n\nFull name: Blake Example\nUserID: \nVerification Code: \n\nThank you/);
  assert.match(cds.cdsEmail('removal', ['Avery Example']), /Secondary Access Removal[^]*1\. Avery Example, last four of SSN \[0000\], CDS Learner ID \[ID\]/);
  assert.doesNotMatch(email, /[\u2013\u2014]/);
});

test('private columns are never read out of the file', () => {
  const headings = ['Name', 'SSN', 'Learner ID', 'Last 4 of SSN', 'Date of birth', 'Home address', 'Health notes', 'Client assigned', 'UserID', 'Verification Code', 'Email', 'Shirt size'];
  const plan = planColumns(headings);
  assert.deepEqual(plan.filter((p) => p.as).map((p) => p.heading), ['Name', 'Email']);
  assert.deepEqual(plan.filter((p) => p.private).map((p) => p.heading), headings.slice(1, 10));
});

test('the blank template maps every column to itself', () => {
  const { STAFF_COLUMNS } = loadTs('lib/crm/staff-import.ts');
  const plan = planColumns(STAFF_COLUMNS.map((c) => c.label));
  assert.deepEqual(plan.map((p) => p.as), STAFF_COLUMNS.map((c) => c.key));
});

test('dates are read or refused, never guessed', () => {
  assert.equal(readDate('12/1/2026'), '2026-12-01');
  assert.equal(readDate('12/01/26'), '2026-12-01');
  assert.equal(readDate('2026-12-01'), '2026-12-01');
  for (const bad of ['13/01/2026', '02/30/2026', '1 Dec 2026', '45992', '']) assert.equal(readDate(bad), null, bad);
});

test('rows are checked, and private numbers in any text cell are refused', () => {
  assert.equal(cleanRow({ full_name: 'Avery Example', prior_login: 'YES', employment: 'New hire' }, today).row.employment, 'onboarding');
  assert.equal(cleanRow({ full_name: 'Avery Example', requested_on: '12/01/2026' }, today).row.prior_login, 'yes');
  assert.equal(cleanRow({ full_name: 'Avery Example', ended_on: '12/20/2026' }, today).row.employment, 'inactive');
  for (const [row, why] of [
    [{}, /No name/],
    [{ full_name: 'Avery 123-45-6789' }, /Social Security/],
    [{ full_name: 'Avery Example', other_agency: 'aexample1234' }, /learner ID/],
    [{ full_name: 'Avery Example', employment: 'Left' }, /last day/],
    [{ full_name: 'Avery Example', employment: 'On leave' }, /Status/],
    [{ full_name: 'Avery Example', granted_on: '12/30/2026' }, /future/],
    [{ full_name: 'Avery Example', phone: '555' }, /10 digits/],
  ]) {
    const r = cleanRow(row, today);
    assert.equal(r.ok, false);
    assert.match(r.error, why);
  }
});

test('matching: email, then mobile, then a name nothing contradicts', () => {
  const known = [
    { id: '1', full_name: 'Avery Example', email: 'avery@example.com', phone: '(732) 555-0101' },
    { id: '2', full_name: 'Blake Example', email: null, phone: null },
  ];
  const row = (over) => ({ full_name: 'Somebody Else', email: null, phone: null, ...over });
  assert.equal(findMatch(row({ email: 'avery@example.com' }), known).id, '1');
  assert.equal(findMatch(row({ phone: '+1 732 555 0101' }), known).id, '1');
  assert.equal(findMatch(row({ full_name: 'blake example', email: 'b@example.com' }), known).id, '2');
  assert.equal(findMatch(row({ full_name: 'Avery Example', email: 'other@example.com' }), known), null);
});
