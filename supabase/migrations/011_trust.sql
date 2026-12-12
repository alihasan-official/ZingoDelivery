-- ============================================================================
-- Migration: 011_trust.sql
-- Release 2: saved addresses, favorites, order notifications, ratings,
-- support tickets, proof of delivery, and best-seller discovery.
-- All statements are idempotent. Run after 010_ops_clarity.sql.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Helpers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_row_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Saved addresses
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Home'
    CONSTRAINT user_addresses_label_check CHECK (label IN ('Home', 'Work', 'Other')),
  recipient_name text NOT NULL,
  phone text NOT NULL,
  address_text text NOT NULL,
  zone_id uuid REFERENCES public.zones (id) ON DELETE SET NULL,
  lat double precision,
  lng double precision,
  delivery_note text,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_addresses_pin_check CHECK ((lat IS NULL) = (lng IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS user_addresses_one_default
  ON public.user_addresses (user_id)
  WHERE is_default;

CREATE INDEX IF NOT EXISTS idx_user_addresses_user
  ON public.user_addresses (user_id, created_at DESC);

ALTER TABLE public.user_addresses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_addresses_select ON public.user_addresses;
CREATE POLICY user_addresses_select ON public.user_addresses
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS user_addresses_insert ON public.user_addresses;
CREATE POLICY user_addresses_insert ON public.user_addresses
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_addresses_update ON public.user_addresses;
CREATE POLICY user_addresses_update ON public.user_addresses
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_addresses_delete ON public.user_addresses;
CREATE POLICY user_addresses_delete ON public.user_addresses
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.user_addresses FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_addresses TO authenticated;

DROP TRIGGER IF EXISTS user_addresses_set_updated_at ON public.user_addresses;
CREATE TRIGGER user_addresses_set_updated_at
  BEFORE UPDATE ON public.user_addresses
  FOR EACH ROW EXECUTE FUNCTION public.set_row_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Product favorites
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_favorites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_favorites_unique UNIQUE (user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_product_favorites_user
  ON public.product_favorites (user_id, created_at DESC);

ALTER TABLE public.product_favorites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_favorites_select ON public.product_favorites;
CREATE POLICY product_favorites_select ON public.product_favorites
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS product_favorites_insert ON public.product_favorites;
CREATE POLICY product_favorites_insert ON public.product_favorites
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS product_favorites_delete ON public.product_favorites;
CREATE POLICY product_favorites_delete ON public.product_favorites
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.product_favorites FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON public.product_favorites TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Support tickets + messages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders (id) ON DELETE SET NULL,
  subject text NOT NULL
    CONSTRAINT support_tickets_subject_check
    CHECK (char_length(subject) BETWEEN 3 AND 120),
  status text NOT NULL DEFAULT 'open'
    CONSTRAINT support_tickets_status_check
    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_customer
  ON public.support_tickets (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status
  ON public.support_tickets (status, created_at DESC);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_tickets_select ON public.support_tickets;
CREATE POLICY support_tickets_select ON public.support_tickets
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS support_tickets_insert ON public.support_tickets;
CREATE POLICY support_tickets_insert ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid());

DROP POLICY IF EXISTS support_tickets_update ON public.support_tickets;
CREATE POLICY support_tickets_update ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin())
  WITH CHECK (customer_id = auth.uid() OR public.is_admin());

REVOKE ALL ON public.support_tickets FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO authenticated;

DROP TRIGGER IF EXISTS support_tickets_set_updated_at ON public.support_tickets;
CREATE TRIGGER support_tickets_set_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_row_updated_at();

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets (id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  sender_role text NOT NULL
    CONSTRAINT support_messages_role_check
    CHECK (sender_role IN ('customer', 'admin', 'rider')),
  body text NOT NULL
    CONSTRAINT support_messages_body_check
    CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_ticket
  ON public.support_messages (ticket_id, created_at ASC);

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_messages_select ON public.support_messages;
CREATE POLICY support_messages_select ON public.support_messages
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.support_tickets AS t
      WHERE t.id = support_messages.ticket_id
        AND t.customer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS support_messages_insert ON public.support_messages;
CREATE POLICY support_messages_insert ON public.support_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.support_tickets AS t
        WHERE t.id = support_messages.ticket_id
          AND t.customer_id = auth.uid()
      )
    )
  );

