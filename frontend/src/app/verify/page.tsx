import type { Metadata } from "next";
import { SeasonList } from "@/components/SeasonList";

export const metadata: Metadata = {
  title: "Verify a season · Hushfarm",
  description: "Every Hushfarm season finalized on Sepolia, each one checkable in your browser with no wallet: the secret field, every raid against the trap that decided it, and the Zama KMS signatures.",
};

export default function VerifyPage() {
  return <SeasonList />;
}
