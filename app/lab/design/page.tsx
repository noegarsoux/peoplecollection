import type { Metadata } from "next";
import { DesignLab } from "@/src/design/lab/DesignLab";

export const metadata: Metadata = { title: "Planche de style · People Collection" };

export default function Page() {
  return <DesignLab />;
}
