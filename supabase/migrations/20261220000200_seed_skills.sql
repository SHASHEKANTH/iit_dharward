-- HI Skill · migration 3 · skill taxonomy (reference data, 32 skills)
-- Source: skills/taxonomy.csv from the PS3 mock kit. Skill names are generic reference
-- content, not personal data.

insert into public.skills (code, name, category) values
  ('S01', 'Python', 'Programming'),
  ('S02', 'JavaScript', 'Programming'),
  ('S03', 'HTML and CSS', 'Web'),
  ('S04', 'Git and version control', 'Tools'),
  ('S05', 'SQL', 'Data'),
  ('S06', 'Data structures', 'Programming'),
  ('S07', 'Debugging', 'Programming'),
  ('S08', 'APIs and JSON', 'Web'),
  ('S09', 'Software testing', 'Quality'),
  ('S10', 'Excel and spreadsheets', 'Data'),
  ('S11', 'Statistics basics', 'Data'),
  ('S12', 'Data cleaning', 'Data'),
  ('S13', 'Data visualisation', 'Data'),
  ('S14', 'Pandas', 'Data'),
  ('S15', 'Machine learning basics', 'Data'),
  ('S16', 'Written communication', 'Communication'),
  ('S17', 'Explaining ideas clearly', 'Communication'),
  ('S18', 'Teamwork', 'Communication'),
  ('S19', 'Time management', 'Communication'),
  ('S20', 'Networking basics', 'IT'),
  ('S21', 'Linux basics', 'IT'),
  ('S22', 'Cloud basics', 'IT'),
  ('S23', 'Troubleshooting', 'Support'),
  ('S24', 'Customer handling', 'Support'),
  ('S25', 'Ticketing tools', 'Support'),
  ('S26', 'Requirement gathering', 'Business'),
  ('S27', 'Process mapping', 'Business'),
  ('S28', 'Backend development', 'Programming'),
  ('S29', 'Frontend development', 'Web'),
  ('S30', 'Test case design', 'Quality'),
  ('S31', 'Attention to detail', 'Quality'),
  ('S32', 'Problem solving', 'Programming')
on conflict (code) do nothing;

insert into public.skill_aliases (skill_id, alias)
select s.id, v.alias from (values
  ('S02', 'JS'),
  ('S05', 'databases'),
  ('S06', 'DSA'),
  ('S14', 'dataframes'),
  ('S16', 'email writing')
) as v(code, alias) join public.skills s on s.code = v.code
on conflict do nothing;

insert into public.skill_prerequisites (skill_id, prerequisite_id)
select s.id, p.id from (values
  ('S06', 'S01'),
  ('S07', 'S01'),
  ('S08', 'S02'),
  ('S09', 'S01'),
  ('S12', 'S10'),
  ('S13', 'S10'),
  ('S14', 'S01'),
  ('S15', 'S01'),
  ('S15', 'S11'),
  ('S22', 'S20'),
  ('S24', 'S16'),
  ('S26', 'S16'),
  ('S26', 'S17'),
  ('S28', 'S01'),
  ('S28', 'S05'),
  ('S28', 'S08'),
  ('S29', 'S02'),
  ('S29', 'S03'),
  ('S30', 'S09')
) as v(code, pre)
join public.skills s on s.code = v.code
join public.skills p on p.code = v.pre
on conflict do nothing;
