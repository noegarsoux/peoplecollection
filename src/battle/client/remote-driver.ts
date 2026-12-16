/**
 * Pilote distant : branche l'arène sur un match serveur (/api/baston).
 * - premier instantané = état + journal complet ;
 * - `act` poste l'action et applique la réponse ;
 * - sondage en duel actif (1 s en direct, 5 s par correspondance), aucun en bot / fantôme ;
 * - jamais deux fois le même instantané (on suit eventCount et les drapeaux d'envoi).
 */
import type { BattleDriver, DriverSnapshot, MatchView } from '../protocol';
import type { Action, BattleEvent } from '../types';
import { actMatch, forfeitMatch, getMatch } from './api';

const POLL_MS = { live: 1000, slow: 5000 } as const;

export function createRemoteDriver(initial: MatchView): BattleDriver {
  const you = initial.you;
  let view: MatchView | null = null;
  let journal: BattleEvent[] = [];
  let lastKey = '';
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let polling = false;
  const subs = new Set<(snap: DriverSnapshot) => void>();

  const snapshot = (events: BattleEvent[]): DriverSnapshot | null => {
    if (!view?.state) return null;
    const v = view;
    const st = v.state!;
    const active = v.status === 'active';
    const foe = you === 'a' ? 'b' : 'a';
    return {
      state: st,
      events,
      waitingForFoe: active && (v.youSubmitted || (!st.awaiting[you] && st.awaiting[foe])),
      foeSubmitted: v.foeSubmitted,
      deadline: v.deadline,
      result: v.result,
    };
  };

  const keyOf = (v: MatchView) =>
    [v.status, v.eventCount, v.youSubmitted, v.foeSubmitted, v.deadline, v.result ? 1 : 0].join('|');

  /** Intègre une vue ; renvoie false si elle laisse un trou dans le journal (il faut recharger). */
  const ingest = (v: MatchView): boolean => {
    const start = v.eventCount - v.events.length;
    if (start > journal.length) return false;
    if (view && v.eventCount < journal.length) return true; // réponse plus ancienne que ce qu'on a déjà
    const fresh = v.events.slice(journal.length - start);
    journal = journal.concat(fresh);
    view = v;
    const key = keyOf(v);
    if (key === lastKey && !fresh.length) return true;
    lastKey = key;
    const snap = snapshot(fresh);
    if (snap) for (const cb of subs) cb(snap);
    return true;
  };

  const apply = async (v: MatchView) => {
    if (disposed) return;
    if (!ingest(v)) ingest(await getMatch(v.id, journal.length));
    schedule();
  };

  const shouldPoll = () => !disposed && !!view && view.mode === 'duel' && (view.status === 'active' || view.status === 'pending');

  function schedule() {
    if (timer || !shouldPoll()) return;
    timer = setTimeout(poll, POLL_MS[view!.pace ?? 'live']);
  }

  async function poll() {
    timer = null;
    if (!shouldPoll() || polling) return schedule();
    polling = true;
    try {
      await apply(await getMatch(initial.id, journal.length));
    } catch {
      // Erreur réseau passagère : on réessaie au prochain tour de sondage.
    } finally {
      polling = false;
      schedule();
    }
  }

  // Premier état : la vue fournie si elle contient tout le journal, sinon on recharge depuis 0.
  const ready: Promise<void> =
    initial.state && initial.events.length === initial.eventCount
      ? Promise.resolve(void ingest(initial)).then(schedule)
      : getMatch(initial.id, 0)
          .then(apply)
          .catch(() => {
            view = initial;
            schedule();
          });

  return {
    you,
    subscribe(cb) {
      subs.add(cb);
      const first = snapshot(journal.slice());
      if (first) cb(first);
      return () => {
        subs.delete(cb);
      };
    },
    async act(action: Action) {
      await ready;
      if (!view?.state) throw new Error("Le combat n'a pas encore commencé.");
      const v = await actMatch({ matchId: initial.id, action, turn: view.state.turn, since: journal.length });
      await apply(v);
    },
    async forfeit() {
      await ready;
      await apply(await forfeitMatch({ matchId: initial.id }));
    },
    dispose() {
      disposed = true;
      subs.clear();
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
