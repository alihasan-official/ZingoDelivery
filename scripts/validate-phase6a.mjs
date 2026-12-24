#!/usr/bin/env node
/**
 * Validates the Phase 6A mobile scaffold configuration without requiring
 * Expo/Android dependencies to be installed.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const apps = [
  { dir: "apps/customer-mobile", expectedPackage: "com.zingodelivery.customer", expectedScheme: "dhcustomer" },
  { dir: "apps/rider-mobile", expectedPackage: "com.zingodelivery.rider", expectedScheme: "dhrider" },
];

const errors = [];
const results = [];

function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new Error("not a PNG");
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

for (const app of apps) {
  const dir = path.join(root, app.dir);
  const configPath = path.join(dir, "app.json");
  const config = JSON.parse(fs.readFileSync(configPath, "utf8")).expo;
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  const appErrors = [];

  if (config.android?.package !== app.expectedPackage) {
    appErrors.push(`android.package expected ${app.expectedPackage}, got ${config.android?.package}`);
  }
  if (config.scheme !== app.expectedScheme) {
    appErrors.push(`scheme expected ${app.expectedScheme}, got ${config.scheme}`);
  }
  if (config.android?.package === "com.deliveryhobe.instant") {
    appErrors.push("must not reuse original com.deliveryhobe.instant application id");
  }
  const requiredFiles = [
    "app/_layout.tsx",
    "app/(tabs)/_layout.tsx",
    "app/sign-in.tsx",
    "app/orders/[id].tsx",
    "src/lib/supabase.ts",
    "src/auth/AuthProvider.tsx",
    ".env.example",
  ];
  for (const rel of requiredFiles) {
    if (!fs.existsSync(path.join(dir, rel))) appErrors.push(`missing ${rel}`);
  }
  const icon = path.join(dir, "assets/images/icon.png");
  const adaptive = path.join(dir, "assets/images/adaptive-icon.png");
  const iconSize = pngSize(icon);
  const adaptiveSize = pngSize(adaptive);
  if (iconSize.width !== 1024 || iconSize.height !== 1024) appErrors.push("icon.png must be 1024x1024");
  if (adaptiveSize.width !== 1024 || adaptiveSize.height !== 1024) appErrors.push("adaptive-icon.png must be 1024x1024");
  if (!pkg.dependencies?.["@zingodelivery/domain"]) appErrors.push("missing @zingodelivery/domain dependency");
  if (!pkg.dependencies?.["@supabase/supabase-js"]) appErrors.push("missing @supabase/supabase-js dependency");
  const envExample = fs.readFileSync(path.join(dir, ".env.example"), "utf8");
  if (/service_role|sb_secret/i.test(envExample.replace(/^#.*$/gm, ""))) {
    appErrors.push(".env.example must not include service-role/secret keys");
  }
  const supabaseSource = fs.readFileSync(path.join(dir, "src/lib/supabase.ts"), "utf8");
  if (!supabaseSource.includes("sb_secret_") || !supabaseSource.includes("service_role")) {
    appErrors.push("supabase client must reject secret/service-role keys");
  }
  if (!supabaseSource.includes("SecureStore")) appErrors.push("supabase client should use SecureStore storage");

  results.push({
    app: config.name,
    directory: app.dir,
    androidPackage: config.android?.package,
    scheme: config.scheme,
    icon: iconSize,
    adaptiveIcon: adaptiveSize,
    filesChecked: requiredFiles.length,
    ok: appErrors.length === 0,
    errors: appErrors,
  });
  errors.push(...appErrors.map((e) => `${app.dir}: ${e}`));
}

const customer = results[0];
const rider = results[1];
if (customer.androidPackage === rider.androidPackage) errors.push("apps share the same android package id");
if (customer.scheme === rider.scheme) errors.push("apps share the same deep link scheme");

const output = { ok: errors.length === 0, apps: results, errors };
console.log(JSON.stringify(output, null, 2));
process.exit(errors.length === 0 ? 0 : 1);
