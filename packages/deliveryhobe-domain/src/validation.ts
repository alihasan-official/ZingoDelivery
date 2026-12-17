import type { DhRole } from "./roles";
import {
  DH_ORDER_TRANSITIONS,
  isTerminalOrderStatus,
  type DhOrderStatus,
} from "./order-status";
import { DH_ERROR_CODES, DH_ERROR_MESSAGES, type DhErrorCode } from "./errors";

export type DhValidationResult =
  | { ok: true }
  | { ok: false; code: DhErrorCode; message: string };

function fail(code: DhErrorCode, message?: string): DhValidationResult {
  return { ok: false, code, message: message ?? DH_ERROR_MESSAGES[code] };
}

export type DhActorContext = {
  userId: string;
  role: DhRole;
  isActive: boolean;
};

export type DhRiderEligibilityContext = {
  riderId: string;
  role: DhRole;
  isActive: boolean;
  approvalStatus: "pending" | "approved" | "rejected" | "suspended";
  dutyStatus: "offline" | "online" | "on_delivery";
  isAvailable: boolean;
  serviceAreaId: string | null;
  activeOrderCount: number;
  pendingCodAmount: number;
  maxCodLimit: number;
};

export type DhClaimableOrderContext = {
  orderId: string;
  status: DhOrderStatus;
  riderId: string | null;
  serviceAreaId: string | null;
  codAmount: number;
};

export function validateRiderEligibility(
  rider: DhRiderEligibilityContext,
  order: DhClaimableOrderContext,
): DhValidationResult {
  if (rider.role !== "rider" || !rider.isActive) {
    return fail(DH_ERROR_CODES.RIDER_NOT_ELIGIBLE, "An active rider account is required.");
  }
  if (rider.approvalStatus !== "approved") {
    return fail(DH_ERROR_CODES.RIDER_NOT_APPROVED);
  }
  if (order.status !== "pending" || order.riderId !== null) {
    return fail(DH_ERROR_CODES.ORDER_NOT_CLAIMABLE);
  }
  if (rider.dutyStatus !== "online" || !rider.isAvailable) {
    return fail(DH_ERROR_CODES.RIDER_OFFLINE);
  }
  if (rider.activeOrderCount > 0) {
    return fail(DH_ERROR_CODES.RIDER_ALREADY_ON_ORDER);
  }
  if (order.serviceAreaId !== null && rider.serviceAreaId !== order.serviceAreaId) {
    return fail(DH_ERROR_CODES.RIDER_AREA_MISMATCH);
  }
  const remainingCodCapacity = rider.maxCodLimit - rider.pendingCodAmount;
  if (!Number.isFinite(remainingCodCapacity) || order.codAmount > remainingCodCapacity) {
    return fail(DH_ERROR_CODES.RIDER_COD_LIMIT_EXCEEDED);
  }
  return { ok: true };
}

export type DhOrderTransitionContext = {
  from: DhOrderStatus;
  to: DhOrderStatus;
  actor: DhActorContext;
  customerId: string;
  assignedRiderId: string | null;
};

/**
 * Mirrors the rules enforced by dh_transition_order in the database.
 * The client uses this for optimistic UI and pre-flight checks only; the
 * database function remains the security boundary.
 */
export function validateOrderTransition(
  context: DhOrderTransitionContext,
): DhValidationResult {
  const { from, to, actor, customerId, assignedRiderId } = context;

  if (!actor.isActive) {
    return fail(DH_ERROR_CODES.FORBIDDEN, "The acting account is inactive.");
  }
  if (isTerminalOrderStatus(from)) {
    return fail(DH_ERROR_CODES.INVALID_ORDER_TRANSITION);
  }
  if (!DH_ORDER_TRANSITIONS[from].includes(to)) {
    return fail(DH_ERROR_CODES.INVALID_ORDER_TRANSITION);
  }

  const isCustomerOwner =
    actor.role === "customer" && actor.userId === customerId;
  const isAssignedRider =
    actor.role === "rider" &&
    assignedRiderId !== null &&
    actor.userId === assignedRiderId;
  const isAdmin = actor.role === "admin";

  if (from === "pending" && to === "accepted") {
    return actor.role === "rider" || isAdmin
      ? { ok: true }
      : fail(DH_ERROR_CODES.FORBIDDEN);
  }

  if (to === "cancelled") {
    if (from === "pending") {
      return isCustomerOwner || isAdmin
        ? { ok: true }
        : fail(DH_ERROR_CODES.FORBIDDEN);
    }
    if (from === "accepted") {
      return isCustomerOwner || isAssignedRider || isAdmin
        ? { ok: true }
        : fail(DH_ERROR_CODES.FORBIDDEN);
    }
    return fail(DH_ERROR_CODES.INVALID_ORDER_TRANSITION, "Picked-up orders cannot be cancelled in the app.");
  }

  if (from === "accepted" && to === "picked_up") {
    return isAssignedRider ? { ok: true } : fail(DH_ERROR_CODES.ORDER_NOT_ASSIGNED_TO_RIDER);
  }

  if (from === "picked_up" && to === "delivered") {
    // Deliberately rider-only: neither the customer nor an admin can mark a
    // delivery complete on behalf of a rider who does not own the order.
    return isAssignedRider
      ? { ok: true }
      : fail(DH_ERROR_CODES.ORDER_NOT_ASSIGNED_TO_RIDER);
  }

  return fail(DH_ERROR_CODES.FORBIDDEN);
}

export type DhOrderDraftInput = {
  pickupAddressText: string;
  dropoffAddressText: string;
  packageDescription: string;
  deliveryFee: number;
  codAmount: number;
  packageWeightKg?: number | null;
};

export function validateOrderDraft(input: DhOrderDraftInput): DhValidationResult {
  if (input.pickupAddressText.trim().length < 5) {
    return fail(DH_ERROR_CODES.INVALID_ORDER_DRAFT, "Pickup address is too short.");
  }
  if (input.dropoffAddressText.trim().length < 5) {
    return fail(DH_ERROR_CODES.INVALID_ORDER_DRAFT, "Drop-off address is too short.");
  }
  if (input.packageDescription.trim().length < 2) {
    return fail(DH_ERROR_CODES.INVALID_ORDER_DRAFT, "Package description is required.");
  }
  if (!Number.isFinite(input.deliveryFee) || input.deliveryFee < 0) {
    return fail(DH_ERROR_CODES.INVALID_AMOUNT, "Delivery fee must be non-negative.");
  }
  if (!Number.isFinite(input.codAmount) || input.codAmount < 0) {
    return fail(DH_ERROR_CODES.INVALID_AMOUNT, "COD amount must be non-negative.");
  }
  if (
    input.packageWeightKg !== undefined &&
    input.packageWeightKg !== null &&
    (!Number.isFinite(input.packageWeightKg) ||
      input.packageWeightKg <= 0 ||
      input.packageWeightKg > 100)
  ) {
    return fail(DH_ERROR_CODES.INVALID_ORDER_DRAFT, "Package weight must be between 0 and 100 kg.");
  }
  return { ok: true };
}

export const DH_ADMIN_ROLE_MUTATION_ERROR = DH_ERROR_CODES.ADMIN_ESCALATION_FORBIDDEN;
