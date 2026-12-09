import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// self-hosted (SIL Open Font License, see fonts/OFL.txt) so a build never depends on reaching Google Fonts
const display = localFont({ src: "./fonts/PixelifySans-latin.woff2", weight: "700", variable: "--font-display", display: "swap" });
// the same pixel font at a lighter weight for the title menu: in bold, its capitals C and Z read as O and 2
const menu = localFont({ src: "./fonts/PixelifySans-latin.woff2", weight: "500", variable: "--font-menu", display: "swap" });
const body = localFont({ src: "./fonts/Nunito-latin.woff2", weight: "600 800", variable: "--font-body", display: "swap" });

const title = "Hushfarm: everyone sees the sprouts, nobody knows what grows";
const description =
  "A cozy voxel farming and bluffing game. Hide a guard dog, plant a decoy, raid by night: every crop, trap and raid is encrypted onchain with Zama FHEVM. Play free in your browser, no wallet needed.";

// The share card itself is app/opengraph-image.jpg and app/twitter-image.jpg (Next adds the image tags). Its URL
// must be public: the production domain, never a per-deployment URL that Vercel's protection may hide from X.
const site = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: "Hushfarm",
  description,
  openGraph: { title, description, siteName: "Hushfarm", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${menu.variable} ${body.variable}`}>{children}</body>
    </html>
  );
}
