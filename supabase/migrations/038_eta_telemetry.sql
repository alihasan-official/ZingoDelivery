-- ============================================================================
-- 038: ETA telemetry (Wave 10)
--
-- Every (re)sequencing bumps delivery_trips.route_version and rewrites
-- estimated_duration_min / estimated_distance_km (016/020/026). This
-- migration logs each such computation so ETA quality can be measured
-- instead of guessed:
--
--   eta_computation_log -- one row per route computation: trip, version,
--                          estimated total minutes/km, remaining stops.
--   eta_prediction_accuracy (view) -- per completed stop: stored
--                          cumulative eta_minutes vs actual elapsed
--                          minutes from trip start to stop completion.
--                          error_min > 0 means the prediction was
--                          optimistic. (Stored eta includes the stop's
--                          own service allowance; the customer-facing
--                          arrival estimate subtracts 2 min per 027.)
--
-- The log table is server/ops-only (no API-role access). The capture
-- trigger is best-effort-guarded: a telemetry failure must never break
-- sequencing, so the function swallows its own errors.
--
-- Idempotent; safe to re-run. Apply after 037.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.eta_computation_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES public.delivery_trips (id) ON DELETE CASCADE,
  route_version integer NOT NULL,
  estimated_duration_min integer,
  estimated_distance_km numeric(8, 2),
  pending_stops integer NOT NULL DEFAULT 0,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_eta_computation_log_trip_time
  ON public.eta_computation_log (trip_id, recorded_at DESC);

ALTER TABLE public.eta_computation_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.eta_computation_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.eta_computation_log TO service_role;

CREATE OR REPLACE FUNCTION public.log_eta_computation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  BEGIN
    INSERT INTO public.eta_computation_log (
      trip_id, route_version, estimated_duration_min,
      estimated_distance_km, pending_stops, recorded_at
    )
    VALUES (
      NEW.id,
      NEW.route_version,
      NEW.estimated_duration_min,
      NEW.estimated_distance_km,
      (
        SELECT COUNT(*)::integer
        FROM public.delivery_stops AS s
        WHERE s.trip_id = NEW.id
          AND s.status IN ('pending', 'arrived')
      ),
      now()
    );
  EXCEPTION WHEN OTHERS THEN
    -- Telemetry must never break sequencing.
    NULL;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS delivery_trips_log_eta ON public.delivery_trips;
CREATE TRIGGER delivery_trips_log_eta
  AFTER UPDATE OF route_version ON public.delivery_trips
  FOR EACH ROW
  WHEN (OLD.route_version IS DISTINCT FROM NEW.route_version)
  EXECUTE FUNCTION public.log_eta_computation();

CREATE OR REPLACE VIEW public.eta_prediction_accuracy AS
SELECT
  s.id AS stop_id,
  s.trip_id,
  s.order_id,
  s.kind,
  s.completed_at,
  round(
    EXTRACT(EPOCH FROM (s.completed_at - t.started_at)) / 60
  )::integer AS actual_elapsed_min,
  s.eta_minutes AS predicted_cumulative_min,
  round(
    EXTRACT(EPOCH FROM (s.completed_at - t.started_at)) / 60
  )::integer - s.eta_minutes AS error_min
FROM public.delivery_stops AS s
JOIN public.delivery_trips AS t ON t.id = s.trip_id
WHERE s.completed_at IS NOT NULL
  AND t.started_at IS NOT NULL
  AND s.eta_minutes IS NOT NULL;

COMMENT ON VIEW public.eta_prediction_accuracy IS
  'Wave 10: per completed stop, predicted cumulative ETA vs actual elapsed minutes since trip start. Positive error_min = prediction was optimistic.';
