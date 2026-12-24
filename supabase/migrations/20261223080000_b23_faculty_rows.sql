-- B23, 02 §6.1.9 and §14.1: the faculty list, as a migration, so that every deployed host has it. Without it "About
-- you" offers no faculty and a new member cannot press Continue (02 S0-124b requires one). seed.sql is loaded only
-- by `supabase db reset`, so it cannot carry reference rows (20261222160000 did the same for campuses). Never an
-- overwrite: a row that exists keeps what it holds.
--
-- DQ-5's suggestion (the public list plus PSG services, until USJ gives its official codes). The codes and campuses
-- are those of docs/design/campuses.json (`faculties_hosted`; tools/checks/faculty-seed.test.ts holds them to it),
-- each at the campus that hosts it first (FdLT's code in capitals, as the table requires); the English names are
-- provisional renderings of the catalogue's French ones. Every teaching unit listed is here, so that no member has
-- to choose a wrong one; the doctoral school and the centres are not teaching units. A PSG service names no campus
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
  ('IGE', 'Institute of Business Management', 'institute', 'CFDSS', 13),
  ('ESMOD', 'ESMOD Fashion School', 'school', 'CFDSS', 14),
  ('CPM', 'Professional Mediation Centre', 'institute', 'CFDSS', 15),
  ('FIA', 'Faculty of Engineering and Architecture', 'faculty', 'CST', 16),
  ('FS', 'Faculty of Sciences', 'faculty', 'CST', 17),
  ('ESIB', 'Beirut School of Engineering', 'school', 'CST', 18),
  ('INCI', 'National Institute of Telecommunications and Computer Science', 'institute', 'CST', 19),
  ('ESAR', 'Beirut School of Architecture', 'school', 'CST', 20),
  ('FLSH', 'Faculty of Arts and Human Sciences', 'faculty', 'CSH', 21),
  ('FSEDU', 'Faculty of Educational Sciences', 'faculty', 'CSH', 22),
  ('FSR', 'Faculty of Religious Sciences', 'faculty', 'CSH', 23),
  ('ETIB', 'School of Translators and Interpreters of Beirut', 'school', 'CSH', 24),
  ('ILO', 'Institute of Oriental Letters', 'institute', 'CSH', 25),
  ('ESTS', 'School of Social Work', 'school', 'CSH', 26),
  ('FDLT', 'Faculty of Languages and Translation', 'faculty', 'CSH', 27),
  ('IESAV', 'Institute of Scenic, Audiovisual and Film Studies', 'institute', 'CSH', 28),
  ('ILE', 'Lebanese Institute of Educators', 'institute', 'CSH', 29),
  ('ISSR', 'Higher Institute of Religious Sciences', 'institute', 'CSH', 30),
  ('IEIC', 'Institute of Islamic-Christian Studies', 'institute', 'CSH', 31),
  ('FSE', 'Faculty of Economics', 'faculty', 'CIS', 32),
  ('ISO', 'Higher Institute of Speech Therapy', 'institute', 'CIS', 33),
  ('IPM', 'Institute of Psychomotor Therapy', 'institute', 'CIS', 34),
  ('IET', 'Institute of Occupational Therapy', 'institute', 'CIS', 35),
  ('ESIA', 'School of Food Industry Engineering', 'school', 'CZB-TAA', 36),
  ('ESIAM', 'School of Mediterranean Agricultural Engineering', 'school', 'CZB-TAA', 37),
  ('STI', 'IT Services', 'service', null, 38),
  ('FACILITIES', 'Facilities', 'service', null, 39)
) as v (code, name, kind, campus, sort)
left join public.campuses as c on c.code = v.campus
on conflict (code) do nothing;
