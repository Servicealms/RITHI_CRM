-- ===========================================================================
-- 0524  DCCR RECORDS HIDDEN WHILE AUDIT MODE IS ON (2026-12-03).
--
-- The user: "Give me an option to hide Certain Records in DCCR.. These should
-- not show in Audit Mode, The Bulk Select and Hide Selected option in DCCR and
-- Hide this Feature and the Selected records during Audit Mode ON".
--
--   1. `dccr_audit_hidden` -- the calls marked (by UCN), who marked them and
--      when. Readable only while Audit Mode is OFF, and only by somebody who
--      may mark them: during an audit even the list does not exist.
--   2. `set_dccr_audit_hidden(ucns, hidden)` -- the only way in or out, with
--      `review.audit_hide`, and refused while Audit Mode is ON (the feature is
--      hidden then, so a change made through the API is refused too).
--   3. `dccr_audit_hidden_ucns()` -- owner-rights (the table is not readable
--      during an audit): the marked UCNs while Audit Mode is ON, NOTHING
--      while it is off. Read once per query (an InitPlan), not per row.
--   4. `dccr_calls` -- the calls every DCCR view reads (0397) -- leaves out a
--      marked call while Audit Mode is ON. field_call_review and
--      field_call_review_summary read it, so the register, its counts, its
--      filters' choices and its export all lose the call together, and get
--      it back the moment Audit Mode is off. The call itself is untouched.
--      Same columns, same order; the one change is the WHERE.
-- ===========================================================================

create table if not exists public.dccr_audit_hidden (
  ucn        text primary key,
  hidden_by  uuid default auth.uid(),
  hidden_at  timestamptz not null default now()
);
alter table public.dccr_audit_hidden enable row level security;
drop policy if exists dccr_audit_hidden_read on public.dccr_audit_hidden;
create policy dccr_audit_hidden_read on public.dccr_audit_hidden for select
  using (not (select public.audit_mode()) and (select public.has_perm('review.audit_hide')));
revoke all on public.dccr_audit_hidden from anon;
revoke insert, update, delete on public.dccr_audit_hidden from authenticated;
grant select on public.dccr_audit_hidden to authenticated;

create or replace function public.set_dccr_audit_hidden(p_ucns text[], p_hidden boolean)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not coalesce(public.has_perm('review.audit_hide'), false) then
    raise exception 'Hiding DCCR records in Audit Mode needs the "Hide DCCR records in Audit Mode" right.' using errcode = '42501';
  end if;
  if coalesce(public.audit_mode(), false) then
    raise exception 'Not while Audit Mode is on -- turn it off to change which records it hides.' using errcode = '42501';
  end if;
  if p_hidden then
    insert into public.dccr_audit_hidden (ucn, hidden_by, hidden_at)
    select distinct btrim(u), auth.uid(), now() from unnest(coalesce(p_ucns, '{}')) u
     where coalesce(btrim(u), '') <> ''
    on conflict (ucn) do nothing;
  else
    delete from public.dccr_audit_hidden where ucn = any (select btrim(u) from unnest(coalesce(p_ucns, '{}')) u);
  end if;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.set_dccr_audit_hidden(text[], boolean) from public, anon;
grant execute on function public.set_dccr_audit_hidden(text[], boolean) to authenticated;

create or replace function public.dccr_audit_hidden_ucns()
returns text[] language sql stable security definer set search_path = public as $$
  select case when public.audit_mode()
              then coalesce((select array_agg(ucn) from public.dccr_audit_hidden), '{}')
              else '{}'::text[] end
$$;
-- dccr_calls is security_invoker, so the reader calls this and must hold
-- EXECUTE. What that costs, said plainly: while Audit Mode is ON somebody
-- signed in could call it through the API and get the marked UCNs -- the
-- numbers only, never a record, since every record of those calls is left out
-- of the DCCR. While Audit Mode is OFF it returns nothing. Nothing for the
-- public key.
revoke execute on function public.dccr_audit_hidden_ucns() from public, anon;
grant execute on function public.dccr_audit_hidden_ucns() to authenticated;

create or replace view public.dccr_calls as
select id, ucn, call_number, reg_date, complaint_date, party_name, city, state, product_name, serial, item_status, call_type, standard_complaint, complaint_reported, allocated_to, allocated_to_email, warranty_number, warranty_start, status, open_state, last_status, last_visit_at, public_health_threat, death, serious_incident, actual_created_by, cancelled_at from public.field_calls
 where not (ucn = any ((select public.dccr_audit_hidden_ucns())::text[]))
union all
select id, ucn, call_number, reg_date, complaint_date, party_name, city, state, product_name, serial, item_status, call_type, standard_complaint, complaint_reported, allocated_to, allocated_to_email, warranty_number, warranty_start, status, open_state, last_status, last_visit_at, public_health_threat, death, serious_incident, actual_created_by, cancelled_at from public.pm_calls p
 where exists (select 1 from public.call_reviews r where r.ucn = p.ucn)
   and not (p.ucn = any ((select public.dccr_audit_hidden_ucns())::text[]));
alter view public.dccr_calls set (security_invoker = on);
grant select on public.dccr_calls to authenticated;
comment on view public.dccr_calls is
  'The calls the DCCR reviews (0397): every Field call, and the PM calls that have a DCCR review -- less, while Audit Mode is on, the calls marked hidden for it (0524).';

do $$
begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.dccr_audit_hidden'::regclass);
  end if;
end $$;
