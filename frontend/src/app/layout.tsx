import type { Metadata } from "next";
import { Lilita_One, Nunito } from "next/font/google";
import "./globals.css";

const display = Lilita_One({ weight: "400", subsets: ["latin"], variable: "--font-display" });
const body = Nunito({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-body" });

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
