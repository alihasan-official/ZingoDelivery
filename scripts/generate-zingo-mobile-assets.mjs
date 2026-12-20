#!/usr/bin/env node
/**
 * Generates brand-consistent Zingo Customer / ZingoDelivery Rider Android assets from
 * the original ZingoDelivery artwork in public/images. The original logo is
 * embedded without recolouring or distortion; only a small role accent bar and
 * splash-screen role label are added to keep the two launchers distinct.
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { Resvg } from "@resvg/resvg-js";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const tokens = JSON.parse(
  readFileSync(path.join(root, "packages/zingo-design-system/tokens.json"), "utf8"),
);

const logoPath = path.join(root, "public/images/zingo-logo.png");
const iconPath = path.join(root, "public/images/zingo-icon.png");
const logoDataUrl = `data:image/png;base64,${readFileSync(logoPath).toString("base64")}`;
const iconDataUrl = `data:image/png;base64,${readFileSync(iconPath).toString("base64")}`;

const apps = [
  {
    dir: "apps/customer-mobile",
    roleLabel: "CUSTOMER",
    accent: tokens.roles.customer.roleAccent,
    background: tokens.roles.customer.adaptiveIconBackground,
  },
  {
    dir: "apps/rider-mobile",
    roleLabel: "RIDER",
    accent: tokens.roles.rider.roleAccent,
    background: tokens.roles.rider.adaptiveIconBackground,
  },
];

const explicitFontFiles = [
  "/system/fonts/DroidSans-Bold.ttf",
  "/system/fonts/DroidSans.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
].filter((fontPath) => existsSync(fontPath));

function renderSvg(svg, outputPath) {
  const resvg = new Resvg(svg, {
    font:
      explicitFontFiles.length > 0
        ? {
            fontFiles: explicitFontFiles,
            loadSystemFonts: false,
            defaultFontFamily: "Droid Sans",
          }
        : { loadSystemFonts: true, defaultFontFamily: "sans-serif" },
  });
  const png = resvg.render().asPng();
  mkdirSync(path.dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, png);
  return png;
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

const report = [];

for (const app of apps) {
  const assetsDir = path.join(root, app.dir, "assets/images");
  mkdirSync(assetsDir, { recursive: true });

  // Untouched original horizontal lockup for dark in-app headers/banners.
  const copiedLogoPath = path.join(assetsDir, "zingo-logo.png");
  copyFileSync(logoPath, copiedLogoPath);

  // Legacy launcher icon: original 1024 square artwork + role accent bar.
  const legacySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" fill="${app.background}"/>
  <image href="${iconDataUrl}" x="0" y="0" width="1024" height="1024"/>
  <rect x="402" y="800" width="220" height="24" rx="12" fill="${app.accent}"/>
</svg>`;
  const legacyPng = renderSvg(legacySvg, path.join(assetsDir, "icon.png"));

  // Adaptive foreground: transparent canvas, original artwork scaled uniformly
  // to 84% around the centre, plus the centered role accent bar.
  const adaptiveSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <image href="${iconDataUrl}" x="82" y="82" width="860" height="860"/>
  <rect x="402" y="786" width="220" height="24" rx="12" fill="${app.accent}"/>
</svg>`;
  const adaptivePng = renderSvg(
    adaptiveSvg,
    path.join(assetsDir, "adaptive-icon.png"),
  );

  // Role-specific splash artwork on the transparent layer; Expo paints the
  // #0B3B24 background behind it so the white logo keeps its required contrast.
  const splashSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1620" height="960" viewBox="0 0 1620 960">
  <image href="${logoDataUrl}" x="110" y="96" width="1400" height="553.086"/>
  <rect x="710" y="714" width="200" height="4" rx="2" fill="${app.accent}"/>
  <text x="810" y="824" text-anchor="middle" font-family="Droid Sans, Noto Sans, sans-serif" font-size="62" font-weight="700" letter-spacing="12" fill="${app.accent}">${app.roleLabel}</text>
</svg>`;
  const splashPng = renderSvg(
    splashSvg,
    path.join(assetsDir, "splash-icon.png"),
  );

  report.push({
    directory: app.dir,
    roleLabel: app.roleLabel,
    icon: {
      path: path.join(app.dir, "assets/images/icon.png"),
      width: 1024,
      height: 1024,
      bytes: legacyPng.byteLength,
      sha256: sha256(legacyPng),
    },
    adaptiveIcon: {
      path: path.join(app.dir, "assets/images/adaptive-icon.png"),
      width: 1024,
      height: 1024,
      bytes: adaptivePng.byteLength,
      sha256: sha256(adaptivePng),
    },
    splashIcon: {
      path: path.join(app.dir, "assets/images/splash-icon.png"),
      width: 1620,
      height: 960,
      bytes: splashPng.byteLength,
      sha256: sha256(splashPng),
    },
    originalLogoCopy: {
      path: path.join(app.dir, "assets/images/zingo-logo.png"),
      bytes: statSync(copiedLogoPath).size,
      sha256: sha256(readFileSync(copiedLogoPath)),
      identicalToSource: sha256(readFileSync(copiedLogoPath)) === sha256(readFileSync(logoPath)),
    },
  });
}

console.log(JSON.stringify({ generated: report }, null, 2));
