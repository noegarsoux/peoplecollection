"use client";
import type { HomeSummary } from "@/lib/home";
import { SharedCollections } from "@/src/collections/ui/SharedCollections";
import type { HqSection } from "./nav";
import { Icon, type ClientCard } from "./ui";

const hour = (ts: number) => new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const dayHour = (ts: number) => new Date(ts).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const s = (n: number) => (n > 1 ? "s" : "");

/** Une entrée de l'onglet Quêtes : un but, un état en une phrase, et où ça mène. */
function Tile({ emoji, title, text, badge, hot, onClick, href }: { emoji: string; title: string; text: string; badge?: number; hot?: boolean; onClick?: () => void; href?: string }) {
  const inner = (
    <>
      <span className="tile-emoji" aria-hidden="true">{emoji}</span>
      <span className="tile-body">
        <b>{title}</b>
        <span className="small">{text}</span>
      </span>
      {badge ? <span className="tile-badge" aria-label={`${badge} à voir`}>{badge}</span> : <span className="tile-go" aria-hidden="true">{Icon.chevron}</span>}
    </>
  );
  const cls = `tile${hot ? " hot" : ""}`;
  return href ? <a className={cls} href={href}>{inner}</a> : <button type="button" className={cls} onClick={onClick}>{inner}</button>;
}

/**
 * Onglet Quêtes : tout ce qui donne un but aujourd'hui, au même endroit.
 * Chaque module y a sa tuile. Pour en ajouter une : une <Tile /> de plus ci-dessous,
 * alimentée par le résumé commun (lib/home.ts) si elle a besoin d'une pastille.
 */
export function Quests({ gid, home, cards, open, openProgression, openHunt, goHq }: {
  gid: string;
  home: HomeSummary | null;
  cards: ClientCard[];
  open: (cardId: string) => void;
  openProgression: () => void;
  openHunt: () => void;
  goHq: (section: HqSection) => void;
}) {
  const p = home?.progression;
  const h = home?.hunt;
  const party = home?.party;
  const games = home?.minigames;
  const ready = (p?.questsReady ?? 0) + (p?.seasonReady ?? 0);

  return (
    <div className="stack">
      <section className="capture-hero">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>Quêtes</h2>
          {p && <span className="pill">Niveau {p.level}</span>}
        </div>
        {p && (
          <div className="quest-xp" role="progressbar" aria-label="Avancement du niveau" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.pct * 100)}>
            <i style={{ width: `${Math.round(p.pct * 100)}%` }} />
          </div>
        )}
        <p>
          {ready > 0
            ? `${ready} récompense${s(ready)} à récupérer.`
            : p
              ? p.questsOpen > 0
                ? `${p.questsOpen} quête${s(p.questsOpen)} en cours aujourd'hui.`
                : "Toutes tes quêtes sont bouclées. Le reste, c'est du bonus."
              : "Ce que le jeu attend de toi aujourd'hui."}
          {p?.soiree ? " Mode soirée actif : les gains montent." : ""}
        </p>
      </section>

      <div className="tiles">
        <Tile
          emoji="⭐"
          title="Progression"
          text={p ? `${ready > 0 ? `${ready} récompense${s(ready)} à récupérer` : `${p.questsOpen} quête${s(p.questsOpen)} en cours`} · ${p.seasonName} · ${p.eclats} éclat${s(p.eclats)}` : "Niveaux, quêtes, succès, saison, fusion de cartes."}
          badge={ready}
          hot={ready > 0}
          onClick={openProgression}
        />
        <Tile
          emoji={h?.wantedMe ? "🎯" : h?.streakDanger ? "⏳" : "🔥"}
          title="Chasse"
          text={
            h?.wantedMe
              ? "Tu es sur l'avis de recherche du jour. Tout le groupe te cherche."
              : h?.streakDanger
                ? `Ta série de ${h.streak} jour${s(h.streak)} saute si tu ne captures personne aujourd'hui.`
                : h && h.streak > 0
                  ? `Série de ${h.streak} jour${s(h.streak)}. Potédex, avis de recherche, primes, récap.`
                  : "Potédex, avis de recherche, primes et récap de soirée."
          }
          badge={h?.unread}
          hot={Boolean(h?.streakDanger || h?.wantedMe)}
          onClick={openHunt}
        />
        <Tile
          emoji="🎲"
          title="L'Arrière-salle"
          text={
            games?.live
              ? "Ça joue en ce moment : combat express ou tournoi en direct. Les paris sont ouverts."
              : games?.free
                ? `${games.free} partie${s(games.free)} offerte${s(games.free)} aujourd'hui. Quiz, paris au Ring, Arène, tournois.`
                : "Quiz des potes, paris au Ring, Arène, tournois, duels sur un seul téléphone."
          }
          badge={games?.free}
          hot={Boolean(games?.live)}
          href={`/jeux?g=${encodeURIComponent(gid)}`}
        />
        {party ? (
          <Tile
            emoji="🪩"
            title={party.status === "live" ? "Soirée en cours" : "Prochaine soirée"}
            text={party.status === "live" ? `${party.name}, jusqu'à ${hour(party.endsAt)}. Défis photo et classement en direct.` : `${party.name}, ${dayHour(party.startsAt)}.`}
            hot={party.status === "live"}
            href={`/soiree/${party.id}`}
          />
        ) : (
          <Tile emoji="🪩" title="Soirées" text="Lance une soirée : défis photo, classement en direct, écran géant." onClick={() => goHq("soirees")} />
        )}
      </div>

      <SharedCollections gid={gid} cards={cards} open={open} part="goals" />
    </div>
  );
}
