-- ============================================================================
-- Migration: 023_auto_dispatch_db_native.sql
-- Smart scheduler: run auto-dispatch entirely inside Supabase, with ZERO
-- manual key/secret copying.
--
-- Why: 022 (pg_cron -> pg_net -> HTTPS endpoint) still needs two secrets
-- moved between dashboards by hand (Vercel SUPABASE_SERVICE_ROLE_KEY for
-- the endpoint's engine run, Vercel/Vault CRON_SECRET agreement). That
-- copy/paste is the fragile part. This migration removes the HTTP hop:
--
--   pg_cron (every minute, inside this database)
--     -> public.run_auto_dispatch_db()   (SECURITY DEFINER, no API access)
--          1. kill-switch check (automation_settings.enabled)
--          2. system_expire_unclaimed_trips()  (019/021 split-to-pool)
--          3. get_auto_dispatch_candidates()   (021 candidate kinds)
--          4. greedy clustering in PL/pgSQL (port of lib/delivery/
--             autoCluster.ts: same-zone, pin spread <= max_pin_km to
--             every member, cumulative COD <= 5000, shared-pickup
--             preference, at least one eligible rider)
--          5. system_create_delivery_trip() per cluster (016/021 checks)
--          6. lone/immediate/released singles + created trips are queued
--             in auto_dispatch_outbox for web-push delivery
--
-- No Vercel env vars, no Vault secret, no HTTP, no OSRM are involved in
-- the scheduled path, so it works even while the Vercel service-role key
-- is misconfigured. Trips get the standard 016 Haversine sequence.
--
-- Push delivery: rows in auto_dispatch_outbox are drained by the normal
-- TypeScript engine (runAutoDispatch) whenever it next runs successfully
-- (endpoint or Admin -> Run now, once SUPABASE_SERVICE_ROLE_KEY is valid):
-- eligible-rider push, outbox row stamped sent, single orders get
-- pool_notified_at stamped exactly as the TS path does. Until then riders
-- still see trips/orders in-app; only the push alert is deferred.
--
-- Also supersedes the 022 HTTP job if present (unscheduled below), writes
-- an automation_runs audit row for meaningful runs only (not once per
-- idle minute), and is fully idempotent.
--
-- Run after 021_auto_dispatch_safety.sql (022 not required). To stop:
--   SELECT cron.unschedule('auto-dispatch-db');
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ----------------------------------------------------------------------------
-- Push outbox: DB-native runs queue notifications here; the TS engine
-- drains unsent rows and sends them via sendPushToEligibleRiders().
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auto_dispatch_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CONSTRAINT auto_dispatch_outbox_kind_check CHECK (kind IN ('trip', 'single')),
  trip_id uuid REFERENCES public.delivery_trips (id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders (id) ON DELETE CASCADE,
  cod_snapshot numeric(10, 2) NOT NULL DEFAULT 0,
  order_numbers text NOT NULL DEFAULT '',
  zone_name text NOT NULL DEFAULT 'Zone',
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS auto_dispatch_outbox_single_pending
  ON public.auto_dispatch_outbox (order_id)
  WHERE kind = 'single' AND sent_at IS NULL AND order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS auto_dispatch_outbox_trip_pending
  ON public.auto_dispatch_outbox (trip_id)
  WHERE kind = 'trip' AND sent_at IS NULL AND trip_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_auto_dispatch_outbox_pending
  ON public.auto_dispatch_outbox (created_at)
  WHERE sent_at IS NULL;

ALTER TABLE public.auto_dispatch_outbox ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.auto_dispatch_outbox FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.auto_dispatch_outbox TO service_role;

COMMENT ON TABLE public.auto_dispatch_outbox IS
  'Push notifications queued by DB-native auto-dispatch (migration 023), drained by the TS engine. No API role access.';

-- ----------------------------------------------------------------------------
-- run_auto_dispatch_db (internal; pg_cron only): one full auto-dispatch
-- pass in SQL. Advisory-locked so a slow pass never overlaps the next
-- minute's. Returns a summary jsonb; never raises (errors are captured
-- in the summary and the audit row).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_auto_dispatch_db()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_settings public.automation_settings%ROWTYPE;
  v_summary jsonb;
  v_errors text[] := '{}'::text[];
  v_expire jsonb;
  v_candidates jsonb;
  v_candidates_count integer := 0;
  v_expired integer := 0;
  v_trips_created integer := 0;
  v_held integer := 0;
  v_singles_queued integer := 0;
  v_batch_ids uuid[] := '{}'::uuid[];
  v_used uuid[] := '{}'::uuid[];
  v_batch_singles uuid[] := '{}'::uuid[];
  v_direct_ids uuid[] := '{}'::uuid[];
  v_seed_id uuid;
  v_seed public.orders%ROWTYPE;
  v_cluster uuid[] := '{}'::uuid[];
  v_cluster_cod numeric(10, 2) := 0;
  v_joiner_id uuid;
  v_joiner_cod numeric(10, 2);
  v_eligible jsonb;
  v_trip_json jsonb;
  v_trip_id uuid;
  v_single_id uuid;
  v_single public.orders%ROWTYPE;
  v_zone_name text;
  v_order_numbers text;
  v_lock boolean := false;
BEGIN
  v_lock := pg_try_advisory_lock(hashtext('auto_dispatch_db'));
  IF NOT v_lock THEN
    RETURN jsonb_build_object('status', 'skipped', 'reason', 'already_running');
  END IF;

  BEGIN
    SELECT * INTO v_settings FROM public.automation_settings WHERE id = 1;

    IF NOT FOUND OR NOT v_settings.enabled THEN
      v_summary := jsonb_build_object('status', 'disabled', 'reason', 'disabled');
    ELSE
      -- 1) Expire stale unclaimed trips (orders split into the pool).
      v_expire := public.system_expire_unclaimed_trips(v_settings.unclaimed_expiry_minutes);
      v_expired := COALESCE((v_expire ->> 'expired_count')::integer, 0);

      -- 2) Candidates (021 kinds), then greedy clustering of batch rows.
      v_candidates := public.get_auto_dispatch_candidates();
      v_candidates_count := COALESCE(jsonb_array_length(v_candidates), 0);
      SELECT ARRAY(
        SELECT (e ->> 'id')::uuid
        FROM jsonb_array_elements(COALESCE(v_candidates, '[]'::jsonb)) AS e
        WHERE e ->> 'candidate_kind' = 'batch'
      ) INTO v_batch_ids;

      IF v_batch_ids IS NOT NULL AND cardinality(v_batch_ids) > 0 THEN
        FOREACH v_seed_id IN ARRAY v_batch_ids LOOP
          IF v_seed_id = ANY (v_used) THEN
            CONTINUE;
          END IF;

          SELECT * INTO v_seed FROM public.orders WHERE id = v_seed_id;
          IF NOT FOUND THEN
            CONTINUE;
          END IF;

          v_used := array_append(v_used, v_seed_id);
          v_cluster := ARRAY[v_seed_id];
          v_cluster_cod := v_seed.total_payable;

          IF v_seed.delivery_lat IS NOT NULL AND v_seed.delivery_lng IS NOT NULL THEN
            WHILE cardinality(v_cluster) < GREATEST(v_settings.max_orders, 2) LOOP
              SELECT o.id, o.total_payable INTO v_joiner_id, v_joiner_cod
              FROM public.orders AS o
              WHERE o.id = ANY (v_batch_ids)
                AND NOT (o.id = ANY (v_used))
                AND o.zone_id IS NOT DISTINCT FROM v_seed.zone_id
                AND o.status = 'ready_for_pickup'
                AND o.rider_id IS NULL AND o.trip_id IS NULL
                AND o.delivery_lat IS NOT NULL AND o.delivery_lng IS NOT NULL
                AND v_cluster_cod + o.total_payable <= 5000
                AND NOT EXISTS (
                  SELECT 1
                  FROM unnest(v_cluster) AS m(member_id)
                  JOIN public.orders AS mo ON mo.id = m.member_id
                  WHERE public.haversine_km(o.delivery_lat, o.delivery_lng, mo.delivery_lat, mo.delivery_lng) > v_settings.max_pin_km
                )
              ORDER BY
                (
                  SELECT COUNT(*)
                  FROM (
                    SELECT DISTINCT CASE WHEN t.source_type = 'own' THEN 'hub' ELSE 'supplier:' || t.supplier_id::text END AS k
                    FROM public.fulfillment_tasks AS t
                    WHERE t.order_id = o.id
                  ) AS mine
                  JOIN (
                    SELECT DISTINCT CASE WHEN t.source_type = 'own' THEN 'hub' ELSE 'supplier:' || t.supplier_id::text END AS k
                    FROM public.fulfillment_tasks AS t
                    WHERE t.order_id = ANY (v_cluster)
                  ) AS theirs ON theirs.k = mine.k
                ) DESC,
                public.haversine_km(o.delivery_lat, o.delivery_lng, v_seed.delivery_lat, v_seed.delivery_lng) ASC
              LIMIT 1;

              IF v_joiner_id IS NULL THEN
                EXIT;
              END IF;

              v_cluster := array_append(v_cluster, v_joiner_id);
              v_used := array_append(v_used, v_joiner_id);
              v_cluster_cod := v_cluster_cod + v_joiner_cod;
            END LOOP;
          END IF;

          IF cardinality(v_cluster) >= 2 THEN
            v_eligible := public.get_eligible_rider_ids_for_cod(v_cluster_cod);
            IF jsonb_array_length(v_eligible) = 0 THEN
              v_held := v_held + 1;
            ELSE
              BEGIN
                v_trip_json := public.system_create_delivery_trip(v_cluster);
                v_trip_id := (v_trip_json ->> 'id')::uuid;
                v_trips_created := v_trips_created + 1;

                SELECT COALESCE(z.name, 'Zone') INTO v_zone_name
                FROM public.zones AS z WHERE z.id = v_seed.zone_id;
                SELECT string_agg(o.order_number, ' + ' ORDER BY o.created_at)
                  INTO v_order_numbers
                FROM public.orders AS o WHERE o.id = ANY (v_cluster);

                INSERT INTO public.auto_dispatch_outbox (kind, trip_id, order_id, cod_snapshot, order_numbers, zone_name)
                VALUES ('trip', v_trip_id, NULL, v_cluster_cod, COALESCE(v_order_numbers, ''), COALESCE(v_zone_name, 'Zone'))
                ON CONFLICT (trip_id) WHERE kind = 'trip' AND sent_at IS NULL AND trip_id IS NOT NULL DO NOTHING;
              EXCEPTION WHEN OTHERS THEN
                v_held := v_held + 1;
                v_errors := array_append(v_errors, left(SQLERRM, 300));
              END;
            END IF;
          ELSE
            v_batch_singles := array_append(v_batch_singles, v_seed_id);
          END IF;
        END LOOP;
      END IF;

      -- 3) Queue one-time pool pushes for singles (immediate/released
      -- from candidates RPC + batch rows that stayed single). The TS
      -- engine stamps pool_notified_at when the push actually sends.
      SELECT ARRAY(
        SELECT (e ->> 'id')::uuid
        FROM jsonb_array_elements(COALESCE(v_candidates, '[]'::jsonb)) AS e
        WHERE e ->> 'candidate_kind' <> 'batch'
      ) INTO v_direct_ids;
      v_direct_ids := COALESCE(v_direct_ids, '{}'::uuid[]) || COALESCE(v_batch_singles, '{}'::uuid[]);

      IF cardinality(v_direct_ids) > 0 THEN
        FOREACH v_single_id IN ARRAY v_direct_ids LOOP
          SELECT * INTO v_single FROM public.orders WHERE id = v_single_id;
          IF NOT FOUND OR v_single.pool_notified_at IS NOT NULL THEN
            CONTINUE;
          END IF;
          INSERT INTO public.auto_dispatch_outbox (kind, trip_id, order_id, cod_snapshot, order_numbers, zone_name)
          VALUES (
            'single', NULL, v_single_id, v_single.total_payable, v_single.order_number,
            COALESCE((SELECT z.name FROM public.zones AS z WHERE z.id = v_single.zone_id), 'Zone')
          )
          ON CONFLICT (order_id) WHERE kind = 'single' AND sent_at IS NULL AND order_id IS NOT NULL DO NOTHING;
          IF FOUND THEN
            v_singles_queued := v_singles_queued + 1;
          END IF;
        END LOOP;
      END IF;

      -- 4) Audit meaningful runs only (skip idle every-minute no-ops).
      IF v_candidates_count > 0 OR v_expired > 0 OR cardinality(v_errors) > 0 THEN
        BEGIN
          INSERT INTO public.automation_runs
            (source, status, candidates_count, trips_created, expired_count, held_count, singles_notified, summary, error, finished_at)
          VALUES (
            'cron', 'completed', v_candidates_count, v_trips_created, v_expired, v_held,
            v_singles_queued,
            jsonb_build_object(
              'status', 'completed', 'source', 'db_native',
              'candidates_count', v_candidates_count,
              'trips_created', v_trips_created,
              'expired_count', v_expired,
              'held_count', v_held,
              'singles_queued', v_singles_queued,
              'errors', to_jsonb(v_errors)
            ),
            CASE WHEN cardinality(v_errors) > 0 THEN left(array_to_string(v_errors, '; '), 500) ELSE NULL END,
            now()
          );
        EXCEPTION WHEN OTHERS THEN
          NULL;
        END;
      END IF;

      v_summary := jsonb_build_object(
        'status', 'completed',
        'candidates_count', v_candidates_count,
        'trips_created', v_trips_created,
        'expired_count', v_expired,
        'held_count', v_held,
        'singles_queued', v_singles_queued,
        'errors', to_jsonb(v_errors)
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_summary := jsonb_build_object(
      'status', 'failed', 'reason', 'run_failed',
      'errors', jsonb_build_array(left(SQLERRM, 300))
    );
  END;

  PERFORM pg_advisory_unlock(hashtext('auto_dispatch_db'));
  RETURN v_summary;
END;
$$;

REVOKE ALL ON FUNCTION public.run_auto_dispatch_db() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.run_auto_dispatch_db() IS
  'DB-native auto-dispatch pass (migration 023): expire + cluster + create trips + queue pushes. pg_cron only; no API role access.';

-- Replace any 022 HTTP job with the DB-native one.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'auto-dispatch') THEN
    PERFORM cron.unschedule('auto-dispatch');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'auto-dispatch-db') THEN
    PERFORM cron.unschedule('auto-dispatch-db');
  END IF;
  PERFORM cron.schedule(
    'auto-dispatch-db',
    '* * * * *',
    $job$SELECT public.run_auto_dispatch_db();$job$
  );
END;
$$;

