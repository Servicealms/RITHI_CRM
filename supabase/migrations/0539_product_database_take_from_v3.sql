-- ===========================================================================
-- 0539 — FIX THE PRODUCT DATABASE FROM 3.0, ONE COLUMN AT A TIME.
--
--   The user, 2026-12-10: "Can u update all Sold through information in
--   Product Database? I want to Fix one by One - 1 Column at a time."
--
-- product_database_take_from_v3(field) copies 3.0's value into
-- public.products for every machine the comparison (0538) flags on THAT
-- field, and nothing else. Five fields can be taken, the ones the Product
-- Database STORES on products and nothing re-decides on save:
--   sold_through, warranty_number, warranty_start, warranty_end, pm_visits.
-- Not offered, and refused:
--   party_name  -- products_party_follows_owner() re-decides it from the sale
--                  and transfer on every write, so a copied value would not
--                  stay; a party mismatch is fixed in those registers.
--   contract_*, item_status -- not stored: the Product Database view works
--                  them out from the contracts that name the owner.
--
-- A BLANK IN 3.0 NEVER ERASES A VALUE. Where 3.0 has nothing for the field,
-- the Product Database keeps what it has and the machine is counted as
-- skipped -- 3.0 having no record is not evidence the old value is wrong.
--
-- EVERY CHANGE IS LOGGED, value before and after, under one batch per run,
-- and product_database_undo_take(batch) puts the before values back (only
-- where the row still holds what the run wrote, so a later edit is never
-- undone). It works IN SLICES (p_limit rows a call, default 1500) so one
-- request stays well inside the API's statement timeout; the screen calls it
-- until nothing is left.
--
-- Permission: pd3.fix (Masters → Product Database 3.0). Administrators pass
-- has_perm() anyway; no role is given it by this migration.
-- ===========================================================================

create table if not exists public.product_database_fixes (
  id          bigserial primary key,
  batch       uuid not null,
  product_id  bigint not null,
  field       text not null,
  before      text,
  after       text,
  fixed_by    uuid default auth.uid(),
  fixed_at    timestamptz not null default now(),
  undone_at   timestamptz
);
create index if not exists product_database_fixes_batch on public.product_database_fixes (batch);
create index if not exists product_database_fixes_product on public.product_database_fixes (product_id);

alter table public.product_database_fixes enable row level security;
revoke all on public.product_database_fixes from public, anon, authenticated;
drop policy if exists pd_fixes_read on public.product_database_fixes;
create policy pd_fixes_read on public.product_database_fixes for select
  using ((select public.product_database_3_reader_ok()));
grant select on public.product_database_fixes to authenticated;
do $$ begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.product_database_fixes'::regclass);
  end if;
end $$;

-- ---- take 3.0's value for one field -----------------------------------------
create or replace function public.product_database_take_from_v3(
  p_field text, p_batch uuid default null, p_limit integer default 1500)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b    uuid := coalesce(p_batch, gen_random_uuid());
  lim  integer := least(greatest(coalesce(p_limit, 1500), 1), 5000);
  done integer := 0;
  left_ integer;
  blank integer;
begin
  if not (public.has_perm('pd3.fix') or public.is_admin()) then
    raise exception 'Your role does not have permission to fix the Product Database from 3.0 (pd3.fix).'
      using errcode = '42501';
  end if;
  if p_field is null or p_field not in ('sold_through', 'warranty_number', 'warranty_start', 'warranty_end', 'pm_visits') then
    raise exception 'The Product Database cannot take "%" from 3.0: only Sold through, Warranty no., Warranty from, Warranty to and PM visits are stored there.', p_field
      using errcode = '22023';
  end if;

  -- Each kind of value read and written in its own type, the rest identical.
  execute format($q$
    with c as (
      select r.pd_id, (r.pd_%1$s)::text as bef, r.v3_%1$s as val
        from public.product_database_compare_rows() r
       where r.%1$s_differs and r.pd_id is not null and r.v3_%1$s is not null
         and btrim(r.v3_%1$s::text) <> ''
       order by r.pd_id
       limit %2$s),
    u as (
      update public.products p set %1$s = c.val
        from c where p.id = c.pd_id
      returning p.id, c.bef, (p.%1$s)::text as aft)
    insert into public.product_database_fixes (batch, product_id, field, before, after)
    select %3$L::uuid, u.id, %1$L, u.bef, u.aft from u$q$, p_field, lim, b);
  get diagnostics done = row_count;

  execute format($q$
    select count(*) filter (where r.v3_%1$s is not null and btrim(r.v3_%1$s::text) <> ''),
           count(*) filter (where r.v3_%1$s is null or btrim(r.v3_%1$s::text) = '')
      from public.product_database_compare_rows() r
     where r.%1$s_differs and r.pd_id is not null$q$, p_field)
    into left_, blank;

  return jsonb_build_object('batch', b, 'field', p_field, 'updated', done,
                            'remaining', left_, 'skipped_blank_in_v3', blank);
end $$;

-- ---- undo one run -----------------------------------------------------------
create or replace function public.product_database_undo_take(p_batch uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f text; n integer := 0; m integer;
begin
  if not (public.has_perm('pd3.fix') or public.is_admin()) then
    raise exception 'Your role does not have permission to fix the Product Database from 3.0 (pd3.fix).'
      using errcode = '42501';
  end if;
  for f in select distinct field from public.product_database_fixes where batch = p_batch and undone_at is null loop
    execute format($q$
      with u as (
        update public.products p
           set %1$s = (x.before)::%2$s
          from public.product_database_fixes x
         where x.batch = %3$L::uuid and x.field = %1$L and x.undone_at is null
           and p.id = x.product_id
           and (p.%1$s)::text is not distinct from x.after
        returning x.id)
      update public.product_database_fixes x set undone_at = now()
        from u where x.id = u.id$q$,
      f, case when f in ('warranty_start', 'warranty_end') then 'date'
              when f = 'pm_visits' then 'integer' else 'text' end, p_batch);
    get diagnostics m = row_count;
    n := n + m;
  end loop;
  return jsonb_build_object('batch', p_batch, 'restored', n);
end $$;

revoke execute on function public.product_database_take_from_v3(text, uuid, integer) from public, anon;
revoke execute on function public.product_database_undo_take(uuid) from public, anon;
grant execute on function public.product_database_take_from_v3(text, uuid, integer) to authenticated;
grant execute on function public.product_database_undo_take(uuid) to authenticated;
