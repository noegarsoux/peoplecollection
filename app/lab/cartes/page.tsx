import type { Metadata } from "next";
import { CardLab } from "@/src/cards/demo/CardLab";

export const metadata: Metadata = { title: "Atelier des cartes · People Collection" };

export default function Page() {
  return <CardLab />;
}
