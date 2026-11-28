-- READ-ONLY. How the three vigilance answers (Public Health Threat?, Death?,
-- Serious Incident?) are spelt on each call register, and how many PM calls
-- have each blank. Counts only (the workflow log is public).
select reg, field, coalesce(nullif(btrim(v), ''), '(blank)') as value, count(*) as n from (
            select 'field' reg, 'public_health_threat' field, public_health_threat v from public.field_calls
  union all select 'field', 'death', death from public.field_calls
  union all select 'field', 'serious_incident', serious_incident from public.field_calls
  union all select 'pm', 'public_health_threat', public_health_threat from public.pm_calls
  union all select 'pm', 'death', death from public.pm_calls
  union all select 'pm', 'serious_incident', serious_incident from public.pm_calls
  union all select 'install', 'public_health_threat', public_health_threat from public.installation_calls
) x group by 1, 2, 3 order by 1, 2, 4 desc;
