-- ============================================================================
-- 053_deliveryhobe_foundation.sql
--
-- DeliveryHobe Phase 6A foundation: pricing config, customer/rider profile
-- extensions, service areas, customer addresses, fee quotes, rider duty.
--
-- Additive and idempotent. Requires the existing public.profiles table,
-- public.is_admin() helper and the auth.users trigger created by migration
-- 001. New DeliveryHobe tables use the dh_ prefix so the legacy ZingoDelivery
-- storefront/admin tables remain untouched.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Shared helpers and pricing configuration
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dh_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.dh_has_role(p_role text, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND p.role = p_role
      AND p.is_active
  );
$$;

CREATE TABLE IF NOT EXISTS public.dh_pricing_config (
  id text PRIMARY KEY,
  base_fee numeric(10, 2) NOT NULL CHECK (base_fee >= 0),
  per_km_fee numeric(10, 2) NOT NULL CHECK (per_km_fee >= 0),
  service_fee numeric(10, 2) NOT NULL DEFAULT 0 CHECK (service_fee >= 0),
  minimum_fee numeric(10, 2) NOT NULL CHECK (minimum_fee >= 0),
  max_distance_km numeric(6, 2) NOT NULL CHECK (max_distance_km > 0),
  currency text NOT NULL DEFAULT 'BDT' CHECK (currency = 'BDT'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.dh_pricing_config (
  id, base_fee, per_km_fee, service_fee, minimum_fee, max_distance_km
)
VALUES ('phase6a-v1', 30, 15, 0, 30, 50)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Service areas
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_service_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  city text NOT NULL DEFAULT 'Chattogram' CHECK (char_length(trim(city)) BETWEEN 2 AND 120),
  center_lat double precision NOT NULL CHECK (center_lat BETWEEN -90 AND 90),
  center_lng double precision NOT NULL CHECK (center_lng BETWEEN -180 AND 180),
  radius_km numeric(6, 2) NOT NULL DEFAULT 15 CHECK (radius_km > 0 AND radius_km <= 200),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dh_service_areas_name_city_key UNIQUE (name, city)
);

INSERT INTO public.dh_service_areas (name, city, center_lat, center_lng, radius_km)
VALUES ('Chattogram', 'Chattogram', 22.3569, 91.7832, 20)
ON CONFLICT (name, city) DO NOTHING;

DROP TRIGGER IF EXISTS dh_service_areas_touch_updated_at ON public.dh_service_areas;
CREATE TRIGGER dh_service_areas_touch_updated_at
  BEFORE UPDATE ON public.dh_service_areas
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Customer profiles and addresses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_customer_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  full_name text CHECK (full_name IS NULL OR char_length(full_name) <= 160),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 32),
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'bn')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS dh_customer_profiles_touch_updated_at ON public.dh_customer_profiles;
CREATE TRIGGER dh_customer_profiles_touch_updated_at
  BEFORE UPDATE ON public.dh_customer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.dh_customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  service_area_id uuid REFERENCES public.dh_service_areas (id) ON DELETE SET NULL,
  label text NOT NULL DEFAULT 'Home' CHECK (char_length(trim(label)) BETWEEN 1 AND 60),
  address_line text NOT NULL CHECK (char_length(trim(address_line)) BETWEEN 5 AND 500),
  landmark text CHECK (landmark IS NULL OR char_length(landmark) <= 250),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  contact_name text CHECK (contact_name IS NULL OR char_length(contact_name) <= 160),
  contact_phone text CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 32),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dh_customer_addresses_customer_idx
  ON public.dh_customer_addresses (customer_id, is_default DESC);
CREATE INDEX IF NOT EXISTS dh_customer_addresses_service_area_idx
  ON public.dh_customer_addresses (service_area_id);

DROP TRIGGER IF EXISTS dh_customer_addresses_touch_updated_at ON public.dh_customer_addresses;
CREATE TRIGGER dh_customer_addresses_touch_updated_at
  BEFORE UPDATE ON public.dh_customer_addresses
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Rider profiles and duty state
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_rider_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  full_name text CHECK (full_name IS NULL OR char_length(full_name) <= 160),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 32),
  vehicle_type text NOT NULL DEFAULT 'bike'
    CHECK (vehicle_type IN ('bicycle', 'bike', 'scooter', 'car', 'walk')),
  vehicle_plate text CHECK (vehicle_plate IS NULL OR char_length(vehicle_plate) <= 32),
  nid_number text CHECK (nid_number IS NULL OR char_length(nid_number) <= 64),
  service_area_id uuid REFERENCES public.dh_service_areas (id) ON DELETE SET NULL,
  approval_status text NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending', 'approved', 'rejected', 'suspended')),
  max_cod_limit numeric(10, 2) NOT NULL DEFAULT 5000 CHECK (max_cod_limit >= 0),
  approved_at timestamptz,
  approved_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dh_rider_profiles_approval_idx
  ON public.dh_rider_profiles (approval_status);
CREATE INDEX IF NOT EXISTS dh_rider_profiles_service_area_idx
  ON public.dh_rider_profiles (service_area_id);

DROP TRIGGER IF EXISTS dh_rider_profiles_touch_updated_at ON public.dh_rider_profiles;
CREATE TRIGGER dh_rider_profiles_touch_updated_at
  BEFORE UPDATE ON public.dh_rider_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_touch_updated_at();

