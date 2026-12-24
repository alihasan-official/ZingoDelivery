# Phase 6A.1 — ZingoDelivery brand unification

Phase 6A.1 applies the existing ZingoDelivery visual identity consistently to
the Zingo Customer app, Zingo Rider app and Admin Dashboard without inventing
a new logo or changing Phase 6A functionality, schema or auth logic.

## Source artwork

All brand visuals derive from the existing files in `public/images`:

| Asset | Size | Use |
| --- | --- | --- |
| `zingo-logo.png` | 1620×640 RGBA | Original horizontal truck + "Zingo" lockup (white/mint `#22E58A`). Requires the deep forest `#0B3B24` container behind it. |
| `zingo-icon.png` | 1024×1024 RGBA | Highest-resolution square app mark on `#0B3B24`; source for launcher/adaptive icons. |
| `zingo-icon-512.png` / `zingo-icon-192.png` | 512 / 192 | Existing PWA/favicon sizes. |

The originals are unchanged and still served by the web app. Each mobile app
also carries a byte-identical copy of `zingo-logo.png` for dark in-app headers.

## Central design system

`packages/zingo-design-system` is the single source of truth:

- `tokens.json` — brand palette (`#0B3B24` forest, `#22E58A` accent, emerald
  50–950), light/dark semantic colours, system typography scale, spacing,
  radii, shadows, component recipes, iconography and role metadata.
- `web/zingo-tokens.css` — CSS custom properties imported by
  `app/globals.css`. `tailwind.config.ts` reads colours, fonts and shadows
  from `tokens.json`; `bg-brand-forest` and `bg-brand-accent` join the existing
  `brand-*` scale.
- `src/index.ts` — typed token exports, role theme lookup, CSS-variable builder
  and WCAG relative-luminance/contrast helpers.
- `src/react-native.tsx` — `ZingoThemeProvider`, `useZingoTheme`, `ZingoText`,
  `ZingoScreen`, `ZingoScrollScreen`, `ZingoCard`, `ZingoButton`, `ZingoInput`,
  `ZingoBadge`, `ZingoRolePill`, `ZingoHeaderLogo`, `ZingoBrandBanner`,
  `ZingoNotice`, `ZingoLoading` and `ZingoLabelValue`.

Typography remains the system sans/display stack (no remote webfont fetch).
Primary actions use white on `brand-700` `#047857` (5.48:1) or `brand-800`
`#065F46` (7.68:1), meeting WCAG AA. Role accents are reserved for dark-header
role pills and icon/splash distinction; on light surfaces the darker accent
(`#047857` customer/admin, `#92400E` rider) is used.

## Mobile apps

Both Expo apps keep their deep-link schemes and now use ZingoDelivery package
IDs with iOS-inspired grouped light surfaces:

| App | Display name | Package | Scheme | Role accent |
| --- | --- | --- | --- | --- |
| Customer | Zingo Customer | `com.zingodelivery.customer` | `dhcustomer` | `#22E58A` mint |
| Rider | Zingo Rider | `com.zingodelivery.rider` | `dhrider` | `#FBBF24` amber |

The earlier `com.deliveryhobe.*` IDs were legacy install identities. Renaming
the application ID means existing installs must be uninstalled before the new
build is installed; deep-link schemes and backend identifiers are unchanged.

Every screen uses the shared React Native primitives, with iOS-style grouped
surfaces (`#F2F2F7` canvas, white cards, hairline separators), large titles,
segmented controls, sheets, sticky footers and pull-to-refresh. The customer
tab shell keeps the Zingo header lockup and role pill; the rider app uses
in-screen large-title headers and an iOS-style tab bar. Sign-in and profile
carry role-branded banners, and iconography uses `@expo/vector-icons/Ionicons`.
Expo dependencies were aligned to the SDK 57 versions (including
`expo-splash-screen` and `expo-font`) and a workspace `metro.config.js`
resolves the two local packages.

## Android launcher icons and splash screens

`npm run branding:assets` runs `scripts/generate-zingo-mobile-assets.mjs`
(using the dev-only `@resvg/resvg-js` renderer). It embeds the original PNGs
at their native aspect ratio and adds only a small role accent bar and splash
role label:

- `icon.png` — 1024×1024 forest square with the original Zingo mark and a
  centred role accent bar.
- `adaptive-icon.png` — 1024×1024 transparent foreground containing the
  original mark uniformly scaled to 84% plus the role accent bar;
  `app.json` sets the adaptive background to `#0B3B24`, so the artwork blends
  with Android's mask and sits inside the adaptive safe zone without cropping.
- `splash-icon.png` — 1620×960 transparent composition with the original
  horizontal logo and a `CUSTOMER`/`RIDER` label in the role accent; Expo's
  splash plugin paints the `#0B3B24` background (`imageWidth: 280`,
  `resizeMode: "contain"`).

## Admin dashboard

`components/admin/AdminShell.tsx` now carries the ZingoDelivery logo:

- Desktop sidebar: `BrandPill` (forest container) with the original lockup and
  an `Admin` label, linking to `/admin`.
- Mobile header: `BrandWordmark` (square Zingo icon tile + wordmark) with an
  `Admin` badge and 44px menu control.
- Mobile drawer: matching `BrandPill` lockup with a 44px close control.
- Admin primary buttons/helpers and key headings were updated to
  `brand-700`/`brand-800` backgrounds and AA-contrast text/focus rings. All
  existing admin routes and functionality are untouched.

## Reproducibility and validation

```bash
npm run branding:assets       # regenerate role icons and splash art
npm run branding:validate     # 102 consistency/contrast/integrity checks
node scripts/validate-phase6a.mjs
npx tsc --noEmit
npm run build
```

The Phase 6A tests and migrations are unchanged. No APK/AAB was built or
device-tested, and Expo dependencies were not installed in this environment;
mobile source was syntax-transpiled with TypeScript and configuration was
validated statically.
