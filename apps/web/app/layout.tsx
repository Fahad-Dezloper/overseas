import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Banners } from "@/components/shell/Banners";
import { Providers } from "@/components/shell/Providers";
import { SideNav } from "@/components/shell/SideNav";
import { StatusBar } from "@/components/shell/StatusBar";
import { TopBar } from "@/components/shell/TopBar";
import { Toaster } from "@/components/ui/Toaster";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "OrbitFX: gold and currencies on Stellar", template: "%s · OrbitFX" },
  description: "Compare live prices for gold and currencies from Stellar USDC, and practise leveraged trading on testnet.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0c10" },
    { media: "(prefers-color-scheme: light)", color: "#f3f4f6" },
  ],
};

const themeScript = `try{var t=localStorage.getItem("orbitfx-theme");document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className={`${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          <div className="shell">
            <TopBar />
            <Banners />
            <div className="shell-body">
              <SideNav />
              <main className="main">{children}</main>
            </div>
            <StatusBar />
          </div>
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
