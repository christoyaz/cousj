-- B23, 02 §6.1.9 and §14.1: the faculty list, as a migration, so that every deployed host has it. Without it "About
-- you" offers no faculty and a new member cannot press Continue (02 S0-124b requires one). seed.sql is loaded only
-- by `supabase db reset`, so it cannot carry reference rows (20261222160000 did the same for campuses). Never an
-- overwrite: a row that exists keeps what it holds.
--
-- DQ-5's suggestion (the public list plus PSG services, until USJ gives its official codes). The codes and campuses
-- are those of docs/design/campuses.json (`faculties_hosted`; tools/checks/faculty-seed.test.ts holds them to it),
-- each at the campus that hosts it first; the English names are provisional renderings of the official French ones.
-- Left out until they are confirmed: ESAR / ESAB, FdLT, ESTS, IGE, ESMOD and CPM. A PSG service names no campus
-- (02 §14.3). No person and no demo data.
insert into public.faculties (code, name, kind, campus_id, sort)
select v.code, v.name, v.kind::public.faculty_kind, c.id, v.sort
from (values
  ('FM', 'Faculty of Medicine', 'faculty', 'CSM', 1),
  ('FP', 'Faculty of Pharmacy', 'faculty', 'CSM', 2),
  ('FMD', 'Faculty of Dental Medicine', 'faculty', 'CSM', 3),
  ('FSI', 'Faculty of Nursing Sciences', 'faculty', 'CSM', 4),
  ('ESF', 'School of Midwifery', 'school', 'CSM', 5),
  ('ETLAM', 'School of Medical Laboratory Technicians', 'school', 'CSM', 6),
  ('ISSP', 'Higher Institute of Public Health', 'institute', 'CSM', 7),
  ('IPHY', 'Institute of Physiotherapy', 'institute', 'CSM', 8),
  ('FDSP', 'Faculty of Law and Political Science', 'faculty', 'CFDSS', 9),
  ('FGM', 'Faculty of Business and Management (USJ Business School)', 'faculty', 'CFDSS', 10),
  ('ISP', 'Institute of Political Science', 'institute', 'CFDSS', 11),
  ('ISEB', 'Higher Institute of Banking Studies', 'institute', 'CFDSS', 12),
  ('FIA', 'Faculty of Engineering and Architecture', 'faculty', 'CST', 13),
  ('FS', 'Faculty of Sciences', 'faculty', 'CST', 14),
  ('ESIB', 'Beirut School of Engineering', 'school', 'CST', 15),
  ('INCI', 'National Institute of Communication and Information', 'institute', 'CST', 16),
  ('FLSH', 'Faculty of Arts and Human Sciences', 'faculty', 'CSH', 17),
  ('FSEDU', 'Faculty of Educational Sciences', 'faculty', 'CSH', 18),
  ('FSR', 'Faculty of Religious Sciences', 'faculty', 'CSH', 19),
  ('ETIB', 'School of Translators and Interpreters of Beirut', 'school', 'CSH', 20),
  ('ILO', 'Institute of Oriental Letters', 'institute', 'CSH', 21),
  ('IESAV', 'Institute of Audiovisual and Film Studies', 'institute', 'CSH', 22),
  ('ILE', 'Lebanese Institute of Educators', 'institute', 'CSH', 23),
  ('ISSR', 'Higher Institute of Religious Sciences', 'institute', 'CSH', 24),
  ('IEIC', 'Institute of Islamic-Christian Studies', 'institute', 'CSH', 25),
  ('FSE', 'Faculty of Economics', 'faculty', 'CIS', 26),
  ('ISO', 'Higher Institute of Speech Therapy', 'institute', 'CIS', 27),
  ('IPM', 'Institute of Psychomotor Therapy', 'institute', 'CIS', 28),
  ('IET', 'Institute of Occupational Therapy', 'institute', 'CIS', 29),
  ('ESIA', 'School of Food Industry Engineering', 'school', 'CZB-TAA', 30),
  ('ESIAM', 'School of Mediterranean Agricultural Engineering', 'school', 'CZB-TAA', 31),
  ('STI', 'IT Services', 'service', null, 32),
  ('FACILITIES', 'Facilities', 'service', null, 33)
) as v (code, name, kind, campus, sort)
left join public.campuses as c on c.code = v.campus
on conflict (code) do nothing;
