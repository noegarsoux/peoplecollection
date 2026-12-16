/**
 * Le petit script exécuté avant le premier affichage, pour éviter tout clignotement :
 *  - animations activées ou non (réglage du jeu, sinon réglage du téléphone) ;
 *  - rideau sombre si le prologue va se jouer (première visite, sur la page d'accueil),
 *    ou si le compte vient d'être créé et que l'application redémarre connectée ;
 *  - marque « installée » quand le jeu tourne depuis l'écran d'accueil.
 *
 * Il est inséré tel quel dans <head> par app/layout.tsx. Pas de dépendance, pas de module :
 * il doit tenir en quelques lignes et ne jamais planter.
 */
import { HANDOFF_KEY, PREFS_KEY, PROGRESS_KEY } from "./settings.ts";

export const PREPAINT = `(function(){try{var d=document.documentElement,p={},g={};
try{p=JSON.parse(localStorage.getItem(${JSON.stringify(PREFS_KEY)})||"{}")||{}}catch(e){}
try{g=JSON.parse(localStorage.getItem(${JSON.stringify(PROGRESS_KEY)})||"{}")||{}}catch(e){}
var m=p.motion||"auto",r=m==="reduced"||(m==="auto"&&window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches);
if(!r)d.setAttribute("data-feel-anim","on");
d.setAttribute("data-feel-motion",r?"reduced":"full");
var known=false;try{known=!!localStorage.getItem("pc_group")}catch(e){}
var h=false;try{h=sessionStorage.getItem(${JSON.stringify(HANDOFF_KEY)})==="1"}catch(e){}
if(location.pathname==="/"){if(h)d.setAttribute("data-feel-intro","handoff");else if(!known&&g.prologue!=="done"&&g.prologue!=="skipped")d.setAttribute("data-feel-intro","1")}
if((window.matchMedia&&matchMedia("(display-mode: standalone)").matches)||navigator.standalone)d.setAttribute("data-feel-standalone","1");
}catch(e){}})();`;
