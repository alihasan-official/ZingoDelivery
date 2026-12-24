import assert from "node:assert/strict";
import test from "node:test";

import {
  DH_DEFAULT_FEE_CONFIG,
  DH_ERROR_CODES,
  DhDomainError,
  calculateDeliveryFee,
  calculateTotalCollectable,
  canAccessAdmin,
  canTransitionOrder,
  isDhOrderStatus,
  isDhRole,
  summarizeOrderMoney,
  validateFeeQuoteBreakdown,
  validateOrderDraft,
  validateOrderTransition,
  validateRiderEligibility,
  type DhOrderStatus,
  type DhRiderEligibilityContext,
} from "../index";

const activeRider: DhRiderEligibilityContext = {
  riderId: "rider-1",
  role: "rider",
  isActive: true,
  approvalStatus: "approved",
  dutyStatus: "online",
  isAvailable: true,
  serviceAreaId: "area-a",
  activeOrderCount: 0,
  pendingCodAmount: 0,
  maxCodLimit: 5000,
};

const pendingOrder = {
  orderId: "order-1",
  status: "pending" as DhOrderStatus,
  riderId: null,
  serviceAreaId: "area-a",
  codAmount: 1200,
};

test("role guards recognise only ZingoDelivery roles", () => {
  assert.equal(isDhRole("customer"), true);
  assert.equal(isDhRole("rider"), true);
  assert.equal(isDhRole("admin"), true);
  assert.equal(isDhRole("merchant"), false);
  assert.equal(canAccessAdmin("admin"), true);
  assert.equal(canAccessAdmin("rider"), false);
});

test("order status transition table blocks illegal jumps", () => {
  assert.equal(canTransitionOrder("pending", "accepted"), true);
  assert.equal(canTransitionOrder("accepted", "picked_up"), true);
  assert.equal(canTransitionOrder("picked_up", "delivered"), true);
  assert.equal(canTransitionOrder("pending", "delivered"), false);
  assert.equal(canTransitionOrder("delivered", "cancelled"), false);
  assert.equal(isDhOrderStatus("picked_up"), true);
  assert.equal(isDhOrderStatus("shipped"), false);
});

test("non-owner rider cannot complete an order", () => {
  const result = validateOrderTransition({
    from: "picked_up",
    to: "delivered",
    actor: { userId: "rider-2", role: "rider", isActive: true },
    customerId: "customer-1",
    assignedRiderId: "rider-1",
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, DH_ERROR_CODES.ORDER_NOT_ASSIGNED_TO_RIDER);
  }

  const adminResult = validateOrderTransition({
    from: "picked_up",
    to: "delivered",
    actor: { userId: "admin-1", role: "admin", isActive: true },
    customerId: "customer-1",
    assignedRiderId: "rider-1",
  });
  assert.equal(adminResult.ok, false);
});

test("owner rider and customer cancellation rules match the state machine", () => {
  assert.deepEqual(
    validateOrderTransition({
      from: "accepted",
      to: "picked_up",
      actor: { userId: "rider-1", role: "rider", isActive: true },
      customerId: "customer-1",
      assignedRiderId: "rider-1",
    }),
    { ok: true },
  );
  assert.deepEqual(
    validateOrderTransition({
      from: "pending",
      to: "cancelled",
      actor: { userId: "customer-1", role: "customer", isActive: true },
      customerId: "customer-1",
      assignedRiderId: null,
    }),
    { ok: true },
  );
  assert.equal(
    validateOrderTransition({
      from: "picked_up",
      to: "cancelled",
      actor: { userId: "customer-1", role: "customer", isActive: true },
      customerId: "customer-1",
      assignedRiderId: "rider-1",
    }).ok,
    false,
  );
});

test("rider eligibility rejects ineligible claims", () => {
  assert.deepEqual(validateRiderEligibility(activeRider, pendingOrder), { ok: true });

  const cases: Array<[Partial<DhRiderEligibilityContext>, string]> = [
    [{ approvalStatus: "pending" }, DH_ERROR_CODES.RIDER_NOT_APPROVED],
    [{ dutyStatus: "offline" }, DH_ERROR_CODES.RIDER_OFFLINE],
    [{ isAvailable: false }, DH_ERROR_CODES.RIDER_OFFLINE],
    [{ activeOrderCount: 1 }, DH_ERROR_CODES.RIDER_ALREADY_ON_ORDER],
    [{ serviceAreaId: "area-b" }, DH_ERROR_CODES.RIDER_AREA_MISMATCH],
    [{ maxCodLimit: 1000 }, DH_ERROR_CODES.RIDER_COD_LIMIT_EXCEEDED],
  ];
  for (const [patch, expectedCode] of cases) {
    const result = validateRiderEligibility({ ...activeRider, ...patch }, pendingOrder);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, expectedCode);
    }
  }

  const alreadyAssigned = validateRiderEligibility(activeRider, {
    ...pendingOrder,
    status: "accepted",
    riderId: "rider-2",
  });
  assert.equal(alreadyAssigned.ok, false);
  if (!alreadyAssigned.ok) {
    assert.equal(alreadyAssigned.code, DH_ERROR_CODES.ORDER_NOT_CLAIMABLE);
  }
});

test("fee calculator uses configurable defaults and validates breakdown", () => {
  const quote = calculateDeliveryFee({ distanceKm: 4 });
  assert.equal(quote.baseFee, 30);
  assert.equal(quote.distanceFee, 60);
  assert.equal(quote.totalFee, 90);
  assert.equal(quote.currency, "BDT");
  assert.equal(quote.pricingVersion, DH_DEFAULT_FEE_CONFIG.pricingVersion);
  assert.deepEqual(validateFeeQuoteBreakdown(quote), { ok: true });

  assert.throws(
    () => calculateDeliveryFee({ distanceKm: -1 }),
    (error: unknown) =>
      error instanceof DhDomainError &&
      error.code === DH_ERROR_CODES.INVALID_FEE_QUOTE,
  );
  assert.equal(
    validateFeeQuoteBreakdown({ ...quote, totalFee: 1 }).ok,
    false,
  );
});

test("COD totals and order draft validation are shared", () => {
  assert.equal(calculateTotalCollectable(60, 500), 560);
  assert.equal(
    summarizeOrderMoney({ deliveryFee: 60, codAmount: 500, riderEarning: 40 })
      .totalCollectable,
    560,
  );
  assert.deepEqual(
    validateOrderDraft({
      pickupAddressText: "House 12, Road 3, Chittagong",
      dropoffAddressText: "House 8, Road 7, Chittagong",
      packageDescription: "Documents envelope",
      deliveryFee: 60,
      codAmount: 0,
    }),
    { ok: true },
  );
  assert.equal(
    validateOrderDraft({
      pickupAddressText: "x",
      dropoffAddressText: "House 8, Road 7, Chittagong",
      packageDescription: "Documents",
      deliveryFee: 60,
      codAmount: 0,
    }).ok,
    false,
  );
});
