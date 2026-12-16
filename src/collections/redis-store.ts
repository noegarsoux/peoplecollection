import { redis, K, newId } from "@/lib/db";
import type { Card } from "@/lib/game";
import type { CollectionsStore } from "./store";

// Clés propres au module : col:{gid}:paid:{…} (drapeaux SET NX, un par récompense versée, voir service.ts).

export class RedisCollectionsStore implements CollectionsStore {
  async loadCards(gid: string) {
    const ids = (await redis().zrange(K.cards(gid), 0, -1)) as string[];
    if (!ids.length) return [];
    const out: Card[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = (await redis().mget(...ids.slice(i, i + 200).map(K.card))) as (Card | null)[];
      out.push(...(chunk.filter(Boolean) as Card[]));
    }
    return out;
  }
  async memberIds(gid: string) {
    return ((await redis().hkeys(K.members(gid))) as string[]) ?? [];
  }
  async claim(key: string) {
    return (await redis().set(key, Date.now(), { nx: true })) === "OK";
  }
  async credit(gid: string, uid: string, coins: number) {
    // Member est un JSON dans un champ de hash (pas de HINCRBY possible) : lire puis réécrire.
    const m = (await redis().hget(K.members(gid), uid)) as { coins: number } | null;
    if (!m) return;
    await redis().hset(K.members(gid), { [uid]: { ...m, coins: (m.coins ?? 0) + coins } });
  }
  async feed(gid: string, text: string, cardId?: string) {
    await redis().lpush(K.feed(gid), { id: newId("e"), at: Date.now(), kind: "collection", text, cardId });
    await redis().ltrim(K.feed(gid), 0, 149);
  }
  async usernames(ids: string[]) {
    const uniq = [...new Set(ids.filter(Boolean))];
    if (!uniq.length) return {};
    const users = (await redis().mget(...uniq.map(K.user))) as ({ id: string; username: string } | null)[];
    return Object.fromEntries(users.filter(Boolean).map((u) => [u!.id, u!.username]));
  }
}
