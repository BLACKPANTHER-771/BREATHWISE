-- ==============================================================================
-- BreatheWise Migration 4: Stage 3C Data Integrity & Least-Privilege Safeguards
-- File: supabase/migrations/20261123000004_stage3c_integrity.sql
-- Description: Enforces database-level uniqueness on impact ledger (preventing race
--              conditions under concurrent requests) and recommendation feedback
--              (enabling idempotent upserts and updates), paired with strict
--              least-privilege table grants and Asia/Kolkata date default.
--
-- PRE-EXECUTION REQUIREMENT:
-- Execute the read-only preflight queries provided in Section 3 of the audit report
-- to verify that no duplicate rows exist and index names are available.
-- ==============================================================================

-- 1. Ensure action_date defaults to Asia/Kolkata calendar date and is NOT NULL
-- Overrides UTC server default so raw SQL inserts align with Indian Standard Time.
ALTER TABLE public.impact_ledger 
  ALTER COLUMN action_date SET DEFAULT (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

ALTER TABLE public.impact_ledger 
  ALTER COLUMN action_date SET NOT NULL;

-- 2. Catalog-based validation of existing indexes to prevent silent acceptance of mismatched definitions
DO $$
DECLARE
  r RECORD;
BEGIN
  -- ── Check uq_impact_user_action_date ──────────────────────────────────────
  SELECT 
    c.relname AS index_name,
    t.relname AS table_name,
    am.amname AS access_method,
    i.indisunique,
    i.indisvalid,
    i.indisready,
    (i.indpred IS NULL) AS is_not_partial,
    (i.indexprs IS NULL) AS is_not_expression,
    (i.indnkeyatts = i.indnatts) AS has_no_include,
    ARRAY(
      SELECT a.attname::text
      FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord)
      JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
      ORDER BY k.ord
    ) AS key_columns
  INTO r
  FROM pg_index i
  JOIN pg_class c ON c.oid = i.indexrelid
  JOIN pg_class t ON t.oid = i.indrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_am am ON am.oid = c.relam
  WHERE n.nspname = 'public' AND c.relname = 'uq_impact_user_action_date';

  IF FOUND THEN
    IF r.table_name <> 'impact_ledger' THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_impact_user_action_date is on table %, expected impact_ledger.', r.table_name;
    END IF;
    IF r.access_method <> 'btree' THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_impact_user_action_date access method is %, expected btree.', r.access_method;
    END IF;
    IF NOT r.indisunique THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_impact_user_action_date is NOT unique (indisunique = false).';
    END IF;
    IF NOT (r.indisvalid AND r.indisready) THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_impact_user_action_date is invalid or not ready (indisvalid=%, indisready=%).', r.indisvalid, r.indisready;
    END IF;
    IF NOT r.is_not_partial THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_impact_user_action_date has a partial predicate (indpred IS NOT NULL).';
    END IF;
    IF NOT r.is_not_expression THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_impact_user_action_date contains expression-based keys (indexprs IS NOT NULL).';
    END IF;
    IF NOT r.has_no_include THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_impact_user_action_date has unexpected non-key INCLUDE columns.';
    END IF;
    IF r.key_columns <> ARRAY['user_id', 'action_type', 'action_date'] THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_impact_user_action_date key columns are %, expected {user_id, action_type, action_date}.', r.key_columns;
    END IF;
    RAISE NOTICE 'Index uq_impact_user_action_date exists with verified catalog definition.';
  END IF;

  -- ── Check uq_feedback_user_recommendation ─────────────────────────────────
  SELECT 
    c.relname AS index_name,
    t.relname AS table_name,
    am.amname AS access_method,
    i.indisunique,
    i.indisvalid,
    i.indisready,
    (i.indpred IS NULL) AS is_not_partial,
    (i.indexprs IS NULL) AS is_not_expression,
    (i.indnkeyatts = i.indnatts) AS has_no_include,
    ARRAY(
      SELECT a.attname::text
      FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord)
      JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
      ORDER BY k.ord
    ) AS key_columns
  INTO r
  FROM pg_index i
  JOIN pg_class c ON c.oid = i.indexrelid
  JOIN pg_class t ON t.oid = i.indrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_am am ON am.oid = c.relam
  WHERE n.nspname = 'public' AND c.relname = 'uq_feedback_user_recommendation';

  IF FOUND THEN
    IF r.table_name <> 'recommendation_feedback' THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_feedback_user_recommendation is on table %, expected recommendation_feedback.', r.table_name;
    END IF;
    IF r.access_method <> 'btree' THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_feedback_user_recommendation access method is %, expected btree.', r.access_method;
    END IF;
    IF NOT r.indisunique THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_feedback_user_recommendation is NOT unique (indisunique = false).';
    END IF;
    IF NOT (r.indisvalid AND r.indisready) THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_feedback_user_recommendation is invalid or not ready (indisvalid=%, indisready=%).', r.indisvalid, r.indisready;
    END IF;
    IF NOT r.is_not_partial THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_feedback_user_recommendation has a partial predicate (indpred IS NOT NULL).';
    END IF;
    IF NOT r.is_not_expression THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_feedback_user_recommendation contains expression-based keys (indexprs IS NOT NULL).';
    END IF;
    IF NOT r.has_no_include THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_feedback_user_recommendation has unexpected non-key INCLUDE columns.';
    END IF;
    IF r.key_columns <> ARRAY['user_id', 'recommendation_id'] THEN
      RAISE EXCEPTION 'CATALOG PRE-CHECK FAILED: Index uq_feedback_user_recommendation key columns are %, expected {user_id, recommendation_id}.', r.key_columns;
    END IF;
    RAISE NOTICE 'Index uq_feedback_user_recommendation exists with verified catalog definition.';
  END IF;
END $$;

-- 3. Create unique indexes idempotently
-- Prevents duplicate actions logged on the same calendar day across concurrent requests or retries.
CREATE UNIQUE INDEX IF NOT EXISTS uq_impact_user_action_date 
ON public.impact_ledger(user_id, action_type, action_date);

-- Allows users to update their existing feedback without accumulating conflicting duplicate rows.
CREATE UNIQUE INDEX IF NOT EXISTS uq_feedback_user_recommendation 
ON public.recommendation_feedback(user_id, recommendation_id);

-- 4. Least-Privilege Permission Grants
-- Explicitly revoke all privileges from PUBLIC (pseudo-role), anon, and authenticated
-- to eliminate inherited table privileges and strip dangerous TRUNCATE/TRIGGER operations.
REVOKE ALL ON public.impact_ledger FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.recommendation_feedback FROM PUBLIC, anon, authenticated;

-- Grant strictly the minimal operations required by application features:
-- impact_ledger: Users log actions (INSERT) and view their history (SELECT).
-- recommendation_feedback: Users view (SELECT), submit (INSERT), and update (UPDATE) feedback.
GRANT SELECT, INSERT ON public.impact_ledger TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.recommendation_feedback TO authenticated;
