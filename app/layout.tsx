import type { Metadata, Viewport } from "next";
import { fontVars } from "@/src/design/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "People Collection",
  description: "Prends tes potes en photo, l'IA en fait des cartes. Collectionne, échange, combats.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "People Collection", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Le noir de la nuit : la barre du navigateur se fond dans l'app.
  themeColor: "#0d0a09",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Les trois familles (titre, voix, donnée) sont déclarées une fois, ici : src/design/fonts.ts.
    <html lang="fr" className={fontVars}>
      <body>{children}</body>
    </html>
  );
}
