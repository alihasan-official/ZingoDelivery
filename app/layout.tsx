import type { Metadata, Viewport } from "next";

import Navbar from "@/components/Navbar";
import { CartProvider } from "@/context/CartContext";

import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: "ZingoDelivery",
  description:
    "Fresh groceries and everyday essentials, delivered across Chittagong with cash on delivery.",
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
    description:
      "Fresh groceries and everyday essentials, delivered across Chittagong with cash on delivery.",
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
    description:
      "Fresh groceries and everyday essentials, delivered across Chittagong with cash on delivery.",
    images: ["/images/zingo-icon.png"],
  },
};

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
          <Navbar />
          <div id="main-content">{children}</div>
        </CartProvider>
      </body>
    </html>
  );
}
