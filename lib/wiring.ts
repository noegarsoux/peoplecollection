/**
 * Branchements entre modules.
 *
 * Chaque module (économie, chasse, social, collections, combat, mini-jeux) expose des « ponts » et
 * n'importe jamais les autres. Ce fichier est le seul endroit qui les relie. Il faut appeler `wireModules()`
 * en haut de chaque route API : sur Vercel une route = un processus, l'état des ponts n'est donc
 * pas partagé d'une route à l'autre.
 *
 * Qui prévient qui :
 *   chasse       → économie  (prime gagnée, vote reçu, Potédex complété)
 *   collections  → économie  (palier de collection, objectif de groupe) et alertes
 *   combat       → économie  (quêtes, succès, pass), défis de soirée du social, alertes
 *   social       → chasse    (nettoyage quand une carte disparaît) et alertes d'échange
 *   mini-jeux    → économie  (partie jouée, sans-faute, pari gagné, tournoi gagné) et alertes
 */
import { K, redis } from "./db";
import { setChallengeHook, setMatchFinalizedHook } from "@/src/battle/bridges";
import { setCollectionsEconomyHook, setCollectionsNotifyHook } from "@/src/collections/bridges";
import { economy } from "@/src/economy";
import { engagement, notify, setEconomyHook } from "@/src/engagement";
import { setMinigamesEconomyHook, setMinigamesNotifyHook } from "@/src/minigames";
import { setSocialHooks } from "@/src/social";

/** Adresse d'un écran de l'app (voir components/App.tsx : onglet dans le hash, groupe dans ?g=). */
export const appLink = (gid: string, hash: string) => `/?g=${gid}#${hash}`;

/** Adresse d'un écran de L'Arrière-salle (page /jeux : écran dans le hash, « /ring/x12 », « /tournoi/t34 »). */
export const gamesLink = (gid: string, path = "") => `/jeux?g=${encodeURIComponent(gid)}${path ? `#${path}` : ""}`;

let wired = false;

export function wireModules() {
  if (wired) return;
  wired = true;

  // --- Chasse → économie ------------------------------------------------------------
  setEconomyHook((gid, uid, ev) => economy().onExternal(gid, uid, ev));

  // --- Collections → économie et alertes ----------------------------------------------
  setCollectionsEconomyHook((gid, uid, ev) => economy().onExternal(gid, uid, ev));
  setCollectionsNotifyHook((gid, uid, kind, text) => notify(gid, uid, kind === "objectif" ? "objectif" : "collection", text, { url: appLink(gid, "collection") }));

  // --- Social → chasse (nettoyage) et alertes d'échange --------------------------------
  setSocialHooks({
    cardPurged: (gid, card) => engagement().onCardDeleted(gid, card.id),
    tradeProposed: (gid, trade, fromName) => notify(gid, trade.to, "echange", `${fromName} te propose un échange. Va voir ce que ça vaut avant de dire oui.`, { url: appLink(gid, "qg/echanges") }),
  });

  // --- Combat → économie, défis de soirée, alertes --------------------------------------
  setMatchFinalizedHook(async (ev) => {
    const gid = ev.groupId;
    const { winner } = ev.result;
    const ranked = ev.mode !== "bot";
    // 1. Trace au format de l'ancien combat : c'est elle que lisent les défis de soirée (« gagne N combats »).
    if (winner !== "draw") {
      await redis().lpush(K.battles(gid), {
        id: ev.id,
        at: ev.endedAt,
        a: ev.players.a.userId,
        b: ev.players.b.userId,
        winner: winner === "a" ? 0 : 1,
        delta: ev.result.eloDelta,
        reward: ev.result.coins.a,
        baston: true,
      });
      await redis().ltrim(K.battles(gid), 0, 199);
    }
    // 2. Économie : compte pour celles et ceux qui ont vraiment joué (en défi fantôme, le défenseur dormait).
    const played: ("a" | "b")[] = ev.mode === "duel" ? ["a", "b"] : ["a"];
    for (const side of played) {
      await economy()
        .onBattle(gid, ev.players[side].userId, ev.id, winner === side, ranked)
        .catch((e) => console.error("combat → économie", e));
    }
    // 3. Défi fantôme : le défenseur apprend ce que son équipe a fait pendant qu'il avait le dos tourné.
    if (ev.mode === "ghost") {
      const A = ev.players.a.name;
      const d = Math.abs(ev.result.eloDelta);
      const text =
        winner === "a"
          ? `${A} a démonté ton équipe de défense pendant que tu regardais ailleurs (-${d} pts). La vengeance se mange froide.`
          : winner === "b"
            ? `${A} a attaqué ton équipe de défense et s'est fait raccompagner à la porte (+${d} pts). Tu n'as même pas eu à te lever.`
            : `${A} a attaqué ton équipe de défense : match nul. Tout le monde est fatigué.`;
      await notify(gid, ev.players.b.userId, "duel", text, { url: appLink(gid, "combat") }).catch((e) => console.error("combat → alertes", e));
    }
  });

  setChallengeHook(async (ev) => {
    if (ev.mode !== "duel") return;
    const how = ev.pace === "slow" ? "par correspondance (24 h par tour)" : "en direct";
    await notify(ev.groupId, ev.to.userId, "duel", `${ev.from.name} te défie en duel ${how}. Refuser, c'est avouer.`, { url: appLink(ev.groupId, "combat") });
  });

  // --- Mini-jeux → économie et alertes -------------------------------------------------
  // Les plafonds du jour sont appliqués côté mini-jeux, avant d'arriver ici.
  setMinigamesEconomyHook((gid, uid, ev) => economy().onExternal(gid, uid, ev));
  setMinigamesNotifyHook((gid, uid, _kind, text, path) => notify(gid, uid, "jeux", text, { url: gamesLink(gid, path) }));
}
