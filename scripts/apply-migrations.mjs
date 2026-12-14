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
 * Idempotent: compares local supabase/migrations/*.sql against
 * supabase_migrations.schema_migrations and applies only what is missing,
 * recording each applied version the same way the Supabase CLI would.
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

async function query(sql) {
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
    throw new Error(`Management API HTTP ${response.status}: ${detail}`);
  }
  return json;
}

function sqlLiteral(value) {
  return `'${value.replace(/'/g, "''")}'`;
}

async function main() {
  const appliedRows = await query(
    "select version from supabase_migrations.schema_migrations order by version asc",
  );
  if (!Array.isArray(appliedRows)) {
    throw new Error(
      "Unexpected response while listing applied migrations: " +
        JSON.stringify(appliedRows).slice(0, 300),
    );
  }
  const applied = new Set(
    appliedRows.map((row) => String(row.version ?? "").trim()),
  );

  const files = (await readdir(migrationsDir))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const pending = files.filter((name) => {
    const version = name.split("_")[0];
    return !applied.has(version);
  });

  if (pending.length === 0) {
    console.log("All migrations already applied. Nothing to do.");
    return;
  }

  console.log(`Pending migrations: ${pending.join(", ")}`);
  if (checkOnly) {
    console.log("--check given: applying nothing.");
    return;
  }

  for (const file of pending) {
    const version = file.split("_")[0];
    const name = file.replace(/^[0-9]+_/, "").replace(/\.sql$/, "");
    if (!/^[0-9]+$/.test(version) || !/^[A-Za-z0-9_]+$/.test(name)) {
      throw new Error(`Refusing to apply unexpectedly named file: ${file}`);
    }
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    console.log(`Applying ${file} ...`);
    await query(sql);
    try {
      await query(
        "insert into supabase_migrations.schema_migrations(version, name, statements) " +
          `values (${sqlLiteral(version)}, ${sqlLiteral(name)}, ARRAY['applied by scripts/apply-migrations.mjs']) ` +
          "on conflict (version) do nothing",
      );
    } catch (error) {
      console.warn(
        `Warning: applied ${file} but could not record it in schema_migrations: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    console.log(`Applied ${file}`);
  }
  console.log("Done. All migrations applied.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
