-- Adds ADP to MMD's Systems page, for payroll. MMD runs ADP RUN and types the hours in
-- by hand. Marked for someone at MMD to check, like the first three. It changes none of
-- them, and running it twice changes nothing.
--
-- Needs 20261230080100_systems_mmd_list.sql.

insert into proj_mmd.systems (id, name, url, purpose, does, tips, logo, picture, color, links, position, to_check) values
('5e000000-0000-4000-8000-000000000004', 'ADP', 'https://runpayroll.adp.com/',
 'Payroll: where hours turn into pay for MMD’s staff.',
 E'Type in each person’s hours for the pay period\nCheck the totals, then run payroll',
 E'Check timesheets against the clock times in Carecenta first\nHours are typed in by hand, so read them back before you run it',
 '/images/systems/adp-logo.webp', '/images/systems/adp-login.webp', '#1f3f8f',
 '[{"to": "5e000000-0000-4000-8000-000000000001", "way": "in", "what": "Hours worked, typed in by hand"}]', 4, true)
on conflict (id) do nothing;
