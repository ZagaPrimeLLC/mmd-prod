-- MMD's own list for the Systems page. Another agency runs its own version of this
-- file. What each one is for was worked out from how MMD works, so every row is
-- marked for someone at MMD to check. Running it twice changes nothing.
--
-- Needs 20261230080000_systems_hub.sql.

insert into proj_mmd.systems (id, name, url, purpose, does, tips, logo, picture, color, links, position, to_check) values
('5e000000-0000-4000-8000-000000000001', 'Carecenta', 'https://mmd.carecenta.com/',
 'The daily schedule, staff clock in and out, and client and employee records.',
 E'Build and change the weekly schedule\nSee who clocked in and out, and fix visits that need correcting\nKeep client records, authorizations and employee records\nPull reports such as the client list',
 E'Before billing, open Reports, then Schedule, then EVV Visits Requiring Correction',
 '/images/systems/carecenta-logo.webp', '/images/systems/carecenta-login.webp', '#c8141c',
 '[{"to": "5e000000-0000-4000-8000-000000000002", "way": "out", "what": "Visits with their clock in and clock out times"}, {"to": "5e000000-0000-4000-8000-000000000003", "way": "out", "what": "The client list, for the monthly Medicaid check"}]', 1, true),
('5e000000-0000-4000-8000-000000000002', 'HHAeXchange', 'https://app.hhaexchange.com/identity/account/login',
 'Takes the verified visits and sends the claims to Medicaid.',
 E'Check that every visit came over from Carecenta\nClear visits held in Prebilling Review\nSend the claims to New Jersey Medicaid',
 E'Set the client status filter to All, because discharged clients are hidden at first\nVisits that fail a check wait under Billing, then Prebilling Review',
 '/images/systems/hhaexchange-logo.webp', '/images/systems/hhaexchange-login.webp', '#c2570c',
 '[{"to": "5e000000-0000-4000-8000-000000000003", "way": "out", "what": "Claims for those visits"}]', 2, true),
('5e000000-0000-4000-8000-000000000003', 'NJMMIS', 'https://www.njmmis.com/login.aspx',
 'New Jersey Medicaid’s own site, to check that clients are covered and to bill.',
 E'Check every client’s Medicaid on the 1st of each month\nBill visits that do not go through HHAeXchange',
 E'Passwords expire every 90 days\nSign in at least once every 90 days, or the account is switched off\nEach person needs their own login',
 '/images/systems/njmmis-logo.webp', '/images/systems/njmmis-login.webp', '#0b6b35', '[]', 3, true)
on conflict (id) do nothing;
