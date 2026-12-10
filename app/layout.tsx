import type { Metadata, Viewport } from "next";

import Navbar from "@/components/Navbar";
import { CartProvider } from "@/context/CartContext";

import "./globals.css";

export const metadata: Metadata = {
  title: "ZingoDelivery",
  description:
    "Hybrid inventory and delivery platform for Chittagong City, Bangladesh.",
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
  themeColor: "#f97316",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <CartProvider>
          <Navbar />
          {children}
        </CartProvider>
      </body>
    </html>
  );
}
