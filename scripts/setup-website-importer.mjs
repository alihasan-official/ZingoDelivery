#!/usr/bin/env node
/**
 * One-command, zero-manual setup for the website catalogue importer.
 *
 *   npm run setup:website-importer
 *
 * What it does for you (no dashboard-clicking, no copy-pasting secrets):
 *   1. Generates WEBSITE_IMPORT_SECRET_KEY + CRON_SECRET if missing and
 *      writes them to .env.local (existing values are kept; a backup of
 *      the previous .env.local is saved as .env.local.backup).
 *   2. Stores both secrets in GitHub repo secrets via the `gh` CLI when
 *      available (so CI/future automation can use them).
 *   3. Applies any pending Supabase migrations (042, 043, ...) via the
 *      Management API — this is the ONE step that needs you, because only
 *      the Supabase account owner can grant access: paste a personal
 *      access token once (https://supabase.com/dashboard/account/tokens).
 *      It is then stored as a GitHub secret, so migrations apply
 *      automatically on every future push. Skip by pressing Enter.
 *   4. Verifies the importer tables exist via the REST API.
 *
 * Production needs NO new env vars afterwards: the credential-encryption
 * key falls back to a derivation from SUPABASE_SERVICE_ROLE_KEY, and the
 * cron secret lives in the database (migration 043) with pg_cron calling
 * the endpoint every minute. The generated env values are belt-and-braces
 * for local dev and external crons.
 *
 * Non-interactive: set CI=1 (or pipe stdin) to skip the token prompt.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env.local");
const applyScript = path.join(root, "scripts", "apply-migrations.mjs");
const interactive = Boolean(process.stdin.isTTY) && !process.env.CI;

function log(message) {
  console.log(message);
}

function parseEnvFile(content) {
  const values = new Map();
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match) values.set(match[1], match[2]);
  }
  return values;
}

function upsertEnv(content, key, value) {
  const pattern = new RegExp(`^${key}=.*$`, "m");
  const line = `${key}=${value}`;
  if (pattern.test(content)) return content.replace(pattern, line);
  const sep = content.length === 0 || content.endsWith("\n") ? "" : "\n";
  return `${content}${sep}${line}\n`;
}

function ensureLocalSecrets() {
  const existed = existsSync(envPath);
  const content = existed ? readFileSync(envPath, "utf8") : "";
  if (existed) {
    try {
      copyFileSync(envPath, `${envPath}.backup`);
    } catch {
      // Backup is best-effort only.
    }
  }
  const values = parseEnvFile(content);
  const generated = {};
  let next = content;

  for (const key of ["WEBSITE_IMPORT_SECRET_KEY", "CRON_SECRET"]) {
    const current = values.get(key) ?? "";
    if (current.trim().length >= 32) {
      log(`- ${key}: already present in .env.local (kept)`);
      generated[key] = current.trim();
    } else {
      const value = randomBytes(48).toString("base64url");
      generated[key] = value;
      next = upsertEnv(next, key, value);
      log(`- ${key}: generated and written to .env.local`);
    }
  }
  if (next !== content) writeFileSync(envPath, next);
  return { values: parseEnvFile(next), generated };
}

function ghAvailable() {
  const result = spawnSync("gh", ["--version"], { encoding: "utf8" });
  return result.status === 0;
}

function setGhSecret(name, value) {
  const result = spawnSync("gh", ["secret", "set", name], {
    input: value,
    encoding: "utf8",
  });
  if (result.status === 0) {
    log(`- GitHub secret ${name}: stored`);
    return true;
  }
  log(`- GitHub secret ${name}: skipped (gh failed: ${(result.stderr ?? "").trim().slice(0, 160)})`);
  return false;
}

function promptHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    let value = "";
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.pause();
      try {
        stdin.setRawMode(false);
      } catch {
        // Non-TTY stdin may not support raw mode.
      }
    };
    const onData = (buffer) => {
      const text = buffer.toString();
      if (text.includes("\n") || text.includes("\r")) {
        cleanup();
        process.stdout.write("\n");
        resolve(value.trim());
      } else if (text === "\u0003") {
        cleanup();
        process.exit(130);
      } else if (text === "\u007f" || text === "\b") {
        value = value.slice(0, -1);
      } else {
        value += text;
      }
    };
    try {
      stdin.setRawMode(true);
    } catch {
      // Fall through; data events still arrive on most terminals.
    }
    stdin.resume();
    stdin.on("data", onData);
  });
}

async function obtainAccessToken() {
  const fromEnv = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  if (!interactive) return "";
  log("");
  log("One-time step (only you can do this — it grants access to YOUR Supabase project):");
  log("  1. Open https://supabase.com/dashboard/account/tokens");
  log("  2. Create a token, then paste it below (input hidden).");
  log("  Press Enter to skip — migrations can be applied later by re-running this script.");
  const token = await promptHidden("Supabase access token (Enter to skip): ");
  return token;
}

function applyMigrations(token) {
  const result = spawnSync(process.execPath, [applyScript], {
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: token },
    stdio: "inherit",
  });
  return result.status === 0;
}

async function verifyTables(values) {
  const url = (values.get("NEXT_PUBLIC_SUPABASE_URL") ?? "").trim();
  const anonKey =
    (values.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") ??
      values.get("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ??
      "").trim();
  if (!url || !anonKey) {
    log("- Verify: skipped (NEXT_PUBLIC_SUPABASE_URL / anon key not in .env.local)");
    return null;
  }
  try {
    const response = await fetch(
      `${url.replace(/\/$/, "")}/rest/v1/website_import_sources?select=id&limit=1`,
      {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
      },
    );
    if (response.status === 200) {
      log("- Verify: website_import_sources table exists — migrations applied");
      return true;
    }
    if (response.status === 404) {
      log("- Verify: website_import_sources missing (HTTP 404) — migrations not applied yet");
      return false;
    }
    log(`- Verify: unexpected HTTP ${response.status} from REST API`);
    return null;
  } catch (error) {
    log(`- Verify: request failed (${error instanceof Error ? error.message : String(error)})`);
    return null;
  }
}

async function main() {
  log("Setting up the website catalogue importer (automatic) ...\n");
  const { values, generated } = ensureLocalSecrets();

  if (ghAvailable()) {
    for (const key of ["WEBSITE_IMPORT_SECRET_KEY", "CRON_SECRET"]) {
      setGhSecret(key, generated[key]);
    }
  } else {
    log("- GitHub CLI (gh) not available: skipped GitHub secrets (optional).");
  }

  const token = await obtainAccessToken();
  let applied = false;
  if (token) {
    log("");
    applied = applyMigrations(token);
    if (applied && ghAvailable()) {
      setGhSecret("SUPABASE_ACCESS_TOKEN", token);
      log("- Future migrations will now auto-apply on every push to main.");
    }
  } else {
    log("- Migrations: skipped (no access token). Everything else is ready; the importer page shows a setup banner until migrations are applied.");
  }

  log("");
  const verified = await verifyTables(values);

  log("\nSummary:");
  log("- Local secrets: ready in .env.local");
  log("- Production: no new env vars needed (encryption key derives from SUPABASE_SERVICE_ROLE_KEY; cron secret is generated in the database by migration 043 and pg_cron calls the endpoint every minute)");
  if (verified === true) {
    log("- Migrations: applied — website importer is READY. Open /admin/catalogue/website-importer");
  } else if (applied) {
    log("- Migrations: applied by this script — website importer is READY.");
  } else {
    log("- Migrations: PENDING. To finish (10 seconds, one-time):");
    log("    npm run setup:website-importer   (then paste your Supabase access token)");
    log("  or: SUPABASE_ACCESS_TOKEN=sbp_... npm run db:apply");
    log("  Get a token at https://supabase.com/dashboard/account/tokens");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
