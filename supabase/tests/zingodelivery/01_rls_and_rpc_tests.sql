-- ZingoDelivery Phase 6A local PostgreSQL RLS/RPC tests.
-- Run only against a disposable local database after 00_stub_schema.sql and
-- migrations 053-056. These tests never connect to production.

\set ON_ERROR_STOP on

\echo '== Seed identities (auth trigger creates profiles) =='
INSERT INTO auth.users (id, email, phone, raw_user_meta_data) VALUES
  ('11111111-1111-4111-8111-111111111111', 'customer-a@example.test', '+8801700000001', '{"full_name":"Customer A"}'),
  ('22222222-2222-4222-8222-222222222222', 'customer-b@example.test', '+8801700000002', '{"full_name":"Customer B"}'),
  ('33333333-3333-4333-8333-333333333333', 'rider-good@example.test', '+8801700000003', '{"full_name":"Rider Good"}'),
  ('44444444-4444-4444-8444-444444444444', 'rider-area@example.test', '+8801700000004', '{"full_name":"Rider Other Area"}'),
  ('55555555-5555-4555-8555-555555555555', 'rider-pending@example.test', '+8801700000005', '{"full_name":"Rider Pending"}'),
  ('66666666-6666-4666-8666-666666666666', 'admin@example.test', '+8801700000006', '{"full_name":"Admin"}');

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.dh_customer_profiles;
  IF n <> 6 THEN RAISE EXCEPTION 'expected 6 auto customer profiles, got %', n; END IF;
END $$;

UPDATE public.profiles SET role = 'rider' WHERE id IN (
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
  '55555555-5555-4555-8555-555555555555'
);
UPDATE public.profiles SET role = 'admin' WHERE id = '66666666-6666-4666-8666-666666666666';

INSERT INTO public.dh_service_areas (id, name, city, center_lat, center_lng, radius_km) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Area A', 'Chattogram', 22.35, 91.78, 10),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Area B', 'Chattogram', 22.40, 91.82, 10);

