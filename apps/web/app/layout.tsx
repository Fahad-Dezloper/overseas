import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Banners } from "@/components/shell/Banners";
import { Menu } from "@/components/shell/Menu";
import { Providers } from "@/components/shell/Providers";
import { TopBar } from "@/components/shell/TopBar";
import { Toaster } from "@/components/ui/Toaster";
import { SITE } from "@/lib/site";
import "./globals.css";

/** The full Inter, because the letter shapes chosen in globals.css are missing from the web-font services. */
const inter = localFont({ src: "./fonts/InterVariable.woff2", weight: "100 900", variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  applicationName: SITE.name,
  title: { default: SITE.title, template: "%s · Overseas" },
  description: SITE.description,
  alternates: { canonical: "./" },
  openGraph: { type: "website", siteName: SITE.name, locale: "en_US", url: "./" },
  twitter: { card: "summary_large_image", site: "@overseashq" },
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
          <TopBar />
          <Banners />
          <main id="main">{children}</main>
          <Menu />
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
