import type { Metadata } from "next";
import { Lab } from "@/src/feel/lab/Lab";

export const metadata: Metadata = { title: "Labo des sensations · People Collection", robots: { index: false } };

export default function Page() {
  return <Lab />;
}
