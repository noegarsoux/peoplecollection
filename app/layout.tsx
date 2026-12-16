import type { Metadata, Viewport } from "next";
import "./globals.css";
import FeelRoot from "@/src/feel/FeelRoot";
import { PREPAINT } from "@/src/feel/prepaint";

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
  themeColor: "#ff3b2f",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREPAINT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=DM+Sans:opsz,wght@9..40,400;9..40,600;9..40,700&display=swap" rel="stylesheet" />
      </head>
      <body>
        {children}
        <FeelRoot />
      </body>
    </html>
  );
}
