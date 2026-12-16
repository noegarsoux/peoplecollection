/**
 * Les polices, hébergées avec le jeu au lieu d'être demandées à Google à chaque visite.
 * Gain : pas de feuille de style externe qui bloque le premier affichage, et tout marche hors ligne.
 *
 * Archivo Black et DM Sans sont les polices de l'application (préchargées).
 * Instrument Serif italique est la voix de Jetable ; JetBrains Mono, ses petites étiquettes techniques.
 * Ces deux-là sont aussi celles du module cartes : même famille visuelle.
 */
import { Archivo_Black, DM_Sans, Instrument_Serif, JetBrains_Mono } from "next/font/google";

export const display = Archivo_Black({ weight: "400", subsets: ["latin"], display: "swap", variable: "--feel-font-display" });
export const text = DM_Sans({ subsets: ["latin"], display: "swap", axes: ["opsz"], variable: "--feel-font-text" });
export const voice = Instrument_Serif({ weight: "400", style: ["normal", "italic"], subsets: ["latin"], display: "swap", preload: false, variable: "--feel-font-voice" });
export const mono = JetBrains_Mono({ subsets: ["latin"], display: "swap", preload: false, variable: "--feel-font-mono" });

/** Les classes à poser sur <html> pour que les variables soient disponibles partout. */
export const fontVars = `${display.variable} ${text.variable} ${voice.variable} ${mono.variable}`;
