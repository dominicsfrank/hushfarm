import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// self-hosted (SIL Open Font License, see fonts/OFL.txt) so a build never depends on reaching Google Fonts
const display = localFont({ src: "./fonts/LilitaOne-Regular.woff2", weight: "400", variable: "--font-display", display: "swap" });
const body = localFont({ src: "./fonts/Nunito-latin.woff2", weight: "600 800", variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  title: "Hushfarm",
  description: "A cozy voxel farming & bluffing game where every secret is encrypted onchain with Zama FHEVM.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable}`}>{children}</body>
    </html>
  );
}
