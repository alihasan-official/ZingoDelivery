import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";

import Navbar from "@/components/Navbar";
import NavbarGate from "@/components/NavbarGate";
import CartDrawer from "@/components/cart/CartDrawer";
import { CartProvider } from "@/context/CartContext";

import "./globals.css";

const SITE_DESCRIPTION =
  "Fresh groceries and everyday essentials, delivered across Chittagong with cash on delivery.";

/**
 * Absolute base for og:/twitter: image URLs so social scrapers (WhatsApp,
 * Messenger, Facebook) fetch the brand icon from the real public host instead
 * of localhost. Prefers NEXT_PUBLIC_SITE_URL, then the forwarded host/proto
 * of the incoming request (the tunnel/proxy sets these).
 */
async function resolveMetadataBase(): Promise<URL | undefined> {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL;
  if (fromEnv) {
    try {
      return new URL(fromEnv);
    } catch {
      // fall through to request headers
    }
  }

  const requestHeaders = await headers();
  const forwardedHost = requestHeaders.get("x-forwarded-host");
  const host = forwardedHost ?? requestHeaders.get("host");
  if (!host) {
    return undefined;
  }

  const forwardedProto = requestHeaders.get("x-forwarded-proto");
  const isLocalHost =
    host.startsWith("localhost") || host.startsWith("127.0.0.1");
  // Public hosts (tunnel/CDN/proxy) are always addressed over HTTPS by
  // scrapers; only local dev hosts keep plain HTTP.
  const proto =
    forwardedProto === "https" || !isLocalHost ? "https" : "http";

  try {
    return new URL(`${proto}://${host}`);
  } catch {
    return undefined;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const metadataBase = await resolveMetadataBase();

  return {
  ...(metadataBase ? { metadataBase } : {}),
  title: "ZingoDelivery",
  description: SITE_DESCRIPTION,
  applicationName: "ZingoDelivery",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/images/zingo-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/images/zingo-icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/images/zingo-icon.png", sizes: "1024x1024", type: "image/png" },
    ],
    shortcut: "/images/zingo-icon-192.png",
    apple: [
      { url: "/images/zingo-icon-192.png", sizes: "192x192", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "ZingoDelivery",
    statusBarStyle: "default",
  },
  openGraph: {
    title: "ZingoDelivery",
    description: SITE_DESCRIPTION,
    siteName: "ZingoDelivery",
    type: "website",
    images: [
      {
        url: "/images/zingo-icon.png",
        width: 1024,
        height: 1024,
        alt: "ZingoDelivery",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "ZingoDelivery",
    description: SITE_DESCRIPTION,
    images: ["/images/zingo-icon.png"],
  },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f9f7" },
    { media: "(prefers-color-scheme: dark)", color: "#050e0a" },
  ],
};

const themeScript = `(function(){try{var s=localStorage.getItem("zingo-theme");var d=s?s==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <CartProvider>
          <NavbarGate>
            <Navbar />
          </NavbarGate>
          <div id="main-content">{children}</div>
          <CartDrawer />
        </CartProvider>
      </body>
    </html>
  );
}
