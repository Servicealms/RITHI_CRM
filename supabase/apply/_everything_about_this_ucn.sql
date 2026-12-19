-- ===========================================================================
-- EVERYTHING THE DATABASE HOLDS ABOUT ONE UCN   (read-only)
--
-- Asked 2026-12-19: "Can you check all the tables and tell me what are the
-- available details for this one? 25J03I0008". Run it in the Supabase SQL
-- editor with the UCN on the CHANGE ME line. It looks in EVERY table of the
-- public schema for a text column that carries a UCN -- any column whose name
-- has "ucn" in it, and inst_call, call_no, call_number -- matched whole,
-- ignoring case and surrounding spaces, and returns each matching row WHOLE,
-- as JSON: the call tables, Call History and DCCR History, the visits,
-- reviews, spare requests and consumption, feedback, FFRs, requests, the
-- Product Database (inst_call) and the rest. Partitions of Call History are
-- skipped (their parent is searched), so a row is listed once.
--
-- It is FOR THE SQL EDITOR ONLY: the rows carry customer names and contacts,
-- and the Actions logs are public. Row 0 echoes the UCN asked about; a last
-- row says when nothing was found. ONE result grid. Nothing is written.
-- ===========================================================================
with asked as (
  select btrim('CHANGE-ME') as ucn          -- <== CHANGE ME: the UCN to look for
),
cols as (
  select c.relname as tbl, a.attname as col
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p')
     and not c.relispartition
     and a.attnum > 0 and not a.attisdropped
     and a.atttypid in ('text'::regtype, 'varchar'::regtype)
     and (a.attname ilike '%ucn%' or a.attname in ('inst_call', 'call_no', 'call_number'))
),
found as (
  select k.tbl, k.col,
         replace(replace(replace(replace(replace(x.j::text,
           '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&apos;', ''''), '&amp;', '&')::jsonb as rec
    from cols k
    cross join asked q
    cross join lateral unnest(xpath('/table/row/j/text()',
      query_to_xml(format(
        'select to_jsonb(t)::text as j from public.%I t where upper(btrim(t.%I)) = upper(%L)',
        k.tbl, k.col, q.ucn), true, false, ''))) as x(j)
)
select "row", "table", matched_on, details from (
  select 0 as "row", '(asked)' as "table", (select ucn from asked) as matched_on, null::jsonb as details
  union all
  select (row_number() over (order by tbl, col))::int, tbl, col, rec from found
  union all
  select 9999, '(nothing found)', 'no table holds this UCN in a UCN column', null
   where not exists (select 1 from found)
) r
order by "row";
