-- ===========================================================================
-- 0525  THE DCCR REGISTER CAN BE FILTERED BY CALL TYPE (2026-12-03).
--
-- The user: "Add Call Type Filter, Add Current Call Status Filter".
--
-- The register's filter is applied to TWO reads: the rows (field_call_review,
-- which already carries call_type) and the counters / pick-lists
-- (field_call_review_summary, which did not). A filter only one of them can
-- answer makes the count fail and the header disagree with its own rows, so
-- the summary gains call_type -- APPENDED, since `create or replace view` can
-- only add columns at the end. 0397's definition otherwise unchanged; still
-- security_invoker.
-- ===========================================================================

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
    c.call_type
   FROM (public.dccr_calls c
     LEFT JOIN call_reviews r ON ((r.ucn = c.ucn)));
alter view public.field_call_review_summary set (security_invoker = on);
grant select on public.field_call_review_summary to authenticated;
