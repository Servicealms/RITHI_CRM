-- ===========================================================================
-- 0527  "REGISTERED" READS "UNATTENDED" IN THE DCCR CALL STATUS (2026-12-03).
--
-- The user: "There is something called as Registered in call status, change
-- that to Unattended".
--
-- 'Registered' is the status a call is given when it is logged (0001's default,
-- 0083, 0097, 0406); it means no visit has been filed, which everywhere else
-- reads Unattended (a call is Unattended only while it has no visit). So
-- `call_status` (0526) maps it: Cancelled first, then the latest visit's
-- status, then the call's own -- 'Registered' (any case, trimmed) as
-- 'Unattended'. Only this column's expression changes; same columns, same
-- order; the stored call status is not touched. Still security_invoker.
-- ===========================================================================

create or replace view public.field_call_review as
 SELECT c.id,
    c.ucn,
    c.call_number,
    c.reg_date,
    c.complaint_date,
    c.party_name,
    c.city,
    c.state,
    c.product_name,
    c.serial,
    c.item_status,
    c.call_type,
    c.standard_complaint,
    c.complaint_reported,
    c.allocated_to,
    c.allocated_to_email,
    c.warranty_number,
    c.warranty_start,
    c.status,
    c.open_state,
    c.last_status,
    c.last_visit_at,
    age.age_days,
    failure_age_group(age.age_days) AS age_group,
    COALESCE(h.visit_details, ''::text) AS visit_details,
    COALESCE(h.visit_count, (0)::bigint) AS visit_count,
    COALESCE(v.sw_version, ''::text) AS sw_version,
    COALESCE(v.observation, ''::text) AS observation,
    COALESCE(v.job_done, ''::text) AS job_done,
    COALESCE(v.pending_reason, ''::text) AS pending_reason,
    COALESCE(v.visit_engineer, ''::text) AS visit_engineer,
    COALESCE(sp.spares_consumed, ''::text) AS spares_consumed,
    COALESCE(sp.spares_count, (0)::bigint) AS spares_count,
    c.public_health_threat,
    c.death,
    c.serious_incident,
    c.reg_date AS review1_at,
    ((btrim(COALESCE(c.public_health_threat, ''::text)) <> ''::text) AND (btrim(COALESCE(c.death, ''::text)) <> ''::text) AND (btrim(COALESCE(c.serious_incident, ''::text)) <> ''::text)) AS review1_done,
    COALESCE(r.risk_to_patient, ''::text) AS risk_to_patient,
    COALESCE(r.warranty_failure, ''::text) AS warranty_failure,
    COALESCE(r.frequent_failure, ''::text) AS frequent_failure,
    r.review2_at,
    COALESCE(r.review2_by, ''::text) AS review2_by,
    COALESCE(r.review2_done, false) AS review2_done,
    COALESCE(r.complaint_grouping, ''::text) AS complaint_grouping,
    COALESCE(r.root_cause_keyword, ''::text) AS root_cause_keyword,
    COALESCE(r.spare_category, ''::text) AS spare_category,
    COALESCE(r.service_observation, ''::text) AS service_observation,
    r.review3_at,
    COALESCE(r.review3_by, ''::text) AS review3_by,
    COALESCE(r.review3_done, false) AS review3_done,
    COALESCE(r.any_potential_effect, ''::text) AS any_potential_effect,
    COALESCE(r.action_taken, ''::text) AS action_taken,
        CASE
            WHEN (NOT ((btrim(COALESCE(c.public_health_threat, ''::text)) <> ''::text) AND (btrim(COALESCE(c.death, ''::text)) <> ''::text) AND (btrim(COALESCE(c.serious_incident, ''::text)) <> ''::text))) THEN 'Review 1 Pending'::text
            WHEN (NOT COALESCE(r.review2_done, false)) THEN 'Review 2 Pending'::text
            WHEN (NOT COALESCE(r.review3_done, false)) THEN 'Review 3 Pending'::text
            ELSE 'Review Completed'::text
        END AS review_status,
    COALESCE(NULLIF(btrim(r.actual_product), ''::text), ''::text) AS actual_product,
    COALESCE(NULLIF(btrim(r.actual_product), ''::text), c.product_name) AS live_product_name,
    (COALESCE(NULLIF(btrim(r.actual_product), ''::text), c.product_name) IS DISTINCT FROM c.product_name) AS live_product_changed,
    COALESCE(NULLIF(btrim(COALESCE(r.imported_updated_by, ''::text)), ''::text), call_registrant_email(c.actual_created_by)) AS dccr_updated_by,
    COALESCE(r.imported_updated_date, c.reg_date) AS dccr_updated_date,
    CASE
            WHEN (c.cancelled_at IS NOT NULL) THEN 'Cancelled'::text
            WHEN (NULLIF(c.last_status, ''::text) IS NOT NULL) THEN c.last_status
            WHEN (lower(btrim(COALESCE(c.status, ''::text))) = 'registered'::text) THEN 'Unattended'::text
            ELSE COALESCE(c.status, ''::text)
        END AS call_status
   FROM (((((public.dccr_calls c
     LEFT JOIN call_reviews r ON ((r.ucn = c.ucn)))
     LEFT JOIN LATERAL ( SELECT (COALESCE(c.complaint_date, c.reg_date) - c.warranty_start) AS age_days) age ON (true))
     LEFT JOIN LATERAL ( SELECT NULLIF(btrim(COALESCE((rp.data ->> 'Software Version'::text), ''::text)), ''::text) AS sw_version,
            NULLIF(btrim(COALESCE((rp.data ->> 'Complaint Observation'::text), ''::text)), ''::text) AS observation,
            NULLIF(btrim(COALESCE((rp.data ->> 'Job Done'::text), ''::text)), ''::text) AS job_done,
            NULLIF(btrim(COALESCE(rp.pending_reason, ''::text)), ''::text) AS pending_reason,
            NULLIF(btrim(COALESCE(rp.engineer, ''::text)), ''::text) AS visit_engineer
           FROM reports rp
          WHERE (((btrim(COALESCE(c.call_number, ''::text)) <> ''::text) AND (rp.call_number = c.call_number)) OR ((btrim(COALESCE(c.ucn, ''::text)) <> ''::text) AND (rp.ucn = c.ucn)))
          ORDER BY rp.updated_at DESC NULLS LAST, rp.id DESC
         LIMIT 1) v ON (true))
     LEFT JOIN LATERAL ( SELECT string_agg(((to_char(COALESCE(rp.visit_at, rp.updated_at), 'DD-Mon-YYYY'::text) || ' : '::text) || COALESCE(NULLIF(btrim(COALESCE((rp.data ->> 'Job Done'::text), ''::text)), ''::text), NULLIF(btrim(COALESCE((rp.data ->> 'Complaint Observation'::text), ''::text)), ''::text), ''::text)), '
'::text ORDER BY rp.visit_at DESC NULLS LAST, rp.id DESC) AS visit_details,
            count(*) AS visit_count
           FROM reports rp
          WHERE (((btrim(COALESCE(c.call_number, ''::text)) <> ''::text) AND (rp.call_number = c.call_number)) OR ((btrim(COALESCE(c.ucn, ''::text)) <> ''::text) AND (rp.ucn = c.ucn)))) h ON (true))
     LEFT JOIN LATERAL ( SELECT string_agg((btrim(s.part) ||
                CASE
                    WHEN (COALESCE(s.qty, (1)::numeric) = (1)::numeric) THEN ''::text
                    WHEN (s.qty = trunc(s.qty)) THEN (' x '::text || ((trunc(s.qty))::bigint)::text)
                    ELSE (' x '::text || TRIM(BOTH FROM to_char(s.qty, 'FM999999.999'::text)))
                END), ', '::text ORDER BY s.id) AS spares_consumed,
            count(*) AS spares_count
           FROM spare_consumption s
          WHERE ((btrim(COALESCE(s.part, ''::text)) <> ''::text) AND (((btrim(COALESCE(c.call_number, ''::text)) <> ''::text) AND (s.call_number = c.call_number)) OR ((btrim(COALESCE(c.ucn, ''::text)) <> ''::text) AND (s.ucn = c.ucn))))) sp ON (true));
alter view public.field_call_review set (security_invoker = on);
grant select on public.field_call_review to authenticated;

create or replace view public.field_call_review_summary as
 SELECT c.id,
    c.ucn,
    c.reg_date,
    c.product_name,
    c.allocated_to,
    c.party_name,
    c.serial,
    COALESCE(r.any_potential_effect, ''::text) AS any_potential_effect,
        CASE
            WHEN (NOT ((btrim(COALESCE(c.public_health_threat, ''::text)) <> ''::text) AND (btrim(COALESCE(c.death, ''::text)) <> ''::text) AND (btrim(COALESCE(c.serious_incident, ''::text)) <> ''::text))) THEN 'Review 1 Pending'::text
            WHEN (NOT COALESCE(r.review2_done, false)) THEN 'Review 2 Pending'::text
            WHEN (NOT COALESCE(r.review3_done, false)) THEN 'Review 3 Pending'::text
            ELSE 'Review Completed'::text
        END AS review_status,
    c.open_state,
    c.cancelled_at,
    c.call_number,
    c.standard_complaint,
    c.complaint_reported,
    COALESCE(r.complaint_grouping, ''::text) AS complaint_grouping,
    COALESCE(r.root_cause_keyword, ''::text) AS root_cause_keyword,
    c.call_type,
    CASE
            WHEN (c.cancelled_at IS NOT NULL) THEN 'Cancelled'::text
            WHEN (NULLIF(c.last_status, ''::text) IS NOT NULL) THEN c.last_status
            WHEN (lower(btrim(COALESCE(c.status, ''::text))) = 'registered'::text) THEN 'Unattended'::text
            ELSE COALESCE(c.status, ''::text)
        END AS call_status
   FROM (public.dccr_calls c
     LEFT JOIN call_reviews r ON ((r.ucn = c.ucn)));
alter view public.field_call_review_summary set (security_invoker = on);
grant select on public.field_call_review_summary to authenticated;
