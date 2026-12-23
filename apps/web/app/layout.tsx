import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Banners } from "@/components/shell/Banners";
import { Providers } from "@/components/shell/Providers";
import { BottomNav, TopBar } from "@/components/shell/TopBar";
import { Toaster } from "@/components/ui/Toaster";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "OrbitFX: buy gold and currencies", template: "%s · OrbitFX" },
  description: "Buy gold, currencies and government bonds with USDC from your Stellar wallet, and own the real token.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#121316" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <Providers>
          <a className="skip" href="#main">
            Skip to content
          </a>
          <TopBar />
          <Banners />
          <main id="main">{children}</main>
          <BottomNav />
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
