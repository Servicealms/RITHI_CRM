-- ===========================================================================
-- ONE SPELLING FOR A PM CALL'S TYPE: "P M VISIT" (the user, 2026-11-28: "Call
-- Type = PM should be made uniform to "P M VISIT" in all Places").
--
-- A PM call type had come in as "P M VISIT", "PM VISIT" and "PM" -- three
-- exports and two eras, and the PM Calls bulk upload still stamped "PM". The
-- registers recognise all three (callFamily() / call_table_for()), so nothing
-- was misfiled, but every count, filter and export that GROUPS by call type
-- split one kind of call into three.
--
-- THE RULE: a type that, in upper case with its spaces removed, IS "PM" or
-- "PMVISIT" is written "P M VISIT". EXACTLY those two, not callFamily()'s
-- "starts with PM": the live data also holds "P M VISIT & FIELD" (Call History
-- and Field Failure Reports, counted 2026-11-28 with
-- _pm_call_type_spellings.sql), a combined type that a starts-with rule would
-- have rewritten as a plain PM visit, losing the "& FIELD". It is left as it
-- is, and so is every field or installation type.
--
--   1. uniform_call_type(text) holds the rule.
--   2. a0_call_type_uniform, a BEFORE INSERT OR UPDATE OF call_type trigger,
--      on every table with a call_type column, so a new row or an upload in
--      any spelling is stored as "P M VISIT". Named a0_ to run FIRST among the
--      before-triggers, so every later trigger sees the uniform value.
--   3. the rows already stored are rewritten, once per table, where the
--      spelling differs. Only call_type changes.
-- Every table is guarded, so a project missing one (an older bundle) still runs.
-- call_history is partitioned by year: the trigger on it is cloned onto each
-- year's partition, and the UPDATE reaches them all. call_history_pre_split,
-- the copy kept from before that split, is left as it was taken.
-- ===========================================================================

create or replace function public.uniform_call_type(p text)
returns text language sql immutable as $$
  select case when replace(upper(coalesce(p, '')), ' ', '') in ('PM', 'PMVISIT') then 'P M VISIT' else p end
$$;

create or replace function public.call_type_uniform()
returns trigger language plpgsql as $$
begin
  new.call_type := public.uniform_call_type(new.call_type);
  return new;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['field_calls', 'installation_calls', 'pm_calls', 'call_requests',
                           'pending_registrations', 'feedback', 'field_failure_reports',
                           'call_history', 'dccr_history_import', 'dccr_call_history'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = t and column_name = 'call_type') then continue; end if;
    execute format('drop trigger if exists a0_call_type_uniform on public.%I', t);
    execute format('create trigger a0_call_type_uniform before insert or update of call_type on public.%I
                      for each row execute function public.call_type_uniform()', t);
    execute format('update public.%I set call_type = ''P M VISIT''
                     where replace(upper(coalesce(call_type, '''')), '' '', '''') in (''PM'', ''PMVISIT'')
                       and call_type is distinct from ''P M VISIT''', t);
  end loop;
end $$;
