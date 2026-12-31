-- ===========================================================================
-- 0563 · UNDO A STOCK OUT (the user, 2026-12-31): "I would like to have
-- provision for Admin to Re-trace / Undo a Stock Out.. when that happen, it
-- needs to go back to it's previous state and then remove it from DC,
-- Declaration and add a note to the SO - that admin removed so and so spare
-- from stock out. Add this action to role and access and by default only for
-- Super Admins and Admins".
--
-- undo_stock_out(stock out, dispatch line ids, reason) -- one spare, several or
-- all of one stock out, whole or not at all:
--   * the dispatch line goes, and with it the spare on the DC, the Declaration,
--     the Stock Out list, the dispatch report and the engineer's hand stock --
--     every one of them reads spare_dispatch_lines, so nothing else is edited;
--   * the request line returns to Stores (Pending Dispatch) for the quantity
--     that came back, its approvals untouched. Where another stock out still
--     carries part of it, the line keeps that shipment;
--   * a row in spare_stock_out_removals says who took what off which stock
--     out, when and why: the note on the SO, and the retained record of a line
--     that no longer exists (quality records are never lost). Nobody writes,
--     changes or deletes one except this function.
-- The stock out number is never reused, even when every spare is removed.
--
-- WHAT IT REFUSES, each in words: no reason; a spare not on that stock out; one
-- the engineer has ACKNOWLEDGED (it arrived -- it comes back as a Material
-- Return); one whose removal would leave the engineer below zero, because the
-- part has been used or moved on; and a stock out inside a closed stock period.
--
-- stock_out.undo IS GRANTED TO NO ROLE HERE. has_perm() answers yes for an
-- administrator and a super admin, which is the default asked for; anybody
-- else is a tick on Roles & Permissions. It also needs spare.dispatch, because
-- it moves the same columns a dispatch does and the line guards ask for it.
-- ===========================================================================

create table if not exists public.spare_stock_out_removals (
  id               bigint generated always as identity primary key,
  stock_out_no     text not null,
  dispatch_line_id bigint not null unique,      -- the line that was removed
  line_id          bigint not null,             -- the request line it went back to
  line_uid         text not null default '',
  request_uid      text not null default '',
  or_no            text not null default '',
  part             text not null default '',
  qty              numeric not null default 0,
  refurbished      boolean not null default false,
  engineer         text not null default '',
  party_name       text not null default '',
  ucn              text not null default '',
  dispatched_at    timestamptz,
  dispatched_by    text not null default '',
  reason           text not null,
  removed_by       text not null default '',
  removed_by_id    uuid,
  removed_at       timestamptz not null default now(),
  created_at       timestamptz not null default now()
);
create index if not exists spare_stock_out_removals_so_idx on public.spare_stock_out_removals (stock_out_no);

alter table public.spare_stock_out_removals enable row level security;
revoke all on public.spare_stock_out_removals from public, anon, authenticated;
grant select on public.spare_stock_out_removals to authenticated;
-- Whoever may see the stock out may see what was taken off it.
drop policy if exists ssor_read on public.spare_stock_out_removals;
create policy ssor_read on public.spare_stock_out_removals for select
  using (exists (select 1 from public.spare_dispatches d where d.uid = stock_out_no));
do $$ begin
  if to_regprocedure('public.sys_columns_attach(regclass)') is not null then
    perform public.sys_columns_attach('public.spare_stock_out_removals'::regclass);
  end if;
end $$;

-- A LINE LEAVES A STOCK OUT THROUGH THE UNDO ONLY. sdl_write is FOR ALL, so
-- anybody holding spare.dispatch could delete the line through the API: off the
-- challan with no note, the request still reading Dispatched. SECURITY INVOKER
-- on purpose -- inside undo_stock_out() current_user is its owner, while a
-- direct API delete is 'authenticated'.
create or replace function public.stock_out_line_leaves_by_undo()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    raise exception 'A spare is taken off a stock out with Undo on the Stock Out page, which returns it to Stores and records who removed it.'
      using errcode = '42501';
  end if;
  return old;
end $$;
drop trigger if exists stock_out_line_leaves_by_undo on public.spare_dispatch_lines;
create trigger stock_out_line_leaves_by_undo before delete on public.spare_dispatch_lines
  for each row execute function public.stock_out_line_leaves_by_undo();

