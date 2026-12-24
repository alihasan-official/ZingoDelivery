export const DH_ERROR_CODES = {
  UNAUTHENTICATED: "DH_UNAUTHENTICATED",
  FORBIDDEN: "DH_FORBIDDEN",
  INVALID_ROLE: "DH_INVALID_ROLE",
  INVALID_ORDER_STATUS: "DH_INVALID_ORDER_STATUS",
  INVALID_ORDER_TRANSITION: "DH_INVALID_ORDER_TRANSITION",
  ORDER_NOT_CLAIMABLE: "DH_ORDER_NOT_CLAIMABLE",
  ORDER_NOT_ASSIGNED_TO_RIDER: "DH_ORDER_NOT_ASSIGNED_TO_RIDER",
  RIDER_NOT_ELIGIBLE: "DH_RIDER_NOT_ELIGIBLE",
  RIDER_NOT_APPROVED: "DH_RIDER_NOT_APPROVED",
  RIDER_OFFLINE: "DH_RIDER_OFFLINE",
  RIDER_AREA_MISMATCH: "DH_RIDER_AREA_MISMATCH",
  RIDER_ALREADY_ON_ORDER: "DH_RIDER_ALREADY_ON_ORDER",
  RIDER_COD_LIMIT_EXCEEDED: "DH_RIDER_COD_LIMIT_EXCEEDED",
  PROOF_REQUIRED: "DH_PROOF_REQUIRED",
  INVALID_FEE_QUOTE: "DH_INVALID_FEE_QUOTE",
  INVALID_AMOUNT: "DH_INVALID_AMOUNT",
  INVALID_ORDER_DRAFT: "DH_INVALID_ORDER_DRAFT",
  ADMIN_ESCALATION_FORBIDDEN: "DH_ADMIN_ESCALATION_FORBIDDEN",
} as const;

export type DhErrorCode = (typeof DH_ERROR_CODES)[keyof typeof DH_ERROR_CODES];

export const DH_ERROR_MESSAGES: Readonly<Record<DhErrorCode, string>> = {
  [DH_ERROR_CODES.UNAUTHENTICATED]: "Authentication is required.",
  [DH_ERROR_CODES.FORBIDDEN]: "You do not have permission to perform this action.",
  [DH_ERROR_CODES.INVALID_ROLE]: "The selected role is not valid for ZingoDelivery.",
  [DH_ERROR_CODES.INVALID_ORDER_STATUS]: "The order status is not recognised.",
  [DH_ERROR_CODES.INVALID_ORDER_TRANSITION]: "This order status transition is not allowed.",
  [DH_ERROR_CODES.ORDER_NOT_CLAIMABLE]: "This order is no longer available to claim.",
  [DH_ERROR_CODES.ORDER_NOT_ASSIGNED_TO_RIDER]:
    "Only the rider assigned to this order can perform this action.",
  [DH_ERROR_CODES.RIDER_NOT_ELIGIBLE]: "This rider is not eligible for this order.",
  [DH_ERROR_CODES.RIDER_NOT_APPROVED]: "The rider profile has not been approved.",
  [DH_ERROR_CODES.RIDER_OFFLINE]: "The rider must be online and available.",
  [DH_ERROR_CODES.RIDER_AREA_MISMATCH]:
    "The order is outside the rider's service area.",
  [DH_ERROR_CODES.RIDER_ALREADY_ON_ORDER]:
    "The rider already has an active delivery.",
  [DH_ERROR_CODES.RIDER_COD_LIMIT_EXCEEDED]:
    "The order exceeds the rider's remaining COD capacity.",
  [DH_ERROR_CODES.PROOF_REQUIRED]:
    "Pickup or delivery proof is required before completing this step.",
  [DH_ERROR_CODES.INVALID_FEE_QUOTE]: "The delivery fee quote is invalid.",
  [DH_ERROR_CODES.INVALID_AMOUNT]: "The amount is invalid.",
  [DH_ERROR_CODES.INVALID_ORDER_DRAFT]: "The order details are incomplete or invalid.",
  [DH_ERROR_CODES.ADMIN_ESCALATION_FORBIDDEN]:
    "Users cannot assign administrative privileges to themselves.",
};

export class DhDomainError extends Error {
  readonly code: DhErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: DhErrorCode,
    message: string = DH_ERROR_MESSAGES[code],
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DhDomainError";
    this.code = code;
    this.details = details;
  }
}
