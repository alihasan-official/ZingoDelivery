import type { Metadata, Viewport } from "next";

import LocationGate from "@/components/location/LocationGate";
import Navbar from "@/components/Navbar";
import { CartProvider } from "@/context/CartContext";

import "./globals.css";

export const metadata: Metadata = {
  title: "ZingoDelivery",
  description:
    "Fresh groceries and everyday essentials, delivered across Chittagong with cash on delivery.",
  applicationName: "ZingoDelivery",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "ZingoDelivery",
    statusBarStyle: "default",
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
          <LocationGate />
          <div id="main-content">{children}</div>
        </CartProvider>
      </body>
    </html>
  );
}
