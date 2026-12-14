-- ============================================================================
-- 029: Synchronization foundations (Wave 1)
--
-- Additive safety constraints found in the audit, so bad data (wild
-- coordinates, negative sequences/ETAs) is rejected at the table level
-- instead of poisoning sequencing and ETA math downstream.
--
-- Safe to re-run. Run after 028.
-- ============================================================================

-- orders: delivery pin range constraints (defense in depth; the checkout RPC
-- already validates, this makes the table itself safe).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_delivery_lat_range'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_delivery_lat_range
      CHECK (delivery_lat IS NULL OR delivery_lat BETWEEN -90 AND 90);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_delivery_lng_range'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_delivery_lng_range
      CHECK (delivery_lng IS NULL OR delivery_lng BETWEEN -180 AND 180);
  END IF;
END $$;

-- delivery_stops: sequence must never be negative; eta_minutes must be
-- null or non-negative. (sequence 0 is the pre-sequencing sentinel and
-- remains allowed.)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'delivery_stops_sequence_nonnegative'
  ) THEN
    ALTER TABLE public.delivery_stops
      ADD CONSTRAINT delivery_stops_sequence_nonnegative CHECK (sequence >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'delivery_stops_eta_minutes_nonnegative'
  ) THEN
    ALTER TABLE public.delivery_stops
      ADD CONSTRAINT delivery_stops_eta_minutes_nonnegative
      CHECK (eta_minutes IS NULL OR eta_minutes >= 0);
  END IF;
END $$;

-- delivery_trips: at most one active (open/claimed/in_progress) trip per
-- rider. Created only when current data already satisfies it.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.delivery_trips
    WHERE rider_id IS NOT NULL
    GROUP BY rider_id
    HAVING COUNT(*) FILTER (
      WHERE status IN ('open', 'claimed', 'in_progress')
    ) > 1
  ) THEN
    RAISE EXCEPTION 'delivery_trips multiple active rows per rider detected; the unique index delivery_trips_one_active_per_rider_uidx will reject duplicates. Fix the data first.';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS delivery_trips_one_active_per_rider_uidx
      ON public.delivery_trips (rider_id)
      WHERE rider_id IS NOT NULL
        AND status IN ('open', 'claimed', 'in_progress');
  END IF;
END $$;
