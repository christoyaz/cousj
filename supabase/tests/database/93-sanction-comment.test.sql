-- B40: 20261224111000 re-commented admin_apply_sanction from 20261220150000's text, which dropped the sentence
-- 20261220190000 had added about the lock the function still takes (the test is from claude/project-thread-s5hqjk,
-- here with the seven arguments of 20261225300000).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(1);

select matches(
  obj_description('public.admin_apply_sanction(uuid,text,text,text,uuid[],uuid,text)'::regprocedure, 'pg_proc'),
  'A ban or a suspension locks the admin rows first and checks the actor''s standing again under the lock',
  'admin_apply_sanction: the comment still says how one admin stays active');

select * from finish();
rollback;
