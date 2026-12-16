"use client";
/**
 * Onglet « Collections » du QG : annuaire des joueurs et galerie des cartes
 * les plus rares du groupe. Les briques exportées (barre de raretés, badge
 * d'édition, grande vue d'une carte) servent aussi à la page profil.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { appHref } from "@/components/nav";
import { Abilities, type ClientCard, StatBars, TCard, api } from "@/components/ui";
import { RARITIES, type RarityId, rarityIndex, rarityOf } from "@/lib/game";
import { SocEmpty, SocError, SocLoading, plural, useHub } from "./SocShared";

export type PubEdition = { partyId?: string; partyName: string; number: number; total: number; gold: boolean };
export type PubCard = ClientCard & { edition?: PubEdition | null; pendingConsent?: boolean };
export type RarityCount = { rarity: string; label: string; count: number };
type RarestCard = PubCard & { ownerName: string; creatorName: string };

type MemberRow = {
  userId: string;
  username: string;
  isMe: boolean;
  cardCount: number;
  score: number;
  holo: number;
  rare: number;
  byRarity: RarityCount[];
  jewel: PubCard | null;
};

export const profileHref = (gid: string, uid: string) => `/social/profil/${encodeURIComponent(uid)}?g=${encodeURIComponent(gid)}`;
export const marketHref = (gid: string) => appHref(gid, "qg/echanges");

/** Barre empilée : une tranche colorée par rareté, proportionnelle au nombre de cartes. */
export function RarityBar({ counts, big = false }: { counts: RarityCount[]; big?: boolean }) {
  const total = counts.reduce((s, r) => s + r.count, 0);
  const text = total
    ? counts
        .filter((r) => r.count > 0)
        .map((r) => `${r.count} ${r.label}`)
        .join(", ")
    : "Aucune carte";
  return (
    <span className={`soc-rbar${big ? " tall" : ""}`} role="img" aria-label={`Répartition : ${text}`}>
      {counts
        .filter((r) => r.count > 0)
        .map((r) => (
          <i key={r.rarity} className="soc-r" data-r={r.rarity} style={{ flexGrow: r.count }} title={`${r.label} : ${r.count}`} />
        ))}
    </span>
  );
}

/** Badge « n/N » d'une édition limitée de soirée (doré pour le premier et le dernier exemplaire). */
export function EditionBadge({ edition }: { edition?: PubEdition | null }) {
  if (!edition) return null;
  return (
    <span className={`soc-edition${edition.gold ? " gold" : ""}`} title={`Édition limitée · ${edition.partyName}`}>
      <span className="soc-sr">Édition limitée{edition.gold ? " or" : ""}, exemplaire </span>
      {edition.gold && <span aria-hidden="true">★ </span>}
      {edition.number}/{edition.total}
    </span>
  );
}

/** Miniature d'une carte : juste la photo dans son cadre de rareté. */
function Jewel({ card }: { card: PubCard | null }) {
  if (!card) return <span className="soc-jewel empty" aria-hidden="true" />;
  const hidden = card.photo === "hidden";
  return (
    <span
      className={`soc-jewel soc-r${card.holo ? " holo" : ""}`}
      data-r={card.rarity}
      title={`Carte joyau : ${card.nickname} (${rarityOf(card.rarity).label})`}
    >
      <span
        className={`soc-jewel-photo${hidden ? " hidden" : ""}`}
        style={card.photo && !hidden ? { backgroundImage: `url("${card.photo}")` } : undefined}
      />
      <span className="soc-sr">
        Carte joyau : {card.nickname}, {rarityOf(card.rarity).label}
      </span>
    </span>
  );
}

/** Fenêtre modale accessible : Échap pour fermer, focus piégé puis rendu à l'élément d'origine. */
export function SocModal({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(box.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]):not([tabindex="-1"]), select, input') ?? []);
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !box.current?.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !box.current?.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div ref={box} className="sheet soc-modal" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="btn ghost small sheet-close" onClick={onClose}>
          Fermer
        </button>
        {children}
      </div>
    </div>
  );
}

