-- ===========================================================================
-- BETA EDIT ON SERVICE MANUALS TOO (the user, 2026-12-01: "I need beta edit in
-- service manuals as well").
--
-- 0356's save_service_notes() wrote Technical Notes only (kind = 'service_note').
-- The same grid now edits Service Manuals, so the one function takes both kinds
-- -- and still NO OTHER: a QMS document is a controlled record and is not
-- edited in a grid. Everything else is 0356 word for word: every row in the
-- batch is saved or none is, each needs a title and a link, it runs as the
-- caller (security invoker), so documents_update (docs.manage) decides, and a
-- row the caller may not write stops the whole batch rather than vanishing.
-- ===========================================================================
create or replace function public.save_service_notes(p_rows jsonb)
returns integer language plpgsql security invoker set search_path = public as $$
declare
  r     jsonb;
  v_id  bigint;
  v_n   integer := 0;
  v_hit integer;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'save_service_notes expects an array of documents' using errcode = '22023';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    v_id := nullif(r->>'id', '')::bigint;
    if v_id is null then
      raise exception 'A document in the batch has no id' using errcode = '22023';
    end if;
    if (r ? 'title' and btrim(coalesce(r->>'title', '')) = '')
       or (r ? 'url' and btrim(coalesce(r->>'url', '')) = '') then
      raise exception 'Document % needs a title and a link -- nothing was saved', v_id using errcode = '23514';
    end if;
    if r ? 'extra' and jsonb_typeof(r->'extra') is distinct from 'object' then
      raise exception 'Document %: extra must be an object', v_id using errcode = '22023';
    end if;

    update public.documents d set
      title          = case when r ? 'title'          then btrim(r->>'title')                          else d.title end,
      product        = case when r ? 'product'        then coalesce(r->>'product', '')                 else d.product end,
      doc_no         = case when r ? 'doc_no'         then coalesce(btrim(r->>'doc_no'), '')           else d.doc_no end,
      revision       = case when r ? 'revision'       then coalesce(btrim(r->>'revision'), '')         else d.revision end,
      effective_date = case when r ? 'effective_date' then nullif(r->>'effective_date', '')::date      else d.effective_date end,
      dated          = case when r ? 'dated'          then nullif(r->>'dated', '')::date               else d.dated end,
      tags           = case when r ? 'tags'           then coalesce(btrim(r->>'tags'), '')             else d.tags end,
      notes          = case when r ? 'notes'          then coalesce(btrim(r->>'notes'), '')            else d.notes end,
      url            = case when r ? 'url'            then btrim(r->>'url')                            else d.url end,
      file_name      = case when r ? 'file_name'      then coalesce(btrim(r->>'file_name'), '')        else d.file_name end,
      extra          = case when r ? 'extra'          then r->'extra'                                  else d.extra end,
      updated_at     = now()
     where d.id = v_id and d.kind in ('service_note', 'service_manual');
    get diagnostics v_hit = row_count;
    if v_hit = 0 then
      raise exception 'Document % was not saved -- it no longer exists, is not a service manual or technical note, or your role may not edit it. Nothing in this batch was saved.', v_id
        using errcode = '42501';
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function public.save_service_notes(jsonb) from public, anon;
grant execute on function public.save_service_notes(jsonb) to authenticated;
