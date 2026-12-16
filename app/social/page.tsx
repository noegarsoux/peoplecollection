import { redirect } from "next/navigation";
import { appHref } from "@/components/nav";

/**
 * L'ancien hub social (/social?g=…&tab=…) vit maintenant dans l'onglet QG de l'app.
 * Cette page ne fait que rediriger les vieux liens vers la bonne section.
 */
const SECTION: Record<string, string> = {
  fil: "fil",
  collections: "joueurs",
  classements: "classements",
  marche: "echanges",
  soirees: "soirees",
  "vie-privee": "reglages",
};

export default async function SocialPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const q = await searchParams;
  const g = typeof q.g === "string" ? q.g : null;
  const tab = typeof q.tab === "string" ? q.tab : "";
  redirect(appHref(g, `qg/${SECTION[tab] ?? "fil"}`));
}