/** Grande vue d'une carte, avec ses stats et les liens vers son ou sa propriétaire. */
export function CardModal({
  card,
  gid,
  ownerName,
  creatorName,
  mine,
  showOwnerLink = true,
  onClose,
}: {
  card: PubCard;
  gid: string;
  ownerName: string;
  creatorName?: string;
  mine: boolean;
  showOwnerLink?: boolean;
  onClose: () => void;
}) {
  const r = rarityOf(card.rarity);
  return (
    <SocModal label={`Carte ${card.nickname}, ${card.title}`} onClose={onClose}>
      <div className="soc-modal-grid">
        <div className="soc-modal-card">
          <TCard card={card} size="big" />
        </div>
        <div className="stack">
          <div className="stack" style={{ gap: 6 }}>
            <h2>{card.nickname}</h2>
            <p className="muted">{card.title}</p>
            <div className="row" style={{ gap: 6 }}>
              <span className="soc-rchip soc-r" data-r={card.rarity}>
                {r.label}
              </span>
              {card.holo && <span className="soc-rchip holo">✨ Holo</span>}
              <span className="tag">{card.type}</span>
              <EditionBadge edition={card.edition} />
            </div>
          </div>
          {card.flavor && <p className="soc-quote">« {card.flavor} »</p>}
          <p className="small">
            {mine ? "Dans ta collection" : <>Dans la collection de <b>{ownerName}</b></>}
            {creatorName && creatorName !== ownerName && <> · capturée par {creatorName}</>}
            {card.edition && (
              <>
                {" "}
                · édition limitée de la soirée « {card.edition.partyName} »{card.edition.gold ? " (finition or !)" : ""}
              </>
            )}
          </p>
          <StatBars card={card} />
          <p className="muted small">
            {plural(card.wins, "victoire", "victoires")} · {plural(card.losses, "défaite", "défaites")} en combat
          </p>
          {card.abilities?.length > 0 && <Abilities card={card} />}
          <div className="row">
            {showOwnerLink && (
              <Link className="btn" href={profileHref(gid, card.ownerId)}>
                {mine ? "Voir ma collection" : `Voir la collection de ${ownerName}`}
              </Link>
            )}
            {!mine && (
              <a className="btn ghost" href={marketHref(gid)} onClick={onClose}>
                🤝 Proposer un échange
              </a>
            )}
          </div>
        </div>
      </div>
    </SocModal>
  );
}

type View = "joueurs" | "raretes";

export function SocCollections() {
  const [view, setView] = useState<View>("joueurs");
  return (
    <section className="stack" aria-labelledby="soc-coll-title">
      <div className="soc-head">
        <h2 id="soc-coll-title">Collections</h2>
        <div className="soc-segmented" role="group" aria-label="Vue">
          <button type="button" aria-pressed={view === "joueurs"} onClick={() => setView("joueurs")}>
            <span aria-hidden="true">👥</span> Joueurs
          </button>
          <button type="button" aria-pressed={view === "raretes"} onClick={() => setView("raretes")}>
            <span aria-hidden="true">💎</span> Raretés
          </button>
        </div>
      </div>
      {view === "joueurs" ? <Players /> : <Rarest />}
    </section>
  );
}

// --- Vue « Joueurs » ---------------------------------------------------------

type SortKey = "score" | "cards" | "rare";
const SORTS: { id: SortKey; label: string; value: (m: MemberRow) => number; unit: (m: MemberRow) => string }[] = [
  { id: "score", label: "Score", value: (m) => m.score, unit: (m) => `${m.score} pts` },
  { id: "cards", label: "Nombre de cartes", value: (m) => m.cardCount, unit: (m) => plural(m.cardCount, "carte", "cartes") },
  { id: "rare", label: "Raretés", value: (m) => m.rare, unit: (m) => plural(m.rare, "rare", "rares") },
];

