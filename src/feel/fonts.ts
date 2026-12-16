/**
 * Polices de secours du module, pour ses propres écrans uniquement (prologue, Jetable, réglages, labo).
 *
 * Les polices de l'application appartiennent au design system (variables --pc-font-*).
 * Tant qu'il n'est pas là, les écrans du module ont quand même besoin de leurs trois voix :
 *   - Archivo à largeur variable, pour les titres en capitales condensées ;
 *   - Instrument Serif italique, la voix de Jetable ;
 *   - JetBrains Mono, les petites étiquettes techniques.
 *
 * Rien n'est préchargé (`preload: false`) : un navigateur ne télécharge une police que si un texte
 * à l'écran s'en sert. Dès que le design system fournit --pc-font-display / -voice / -data,
 * nos règles CSS prennent les siennes et celles-ci ne sont plus jamais téléchargées.
 * Ce fichier peut alors être supprimé (avec la classe `fontVars` dans FeelRoot et dans le labo).
 */
import { Archivo, Instrument_Serif, JetBrains_Mono } from "next/font/google";

const display = Archivo({ subsets: ["latin"], axes: ["wdth"], display: "swap", preload: false, variable: "--feel-font-display" });
const voice = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", display: "swap", preload: false, variable: "--feel-font-voice" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "700"], display: "swap", preload: false, variable: "--feel-font-mono" });

/** Les classes à poser sur le conteneur du module : elles y déclarent --feel-font-display, -voice et -mono. */
export const fontVars = `${display.variable} ${voice.variable} ${mono.variable}`;