create or replace function public.undo_stock_out(p_stock_out text, p_line_ids bigint[], p_reason text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  head     public.spare_dispatches;
  r        record;
  last     record;
  v_ids    bigint[];
  v_reason text := btrim(coalesce(p_reason, ''));
  v_me     text := coalesce(public.my_display_name(), '');
  v_left   numeric;
  v_before numeric;
  v_after  numeric;
  v_uid    uuid;
  n        integer := 0;
begin
  if not coalesce(public.has_perm('stock_out.undo'), false) then
    raise exception 'Undoing a stock out needs "Undo a stock out" on Roles & Permissions.' using errcode = '42501';
  end if;
  if not coalesce(public.has_perm('spare.dispatch'), false) then
    raise exception 'Undoing a stock out also needs the Dispatch permission, because it returns the spare to Stores.' using errcode = '42501';
  end if;
  if v_reason = '' then
    raise exception 'Say why the spare is being removed from the stock out.' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(p_line_ids) x where x is not null;
  if cardinality(v_ids) = 0 then
    raise exception 'Pick at least one spare to remove.' using errcode = '22023';
  end if;

  select * into head from public.spare_dispatches d where d.uid = btrim(coalesce(p_stock_out, '')) for update;
  if not found then
    raise exception 'Stock out % was not found.', p_stock_out using errcode = 'P0002';
  end if;
  if head.dispatched_at < public.handstock_cutoff() then
    raise exception 'Stock out % is inside a stock period that has been closed, so it cannot be undone.', head.uid using errcode = '22023';
  end if;
  -- Locked in one order, so two people undoing at once cannot both take a line.
  perform 1 from public.spare_dispatch_lines dl
    where dl.dispatch_uid = head.uid and dl.id = any (v_ids) order by dl.id for update;
  get diagnostics n = row_count;
  if n <> cardinality(v_ids) then
    raise exception 'Only % of the % spares picked are still on stock out % -- refresh and try again.', n, cardinality(v_ids), head.uid using errcode = '22023';
  end if;
  n := 0;

  for r in
    select dl.id, dl.line_id, dl.line_uid, dl.part, dl.qty, dl.refurbished,
           dl.received_at as sent_received_at, l.received_at as line_received_at,
           l.request_uid, rq.or_no, rq.engineer, rq.engineer_email, rq.party_name, rq.ucn
      from public.spare_dispatch_lines dl
      join public.spare_request_lines l on l.id = dl.line_id
      join public.spare_requests rq on rq.uid = l.request_uid
     where dl.dispatch_uid = head.uid and dl.id = any (v_ids)
     order by dl.id
       for update of l
  loop
    if r.sent_received_at is not null or r.line_received_at is not null then
      raise exception '% has been acknowledged as received by the engineer, so it cannot be undone -- bring it back with a Material Return.', r.part using errcode = '22023';
    end if;

    select coalesce(sum(b.on_hand), 0) into v_before from public.handstock_balance b
     where b.engineer_key = public.handstock_key(r.engineer) and b.part_code = public.part_code(r.part);

    insert into public.spare_stock_out_removals
      (stock_out_no, dispatch_line_id, line_id, line_uid, request_uid, or_no, part, qty, refurbished,
       engineer, party_name, ucn, dispatched_at, dispatched_by, reason, removed_by, removed_by_id)
    values
      (head.uid, r.id, r.line_id, coalesce(r.line_uid, ''), r.request_uid, coalesce(r.or_no, ''),
       coalesce(r.part, ''), r.qty, r.refurbished, coalesce(head.engineer, ''), coalesce(r.party_name, ''),
       coalesce(r.ucn, ''), head.dispatched_at, coalesce(head.dispatched_by, ''), v_reason, v_me, auth.uid());

    delete from public.spare_dispatch_lines dl where dl.id = r.id;

    -- What other stock outs still carry of this line, and the latest of them.
    select coalesce(sum(dl.qty), 0) into v_left
      from public.spare_dispatch_lines dl where dl.line_id = r.line_id;
    select d.courier, d.remarks, d.dispatched_by, d.dispatched_at into last
      from public.spare_dispatch_lines dl join public.spare_dispatches d on d.uid = dl.dispatch_uid
     where dl.line_id = r.line_id order by d.dispatched_at desc, d.id desc limit 1;

    -- Back to waiting at Stores: the state the dispatch found it in. The stock
    -- out number, DC and link are set only on a line sent in full, and this one
    -- no longer is. The approvals are not touched.
    update public.spare_request_lines l
       set dispatched_qty   = v_left,
           stores_status    = 'Pending',
           dc_number        = null,
           dispatch_uid     = null,
           stock_out_no     = null,
           courier          = last.courier,
           dispatch_remarks = last.remarks,
           dispatched_by    = last.dispatched_by,
           dispatched_at    = last.dispatched_at
     where l.id = r.line_id;

    select coalesce(sum(b.on_hand), 0) into v_after from public.handstock_balance b
     where b.engineer_key = public.handstock_key(r.engineer) and b.part_code = public.part_code(r.part);
    if v_after < 0 and v_after < v_before then
      raise exception '% would be left with % of % -- the part has already been used or moved on, so the stock out cannot be undone.',
        btrim(r.engineer), v_after, public.part_code(r.part) using errcode = '23514';
    end if;

    -- The engineer was told it was on its way; they are told it is not.
    v_uid := public.notify_resolve_uid(r.engineer_email, r.engineer);
    if v_uid is not null then
      insert into public.notifications (recipient_id, recipient_email, kind, title, body, link)
      values (v_uid, coalesce(r.engineer_email, ''), 'spare_stock_out_undone', 'Spare removed from a stock out',
              concat_ws(' · ', nullif(r.part, ''), head.uid, nullif(r.or_no, ''), 'back with Stores'), '/spare-requests');
    end if;
    n := n + 1;
  end loop;

  update public.spare_dispatches d
     set line_count = (select count(*) from public.spare_dispatch_lines x where x.dispatch_uid = d.uid),
         total_qty  = (select coalesce(sum(x.qty), 0) from public.spare_dispatch_lines x where x.dispatch_uid = d.uid)
   where d.uid = head.uid;
  return n;
end $$;
revoke all on function public.undo_stock_out(text, bigint[], text) from public, anon;
grant execute on function public.undo_stock_out(text, bigint[], text) to authenticated;
revoke execute on function public.stock_out_line_leaves_by_undo() from public, anon, authenticated;