-- Riders may edit their own details, but only admins / trusted server writes
-- may change approval state or COD limits.
CREATE OR REPLACE FUNCTION public.dh_protect_rider_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Rider profile user_id cannot be changed'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.max_cod_limit IS DISTINCT FROM OLD.max_cod_limit THEN
    IF auth.uid() IS NULL OR COALESCE(auth.role(), '') = 'service_role' THEN
      RETURN NEW;
    END IF;
    IF NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only admins can change rider approval or COD limits'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dh_rider_profiles_protect ON public.dh_rider_profiles;
CREATE TRIGGER dh_rider_profiles_protect
  BEFORE UPDATE ON public.dh_rider_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_protect_rider_profile();

-- Customer profile status is admin-controlled.
CREATE OR REPLACE FUNCTION public.dh_protect_customer_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Customer profile user_id cannot be changed'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF auth.uid() IS NULL OR COALESCE(auth.role(), '') = 'service_role' THEN
      RETURN NEW;
    END IF;
    IF NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only admins can change customer account status'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dh_customer_profiles_protect ON public.dh_customer_profiles;
CREATE TRIGGER dh_customer_profiles_protect
  BEFORE UPDATE ON public.dh_customer_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_protect_customer_profile();

CREATE TABLE IF NOT EXISTS public.dh_rider_duty (
  rider_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'offline'
    CHECK (status IN ('offline', 'online', 'on_delivery')),
  is_available boolean NOT NULL DEFAULT false,
  current_service_area_id uuid REFERENCES public.dh_service_areas (id) ON DELETE SET NULL,
  last_lat double precision CHECK (last_lat IS NULL OR last_lat BETWEEN -90 AND 90),
  last_lng double precision CHECK (last_lng IS NULL OR last_lng BETWEEN -180 AND 180),
  last_heartbeat_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dh_rider_duty_on_delivery_requires_online
    CHECK (status <> 'on_delivery' OR is_available = false)
);

CREATE INDEX IF NOT EXISTS dh_rider_duty_status_idx
  ON public.dh_rider_duty (status, is_available);
CREATE INDEX IF NOT EXISTS dh_rider_duty_area_idx
  ON public.dh_rider_duty (current_service_area_id);

DROP TRIGGER IF EXISTS dh_rider_duty_touch_updated_at ON public.dh_rider_duty;
CREATE TRIGGER dh_rider_duty_touch_updated_at
  BEFORE UPDATE ON public.dh_rider_duty
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_touch_updated_at();

CREATE OR REPLACE FUNCTION public.dh_is_approved_rider(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.dh_rider_profiles rp ON rp.user_id = p.id
    WHERE p.id = p_user_id
      AND p.role = 'rider'
      AND p.is_active
      AND rp.approval_status = 'approved'
  );
$$;

-- ---------------------------------------------------------------------------
-- 5. Delivery fee quotes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dh_fee_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  pickup_address_id uuid REFERENCES public.dh_customer_addresses (id) ON DELETE SET NULL,
  dropoff_address_id uuid REFERENCES public.dh_customer_addresses (id) ON DELETE SET NULL,
  pickup_lat double precision CHECK (pickup_lat IS NULL OR pickup_lat BETWEEN -90 AND 90),
  pickup_lng double precision CHECK (pickup_lng IS NULL OR pickup_lng BETWEEN -180 AND 180),
  dropoff_lat double precision CHECK (dropoff_lat IS NULL OR dropoff_lat BETWEEN -90 AND 90),
  dropoff_lng double precision CHECK (dropoff_lng IS NULL OR dropoff_lng BETWEEN -180 AND 180),
  distance_km numeric(8, 2) NOT NULL CHECK (distance_km >= 0 AND distance_km <= 200),
  base_fee numeric(10, 2) NOT NULL CHECK (base_fee >= 0),
  distance_fee numeric(10, 2) NOT NULL CHECK (distance_fee >= 0),
  service_fee numeric(10, 2) NOT NULL DEFAULT 0 CHECK (service_fee >= 0),
  discount_amount numeric(10, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_fee numeric(10, 2) NOT NULL CHECK (total_fee >= 0),
  currency text NOT NULL DEFAULT 'BDT' CHECK (currency = 'BDT'),
  pricing_version text NOT NULL DEFAULT 'phase6a-v1',
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'accepted', 'expired', 'cancelled')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dh_fee_quotes_total_matches_breakdown
    CHECK (total_fee = base_fee + distance_fee + service_fee - discount_amount)
);

CREATE INDEX IF NOT EXISTS dh_fee_quotes_customer_idx
  ON public.dh_fee_quotes (customer_id, status, created_at DESC);

CREATE OR REPLACE FUNCTION public.dh_validate_fee_quote()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.total_fee <> (NEW.base_fee + NEW.distance_fee + NEW.service_fee - NEW.discount_amount) THEN
    RAISE EXCEPTION 'Fee quote total does not match breakdown'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.expires_at <= now() THEN
    RAISE EXCEPTION 'Fee quote expiry must be in the future'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS dh_fee_quotes_validate ON public.dh_fee_quotes;
CREATE TRIGGER dh_fee_quotes_validate
  BEFORE INSERT OR UPDATE ON public.dh_fee_quotes
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_validate_fee_quote();

-- ---------------------------------------------------------------------------
-- 6. Auto-provision a customer profile after the legacy profile trigger
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dh_handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.dh_customer_profiles (user_id, full_name, phone)
  SELECT p.id, p.full_name, p.phone
  FROM public.profiles p
  WHERE p.id = NEW.id
    AND p.role = 'customer'
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS zz_dh_on_auth_user_created ON auth.users;
CREATE TRIGGER zz_dh_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.dh_handle_new_user();
