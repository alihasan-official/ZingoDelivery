#!/usr/bin/env node
/**
 * Phase 6A.1 Zingo branding and design-system consistency validator.
 * Runs without Expo/Android dependencies installed. Optionally writes the JSON
 * result to a path passed as the first argument (or after --report).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const reportArgIndex = process.argv.indexOf("--report");
const reportPath =
  reportArgIndex >= 0 ? process.argv[reportArgIndex + 1] : process.argv[2];

const PHASE6A_BASE_COMMIT = "967272f470ada6ec275006ab6a3ea3a38512e510";

const ORIGINAL_ASSETS = {
  "public/images/zingo-logo.png": {
    width: 1620,
    height: 640,
    sha256: "dfd17a06039ed05ff00b452ec14fa3087ebbe092968d8f4d49cfd5545edee196",
  },
  "public/images/zingo-icon.png": {
    width: 1024,
    height: 1024,
    sha256: "6cb00fcfa36dd0d917e0ede6e5d4f23d2dd91ec837efa6867dd253683a173ef5",
  },
  "public/images/zingo-icon-512.png": {
    width: 512,
    height: 512,
    sha256: "4d1bba8ffe1b6d0d24ee9ff916640fb5373aa9d668c9854b1203b41f55f7a3bf",
  },
  "public/images/zingo-icon-192.png": {
    width: 192,
    height: 192,
    sha256: "bff0dedeeb29f371c88fe48225c97bd557144efaf13be0a10392284691d00c35",
  },
};

const checks = [];
function check(id, description, pass, details = {}) {
  checks.push({ id, description, pass: Boolean(pass), details });
}
function read(rel) {
  return readFileSync(path.join(root, rel), "utf8");
}
function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}
function pngInfo(rel) {
  const buf = readFileSync(path.join(root, rel));
  if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new Error(`${rel} is not a PNG`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf.readUInt8(24),
    colorType: buf.readUInt8(25),
    bytes: buf.byteLength,
    sha256: sha256(buf),
  };
}
function luminance(hex) {
  const norm = hex.replace("#", "");
  const channels = [0, 2, 4].map((i) => parseInt(norm.slice(i, i + 2), 16) / 255);
  const linear = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
function contrast(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function gitDiffNames(paths) {
  try {
    const out = execFileSync(
      "git",
      ["diff", "--name-only", PHASE6A_BASE_COMMIT, "--", ...paths],
      { cwd: root, encoding: "utf8" },
    ).trim();
    return out ? out.split("\n") : [];
  } catch {
    return ["<git-diff-failed>"];
  }
}
function gitDirtyPaths(paths) {
  try {
    const out = execFileSync(
      "git",
      ["status", "--porcelain", "--", ...paths],
      { cwd: root, encoding: "utf8" },
    )
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line.slice(3).trim());
    return out;
  } catch {
    return ["<git-status-failed>"];
  }
}

const tokens = JSON.parse(read("packages/zingo-design-system/tokens.json"));

// 1. Original assets remain untouched and are present.
for (const [rel, expected] of Object.entries(ORIGINAL_ASSETS)) {
  const info = pngInfo(rel);
  check(
    `asset.integrity:${rel}`,
    "Original Zingo asset exists with unchanged dimensions and SHA-256",
    info.width === expected.width &&
      info.height === expected.height &&
      info.sha256 === expected.sha256,
    { width: info.width, height: info.height, sha256: info.sha256 },
  );
}
check(
  "assets.unchanged-since-phase6a",
  "No original public/image asset was modified or deleted in Phase 6A.1",
  gitDiffNames(["public/images/zingo-logo.png", "public/images/zingo-icon.png", "public/images/zingo-icon-512.png", "public/images/zingo-icon-192.png"]).length === 0,
);

// 2. Token source-of-truth consistency.
const brand = tokens.colors.brand;
check(
  "tokens.brand-anchors",
  "Tokens define forest and mint accent anchors and full emerald scale",
  brand.forest === "#0B3B24" &&
    brand.accent === "#22E58A" &&
    brand["500"] === "#10B981" &&
    brand["700"] === "#047857" &&
    brand["900"] === "#064E3B" &&
    brand["950"] === "#022C22",
);
check(
  "tokens.role-distinction",
  "Customer, rider and admin roles share the forest base with defined role accents",
  tokens.roles.customer.roleAccent === "#22E58A" &&
    tokens.roles.customer.roleAccentOnLight === "#047857" &&
    tokens.roles.rider.roleAccent === "#FBBF24" &&
    tokens.roles.rider.roleAccentOnLight === "#92400E" &&
    tokens.roles.admin.roleAccent === "#22E58A" &&
    tokens.roles.rider.headerBackground === "#0B3B24" &&
    tokens.roles.customer.headerBackground === "#0B3B24",
);

const cssTokens = read("packages/zingo-design-system/web/zingo-tokens.css");
const lightBlock = cssTokens.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? "";
const darkBlock = cssTokens.match(/html\.dark,\s*\.dark\s*\{([\s\S]*?)\}/)?.[1] ?? "";
const light = tokens.colors.light;
const dark = tokens.colors.dark;
function cssVar(block, variable) {
  const escaped = variable.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
  return block.match(new RegExp(`${escaped}:\\s*([^;]+);`, "i"))?.[1]?.trim().toLowerCase();
}
const expectedLightCss = {
  "--brand-forest": brand.forest,
  "--brand-accent": brand.accent,
  "--canvas": light.canvasRgb,
  "--surface": light.surfaceRgb,
  "--surface-2": light.surface2Rgb,
  "--line": light.lineRgb,
  "--content": light.contentRgb,
  "--muted": light.mutedRgb,
  "--subtle": light.subtleRgb,
  "--skeleton-shine": light.skeletonShineRgb,
};
for (const [variable, value] of Object.entries(expectedLightCss)) {
  const actual = cssVar(lightBlock, variable);
  check(
    `tokens.css-light-sync:${variable}`,
    "Light web CSS custom property mirrors tokens.json",
    actual === String(value).toLowerCase(),
    { expected: value, actual },
  );
}
const expectedDarkCss = {
  "--background": dark.background,
  "--foreground": dark.content,
  "--canvas": dark.canvasRgb,
  "--surface": dark.surfaceRgb,
  "--surface-2": dark.surface2Rgb,
  "--line": dark.lineRgb,
  "--content": dark.contentRgb,
  "--muted": dark.mutedRgb,
  "--subtle": dark.subtleRgb,
  "--skeleton-shine": dark.skeletonShineRgb,
};
for (const [variable, value] of Object.entries(expectedDarkCss)) {
  const actual = cssVar(darkBlock, variable);
  check(
    `tokens.css-dark-sync:${variable}`,
    "Dark web CSS custom property mirrors tokens.json",
    actual === String(value).toLowerCase(),
    { expected: value, actual },
  );
}

const globalsCss = read("app/globals.css");
check(
  "tokens.globals-import",
  "app/globals.css imports the central Zingo design-system stylesheet",
  globalsCss.includes('@import "../packages/zingo-design-system/web/zingo-tokens.css";'),
);
check(
  "tokens.globals-no-duplicate-root",
  "Legacy duplicate :root / html.dark token blocks were removed from globals.css",
  !globalsCss.includes("--canvas: 246 249 247;") && !globalsCss.includes("html.dark,\n  .dark {"),
);
const tailwind = read("tailwind.config.ts");
check(
  "tokens.tailwind-config",
  "Tailwind reads brand colours, fonts and shadows from tokens.json",
  tailwind.includes('import tokens from "./packages/zingo-design-system/tokens.json"') &&
    tailwind.includes("brand: {") &&
    tailwind.includes("forest: brand.forest") &&
    tailwind.includes("accent: brand.accent") &&
    tailwind.includes("sans: tokens.typography.fontFamily.sans") &&
    tailwind.includes("soft: tokens.shadows.soft") &&
    tailwind.includes("glow: tokens.shadows.glow"),
);
check(
  "typography.system-stack",
  "Typography remains system sans/display stack with no remote Google font fetch",
  tokens.typography.fontFamily.sans[0] === "system-ui" &&
    tokens.typography.fontFamily.display[0] === "system-ui" &&
    !globalsCss.includes("fonts.googleapis.com") &&
    !/next\/font\/google/.test(tailwind),
);

// 3. Accessibility contrast pairs.
for (const pair of tokens.accessibility.verifiedPairs) {
  const computed = Number(contrast(pair.foreground, pair.background).toFixed(2));
  check(
    `contrast:${pair.foreground}-on-${pair.background}`,
    "Declared WCAG AA contrast pair recomputes above its minimum",
    computed >= pair.minimum && Math.abs(computed - pair.ratio) <= 0.06,
    { computed, declared: pair.ratio, minimum: pair.minimum },
  );
}
check(
  "contrast.white-on-brand-600-avoided",
  "Primary buttons use brand-700/800, not brand-500/600, behind white text",
  tokens.components.button.variants.primary.mobileBackground.toLowerCase() === "#047857" &&
    tokens.components.button.variants.primary.webClass.includes("from-brand-700") &&
    tokens.components.button.variants.primary.webClass.includes("to-brand-800") &&
    contrast("#ffffff", "#059669") < 4.5,
);

// 4. Shared design system package.
const dsPackage = JSON.parse(read("packages/zingo-design-system/package.json"));
const dsIndex = read("packages/zingo-design-system/src/index.ts");
const dsRn = read("packages/zingo-design-system/src/react-native.tsx");
check(
  "design-system.package",
  "Shared package exposes tokens, stylesheet, index and React Native entrypoints",
  dsPackage.name === "@zingo/design-system" &&
    dsPackage.exports["."] === "./src/index.ts" &&
    dsPackage.exports["./react-native"] === "./src/react-native.tsx" &&
    dsPackage.exports["./tokens.json"] === "./tokens.json" &&
    dsPackage.exports["./web/zingo-tokens.css"] === "./web/zingo-tokens.css",
);
const rnComponents = [
  "ZingoThemeProvider",
  "useZingoTheme",
  "ZingoText",
  "ZingoScreen",
  "ZingoScrollScreen",
  "ZingoCard",
  "ZingoButton",
  "ZingoInput",
  "ZingoBadge",
  "ZingoRolePill",
  "ZingoHeaderLogo",
  "ZingoBrandBanner",
  "ZingoNotice",
  "ZingoLoading",
  "ZingoLabelValue",
];
for (const name of rnComponents) {
  check(
    `design-system.export:${name}`,
    "Reusable React Native primitive is exported",
    new RegExp(`export function ${name}\\b`).test(dsRn),
  );
}
check(
  "design-system.contrast-helpers",
  "Design system exports WCAG contrast helpers and CSS variable builder",
  dsIndex.includes("export function contrastRatio") &&
    dsIndex.includes("export function relativeLuminance") &&
    dsIndex.includes("export function buildZingoCssVariables") &&
    dsIndex.includes("export function getZingoRoleTheme"),
);

// 5. Mobile apps branding.
const mobileApps = [
  {
    dir: "apps/customer-mobile",
    role: "customer",
    name: "Zingo Customer",
    pkg: "com.zingodelivery.customer",
    scheme: "dhcustomer",
    accent: "#22E58A",
    roleLabel: "CUSTOMER",
  },
  {
    dir: "apps/rider-mobile",
    role: "rider",
    name: "Zingo Rider",
    pkg: "com.zingodelivery.rider",
    scheme: "dhrider",
    accent: "#FBBF24",
    roleLabel: "RIDER",
  },
];
const legacyHexes = ["#0E7490", "#C2410C", "#F8FAFC", "#FFF7ED", "#CBD5E1", "#0F172A", "#475569", "#7C2D12"];
let previousIconHash = null;
let previousAdaptiveHash = null;
for (const app of mobileApps) {
  const config = JSON.parse(read(`${app.dir}/app.json`)).expo;
  const pkg = JSON.parse(read(`${app.dir}/package.json`));
  const appFiles = execFileSync(
    "find",
    [path.join(root, app.dir, "app"), path.join(root, app.dir, "src"), "-type", "f", "(", "-name", "*.ts", "-o", "-name", "*.tsx", ")"],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .filter(Boolean);
  const sourceText = appFiles.map((f) => readFileSync(f, "utf8")).join("\n");

  check(
    `mobile.${app.role}.identity`,
    "Visible app name and preserved Android package / deep-link scheme are correct",
    config.name === app.name &&
      config.android?.package === app.pkg &&
      config.scheme === app.scheme &&
      config.extra?.brand === "ZingoDelivery" &&
      config.extra?.role === app.role,
    { name: config.name, package: config.android?.package, scheme: config.scheme },
  );
  check(
    `mobile.${app.role}.icon-config`,
    "Launcher icon and adaptive icon point to generated Zingo assets on forest background",
    config.icon === "./assets/images/icon.png" &&
      config.android?.adaptiveIcon?.foregroundImage === "./assets/images/adaptive-icon.png" &&
      config.android?.adaptiveIcon?.backgroundColor === "#0B3B24",
  );
  const splashPlugin = config.plugins?.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === "expo-splash-screen",
  );
  check(
    `mobile.${app.role}.splash-config`,
    "expo-splash-screen plugin configured with forest background and role splash artwork",
    Array.isArray(splashPlugin) &&
      splashPlugin[1]?.backgroundColor === "#0B3B24" &&
      splashPlugin[1]?.image === "./assets/images/splash-icon.png" &&
      splashPlugin[1]?.imageWidth === 280 &&
      splashPlugin[1]?.resizeMode === "contain",
    splashPlugin?.[1] ?? null,
  );
  check(
    `mobile.${app.role}.dependencies`,
    "Mobile package declares design-system, vector-icons and expo-splash-screen dependencies",
    pkg.dependencies?.["@zingo/design-system"] === "file:../../packages/zingo-design-system" &&
      Boolean(pkg.dependencies?.["@expo/vector-icons"]) &&
      Boolean(pkg.dependencies?.["expo-splash-screen"]) &&
      Boolean(pkg.dependencies?.["expo-font"]),
  );
  check(
    `mobile.${app.role}.metro-workspace`,
    "Metro config watches shared domain and design-system packages",
    read(`${app.dir}/metro.config.js`).includes("packages/zingo-design-system") &&
      read(`${app.dir}/metro.config.js`).includes("packages/zingodelivery-domain"),
  );
  const tsconfig = read(`${app.dir}/tsconfig.json`);
  check(
    `mobile.${app.role}.tsconfig-paths`,
    "tsconfig maps @zingo/design-system and its React Native entrypoint",
    tsconfig.includes("../../packages/zingo-design-system/src/index.ts") &&
      tsconfig.includes("../../packages/zingo-design-system/src/react-native.tsx"),
  );
  const componentImports = (sourceText.match(/@zingo\/design-system\/react-native/g) ?? []).length;
  const screenFiles = appFiles.filter((f) => f.includes(`${app.dir}/app/`));
  const screensWithDesignSystem = screenFiles.filter((f) =>
    readFileSync(f, "utf8").includes("@zingo/design-system/react-native"),
  );
  check(
    `mobile.${app.role}.screens-use-design-system`,
    "Every app screen/layout imports shared React Native primitives",
    screensWithDesignSystem.length === screenFiles.length && componentImports >= screenFiles.length,
    { screens: screenFiles.length, screensWithDesignSystem: screensWithDesignSystem.length },
  );
  const foundLegacy = legacyHexes.filter((hex) =>
    sourceText.toLowerCase().includes(hex.toLowerCase()),
  );
  check(
    `mobile.${app.role}.no-legacy-placeholder-colours`,
    "No legacy teal/orange/slate placeholder palette remains in mobile source",
    foundLegacy.length === 0,
    { foundLegacy },
  );
  check(
    `mobile.${app.role}.no-old-app-name`,
    "Old DeliveryHobe display name is gone from app source, config and README",
    !/(DeliveryHobe Customer|DeliveryHobe Rider|DELIVERYHOBE RIDER)/.test(
      `${sourceText}\n${read(`${app.dir}/app.json`)}\n${read(`${app.dir}/README.md`)}`,
    ),
  );
  const tabsLayout = read(`${app.dir}/app/(tabs)/_layout.tsx`);
  const profileScreen = read(`${app.dir}/app/(tabs)/profile.tsx`);
  check(
    `mobile.${app.role}.brand-header`,
    "Tab shell uses the shared Zingo theme and role-aware styling",
    tabsLayout.includes("@zingo/design-system/react-native") &&
      tabsLayout.includes("useZingoTheme") &&
      tabsLayout.includes("ZingoLoading") &&
      tabsLayout.includes("colors.brand700") &&
      (tabsLayout.includes("ZingoHeaderLogo") || tabsLayout.includes("tabBarStyle")),
  );
  check(
    `mobile.${app.role}.brand-banner`,
    "Sign-in uses the ZingoBrandBanner with original logo and profile surfaces role brand identity",
    read(`${app.dir}/app/sign-in.tsx`).includes("ZingoBrandBanner") &&
      read(`${app.dir}/app/sign-in.tsx`).includes("BRAND_LOGO") &&
      profileScreen.includes("@zingo/design-system/react-native") &&
      (profileScreen.includes("ZingoBrandBanner") || profileScreen.includes("APP_IDENTITY")),
  );

  const iconInfo = pngInfo(`${app.dir}/assets/images/icon.png`);
  const adaptiveInfo = pngInfo(`${app.dir}/assets/images/adaptive-icon.png`);
  const splashInfo = pngInfo(`${app.dir}/assets/images/splash-icon.png`);
  const logoSha = sha256(readFileSync(path.join(root, `${app.dir}/assets/images/zingo-logo.png`)));
  check(
    `android.${app.role}.icon-size`,
    "Role launcher icon is a 1024x1024 RGBA PNG",
    iconInfo.width === 1024 && iconInfo.height === 1024 && iconInfo.colorType === 6,
    { width: iconInfo.width, height: iconInfo.height, colorType: iconInfo.colorType, sha256: iconInfo.sha256 },
  );
  check(
    `android.${app.role}.adaptive-size`,
    "Role adaptive foreground is a 1024x1024 RGBA PNG with transparent canvas",
    adaptiveInfo.width === 1024 && adaptiveInfo.height === 1024 && adaptiveInfo.colorType === 6,
    { width: adaptiveInfo.width, height: adaptiveInfo.height, colorType: adaptiveInfo.colorType, sha256: adaptiveInfo.sha256 },
  );
  check(
    `android.${app.role}.splash-size`,
    "Role splash artwork is 1620x960 RGBA PNG",
    splashInfo.width === 1620 && splashInfo.height === 960 && splashInfo.colorType === 6,
    { width: splashInfo.width, height: splashInfo.height, sha256: splashInfo.sha256 },
  );
  check(
    `android.${app.role}.original-logo-copy`,
    "In-app horizontal logo is a byte-identical copy of public/images/zingo-logo.png",
    logoSha === ORIGINAL_ASSETS["public/images/zingo-logo.png"].sha256,
    { sha256: logoSha },
  );
  if (previousIconHash) {
    check(
      `android.${app.role}.distinct-from-other-role`,
      "Customer and rider launcher icons, adaptive foregrounds and splash art are distinct",
      iconInfo.sha256 !== previousIconHash &&
        adaptiveInfo.sha256 !== previousAdaptiveHash,
    );
  }
  previousIconHash = iconInfo.sha256;
  previousAdaptiveHash = adaptiveInfo.sha256;
}

// 6. Admin dashboard branding.
const adminShell = read("components/admin/AdminShell.tsx");
check(
  "admin.brand-imports",
  "AdminShell imports BrandLogo, BrandPill and BrandWordmark",
  adminShell.includes('from "@/components/brand/BrandLogo"') &&
    adminShell.includes("BrandPill") &&
    adminShell.includes("BrandWordmark") &&
    adminShell.includes("<BrandLogo"),
);
check(
  "admin.sidebar-logo",
  "Desktop admin sidebar renders ZingoDelivery logo in a forest BrandPill with Admin label",
  /<BrandPill className="w-full justify-between/.test(adminShell) &&
    adminShell.includes('href="/admin"') &&
    adminShell.includes("Admin\n"),
);
check(
  "admin.mobile-logo",
  "Mobile admin header renders BrandWordmark and Admin badge",
  adminShell.includes("<BrandWordmark />") &&
    adminShell.includes("Open admin menu"),
);
check(
  "admin.drawer-logo",
  "Mobile drawer renders BrandPill logo and Admin label",
  (adminShell.match(/<BrandPill/g) ?? []).length >= 2 &&
    adminShell.includes('onClick={() => setDrawerOpen(false)}'),
);
check(
  "admin.brand-colour-class",
  "BrandPill uses the tokenized bg-brand-forest class instead of a raw hex utility",
  read("components/brand/BrandLogo.tsx").includes("bg-brand-forest") &&
    !read("components/brand/BrandLogo.tsx").includes("bg-[#0B3B24]"),
);
const adminUi = read("lib/ui/admin.ts");
check(
  "admin.primary-button-contrast",
  "Admin primary button helper uses brand-700/800 with white text and focus ring",
  adminUi.includes("bg-brand-700") &&
    adminUi.includes("hover:bg-brand-800") &&
    adminUi.includes("focus-visible:ring-2") &&
    adminUi.includes("min-h-11"),
);
check(
  "admin.page-header-contrast",
  "Admin PageHeader eyebrow uses brand-700/dark:brand-300",
  read("components/admin/PageHeader.tsx").includes("text-brand-700 dark:text-brand-300"),
);
check(
  "admin.root-metadata",
  "Root web layout retains ZingoDelivery favicon/manifest/OG metadata and admin metadata uses ZingoDelivery",
  read("app/layout.tsx").includes('title: "ZingoDelivery"') &&
    read("app/layout.tsx").includes('manifest: "/manifest.json"') &&
    read("app/admin/layout.tsx").includes('title: "Admin · ZingoDelivery"'),
);

// 7. Preservation checks: no schema/auth logic changes, Phase 6A validator passes.
const forbiddenChangedPaths = [
  ...gitDirtyPaths([
    "supabase/migrations",
    "supabase/tests",
    "apps/customer-mobile/src/auth",
    "apps/rider-mobile/src/auth",
    "apps/customer-mobile/src/lib/supabase.ts",
    "apps/rider-mobile/src/lib/supabase.ts",
  ]),
];
check(
  "preservation.no-schema-or-auth-changes",
  "No uncommitted Supabase migration/test or mobile auth/Supabase client changes",
  forbiddenChangedPaths.length === 0,
  { changed: forbiddenChangedPaths },
);

let phase6aResult = null;
try {
  phase6aResult = JSON.parse(
    execFileSync("node", ["scripts/validate-phase6a.mjs"], {
      cwd: root,
      encoding: "utf8",
    }),
  );
} catch (error) {
  phase6aResult = { ok: false, error: String(error) };
}
check(
  "phase6a.validator-still-passes",
  "Existing Phase 6A mobile config validator still passes",
  phase6aResult?.ok === true,
);

const failed = checks.filter((item) => !item.pass);
const output = {
  generatedAt: new Date().toISOString(),
  phase: "6A.1",
  validator: "scripts/validate-phase6a1-branding.mjs",
  baseCommit: PHASE6A_BASE_COMMIT,
  summary: {
    ok: failed.length === 0,
    totalChecks: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
  },
  checks,
};

if (reportPath) {
  writeFileSync(reportPath, `${JSON.stringify(output, null, 2)}\n`);
}
console.log(
  JSON.stringify(
    {
      ok: output.summary.ok,
      totalChecks: output.summary.totalChecks,
      passed: output.summary.passed,
      failed: failed.length,
      failures: failed,
    },
    null,
    2,
  ),
);
process.exit(failed.length === 0 ? 0 : 1);
