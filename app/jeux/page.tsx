import type { Metadata, Viewport } from "next";
import GamesApp from "@/src/minigames/ui/GamesApp";

// L'Arrière-salle : mini-jeux, paris et tournois avec les cartes du groupe.
// On y entre par la tuile de l'onglet Quêtes ; le groupe est dans l'adresse (`/jeux?g=…`).

export const metadata: Metadata = {
  title: "L'Arrière-salle · People Collection",
  description: "Mini-jeux, paris et tournois avec les cartes du groupe.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#14100e",
};

export default function JeuxPage() {
  return <GamesApp />;
}
