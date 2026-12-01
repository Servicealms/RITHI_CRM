-- READ-ONLY. Audit Mode: is it on, and which page routes does the stored
-- "Hidden in Audit Mode" list hide (routes only -- no names, no emails).
select (select value from public.app_settings where key = 'audit_mode') as audit_mode,
       (select value::jsonb->'paths' from public.app_settings where key = 'audit_hidden') as hidden_paths,
       (select jsonb_array_length(value::jsonb->'keys') from public.app_settings where key = 'audit_hidden') as hidden_action_count;
