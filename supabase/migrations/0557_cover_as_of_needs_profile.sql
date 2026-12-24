-- ===========================================================================
-- 0557 -- A MACHINE'S COVER IS ANSWERED ONLY TO SOMEBODY WITH A PROFILE
--
-- Security scan, 2026-12-24 (F-17): call_cover_as_of() (0271) is an
-- owner-rights function that Refresh Product Details calls through
-- refresh_calls_product(), which runs as the caller -- so signed-in users must
-- keep EXECUTE on it. A signed-in login with NO profile could call it directly
-- with any model and serial and be told the machine's warranty and contract
-- numbers and dates: the install base, read one machine at a time -- the F-10
-- finding (0465) by another door. It now answers such a caller with no row.
-- The body is 0271's, read out of a database built from every migration; only
-- the caller test is new.
-- ===========================================================================
create or replace function public.call_cover_as_of(p_product text, p_serial text, p_date date)
 RETURNS TABLE(warranty_number text, warranty_start date, warranty_end date, contract_number text, contract_start date, contract_end date, contract_type text, item_status text, warranty_running boolean, contract_running boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k  text := public.machine_key(p_product, p_serial);
  d  date := coalesce(p_date, current_date);
  w  record;
  c  record;
  wr boolean := false;
  cr boolean := false;
begin
  -- 0557 (F-17): a machine's warranty and contract are not answered to an API
  -- caller with no profile. Inline test: see 0557_call_reqid_needs_profile.sql.
  if coalesce(current_setting('role', true), 'none') in ('anon', 'authenticated')
     and not exists (select 1 from public.profiles me where me.id = auth.uid()) then
    return;
  end if;
  if btrim(coalesce(p_serial, '')) = '' or btrim(coalesce(p_product, '')) = '' then
    return query select null::text, null::date, null::date, null::text, null::date, null::date, null::text,
                        'OGP'::text, false, false;
    return;
  end if;

  -- The warranty running on the date; else the last one that had ended.
  select s.sa_number, s.warranty_start, s.warranty_end into w
    from public.warranty_sale_details s
   where public.machine_key(s.product_name, s.serial_number) = k
     and coalesce(s.warranty_start, '-infinity'::date) <= d and s.warranty_end >= d
   order by s.warranty_start desc nulls last, s.warranty_end desc
   limit 1;
  if found then wr := true;
  else
    select s.sa_number, s.warranty_start, s.warranty_end into w
      from public.warranty_sale_details s
     where public.machine_key(s.product_name, s.serial_number) = k and s.warranty_end < d
     order by s.warranty_end desc, s.warranty_start desc nulls last
     limit 1;
  end if;

  -- The contract, the same way.
  select x.mc_number, x.contract_start, x.contract_end, x.contract_type into c
    from public.contract_details x
   where public.machine_key(x.product_name, x.serial_number) = k
     and coalesce(x.contract_start, '-infinity'::date) <= d and x.contract_end >= d
   order by x.contract_start desc nulls last, x.contract_end desc
   limit 1;
  if found then cr := true;
  else
    select x.mc_number, x.contract_start, x.contract_end, x.contract_type into c
      from public.contract_details x
     where public.machine_key(x.product_name, x.serial_number) = k and x.contract_end < d
     order by x.contract_end desc, x.contract_start desc nulls last
     limit 1;
  end if;

  return query select
    w.sa_number::text, w.warranty_start::date, w.warranty_end::date,
    c.mc_number::text, c.contract_start::date, c.contract_end::date, c.contract_type::text,
    case when wr then 'WGP'
         when cr then coalesce(public.contract_cover_code(c.contract_type), 'CONTRACT (TYPE NOT RECORDED)')
         else 'OGP' end,
    wr, cr;
end $function$;
revoke execute on function public.call_cover_as_of(text, text, date) from public, anon;
grant execute on function public.call_cover_as_of(text, text, date) to authenticated;
