import { Archivo, Instrument_Serif, JetBrains_Mono } from "next/font/google";

/**
 * Titres : Archivo variable, poussée en très condensé et très gras, façon affiche.
 * Même famille que l'Archivo Black de l'interface, donc la carte reste cousine de l'app.
 */
const display = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--pc-font-display",
  display: "swap",
});

/** Voix : italique à fort contraste pour les titres de personnage et les citations. */
const voice = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--pc-font-voice",
  display: "swap",
});

/** Données : mono pour les chiffres, numéros de série et légendes. */
const data = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--pc-font-data",
  display: "swap",
});

/** Classes à poser sur la racine d'un composant carte : expose les trois variables de police. */
export const cardFonts = `${display.variable} ${voice.variable} ${data.variable}`;
