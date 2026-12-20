import { formatBdt } from "@/lib/format";
import type { RiderActiveOrder, RiderTrip } from "@/rider/types";

export type WorkflowStep = {
  key: string;
  label: string;
};

/**
 * Rider-facing delivery stages mapped onto existing backend states only:
 * order.status (`confirmed`/`preparing`/`ready_for_pickup`/`out_for_delivery`/
 * `delivered`) and order item `item_status` (`purchased`).
 */
export const SINGLE_ORDER_STEPS: ReadonlyArray<WorkflowStep> = [
  { key: "accepted", label: "Accepted" },
  { key: "shopping", label: "Shopping" },
  { key: "purchased", label: "Purchase completed" },
  { key: "on_the_way", label: "On the way" },
  { key: "delivered", label: "Delivered" },
];

/** Zero-based index of the stage currently in progress for one active order. */
export function singleOrderStepIndex(order: {
  status: string;
  items: ReadonlyArray<{ item_status: string }>;
}): number {
  if (order.status === "delivered") {
    return 4;
  }
  if (order.status === "out_for_delivery") {
    return 3;
  }
  const allPicked =
    order.items.length > 0 &&
    order.items.every((item) => item.item_status === "purchased");
  if (allPicked) {
    return 2;
  }
  if (order.status === "ready_for_pickup") {
    return 1;
  }
  return 0;
}

export type ActiveOrderStage = {
  index: number;
  label: string;
  /** The single next task shown on Home, Orders and Order details. */
  nextAction: string;
  pickupDone: boolean;
  pickupReady: boolean;
  allItemsPicked: boolean;
  collectedItems: number;
  remainingItems: number;
};

export function activeOrderStage(order: RiderActiveOrder): ActiveOrderStage {
  const index = singleOrderStepIndex(order);
  const totalItems = order.items.length;
  const collectedItems = order.items.filter(
    (item) => item.item_status === "purchased",
  ).length;
  const allItemsPicked = totalItems > 0 && collectedItems === totalItems;
  const pickupDone = order.status === "out_for_delivery" || order.status === "delivered";
  const pickupReady = order.status === "ready_for_pickup";
  const remainingItems = Math.max(0, totalItems - collectedItems);
  const nextStop = order.pickup_stops.find((stop) => !stop.completed);
  const codDue = order.total_payable > 0;

  let nextAction: string;
  if (order.status === "delivered") {
    nextAction = "Delivery completed.";
  } else if (index >= 3) {
    nextAction = codDue
      ? `Head to the customer and collect ${formatBdt(order.total_payable)} cash, then hold to complete.`
      : "Head to the customer, hand over the order, then hold to complete.";
  } else if (allItemsPicked && pickupReady) {
    nextAction =
      "All items collected. Hold to confirm pickup, then head to the customer.";
  } else if (!pickupReady) {
    nextAction =
      "Order accepted. The store is preparing it — you can tick items as you collect them; pickup unlocks once it is ready.";
  } else {
    const store = nextStop?.label ? ` at ${nextStop.label}` : "";
    nextAction = `Collect ${remainingItems} ${
      remainingItems === 1 ? "item" : "items"
    }${store} and tick each one as collected.`;
  }

  return {
    index,
    label: SINGLE_ORDER_STEPS[index]?.label ?? "Accepted",
    nextAction,
    pickupDone,
    pickupReady,
    allItemsPicked,
    collectedItems,
    remainingItems,
  };
}

/** Remaining (not completed, skipped or failed) stops on an active trip. */
export function tripRemainingStops(trip: RiderTrip): number {
  return trip.stops.filter(
    (stop) =>
      stop.status !== "completed" &&
      stop.status !== "skipped" &&
      stop.status !== "failed",
  ).length;
}
