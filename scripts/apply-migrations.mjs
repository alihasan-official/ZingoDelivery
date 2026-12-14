#!/usr/bin/env node
/**
 * Applies pending Supabase migrations via the Management API.
 *
 * Zero-dependency (Node >= 18 fetch). Used by:
 *   - scripts/setup-website-importer.mjs  (local one-command setup)
 *   - .github/workflows/apply-supabase-migrations.yml  (auto-apply on push)
 *
 * Env:
 *   SUPABASE_ACCESS_TOKEN  Personal access token (required).
 *                          Create at https://supabase.com/dashboard/account/tokens
 *   SUPABASE_PROJECT_REF   Project ref (defaults to this project's ref).
 *
 * Flags:
 *   --check   Only report pending migrations; apply nothing.
 *
 * Tracking: compares local supabase/migrations/*.sql against
 * supabase_migrations.schema_migrations and applies only what is missing,
 * recording each applied version the same way the Supabase CLI would.
 *
 * Legacy projects whose migrations were run by hand in the SQL Editor have
 * no schema_migrations table. When it is missing (or empty while the core
 * schema exists), this script creates it and seeds it — in ONE atomic
 * INSERT, so a transient network failure cannot leave a half-seeded table
 * that later runs would misread as truth. Seeding probes marker objects:
 * `public.products` stands for the manually applied 001-era, and
 * MIGRATION_MARKERS below covers newer migrations individually. On a
 * truly empty database nothing is seeded and every migration applies in
 * order — the fresh-install case.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const token = process.env.SUPABASE_ACCESS_TOKEN?.trim() ?? "";
const projectRef =
  process.env.SUPABASE_PROJECT_REF?.trim() || "igdmsrigpymmdtbbwaih";
const checkOnly = process.argv.includes("--check");

if (!token) {
  console.error(
    "SUPABASE_ACCESS_TOKEN is not set. Create one at " +
      "https://supabase.com/dashboard/account/tokens and run:\n" +
      "  SUPABASE_ACCESS_TOKEN=sbp_... npm run db:apply\n" +
      "or simply: npm run setup:website-importer (it will prompt you).",
  );
  process.exit(2);
}

/** Marker relation whose existence proves a migration was applied. */
const MIGRATION_MARKERS = {
  "042": "public.website_import_sources",
  "043": "public.website_import_settings",
};
/** Core schema from migration 001; its presence means the legacy,
 *  manually-applied era (all migrations without a marker) is in place. */
const CORE_MARKER = "public.products";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function queryOnce(sql) {
  const response = await fetch(
    `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: sql }),
    },
  );
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  if (!response.ok) {
    const detail =
      typeof json === "string" ? json : JSON.stringify(json).slice(0, 600);
    const error = new Error(
      `Management API HTTP ${response.status}: ${detail}`,
    );
    error.isHttpError = true;
    throw error;
  }
  return json;
}

/** Retries transient network failures; HTTP errors are authoritative. */
async function query(sql) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await queryOnce(sql);
    } catch (error) {
      if (error?.isHttpError) throw error;
      lastError = error;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastError;
}

function sqlLiteral(value) {
  return `'${value.replace(/'/g, "''")}'`;
}

async function recordVersion(version, name, note) {
  await query(
    "insert into supabase_migrations.schema_migrations(version, name, statements) " +
      `values (${sqlLiteral(version)}, ${sqlLiteral(name)}, ARRAY[${sqlLiteral(note)}]) ` +
      "on conflict (version) do nothing",
  );
}

function listVersions(files) {
  return files.map((file) => ({
    file,
    version: file.split("_")[0],
    name: file.replace(/^[0-9]+_/, "").replace(/\.sql$/, ""),
  }));
}

/**
 * Returns the set of applied versions, creating + seeding the tracking
 * table when a legacy (hand-applied) project has none.
 */
async function ensureAppliedSet(entries) {
  await query("create schema if not exists supabase_migrations");
  await query(
    "create table if not exists supabase_migrations.schema_migrations (" +
      "version text primary key, name text, statements _text)",
  );

  const rows = await query(
    "select version from supabase_migrations.schema_migrations order by version asc",
  );
  if (!Array.isArray(rows)) {
    throw new Error(
      "Unexpected response while listing applied migrations: " +
        JSON.stringify(rows).slice(0, 300),
    );
  }
  const applied = new Set(
    rows.map((row) => String(row.version ?? "").trim()),
  );
  if (applied.size > 0) return applied;

  // Tracking table missing/empty: probe marker objects to learn what a
  // previous manual/SQL-Editor apply already created, then seed truthfully
  // in a single atomic INSERT (never row-by-row: a mid-loop network failure
  // would leave a partial seed that later runs misread as truth).
  const probes = [
    `to_regclass(${sqlLiteral(CORE_MARKER)}) is not null as core`,
    ...Object.entries(MIGRATION_MARKERS).map(
      ([version, relation]) =>
        `to_regclass(${sqlLiteral(relation)}) is not null as "m${version}"`,
    ),
  ];
  const [probe] = await query(`select ${probes.join(", ")}`);
  const hasCore = Boolean(probe?.core);

  const toSeed = entries.filter((entry) => {
    const marker = MIGRATION_MARKERS[entry.version];
    return marker ? Boolean(probe?.[`m${entry.version}`]) : hasCore;
  });

  console.log(
    "No migration tracking table found (previous migrations were likely " +
      "applied manually). Seeding it from existing database objects ...",
  );
  if (toSeed.length > 0) {
    const note = "seeded: object exists though tracking table was missing";
    const values = toSeed
      .map(
        (entry) =>
          `(${sqlLiteral(entry.version)}, ${sqlLiteral(entry.name)}, ARRAY[${sqlLiteral(note)}])`,
      )
      .join(", ");
    await query(
      "insert into supabase_migrations.schema_migrations(version, name, statements) " +
        `values ${values} on conflict (version) do nothing`,
    );
    for (const entry of toSeed) applied.add(entry.version);
    console.log(
      `Seeded ${toSeed.length} already-applied migration(s) into tracking.`,
    );
  }
  return applied;
}

async function main() {
  const files = (await readdir(migrationsDir))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const entries = listVersions(files);
  for (const entry of entries) {
    if (
      !/^[0-9]+$/.test(entry.version) ||
      !/^[A-Za-z0-9_]+$/.test(entry.name)
    ) {
      throw new Error(
        `Refusing to process unexpectedly named file: ${entry.file}`,
      );
    }
  }

  const applied = await ensureAppliedSet(entries);
  const pending = entries.filter((entry) => !applied.has(entry.version));

  if (pending.length === 0) {
    console.log("All migrations already applied. Nothing to do.");
    return;
  }

  console.log(
    `Pending migrations: ${pending.map((entry) => entry.file).join(", ")}`,
  );
  if (checkOnly) {
    console.log("--check given: applying nothing.");
    return;
  }

  for (const entry of pending) {
    const sql = await readFile(
      path.join(migrationsDir, entry.file),
      "utf8",
    );
    console.log(`Applying ${entry.file} ...`);
    await query(sql);
    try {
      await recordVersion(
        entry.version,
        entry.name,
        "applied by scripts/apply-migrations.mjs",
      );
    } catch (error) {
      console.warn(
        `Warning: applied ${entry.file} but could not record it in schema_migrations: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    console.log(`Applied ${entry.file}`);
  }
  console.log("Done. All migrations applied.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
