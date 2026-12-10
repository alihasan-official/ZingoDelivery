import {
  Bike,
  Search,
  ShieldCheck,
  UserRound,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import {
  DemoteToCustomerForm,
  PromoteToRiderForm,
  RiderActiveForm,
} from "@/components/admin/riders/RiderActions";
import StatusPill from "@/components/admin/StatusPill";
import { requireAdmin } from "@/lib/auth/require-admin";
import {
  adminButtonSecondary,
  adminCard,
  adminInput,
} from "@/lib/ui/admin";
import { formatNumber, startOfTodayDhakaIso } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Riders · Zingo Admin" };

const ACTIVE_STATUSES = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
] as const;

function riderLabel(
  fullName: string | null,
  phone: string | null,
  id: string,
): string {
  return fullName?.trim() || phone?.trim() || `Rider ${id.slice(0, 8)}`;
}

export default async function AdminRidersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim();
  const { supabase } = await requireAdmin();

  const ridersResult = await supabase
    .from("profiles")
    .select("id, full_name, phone, role, is_active, created_at")
    .eq("role", "rider")
    .order("created_at", { ascending: false });

  const riders = ridersResult.data ?? [];
  const riderIds = riders.map((rider) => rider.id);

  const activeOrdersResult =
    riderIds.length > 0
      ? await supabase
          .from("orders")
          .select("rider_id, status")
          .in("rider_id", riderIds)
          .in("status", [...ACTIVE_STATUSES])
      : { data: [], error: null };

  const deliveredTodayResult =
    riderIds.length > 0
      ? await supabase
          .from("orders")
          .select("rider_id")
          .in("rider_id", riderIds)
          .eq("status", "delivered")
          .gte("delivered_at", startOfTodayDhakaIso())
      : { data: [], error: null };

  const activeByRider = new Map<string, number>();
  for (const order of activeOrdersResult.data ?? []) {
    if (!order.rider_id) {
      continue;
    }

    activeByRider.set(
      order.rider_id,
      (activeByRider.get(order.rider_id) ?? 0) + 1,
    );
  }

  const deliveredTodayByRider = new Map<string, number>();
  for (const order of deliveredTodayResult.data ?? []) {
    if (!order.rider_id) {
      continue;
    }

    deliveredTodayByRider.set(
      order.rider_id,
      (deliveredTodayByRider.get(order.rider_id) ?? 0) + 1,
    );
  }

  const searchResult =
    query.length >= 2
      ? await supabase.rpc("admin_list_users", { p_search: query })
      : { data: null, error: null };

  const matches = searchResult.data ?? [];

  const loadError =
    ridersResult.error ??
    activeOrdersResult.error ??
    deliveredTodayResult.error ??
    searchResult.error;

  return (
    <div>
      <PageHeader
        eyebrow="Operations"
        title="Riders & COD"
        description="Promote riders, suspend access, and reconcile the cash they collect."
        action={
          <Link href="/admin/cod" className={adminButtonSecondary}>
            <Wallet size={15} aria-hidden="true" />
            COD desk
          </Link>
        }
      />

      {loadError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          Riders could not be fully loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <section className={`${adminCard} h-fit p-4`}>
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Find an account
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Search by email, phone, or name. At least 2 characters.
          </p>

          <form
            action="/admin/riders"
            method="get"
            className="mt-3 flex gap-2"
          >
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="e.g. 01712… or karim"
              aria-label="Search accounts"
              className={adminInput}
            />
            <button type="submit" className={adminButtonSecondary}>
              <Search size={15} aria-hidden="true" />
              Search
            </button>
          </form>

          {query.length > 0 && query.length < 2 && (
            <p className="mt-2 text-xs text-amber-700">
              Type at least 2 characters to search.
            </p>
          )}

          {query.length >= 2 && (
            <div className="mt-4">
              {searchResult.error ? (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  Account search is unavailable. Apply migration 003 to enable
                  it.
                </p>
              ) : matches.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-600">
                  No accounts matched “{query}”.
                </p>
              ) : (
                <ul className="space-y-2">
                  {matches.map((match) => {
                    const label = riderLabel(
                      match.full_name,
                      match.phone,
                      match.id,
                    );

                    return (
                      <li
                        key={match.id}
                        className="rounded-xl border border-slate-200 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {label}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {match.email ?? "No email"}
                              {match.phone ? ` · ${match.phone}` : ""}
                            </p>
                          </div>
                          <StatusPill
                            tone={
                              match.role === "admin"
                                ? "brand"
                                : match.role === "rider"
                                  ? "blue"
                                  : "slate"
                            }
                          >
                            {match.role}
                          </StatusPill>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {match.role === "customer" && (
                            <PromoteToRiderForm userId={match.id} />
                          )}
                          {match.role === "rider" && (
                            <>
                              <RiderActiveForm
                                userId={match.id}
                                isActive={match.is_active}
                                label={label}
                              />
                              <DemoteToCustomerForm
                                userId={match.id}
                                label={label}
                              />
                            </>
                          )}
                          {match.role === "admin" && (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                              <ShieldCheck size={13} aria-hidden="true" />
                              Admin accounts manage riders here.
                            </span>
                          )}
                        </div>

                        {!match.is_active && match.role !== "admin" && (
                          <p className="mt-1 text-[11px] font-medium text-amber-700">
                            Account is suspended.
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
              Rider team
            </h2>
            <span className="text-xs text-slate-500">
              {formatNumber(riders.length)} total
            </span>
          </div>

          {riders.length === 0 ? (
            <div className={`${adminCard} px-6 py-14 text-center`}>
              <Bike
                size={28}
                className="mx-auto text-slate-400"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-semibold text-slate-900">
                No riders yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
                Search for a customer account and promote them to rider to give
                access to the delivery console.
              </p>
            </div>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {riders.map((rider) => {
                const label = riderLabel(
                  rider.full_name,
                  rider.phone,
                  rider.id,
                );
                const activeCount = activeByRider.get(rider.id) ?? 0;
                const deliveredToday =
                  deliveredTodayByRider.get(rider.id) ?? 0;

                return (
                  <li key={rider.id} className={`${adminCard} p-4`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                          <UserRound size={17} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {label}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {rider.phone ?? "No phone on file"}
                          </p>
                        </div>
                      </div>
                      <StatusPill tone={rider.is_active ? "emerald" : "red"}>
                        {rider.is_active ? "Active" : "Suspended"}
                      </StatusPill>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-slate-50 px-2.5 py-2">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                          Active deliveries
                        </p>
                        <p className="text-lg font-black text-slate-900">
                          {formatNumber(activeCount)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 px-2.5 py-2">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                          Delivered today
                        </p>
                        <p className="text-lg font-black text-slate-900">
                          {formatNumber(deliveredToday)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <RiderActiveForm
                        userId={rider.id}
                        isActive={rider.is_active}
                        label={label}
                      />
                      <DemoteToCustomerForm
                        userId={rider.id}
                        label={label}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
