import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Banners } from "@/components/shell/Banners";
import { Providers } from "@/components/shell/Providers";
import { Sidebar } from "@/components/shell/Sidebar";
import { BottomNav, TopBar } from "@/components/shell/TopBar";
import { Toaster } from "@/components/ui/Toaster";
import "./globals.css";

/** The full Inter, because the letter shapes chosen in globals.css are missing from the web-font services. */
const inter = localFont({ src: "./fonts/InterVariable.woff2", weight: "100 900", variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Overseas: buy gold and currencies", template: "%s · Overseas" },
  description: "Buy gold, currencies and government bonds with USDC from your Stellar wallet, and own the real token.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0a0a0a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <Providers>
          <a className="skip" href="#main">
            Skip to content
          </a>
          <div className="app">
            <Sidebar />
            <div className="app-main">
              <TopBar />
              <Banners />
              <main id="main">{children}</main>
            </div>
          </div>
          <BottomNav />
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
