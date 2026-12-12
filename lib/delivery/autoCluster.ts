import { haversineKm, haversineRoadKm } from "@/lib/delivery/geo";
import type { AutoDispatchCandidate } from "@/types/database";

/** Matches claim_delivery_trip / claim_order_by_rider (migrations 005, 016). */
export const CASH_LIMIT_BDT = 5000;

export type AutoClusterSettings = {
  maxOrders: number;
  /** Max straight-line distance between any two delivery pins in a trip. */
  maxPinKm: number;
  cashLimit: number;
};

export type AutoClusterResult = {
  clusters: AutoDispatchCandidate[][];
  singles: AutoDispatchCandidate[];
};

function readyTime(candidate: AutoDispatchCandidate): number {
  const parsed = Date.parse(candidate.ready_at ?? candidate.created_at);
  return Number.isFinite(parsed) ? parsed : 0;
}

function pinDistanceKm(
  a: AutoDispatchCandidate,
  b: AutoDispatchCandidate,
): number | null {
  if (
    a.delivery_lat === null ||
    a.delivery_lng === null ||
    b.delivery_lat === null ||
    b.delivery_lng === null
  ) {
    return null;
  }
  return haversineKm(a.delivery_lat, a.delivery_lng, b.delivery_lat, b.delivery_lng);
}

function sharedPickupCount(
  candidate: AutoDispatchCandidate,
  cluster: AutoDispatchCandidate[],
): number {
  const clusterKeys = new Set<string>();
  for (const member of cluster) {
    for (const key of member.pickup_stop_keys) {
      clusterKeys.add(key);
    }
  }
  let shared = 0;
  for (const key of candidate.pickup_stop_keys) {
    if (clusterKeys.has(key)) {
      shared += 1;
    }
  }
  return shared;
}

/**
 * Greedy FIFO batching for the auto-dispatch engine. Pure and synchronous so
 * the grouping rules can be unit-tested without a database.
 *
 * Per zone, the oldest waiting order seeds a cluster; the nearest pinned
 * orders join (every pin within maxPinKm of every member, total COD within
 * the cash limit) preferring close pins and shared physical pickup stops,
 * up to maxOrders. Automation only joins orders that have delivery pins;
 * anything that cannot form a pair stays single and keeps the legacy
 * single-order pool flow. Seeds that fail are never reused as joiners for a
 * later seed, keeping the result deterministic.
 */
export function clusterAutoDispatchCandidates(
  candidates: AutoDispatchCandidate[],
  settings: AutoClusterSettings,
): AutoClusterResult {
  const maxOrders = Math.max(2, Math.min(3, Math.trunc(settings.maxOrders)));
  const cashLimit = settings.cashLimit > 0 ? settings.cashLimit : CASH_LIMIT_BDT;

  const byZone = new Map<string, AutoDispatchCandidate[]>();
  for (const candidate of candidates) {
    const key = candidate.zone_id ?? "no-zone";
    const group = byZone.get(key) ?? [];
    group.push(candidate);
    byZone.set(key, group);
  }

  const clusters: AutoDispatchCandidate[][] = [];
  const singles: AutoDispatchCandidate[] = [];

  for (const group of byZone.values()) {
    const ordered = [...group].sort((a, b) => {
      const byReady = readyTime(a) - readyTime(b);
      if (byReady !== 0) {
        return byReady;
      }
      const byCreated = Date.parse(a.created_at) - Date.parse(b.created_at);
      return Number.isFinite(byCreated) && byCreated !== 0
        ? byCreated
        : a.id.localeCompare(b.id);
    });

    const excluded = new Set<string>();

    for (const seed of ordered) {
      if (excluded.has(seed.id)) {
        continue;
      }

      const cluster: AutoDispatchCandidate[] = [seed];
      let clusterCod = seed.total_payable;

      while (cluster.length < maxOrders) {
        let best: AutoDispatchCandidate | null = null;
        let bestScore = Number.POSITIVE_INFINITY;

        for (const candidate of ordered) {
          if (excluded.has(candidate.id) || candidate.id === seed.id) {
            continue;
          }
          if (cluster.some((member) => member.id === candidate.id)) {
            continue;
          }
          if (clusterCod + candidate.total_payable > cashLimit) {
            continue;
          }

          let withinPins = true;
          let roadTotal = 0;
          for (const member of cluster) {
            const straightKm = pinDistanceKm(member, candidate);
            if (straightKm === null || straightKm > settings.maxPinKm) {
              withinPins = false;
              break;
            }
            roadTotal += haversineRoadKm(
              member.delivery_lat as number,
              member.delivery_lng as number,
              candidate.delivery_lat as number,
              candidate.delivery_lng as number,
            );
          }
          if (!withinPins) {
            continue;
          }

          const avgRoadKm = roadTotal / cluster.length;
          const score = avgRoadKm - sharedPickupCount(candidate, cluster) * 0.75;
          if (
            score < bestScore ||
            (score === bestScore &&
              best !== null &&
              readyTime(candidate) < readyTime(best))
          ) {
            best = candidate;
            bestScore = score;
          }
        }

        if (!best) {
          break;
        }
        cluster.push(best);
        clusterCod += best.total_payable;
      }

      if (cluster.length >= 2) {
        clusters.push(cluster);
        for (const member of cluster) {
          excluded.add(member.id);
        }
      } else {
        singles.push(seed);
        excluded.add(seed.id);
      }
    }
  }

  return { clusters, singles };
}
