/**
 * Ménage dans les données des modules quand un groupe est supprimé, qu'un joueur le quitte
 * ou qu'un compte est effacé. Les cartes et les photos sont déjà supprimées par lib/cards.ts ;
 * ici on efface le reste (progression, Potédex, alertes, abonnements push, soirées, matchs).
 *
 * Chaque module range ses données sous son préfixe, on les connaît donc toutes :
 *   eco:{gid}:*  eng:{gid}:*  group:{gid}:social:*  col:{gid}:*  baston:*  social:*  eng:push:{uid}
 *   mg:{gid}:*   (mini-jeux : le module fait son propre ménage, purgeGroup et purgeMember)
 * Rien ici ne doit faire échouer la suppression demandée : les erreurs sont journalisées.
 */
import { redis } from "./db";
import { purgeGroup as purgeMinigames, purgeMember as purgeMinigamesMember } from "@/src/minigames";

async function keysMatching(pattern: string): Promise<string[]> {
  const out: string[] = [];
  let cursor = "0";
  do {
    const [next, keys] = (await redis().scan(cursor, { match: pattern, count: 500 })) as [string | number, string[]];
    out.push(...keys);
    cursor = String(next);
  } while (cursor !== "0");
  return out;
}

async function del(keys: string[]) {
  for (let i = 0; i < keys.length; i += 100) await redis().del(...keys.slice(i, i + 100));
}

const quiet = async (label: string, fn: () => Promise<unknown>) => {
  try {
    await fn();
  } catch (e) {
    console.error(`[ménage] ${label}`, e);
  }
};

/** Un joueur quitte un groupe (ou son compte est supprimé) : sa progression et ses alertes dans ce groupe. */
export async function forgetMember(gid: string, uid: string) {
  await quiet("membre", async () => {
    await del([
      `eco:${gid}:player:${uid}`,
      `eng:${gid}:player:${uid}`,
      `eng:${gid}:pdex:${uid}`,
      `eng:${gid}:street:${uid}`,
      `eng:${gid}:inbox:${uid}`,
      `eng:${gid}:unread:${uid}`,
      `baston:user:${uid}:${gid}:matches`,
    ]);
    for (const board of await keysMatching(`eco:${gid}:s*:board`)) await redis().zrem(board, uid);
    await redis().zrem(`group:${gid}:social:partypoints`, uid);
    await redis().hdel(`group:${gid}:social:showcase`, uid);
  });
  await quiet("membre, mini-jeux", () => purgeMinigamesMember(gid, uid));
}

/** Un compte est supprimé : ses préférences de vie privée et ses abonnements aux notifications. */
export async function forgetUser(uid: string) {
  await quiet("compte", async () => {
    await del([`social:privacy:${uid}`, `eng:push:${uid}`, ...(await keysMatching(`eng:pushcount:${uid}:*`))]);
  });
}

/** Un groupe est supprimé : tout ce que les modules avaient rangé pour lui. */
export async function forgetGroup(gid: string) {
  await quiet("groupe", async () => {
    // Soirées : la liste vit sous le groupe, mais chaque soirée a ses propres clés.
    const parties = ((await redis().zrange(`group:${gid}:social:parties`, 0, -1)) as string[]) ?? [];
    for (const pid of parties) {
      const party = (await redis().get(`social:party:${pid}`)) as { code?: string } | null;
      await del([`social:party:${pid}`, `social:party:${pid}:attendees`, `social:party:${pid}:films`, ...(party?.code ? [`social:partycode:${String(party.code).toUpperCase()}`] : [])]);
    }
    const keys = (
      await Promise.all([`eco:${gid}:*`, `eng:${gid}:*`, `group:${gid}:social:*`, `col:${gid}:*`, `baston:group:${gid}:*`, `baston:user:*:${gid}:matches`].map(keysMatching))
    ).flat();
    await del(keys);
    await redis().srem("eng:groups", gid);
  });
  await quiet("groupe, mini-jeux", () => purgeMinigames(gid));
}