function Players() {
  const { gid, errorText } = useHub();
  const [members, setMembers] = useState<MemberRow[] | null>(null);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<SortKey>("score");

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await api<{ members: MemberRow[] }>(`social/collections?g=${encodeURIComponent(gid)}`);
      setMembers(r.members);
    } catch (e) {
      setError(errorText(e));
    }
  }, [gid, errorText]);

  useEffect(() => {
    setMembers(null);
    load();
  }, [load]);

  const current = SORTS.find((s) => s.id === sort)!;
  const sorted = useMemo(() => {
    if (!members) return [];
    // À égalité : les raretés départagent, puis les holos, puis le score.
    return [...members].sort(
      (a, b) => current.value(b) - current.value(a) || b.score - a.score || b.rare - a.rare || b.holo - a.holo || b.cardCount - a.cardCount,
    );
  }, [members, current]);

  if (error && !members) return <SocError message={error} onRetry={load} />;
  if (!members) return <SocLoading label="On fouille les classeurs…" />;
  if (!members.length)
    return (
      <SocEmpty emoji="👻" title="Personne dans le groupe">
        Invite tes potes pour comparer vos collections.
      </SocEmpty>
    );

  const totalCards = members.reduce((s, m) => s + m.cardCount, 0);

  return (
    <div className="stack">
      <p className="muted small">
        {plural(members.length, "collectionneur", "collectionneurs")} · {plural(totalCards, "carte", "cartes")} dans le groupe. Touche un joueur
        pour fouiller sa collection.
      </p>
      <div className="chips" role="group" aria-label="Trier par">
        {SORTS.map((s) => (
          <button key={s.id} type="button" className="chip" aria-pressed={sort === s.id} onClick={() => setSort(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      {error && <SocError message={error} onRetry={load} />}
      <ol className="soc-dir" aria-live="polite">
        {sorted.map((m, i) => (
          <li key={m.userId}>
            <Link
              href={profileHref(gid, m.userId)}
              className={`soc-dir-row${m.isMe ? " me" : ""}`}
              aria-label={`${m.username}${m.isMe ? " (toi)" : ""}, rang ${i + 1}, ${plural(m.cardCount, "carte", "cartes")}, ${m.score} points. Voir le profil`}
            >
              <span className="soc-rank-num" aria-hidden="true">
                {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`}
              </span>
              <span className="soc-dir-body">
                <span className="soc-dir-top">
                  <b className="soc-name">
                    {m.username}
                    {m.isMe && <span className="soc-dir-you"> (toi)</span>}
                  </b>
                  <span className="soc-dir-main">{current.unit(m)}</span>
                </span>
                <RarityBar counts={m.byRarity} />
                <span className="soc-dir-meta">
                  <span>🗂️ {plural(m.cardCount, "carte", "cartes")}</span>
                  <span>⭐ {m.score} pts</span>
                  <span>✨ {m.holo} holo</span>
                  <span>💎 {plural(m.rare, "rare", "rares")}</span>
                </span>
              </span>
              <Jewel card={m.jewel} />
            </Link>
          </li>
        ))}
      </ol>
      <p className="muted small">« Rares » = cartes {rarityOf("epique").label}, {rarityOf("legendaire").label} ou {rarityOf("mythique").label}. La miniature, c&apos;est la carte joyau du joueur.</p>
    </div>
  );
}

// --- Vue « Raretés » ---------------------------------------------------------

function Rarest() {
  const { gid, me, errorText } = useHub();
  const [min, setMin] = useState<RarityId | "">("");
  const [limit, setLimit] = useState(24);
  const [data, setData] = useState<{ totals: RarityCount[]; cards: RarestCard[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<RarestCard | null>(null);
  const req = useRef(0);

  const load = useCallback(async () => {
    const id = ++req.current;
    setError("");
    setLoading(true);
    try {
      const q = `social/rarest?g=${encodeURIComponent(gid)}&limit=${limit}${min ? `&min=${encodeURIComponent(min)}` : ""}`;
      const r = await api<{ totals: RarityCount[]; cards: RarestCard[] }>(q);
      if (id === req.current) setData(r);
    } catch (e) {
      if (id === req.current) setError(errorText(e));
    } finally {
      if (id === req.current) setLoading(false);
    }
  }, [gid, min, limit, errorText]);

  useEffect(() => {
    load();
  }, [load]);

  const total = data ? data.totals.reduce((s, r) => s + r.count, 0) : 0;
  const matching = data ? data.totals.filter((r) => rarityIndex(r.rarity) >= (min ? rarityIndex(min) : 0)).reduce((s, r) => s + r.count, 0) : 0;

  return (
    <div className="stack">
      {data && (
        <ul className="soc-totals" aria-label="Nombre de cartes par rareté dans le groupe">
          {data.totals.map((r) => (
            <li key={r.rarity} className="soc-r" data-r={r.rarity} data-zero={r.count === 0 || undefined}>
              <b>{r.count}</b>
              <span>{r.label}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="chips" role="group" aria-label="Rareté minimale">
        <button type="button" className="chip" aria-pressed={min === ""} onClick={() => (setMin(""), setLimit(24))}>
          Toutes
        </button>
        {RARITIES.slice(1).map((r, i) => (
          <button key={r.id} type="button" className="chip soc-chip-r" aria-pressed={min === r.id} onClick={() => (setMin(r.id), setLimit(24))}>
            <i className="soc-dot soc-r" data-r={r.id} aria-hidden="true" />
            {r.label}
            {i < RARITIES.length - 2 ? " et +" : ""}
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-busy={loading} className="stack">
        {error && <SocError message={error} onRetry={load} />}
        {!data && loading && <SocLoading label="On sort les plus belles pièces…" />}
        {data && data.cards.length === 0 && !error && (
          <SocEmpty emoji={total ? "🔍" : "📭"} title={total ? "Rien d'aussi rare pour l'instant" : "Aucune carte dans le groupe"}>
            {total
              ? `Personne n'a encore de carte ${min ? rarityOf(min).label : ""} ou mieux. À vos appareils photo !`
              : "Capturez vos potes pour remplir la galerie."}
          </SocEmpty>
        )}
        {data && data.cards.length > 0 && (
          <>
            <p className="muted small">
              {data.cards.length < matching ? `Le top ${data.cards.length} sur ${matching} cartes` : plural(matching, "carte", "cartes")}, de la plus
              prestigieuse à la moins rare.
            </p>
            <ul className={`soc-gallery${loading ? " busy" : ""}`}>
              {data.cards.map((c, i) => (
                <li key={c.id} className="soc-gallery-item">
                  <div className="soc-gallery-card">
                    <TCard card={c} onClick={() => setOpen(c)} />
                    {i < 3 && !min && (
                      <span className="soc-gallery-rank" aria-label={`Numéro ${i + 1} du groupe`}>
                        {["🥇", "🥈", "🥉"][i]}
                      </span>
                    )}
                  </div>
                  <div className="soc-gallery-cap">
                    <span className="soc-gallery-owner">
                      à{" "}
                      <Link href={profileHref(gid, c.ownerId)}>
                        {c.ownerName}
                        {c.ownerId === me.id ? " (toi)" : ""}
                      </Link>
                    </span>
                    <EditionBadge edition={c.edition} />
                  </div>
                </li>
              ))}
            </ul>
            {data.cards.length >= limit && limit < 60 && matching > limit && (
              <button type="button" className="btn ghost" onClick={() => setLimit(60)} disabled={loading}>
                {loading ? "Un instant…" : "En voir plus"}
              </button>
            )}
          </>
        )}
      </div>
      {open && (
        <CardModal
          card={open}
          gid={gid}
          ownerName={open.ownerName}
          creatorName={open.creatorName}
          mine={open.ownerId === me.id}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
