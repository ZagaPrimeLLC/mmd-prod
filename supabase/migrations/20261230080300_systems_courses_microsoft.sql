-- Adds College of Direct Support and Microsoft 365 to MMD's Systems page, both marked for
-- someone at MMD to check. It also gives ADP one of the colors the form offers, because
-- saving ADP asked for a color again. Running it twice changes nothing.
--
-- Needs 20261230080200_systems_add_adp.sql.

insert into proj_mmd.systems (id, name, url, purpose, does, tips, logo, picture, color, links, position, to_check) values
('5e000000-0000-4000-8000-000000000005', 'College of Direct Support', 'https://www.collegeofdirectsupport.com/embcenter',
 'The state’s online courses for direct support staff.',
 E'Give a new starter their courses\nSee which courses each person has finished\nOpen a new starter’s access when another agency already gave them a login',
 E'CDS access in this CRM shows who has access and who is late\nA course login has Social Security digits in it. Never write a learner ID or a verification code here',
 '/images/systems/college-of-direct-support-logo.webp', '/images/systems/college-of-direct-support-login.webp', '#0f6b7a', '[]', 5, true),
('5e000000-0000-4000-8000-000000000006', 'Microsoft 365', 'https://outlook.office.com/mail/',
 'Company email, calendar and shared files.',
 E'Read and answer MMD’s email in Outlook\nKeep the calendar and meetings\nShare files inside the team',
 E'Sign in with your MMD address, not a personal one',
 '/images/systems/microsoft-365-logo.webp', '/images/systems/microsoft-365-login.webp', '#0b5cab', '[]', 6, true)
on conflict (id) do nothing;

update proj_mmd.systems set color = '#1e3a8a'
 where id = '5e000000-0000-4000-8000-000000000004' and color = '#1f3f8f';
