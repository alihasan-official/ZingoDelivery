import type { Config } from "tailwindcss";

import tokens from "./packages/zingo-design-system/tokens.json";

const { brand } = tokens.colors;

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: brand["50"],
          100: brand["100"],
          200: brand["200"],
          300: brand["300"],
          400: brand["400"],
          500: brand["500"],
          600: brand["600"],
          700: brand["700"],
          800: brand["800"],
          900: brand["900"],
          950: brand["950"],
          forest: brand.forest,
          accent: brand.accent,
        },
        canvas: "rgb(var(--canvas) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        "surface-2": "rgb(var(--surface-2) / <alpha-value>)",
        line: "rgb(var(--line) / <alpha-value>)",
        content: "rgb(var(--content) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        subtle: "rgb(var(--subtle) / <alpha-value>)",
        ink: tokens.colors.light.ink,
      },
      fontFamily: {
        sans: tokens.typography.fontFamily.sans,
        display: tokens.typography.fontFamily.display,
        mono: tokens.typography.fontFamily.mono,
      },
      borderRadius: {
        "4xl": "2rem",
        "5xl": "2.75rem",
      },
      boxShadow: {
        soft: tokens.shadows.soft,
        lift: tokens.shadows.lift,
        glow: tokens.shadows.glow,
        "inner-line": "inset 0 0 0 1px rgba(6, 78, 59, 0.06)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "none" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.55s cubic-bezier(0.22, 1, 0.36, 1) both",
        float: "float 7s ease-in-out infinite",
        shimmer: "shimmer 1.8s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
