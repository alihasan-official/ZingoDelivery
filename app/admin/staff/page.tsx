import {
  LifeBuoy,
  Search,
  ShieldCheck,
  Store,
  UserRound,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import PageHeader from "@/components/admin/PageHeader";
import StatusPill from "@/components/admin/StatusPill";
import StaffActiveForm from "@/components/admin/staff/StaffActiveForm";
import StaffRoleForm from "@/components/admin/staff/StaffRoleForm";
import { requireAdmin } from "@/lib/auth/require-admin";
import {
  adminButtonSecondary,
  adminCard,
  adminInput,
} from "@/lib/ui/admin";
import { formatNumber } from "@/lib/utils/format";
import type { UserRole } from "@/types/database";

export const metadata: Metadata = { title: "Staff & roles · Zingo Admin" };

function accountLabel(
  fullName: string | null,
  phone: string | null,
  id: string,
): string {
  return fullName?.trim() || phone?.trim() || `Account ${id.slice(0, 8)}`;
}

function roleTone(role: string): "brand" | "blue" | "emerald" | "amber" | "slate" {
  if (role === "admin") return "brand";
  if (role === "support") return "blue";
  if (role === "merchant") return "emerald";
  if (role === "rider") return "amber";
  return "slate";
}

function roleTitle(role: UserRole): string {
  switch (role) {
    case "admin":
      return "Admin";
    case "support":
      return "Support";
    case "merchant":
      return "Merchant";
    case "rider":
      return "Rider";
    default:
      return "Customer";
  }
}

export default async function AdminStaffPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim();
  const { supabase, user } = await requireAdmin();

  const staffResult = await supabase
    .from("profiles")
    .select("id, full_name, phone, role, is_active, created_at")
    .in("role", ["admin", "support", "merchant"])
    .order("created_at", { ascending: false });

  const staff = staffResult.data ?? [];

  const merchantOwnerIds = staff
    .filter((profile) => profile.role === "merchant")
    .map((profile) => profile.id);
  const { data: stores } =
    merchantOwnerIds.length > 0
      ? await supabase
          .from("merchants")
          .select("owner_id, store_name, is_active, is_suspended")
          .in("owner_id", merchantOwnerIds)
      : { data: [] };
  const storeByOwner = new Map((stores ?? []).map((store) => [store.owner_id, store]));

  const searchResult =
    query.length >= 2
      ? await supabase.rpc("admin_list_users", { p_search: query })
      : { data: null, error: null };
  const matches = searchResult.data ?? [];
  const loadError = staffResult.error ?? searchResult.error;

  const adminCount = staff.filter((item) => item.role === "admin").length;
  const supportCount = staff.filter((item) => item.role === "support").length;
  const merchantCount = staff.filter((item) => item.role === "merchant").length;

  return (
    <div>
      <PageHeader
        eyebrow="Team & governance"
        title="Staff & roles"
        description="Assign panel roles with server-side guards for self-changes, the last active admin and riders with live deliveries. Every change is audited."
        action={
          <Link href="/admin/audit-logs" className={adminButtonSecondary}>
            <ShieldCheck size={15} aria-hidden="true" />
            Audit log
          </Link>
        }
      />

      {loadError && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Staff accounts could not be fully loaded. Refresh to retry.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${adminCard} p-4`}>
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
            <ShieldCheck size={13} aria-hidden="true" />
            Admins
          </p>
          <p className="mt-1 text-xl font-black text-content">{formatNumber(adminCount)}</p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
            <LifeBuoy size={13} aria-hidden="true" />
            Support agents
          </p>
          <p className="mt-1 text-xl font-black text-content">{formatNumber(supportCount)}</p>
        </div>
        <div className={`${adminCard} p-4`}>
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">
            <Store size={13} aria-hidden="true" />
            Merchant accounts
          </p>
          <p className="mt-1 text-xl font-black text-content">{formatNumber(merchantCount)}</p>
        </div>
      </div>

      <section className={`${adminCard} mt-5 p-4 sm:p-5`}>
        <h2 className="flex items-center gap-1.5 text-sm font-black text-content">
          <Users size={16} aria-hidden="true" />
          Find an account to assign a role
        </h2>
        <p className="mt-1 text-xs text-muted">
          Search by email, phone or name. At least 2 characters.
        </p>
        <form action="/admin/staff" method="get" className="mt-3 flex gap-2">
          <label htmlFor="staff-search" className="sr-only">
            Search accounts
          </label>
          <input
            id="staff-search"
            type="search"
            name="q"
            defaultValue={query}
            placeholder="e.g. 01712…, karim or name@example.com"
            className={`${adminInput} flex-1`}
          />
          <button type="submit" className={adminButtonSecondary}>
            <Search size={15} aria-hidden="true" />
            Search
          </button>
        </form>

        {query.length > 0 && query.length < 2 && (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
            Type at least 2 characters to search.
          </p>
        )}

        {query.length >= 2 && (
          <div className="mt-4">
            {searchResult.error ? (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                Account search is unavailable. Refresh and try again.
              </p>
            ) : matches.length === 0 ? (
              <p className="rounded-xl bg-surface-2 px-3 py-3 text-sm text-muted">
                No accounts matched “{query}”.
              </p>
            ) : (
              <ul className="space-y-2">
                {matches.map((match) => {
                  const label = accountLabel(match.full_name, match.phone, match.id);
                  return (
                    <li key={match.id} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-content">{label}</p>
                          <p className="truncate text-xs text-muted">
                            {match.email || "No email"}
                            {match.phone ? ` · ${match.phone}` : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill tone={roleTone(match.role)}>
                            {roleTitle(match.role as UserRole)}
                          </StatusPill>
                          {!match.is_active && <StatusPill tone="red">Suspended</StatusPill>}
                        </div>
                      </div>
                      <div className="mt-2">
                        <StaffRoleForm
                          userId={match.id}
                          currentRole={match.role as UserRole}
                          isSelf={match.id === user.id}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="mt-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-black uppercase tracking-wide text-muted">
            Staff accounts
          </h2>
          <span className="text-xs text-muted">{formatNumber(staff.length)} total</span>
        </div>
        {staff.length === 0 ? (
          <div className={`${adminCard} p-8 text-center`}>
            <UserRound size={26} className="mx-auto text-subtle" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-content">No staff accounts yet</p>
            <p className="mt-1 text-xs text-muted">
              Search for an account above to promote it to support, merchant or admin.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {staff.map((profile) => {
              const label = accountLabel(profile.full_name, profile.phone, profile.id);
              const store = storeByOwner.get(profile.id);
              const isSelf = profile.id === user.id;
              return (
                <li key={profile.id} className={`${adminCard} p-4`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-black text-content">{label}</p>
                        <StatusPill tone={roleTone(profile.role)}>
                          {roleTitle(profile.role)}
                        </StatusPill>
                        <StatusPill tone={profile.is_active ? "emerald" : "red"}>
                          {profile.is_active ? "Active" : "Suspended"}
                        </StatusPill>
                        {isSelf && <StatusPill tone="slate">You</StatusPill>}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {profile.phone || "No phone on file"}
                        {isSelf ? " · signed-in admin" : ""}
                      </p>
                      {profile.role === "merchant" && (
                        <p className="mt-0.5 text-[11px] text-muted">
                          {store
                            ? `Store: ${store.store_name} · ${store.is_suspended ? "suspended" : store.is_active ? "live" : "awaiting approval"}`
                            : "Store profile not set up yet"}
                        </p>
                      )}
                    </div>
                    {profile.role === "merchant" && (
                      <Link
                        href="/admin/merchants"
                        className="text-xs font-bold text-brand-700 hover:text-brand-800 dark:text-brand-300"
                      >
                        Manage store
                      </Link>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-start gap-3 border-t border-line pt-3">
                    <div className="min-w-[220px] flex-1">
                      <StaffRoleForm
                        userId={profile.id}
                        currentRole={profile.role}
                        isSelf={isSelf}
                      />
                    </div>
                    {(profile.role === "admin" || profile.role === "support") && !isSelf && (
                      <StaffActiveForm
                        userId={profile.id}
                        isActive={profile.is_active}
                        label={label}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