REVOKE ALL ON public.support_messages FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.support_messages TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Notifications (order status trigger + support replies)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'order_status'
    CONSTRAINT notifications_type_check
    CHECK (type IN ('order_status', 'support_reply', 'support_new', 'system')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  order_id uuid REFERENCES public.orders (id) ON DELETE CASCADE,
  ticket_id uuid REFERENCES public.support_tickets (id) ON DELETE CASCADE,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_unread
  ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recent
  ON public.notifications (user_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_select ON public.notifications;
CREATE POLICY notifications_select ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS notifications_update ON public.notifications;
CREATE POLICY notifications_update ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Direct inserts: admins may notify anyone (support replies). Customers may
-- only raise 'support_new' alerts addressed to an active admin (new ticket /
-- customer reply). Order-status notifications use the SECURITY DEFINER trigger.
-- The target check runs in a SECURITY DEFINER helper so profiles RLS (own row
-- only) cannot hide the admin row from a customer's EXISTS check.
CREATE OR REPLACE FUNCTION public.is_active_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = p_user_id AND p.role = 'admin' AND p.is_active
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_admin(uuid) TO authenticated;

DROP POLICY IF EXISTS notifications_insert ON public.notifications;
CREATE POLICY notifications_insert ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (type = 'support_new' AND public.is_active_admin(user_id))
  );

REVOKE ALL ON public.notifications FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.notifications TO authenticated;

CREATE OR REPLACE FUNCTION public.notify_order_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer_id uuid;
  v_order_number text;
  v_body text;
BEGIN
  SELECT o.customer_id, o.order_number
  INTO v_customer_id, v_order_number
  FROM public.orders AS o
  WHERE o.id = NEW.order_id;

  IF v_customer_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_body := CASE NEW.to_status
    WHEN 'pending' THEN 'We received your order and are confirming it.'
    WHEN 'confirmed' THEN 'Your order is confirmed and being prepared.'
    WHEN 'preparing' THEN 'We are packing your items now.'
    WHEN 'ready_for_pickup' THEN 'Your order is ready. A rider will collect it soon.'
    WHEN 'out_for_delivery' THEN 'Your rider is on the way.'
    WHEN 'delivered' THEN 'Delivered. Tap to rate your experience.'
    WHEN 'cancelled' THEN 'This order was cancelled. No cash is due.'
    ELSE 'Your order status changed.'
  END;

  INSERT INTO public.notifications (user_id, type, title, body, order_id)
  VALUES (
    v_customer_id,
    'order_status',
    'Order ' || v_order_number,
    v_body,
    NEW.order_id
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_order_status_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS order_status_events_notify_customer
  ON public.order_status_events;
CREATE TRIGGER order_status_events_notify_customer
  AFTER INSERT ON public.order_status_events
  FOR EACH ROW EXECUTE FUNCTION public.notify_order_status_change();

-- ----------------------------------------------------------------------------
-- 5. Order ratings / reviews
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  overall_rating integer NOT NULL
    CONSTRAINT order_reviews_overall_check
    CHECK (overall_rating BETWEEN 1 AND 5),
  rider_rating integer
    CONSTRAINT order_reviews_rider_check
    CHECK (rider_rating IS NULL OR rider_rating BETWEEN 1 AND 5),
  comment text
    CONSTRAINT order_reviews_comment_check
    CHECK (comment IS NULL OR char_length(comment) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_reviews_customer
  ON public.order_reviews (customer_id, created_at DESC);

ALTER TABLE public.order_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS order_reviews_select ON public.order_reviews;
CREATE POLICY order_reviews_select ON public.order_reviews
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS order_reviews_insert ON public.order_reviews;
CREATE POLICY order_reviews_insert ON public.order_reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id = order_id
        AND o.customer_id = auth.uid()
        AND o.status = 'delivered'
    )
  );

REVOKE ALL ON public.order_reviews FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.order_reviews TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Proof of delivery (private storage bucket + pointer on the order)
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS proof_photo_path text,
  ADD COLUMN IF NOT EXISTS proof_attached_at timestamptz;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'delivery-proofs',
  'delivery-proofs',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS delivery_proofs_rider_insert ON storage.objects;
CREATE POLICY delivery_proofs_rider_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'delivery-proofs'
    AND EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id::text = (storage.foldername(name))[1]
        AND o.rider_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS delivery_proofs_rider_update ON storage.objects;
CREATE POLICY delivery_proofs_rider_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id::text = (storage.foldername(name))[1]
        AND o.rider_id = auth.uid()
    )
  )
  WITH CHECK (
    bucket_id = 'delivery-proofs'
    AND EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id::text = (storage.foldername(name))[1]
        AND o.rider_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS delivery_proofs_read ON storage.objects;
CREATE POLICY delivery_proofs_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id::text = (storage.foldername(name))[1]
        AND (
          o.rider_id = auth.uid()
          OR o.customer_id = auth.uid()
          OR public.is_admin()
        )
    )
  );

DROP POLICY IF EXISTS delivery_proofs_delete ON storage.objects;
CREATE POLICY delivery_proofs_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND EXISTS (
      SELECT 1
      FROM public.orders AS o
      WHERE o.id::text = (storage.foldername(name))[1]
        AND (o.rider_id = auth.uid() OR public.is_admin())
    )
  );

CREATE OR REPLACE FUNCTION public.attach_delivery_proof(
  p_order_id uuid,
  p_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order is required' USING ERRCODE = '22023';
  END IF;

  -- Enforce the storage convention: {order_id}/proof.jpg|webp
  IF p_path NOT IN (
    p_order_id::text || '/proof.jpg',
    p_order_id::text || '/proof.webp'
  ) THEN
    RAISE EXCEPTION 'Invalid proof path' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.rider_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'This delivery is not assigned to you' USING ERRCODE = '42501';
  END IF;

  IF v_order.status <> 'out_for_delivery' THEN
    RAISE EXCEPTION 'Proof can only be attached while out for delivery'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET proof_photo_path = p_path,
      proof_attached_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'proof_photo_path', v_order.proof_photo_path
  );
END;
$$;

REVOKE ALL ON FUNCTION public.attach_delivery_proof(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_delivery_proof(uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Best sellers (discovery rail; aggregate sales counts only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_best_seller_ids(p_limit integer DEFAULT 8)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT oi.product_id
  FROM public.order_items AS oi
  JOIN public.orders AS o ON o.id = oi.order_id
  WHERE oi.product_id IS NOT NULL
    AND o.status = 'delivered'
    AND o.created_at >= now() - interval '90 days'
  GROUP BY oi.product_id
  ORDER BY SUM(oi.quantity) DESC, oi.product_id
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 8), 50));
$$;

REVOKE ALL ON FUNCTION public.get_best_seller_ids(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_best_seller_ids(integer) TO anon, authenticated;
