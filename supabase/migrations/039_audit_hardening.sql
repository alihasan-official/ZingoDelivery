-- ============================================================================
-- 039: Audit hardening (post-audit wave)
--
-- R-07: auto_dispatch_outbox attempt tracking + due-time backoff so a
--       no-rider row cannot starve every newer alert behind it.
-- R-10: save_push_subscription RPC reassigns a browser endpoint from a
--       previous account on the same phone (shared-device riders).
-- Both additive and idempotent. Apply after 038.
--
-- Note: apply_trip_sequence is service_role-only (migration 020) and its
-- sole caller (optimizeCreatedTrip via the auto-dispatch engine) now
-- only selects 'open' trips, so no function change is needed here.
-- ============================================================================

-- R-07 ---------------------------------------------------------------------
ALTER TABLE public.auto_dispatch_outbox
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_auto_dispatch_outbox_due
  ON public.auto_dispatch_outbox (next_attempt_at, created_at)
  WHERE sent_at IS NULL;

-- R-10 ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth_secret text,
  p_user_agent text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_endpoint IS NULL OR p_endpoint !~ '^https://' OR char_length(p_endpoint) > 1000 THEN
    RAISE EXCEPTION 'Invalid notification subscription' USING ERRCODE = '22023';
  END IF;

  -- Same browser endpoint previously registered by another account on a
  -- shared phone: deactivate the old owner so the unique endpoint can be
  -- reassigned to the caller.
  UPDATE public.push_subscriptions
  SET is_active = false,
      updated_at = now()
  WHERE endpoint = p_endpoint
    AND user_id IS DISTINCT FROM v_uid;

  INSERT INTO public.push_subscriptions (
    user_id, endpoint, p256dh, auth_secret, user_agent, is_active, last_seen_at, updated_at
  )
  VALUES (
    v_uid, p_endpoint, p_p256dh, p_auth_secret, p_user_agent, true, now(), now()
  )
  ON CONFLICT (endpoint) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    p256dh = EXCLUDED.p256dh,
    auth_secret = EXCLUDED.auth_secret,
    user_agent = EXCLUDED.user_agent,
    is_active = true,
    last_seen_at = now(),
    updated_at = now();

  RETURN jsonb_build_object('saved', true);
END;
$$;

REVOKE ALL ON FUNCTION public.save_push_subscription(text, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_push_subscription(text, text, text, text)
  TO authenticated;
