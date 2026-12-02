-- READ-ONLY. Can each FFR's raiser be found, to print their signature?
-- Counts only (no names): FFRs linked to a login, FFRs with only a name, how
-- many of those names match exactly one profile (full name, case and spaces
-- ignored), match several, or match none; and how many matched raisers have a
-- saved signature.
with f as (
  select distinct on (ffr_no) ffr_no, raised_by, btrim(coalesce(raised_by_name, '')) as nm
    from public.field_failure_reports order by ffr_no
), m as (
  select f.*, (select count(*) from public.profiles p where lower(btrim(coalesce(p.full_name, ''))) = lower(f.nm) and f.nm <> '') as hits,
         (select p.id from public.profiles p where lower(btrim(coalesce(p.full_name, ''))) = lower(f.nm) and f.nm <> '' limit 1) as pid
    from f
)
select count(*) as ffrs,
       count(*) filter (where raised_by is not null) as linked_to_login,
       count(*) filter (where raised_by is not null and exists (select 1 from public.user_signatures s where s.user_id = m.raised_by and btrim(s.signature) <> '')) as linked_with_signature,
       count(*) filter (where raised_by is null and nm = '') as no_raiser_at_all,
       count(*) filter (where raised_by is null and nm <> '' and hits = 1) as name_matches_one,
       count(*) filter (where raised_by is null and nm <> '' and hits = 1
                          and exists (select 1 from public.user_signatures s where s.user_id = m.pid and btrim(s.signature) <> '')) as name_matches_one_with_signature,
       count(*) filter (where raised_by is null and nm <> '' and hits > 1) as name_matches_several,
       count(*) filter (where raised_by is null and nm <> '' and hits = 0) as name_matches_none
  from m;
