-- CareerScout Cloud: DEMO SEED DATA
--
-- !!! FICTIONAL DATA FOR DEMOS AND LOCAL TESTING ONLY !!!
-- These 10 listings are invented. The companies are fictional, the roles are not
-- real openings, and the links point to example.com. Do not present them as
-- verified or live jobs. Every row uses source = 'demo_seed' so it can be removed with:
--
--   delete from public.jobs where source = 'demo_seed';
--
-- Safe to run more than once: duplicates are skipped by the unique fingerprints.

insert into public.jobs
  (url_fp, ct_fp, company, title, location, posted_date, source, apply_link, description, track, is_direct_ats)
select
  encode(sha256(convert_to(v.apply_link, 'UTF8')), 'hex'),
  encode(sha256(convert_to(lower(v.company || '|' || v.title || '|' || v.location), 'UTF8')), 'hex'),
  v.company, v.title, v.location, current_date - v.days_ago, 'demo_seed', v.apply_link,
  '[FICTIONAL DEMO LISTING - not a real job opening] ' || v.description,
  v.track, v.is_direct_ats
from (values
  ('Demo Co: Paytrail Labs (Fictional)',   'Graduate Software Engineer',        'Bengaluru',  1, 'https://example.com/demo/paytrail-grad-swe',       'Build payment APIs in TypeScript and Go. 0-1 years experience. Batch of 2025/2026.',           'software', true),
  ('Demo Co: Ledgerly (Fictional)',        'Associate Product Manager',         'Mumbai',     2, 'https://example.com/demo/ledgerly-apm',            'Own small features for an SME expense tool. Strong written communication and SQL basics.',     'product',  true),
  ('Demo Co: Kirana Cloud (Fictional)',    'Data Analyst - Fresher',            'Pune',       3, 'https://example.com/demo/kiranacloud-data-analyst','SQL, Excel and dashboarding for retail analytics. Python is a plus.',                          'data',     false),
  ('Demo Co: Bharat Grid AI (Fictional)',  'Frontend Engineer Intern',          'Remote',     1, 'https://example.com/demo/bharatgrid-fe-intern',    '6-month internship. React, Next.js and Tailwind. PPO opportunity.',                            'software', true),
  ('Demo Co: Chaiwala Tech (Fictional)',   'Backend Developer (0-2 yrs)',       'Hyderabad',  4, 'https://example.com/demo/chaiwala-backend',        'Node.js and PostgreSQL services for an ordering platform.',                                    'software', false),
  ('Demo Co: FinNest (Fictional)',         'Business Analyst - Campus Hire',    'Gurugram',   5, 'https://example.com/demo/finnest-ba',              'Work with finance and ops teams to define requirements and track KPIs.',                       'business', true),
  ('Demo Co: Sahyog Health (Fictional)',   'QA Automation Engineer - Fresher',  'Chennai',    2, 'https://example.com/demo/sahyog-qa',               'Playwright and API testing for a telehealth product.',                                         'software', false),
  ('Demo Co: Monsoon Analytics (Fictional)','Junior Data Scientist',            'Bengaluru',  6, 'https://example.com/demo/monsoon-jr-ds',           'Python, pandas and basic ML. Experience with forecasting projects preferred.',                 'data',     true),
  ('Demo Co: Rupee Rails (Fictional)',     'Product Design Intern',             'Remote',     3, 'https://example.com/demo/rupeerails-design-intern','Figma, user research and design systems for a B2B payments dashboard.',                       'design',   true),
  ('Demo Co: Trellis Ops (Fictional)',     'Customer Success Associate',        'Noida',      7, 'https://example.com/demo/trellis-csa',             'Onboard SME customers and handle product queries. Fluent English and Hindi.',                 'business', false)
) as v(company, title, location, days_ago, apply_link, description, track, is_direct_ats)
on conflict do nothing;
