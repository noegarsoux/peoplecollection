/**
 * Les points d'accroche : comment le module reconnaît l'interface, sans rien y ajouter.
 *
 * Deux façons d'être reconnu, au choix de celui qui écrit l'écran :
 *  - garder les classes historiques de l'application (`.tabs`, `.sheet-bg`, `.tcard`…) ;
 *  - ou poser un attribut `data-feel-role`, qui ne dépend d'aucun style.
 *
 * Tant qu'un des deux est là, les sons, vibrations, animations et le tutoriel suivent,
 * même si tout le JSX et tout le CSS autour sont réécrits.
 *
 *   data-feel-role="tabs"          la barre d'onglets (ses <button> sont les onglets, aria-current="page" sur l'actif)
 *   data-feel-role="shoot"         le bouton Photo
 *   data-feel-role="sheet"         le fond d'une fenêtre modale (apparaît à l'ouverture, disparaît à la fermeture)
 *   data-feel-role="toast-ok"      un message de réussite qui apparaît
 *   data-feel-role="toast-error"   un message d'erreur qui apparaît
 *   data-feel-role="coins"         le compteur de jetons  (texte « 120 jetons », ou data-value="120")
 *   data-feel-role="films"         le compteur de poses   (texte « 3/5 photos », ou data-value="3" data-max="5")
 *   data-feel-role="card"          une carte cliquable (sélectionnée : classe `selected` ou aria-pressed="true")
 *   data-feel-role="battle-log"    le journal d'un combat : chaque enfant ajouté est une ligne
 *   data-feel-role="battle-end"    le bloc qui apparaît quand le déroulé du combat est terminé
 *   data-feel-role="capture-drop"  la zone où l'on prend ou choisit la photo
 *
 * Et sur n'importe quel élément cliquable :
 *   data-sound="shutter" | "none"   data-haptic="press" | "none"
 * Sur un conteneur : data-feel="off" (le module ne touche à rien dedans).
 */

const role = (r: string) => `[data-feel-role="${r}"]`;

export const HOOKS = {
  /** Zones qui gèrent leurs propres sons. `.bst-arena` est l'arène du module combat. */
  off: '[data-feel="off"], .bst-arena',
  tabs: `.tabs, ${role("tabs")}`,
  shoot: `.tabs .shoot, ${role("shoot")}`,
  sheet: `.sheet-bg, ${role("sheet")}`,
  ok: `.ok, ${role("toast-ok")}`,
  error: `.error, ${role("toast-error")}`,
  counter: `.pill, ${role("coins")}, ${role("films")}`,
  card: `.tcard, ${role("card")}`,
  battleLog: `.arena .log, ${role("battle-log")}`,
  battleEnd: `.arena > .panel, ${role("battle-end")}`,
  battleTitle: `.arena .vs, ${role("battle-end")}`,
  drop: `.drop, ${role("capture-drop")}`,
  /** La carte qu'on vient de capturer, affichée en grand. */
  revealed: `.reveal .tcard, .reveal, ${role("capture-result")}`,
  /** La révélation animée du module cartes. */
  stage: "[data-stage]",
  clickable: "button, a[href], input, summary, [role='button'], [data-sound]",
} as const;

/** Rôle → classes équivalentes, pour que les règles de sons n'aient qu'un vocabulaire. */
export const ROLE_AS_CLASSES: Record<string, string[]> = {
  shoot: ["shoot"],
  card: ["tcard"],
  primary: ["btn"],
  secondary: ["btn", "ghost"],
  chip: ["chip"],
  sheet: ["sheet-bg"],
  "sheet-close": ["sheet-close"],
};
