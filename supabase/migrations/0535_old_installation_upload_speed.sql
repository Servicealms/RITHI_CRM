-- ===========================================================================
-- 0535 — THE OLD INSTALLATION UPLOAD FINISHES INSIDE THE TIMEOUT.
--
--   Reported 2026-12-10 on the first live load of the AppSheet installation
--   export: "canceling statement due to statement timeout (row ~2)".
--
-- After each row is saved, old_installation_to_product() (0530) looks up the
-- machine's sale period with
--     lower(btrim(product)) || '|' || lower(btrim(serial)) = new.machine_key
-- -- one string built from two columns, which the two-column index on
-- sale_items (sale_items_machine_expr_idx) cannot serve, so every row read the
-- whole sale register. Measured on 20,000 sale lines: 9 ms a row, 4.6 s for a
-- 500-row batch here and past the server's 8 s limit live; the same lookup
-- written as two equalities uses the index and takes under 0.01 ms.
--
-- Same rule, same result: the product and serial compared trimmed and
-- case-blind, exactly as machine_key is made.
-- ===========================================================================

create or replace function public.old_installation_to_product()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if tg_op = 'UPDATE' and (old.product_name, old.serial) is distinct from (new.product_name, new.serial) then
    perform public.sync_product_machine(old.product_name, old.serial);
  end if;
  perform public.sync_product_machine(new.product_name, new.serial);
  select x.warranty_start, x.warranty_end into p from public.products x where x.machine_key = new.machine_key;
  update public.old_installation_details w
     set warranty_start = p.warranty_start,
         warranty_end   = p.warranty_end,
         period_months  = (select coalesce(i.warranty_months, h.warranty_months, i.warranty_years * 12, h.warranty_years * 12)
                             from public.sale_items i left join public.sale_entries h on h.sa_number = i.sa_number
                            where lower(btrim(coalesce(i.product_name, ''))) = lower(btrim(coalesce(new.product_name, '')))
                              and lower(btrim(coalesce(i.serial_number, ''))) = lower(btrim(coalesce(new.serial, '')))
                            order by coalesce(i.warranty_end, h.warranty_end) desc nulls last, i.id desc limit 1)
   where w.id = new.id
     and ((w.warranty_start, w.warranty_end) is distinct from (p.warranty_start, p.warranty_end)
          or w.period_months is null);
  return null;
end $$;
revoke execute on function public.old_installation_to_product() from public, anon, authenticated;