INSERT INTO public.dh_rider_profiles (user_id, full_name, phone, service_area_id, approval_status, approved_at, approved_by) VALUES
  ('33333333-3333-4333-8333-333333333333', 'Rider Good', '+8801700000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'approved', now(), '66666666-6666-4666-8666-666666666666'),
  ('44444444-4444-4444-8444-444444444444', 'Rider Other Area', '+8801700000004', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'approved', now(), '66666666-6666-4666-8666-666666666666'),
  ('55555555-5555-4555-8555-555555555555', 'Rider Pending', '+8801700000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'pending', NULL, NULL);

-- ---------------------------------------------------------------------------
\echo '== Rider pending cannot go online before approval =='
SELECT set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.dh_set_rider_duty('online', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    RAISE EXCEPTION 'expected pending rider to be rejected';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'DH_RIDER_NOT_APPROVED%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false);

-- ---------------------------------------------------------------------------
\echo '== Approved riders go online =='
SELECT set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SET ROLE authenticated;
SELECT status, is_available FROM public.dh_set_rider_duty('online', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', false);
SET ROLE authenticated;
SELECT status, is_available FROM public.dh_set_rider_duty('online', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false);

-- ---------------------------------------------------------------------------
\echo '== Customer A creates address, quote and order =='
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SET ROLE authenticated;

INSERT INTO public.dh_customer_addresses (
  id, customer_id, service_area_id, label, address_line, latitude, longitude, is_default
) VALUES (
  'c1111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'Home', 'House 12, Road 3, Chattogram', 22.3569, 91.7832, true
);

INSERT INTO public.dh_fee_quotes (
  id, customer_id, pickup_address_id, dropoff_address_id,
  distance_km, base_fee, distance_fee, service_fee, discount_amount, total_fee
) VALUES (
  'd1111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111',
  'c1111111-1111-4111-8111-111111111111',
  'c1111111-1111-4111-8111-111111111111',
  4.00, 30, 60, 0, 0, 90
);

INSERT INTO public.dh_orders (
  id, customer_id, service_area_id, fee_quote_id,
  pickup_address_id, dropoff_address_id,
  pickup_address_text, dropoff_address_text,
  package_description, delivery_fee, cod_amount, total_collectable, rider_earning
) VALUES (
  'e1111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'd1111111-1111-4111-8111-111111111111',
  'c1111111-1111-4111-8111-111111111111',
  'c1111111-1111-4111-8111-111111111111',
  'House 12, Road 3, Chattogram',
  'House 8, Road 7, Chattogram',
  'Documents envelope', 90, 1200, 1290, 40
);

DO $$
DECLARE n int; v_status text;
BEGIN
  SELECT count(*) INTO n FROM public.dh_orders WHERE id = 'e1111111-1111-4111-8111-111111111111';
  IF n <> 1 THEN RAISE EXCEPTION 'customer A should see own order'; END IF;
  SELECT status INTO v_status FROM public.dh_fee_quotes WHERE id = 'd1111111-1111-4111-8111-111111111111';
  IF v_status <> 'accepted' THEN RAISE EXCEPTION 'quote should become accepted, got %', v_status; END IF;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Cross-customer isolation =='
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
SET ROLE authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.dh_orders;
  IF n <> 0 THEN RAISE EXCEPTION 'customer B must not see customer A orders'; END IF;
  SELECT count(*) INTO n FROM public.dh_customer_addresses;
  IF n <> 0 THEN RAISE EXCEPTION 'customer B must not see customer A addresses'; END IF;
  SELECT count(*) INTO n FROM public.dh_fee_quotes;
  IF n <> 0 THEN RAISE EXCEPTION 'customer B must not see customer A quotes'; END IF;

  UPDATE public.dh_orders SET package_description = 'hacked'
  WHERE id = 'e1111111-1111-4111-8111-111111111111';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'customer B must not update customer A order'; END IF;

  BEGIN
    INSERT INTO public.dh_orders (
      customer_id, service_area_id, fee_quote_id,
      pickup_address_text, dropoff_address_text,
      package_description, delivery_fee, cod_amount, total_collectable, rider_earning
    ) VALUES (
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'd1111111-1111-4111-8111-111111111111',
      'House 1, Road 1, Chattogram', 'House 2, Road 2, Chattogram',
      'Forged order', 90, 0, 90, 0
    );
    RAISE EXCEPTION 'customer B must not insert an order for customer A';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
            WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.dh_fee_quotes (
      id, customer_id, distance_km, base_fee, distance_fee, service_fee, discount_amount, total_fee
    ) VALUES (
      'd2222222-2222-4222-8222-222222222222',
      '22222222-2222-4222-8222-222222222222',
      4.00, 30, 60, 0, 0, 90
    );
    INSERT INTO public.dh_orders (
      customer_id, service_area_id, fee_quote_id,
      pickup_address_text, dropoff_address_text,
      package_description, delivery_fee, cod_amount, total_collectable, rider_earning
    ) VALUES (
      '22222222-2222-4222-8222-222222222222',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'd1111111-1111-4111-8111-111111111111',
      'House 1, Road 1, Chattogram', 'House 2, Road 2, Chattogram',
      'Quote theft', 90, 0, 90, 0
    );
    RAISE EXCEPTION 'customer B must not reuse customer A fee quote';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
            WHEN check_violation THEN NULL;
  END;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Customer A: tampered fee quote is rejected =='
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SET ROLE authenticated;
DO $$
BEGIN
  INSERT INTO public.dh_fee_quotes (
    id, customer_id, distance_km, base_fee, distance_fee, service_fee, discount_amount, total_fee
  ) VALUES (
    'd3333333-3333-4333-8333-333333333333',
    '11111111-1111-4111-8111-111111111111',
    2.00, 30, 30, 0, 0, 60
  );
  BEGIN
    INSERT INTO public.dh_orders (
      customer_id, service_area_id, fee_quote_id,
      pickup_address_text, dropoff_address_text,
      package_description, delivery_fee, cod_amount, total_collectable, rider_earning
    ) VALUES (
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'd3333333-3333-4333-8333-333333333333',
      'House 1, Road 1, Chattogram', 'House 2, Road 2, Chattogram',
      'Tampered fee', 1, 0, 1, 0
    );
    RAISE EXCEPTION 'tampered delivery fee must be rejected';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Ineligible rider claim rejected; customer cancellation history =='
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SET ROLE authenticated;
INSERT INTO public.dh_fee_quotes (
  id, customer_id, distance_km, base_fee, distance_fee, service_fee, discount_amount, total_fee
) VALUES (
  'd4444444-4444-4444-8444-444444444444',
  '11111111-1111-4111-8111-111111111111',
  2.00, 30, 30, 0, 0, 60
);
INSERT INTO public.dh_orders (
  id, customer_id, service_area_id, fee_quote_id,
  pickup_address_text, dropoff_address_text,
  package_description, delivery_fee, cod_amount, total_collectable, rider_earning
) VALUES (
  'e2222222-2222-4222-8222-222222222222',
  '11111111-1111-4111-8111-111111111111',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'd4444444-4444-4444-8444-444444444444',
  'House 1, Road 1, Chattogram', 'House 2, Road 2, Chattogram',
  'Second order', 60, 0, 60, 25
);
SELECT status FROM public.dh_transition_order('e2222222-2222-4222-8222-222222222222', 'cancelled', 'changed mind');
RESET ROLE;

DO $$
DECLARE v_from text;
BEGIN
  SELECT from_status INTO v_from FROM public.dh_order_status_history
  WHERE order_id = 'e2222222-2222-4222-8222-222222222222' AND to_status = 'cancelled';
  IF v_from <> 'pending' THEN RAISE EXCEPTION 'cancel history from_status should be pending, got %', COALESCE(v_from, 'NULL'); END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.dh_claim_order('e1111111-1111-4111-8111-111111111111');
    RAISE EXCEPTION 'wrong-area rider must not claim';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'DH_RIDER_AREA_MISMATCH%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.dh_claim_order('e1111111-1111-4111-8111-111111111111');
    RAISE EXCEPTION 'unapproved rider must not claim';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'DH_RIDER_NOT_APPROVED%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Rider Good lists and claims order =='
SELECT set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', false);
SET ROLE authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.dh_list_available_orders();
  IF n <> 1 THEN RAISE EXCEPTION 'rider should see 1 available order, got %', n; END IF;
END $$;
SELECT status, rider_id FROM public.dh_claim_order('e1111111-1111-4111-8111-111111111111');

DO $$
BEGIN
  BEGIN
    PERFORM public.dh_transition_order('e1111111-1111-4111-8111-111111111111', 'picked_up');
    RAISE EXCEPTION 'pickup without proof must fail';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'DH_PROOF_REQUIRED%' THEN RAISE; END IF;
  END;
END $$;
SELECT proof_type, otp_verified FROM public.dh_record_proof(
  'e1111111-1111-4111-8111-111111111111', 'pickup', 'orders/e1111111-1111-4111-8111-111111111111/pickup.jpg'
);
SELECT status FROM public.dh_transition_order('e1111111-1111-4111-8111-111111111111', 'picked_up');
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Non-owner completion attempts rejected =='
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.dh_transition_order('e1111111-1111-4111-8111-111111111111', 'delivered');
    RAISE EXCEPTION 'non-owner rider must not complete';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'DH_ORDER_NOT_ASSIGNED_TO_RIDER%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.dh_transition_order('e1111111-1111-4111-8111-111111111111', 'delivered');
    RAISE EXCEPTION 'customer must not complete delivery';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'DH_ORDER_NOT_ASSIGNED_TO_RIDER%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.dh_transition_order('e1111111-1111-4111-8111-111111111111', 'delivered');
    RAISE EXCEPTION 'admin must not complete delivery on behalf of rider';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'DH_ORDER_NOT_ASSIGNED_TO_RIDER%' THEN RAISE; END IF;
  END;
END $$;
-- Admin can see all ZingoDelivery orders.
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.dh_orders;
  IF n < 2 THEN RAISE EXCEPTION 'admin should see all orders, got %', n; END IF;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Rider Good records delivery proof and completes =='
SELECT set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.dh_transition_order('e1111111-1111-4111-8111-111111111111', 'delivered');
    RAISE EXCEPTION 'delivery without proof must fail';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'DH_PROOF_REQUIRED%' THEN RAISE; END IF;
  END;
END $$;
SELECT proof_type, otp_verified FROM public.dh_record_proof(
  'e1111111-1111-4111-8111-111111111111', 'delivery', 'orders/e1111111-1111-4111-8111-111111111111/delivery.jpg', NULL, true
);
SELECT status, delivered_at IS NOT NULL AS has_delivered_at
FROM public.dh_transition_order('e1111111-1111-4111-8111-111111111111', 'delivered');

DO $$
DECLARE n int; v_status text; v_amt numeric; v_available boolean;
BEGIN
  SELECT count(*) INTO n FROM public.dh_order_status_history
  WHERE order_id = 'e1111111-1111-4111-8111-111111111111';
  IF n <> 3 THEN RAISE EXCEPTION 'expected 3 history rows, got %', n; END IF;

  SELECT status, collected_amount INTO v_status, v_amt
  FROM public.dh_cod_collections WHERE order_id = 'e1111111-1111-4111-8111-111111111111';
  IF v_status <> 'pending_deposit' OR v_amt <> 1200 THEN
    RAISE EXCEPTION 'unexpected COD row: %, %', v_status, v_amt;
  END IF;

  SELECT status, amount INTO v_status, v_amt
  FROM public.dh_rider_earnings_ledger
  WHERE order_id = 'e1111111-1111-4111-8111-111111111111' AND entry_type = 'delivery_earning';
  IF v_status <> 'available' OR v_amt <> 40 THEN
    RAISE EXCEPTION 'unexpected earning row: %, %', v_status, v_amt;
  END IF;

  SELECT status, is_available INTO v_status, v_available
  FROM public.dh_rider_duty WHERE rider_id = '33333333-3333-4333-8333-333333333333';
  -- After completion the rider returns online/available.
  IF v_status <> 'online' OR v_available IS NOT TRUE THEN
    RAISE EXCEPTION 'rider duty should return online/available, got % / %', v_status, v_available;
  END IF;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Self-escalation and self-approval rejected =='
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    UPDATE public.profiles SET role = 'admin'
    WHERE id = '11111111-1111-4111-8111-111111111111';
    RAISE EXCEPTION 'ordinary user must not self-escalate to admin';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'Only admins can change profile roles%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    UPDATE public.dh_rider_profiles SET approval_status = 'approved'
    WHERE user_id = '55555555-5555-4555-8555-555555555555';
    RAISE EXCEPTION 'rider must not self-approve';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'Only admins can change rider approval%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    INSERT INTO public.dh_rider_profiles (user_id, approval_status)
    VALUES ('22222222-2222-4222-8222-222222222222', 'approved');
    RAISE EXCEPTION 'self-approved rider insert must fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Feedback and complaints isolation =='
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SET ROLE authenticated;
INSERT INTO public.dh_feedback (order_id, customer_id, rating, rider_rating, comment)
VALUES ('e1111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 5, 5, 'Fast delivery');
INSERT INTO public.dh_complaints (order_id, customer_id, category, description)
VALUES ('e1111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'other', 'Test complaint record');
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
SET ROLE authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.dh_feedback;
  IF n <> 0 THEN RAISE EXCEPTION 'customer B must not see customer A feedback'; END IF;
  SELECT count(*) INTO n FROM public.dh_complaints;
  IF n <> 0 THEN RAISE EXCEPTION 'customer B must not see customer A complaints'; END IF;
  BEGIN
    INSERT INTO public.dh_complaints (order_id, customer_id, category, description)
    VALUES ('e1111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'other', 'Forged complaint');
    RAISE EXCEPTION 'customer B must not complain about customer A order';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Admin approval workflow =='
SELECT set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', false);
SET ROLE authenticated;
SELECT approval_status FROM public.dh_admin_set_rider_approval(
  '55555555-5555-4555-8555-555555555555', 'approved', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
);
RESET ROLE;

DO $$
DECLARE v_role text;
BEGIN
  SELECT role INTO v_role FROM public.profiles WHERE id = '55555555-5555-4555-8555-555555555555';
  IF v_role <> 'rider' THEN RAISE EXCEPTION 'approved rider role should be rider, got %', v_role; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.dh_admin_set_rider_approval('55555555-5555-4555-8555-555555555555', 'suspended');
    RAISE EXCEPTION 'non-admin must not approve riders';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'DH_FORBIDDEN%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Storage policies =='
SELECT set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', false);
SET ROLE authenticated;
INSERT INTO storage.objects (bucket_id, name, owner)
VALUES (
  'deliveryhobe-proofs',
  'orders/e1111111-1111-4111-8111-111111111111/delivery.jpg',
  '33333333-3333-4333-8333-333333333333'
);
INSERT INTO storage.objects (bucket_id, name, owner)
VALUES (
  'deliveryhobe-documents',
  'riders/33333333-3333-4333-8333-333333333333/nid.pdf',
  '33333333-3333-4333-8333-333333333333'
);
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', false);
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('deliveryhobe-proofs', 'orders/e1111111-1111-4111-8111-111111111111/forged.jpg', '44444444-4444-4444-8444-444444444444');
    RAISE EXCEPTION 'non-assigned rider must not upload proof';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('deliveryhobe-proofs', 'orders/e1111111-1111-4111-8111-111111111111/../escape.jpg', '44444444-4444-4444-8444-444444444444');
    RAISE EXCEPTION 'path traversal must not upload proof';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('deliveryhobe-documents', 'riders/33333333-3333-4333-8333-333333333333/stolen.pdf', '44444444-4444-4444-8444-444444444444');
    RAISE EXCEPTION 'rider must not upload to another rider folder';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
SET ROLE authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id = 'deliveryhobe-proofs';
  IF n <> 1 THEN RAISE EXCEPTION 'customer A should see 1 order proof, got %', n; END IF;
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id = 'deliveryhobe-documents';
  IF n <> 0 THEN RAISE EXCEPTION 'customer must not read rider documents'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
SET ROLE authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id = 'deliveryhobe-proofs';
  IF n <> 0 THEN RAISE EXCEPTION 'customer B must not see customer A proof'; END IF;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', false);
SET ROLE authenticated;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id = 'deliveryhobe-documents';
  IF n <> 1 THEN RAISE EXCEPTION 'admin should see rider document, got %', n; END IF;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
\echo '== Anonymous access denied =='
SELECT set_config('request.jwt.claim.sub', '', false);
SELECT set_config('request.jwt.claim.role', 'anon', false);
SET ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM count(*) FROM public.dh_orders;
    RAISE EXCEPTION 'anon must not read orders';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.dh_claim_order('e1111111-1111-4111-8111-111111111111');
    RAISE EXCEPTION 'anon must not execute claim RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

\echo '== ALL ZINGODELIVERY LOCAL SQL TESTS PASSED =='
