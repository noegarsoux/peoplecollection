/**
 * Les trois voix du jeu, hébergées avec l'app (aucune requête vers Google au chargement).
 *
 *   --pc-font-display  Archivo variable, axes graisse et largeur. Poussée en très condensé et
 *                      très gras, c'est la titraille. À largeur normale, c'est le texte courant.
 *   --pc-font-voice    Instrument Serif. Tout ce qui est en italique dans l'app, c'est elle :
 *                      la voix qui commente (épithètes, citations, chapôs).
 *   --pc-font-data     JetBrains Mono. La couche technique du photographe : légendes,
 *                      compteurs, heures, numéros de série.
 *
 * `fontVars` se pose une fois sur <html> (app/layout.tsx). Les rôles typographiques
 * (tailles, largeurs, graisses) sont dans tokens.css et base.css.
 */
import { Archivo, Instrument_Serif, JetBrains_Mono } from "next/font/google";

export const display = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--pc-font-display",
  display: "swap",
});

export const voice = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--pc-font-voice",
  display: "swap",
});

export const data = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--pc-font-data",
  display: "swap",
});

export const fontVars = `${display.variable} ${voice.variable} ${data.variable}`;
