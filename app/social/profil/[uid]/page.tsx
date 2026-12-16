"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { TCard, api } from "@/components/ui";
import { RARITIES, TYPES, TYPE_INFO, cardPower } from "@/lib/game";
import { CardModal, EditionBadge, type PubCard, RarityBar, type RarityCount, marketHref } from "@/src/social/ui/SocCollections";
import { SocEmpty, SocError, SocLoading, messageOf, plural, statusOf } from "@/src/social/ui/SocShared";
import "@/src/social/ui/hub.css";

const SHOWCASE_MAX = 3;

type Trophy = { emoji: string; title: string; partyName: string; value: number; unit: string; at: number };
type Profile = {
  user: { id: string; username: string; isMe: boolean; joinedAt: number };
  rank: number;
  stats: {
    cardCount: number;
    score: number;
    holo: number;
    editions: number;
    captures: number;
    trades: number;
    elo: number;
    wins: number;
    losses: number;
    partyPoints: number;
    distinctPeople: number;
    appearances: number | null;
    typesOwned: number;
    typesTotal: number;
    bestRarity: string | null;
  };
  byRarity: RarityCount[];
  showcase: PubCard[];
  cards: PubCard[];
  trophies: Trophy[];
};

type Problem = { status?: number; message: string };
type SortKey = "prestige" | "recent" | "power";

export default function ProfilePage() {
  return (
    <Suspense fallback={<SocLoading />}>
      <ProfileScreen />
    </Suspense>
  );
}

function ProfileScreen() {
  const { uid } = useParams<{ uid: string }>();
  const gid = useSearchParams().get("g") ?? "";
  const [data, setData] = useState<Profile | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  const load = useCallback(async () => {
    if (!gid) return;
    setProblem(null);
    try {
      setData(await api<Profile>(`social/profiles/${encodeURIComponent(uid)}?g=${encodeURIComponent(gid)}`));
    } catch (e) {
      setProblem({ status: statusOf(e), message: messageOf(e) });
    }
  }, [uid, gid]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const back = gid ? `/social?g=${encodeURIComponent(gid)}&tab=collections` : "/social?tab=collections";

  let body: React.ReactNode;
  if (!gid)
    body = (
      <Gate emoji="🧭" title="Il manque le groupe" href="/social?tab=collections" cta="Aller aux collections">
        Ce lien de profil est incomplet. Repasse par l&apos;onglet Collections du QG pour retrouver ce joueur.
      </Gate>
    );
  else if (problem?.status === 401)
    body = (
      <Gate emoji="🔐" title="Connecte-toi d'abord" href="/" cta="Se connecter">
        Les collections ne sont visibles que par les membres du groupe.
      </Gate>
    );
  else if (problem?.status === 403)
    body = (
      <Gate emoji="🚪" title="Ce groupe n'est pas le tien" href="/social" cta="Retour au QG">
        Tu ne fais pas partie de ce groupe, donc sa collection reste secrète. Demande un code d&apos;invitation à tes potes !
      </Gate>
    );
  else if (problem?.status === 404)
    body = (
      <Gate emoji="👻" title="Joueur introuvable" href={back} cta="Voir les autres collections">
        Ce joueur n&apos;est pas (ou plus) dans le groupe.
      </Gate>
    );
  else if (problem && !data)
    body = (
      <div className="stack">
        <SocError message={problem.message} onRetry={load} />
      </div>
    );
  else if (!data) body = <SocLoading label="On ouvre le classeur…" />;
  else body = <ProfileView data={data} gid={gid} setData={setData} />;

  return (
    <div className="soc-hub">
      <header className="top soc-top soc-profile-top">
        <div className="top-inner">
          <div className="row" style={{ gap: 10 }}>
            <Link href={back} className="soc-back" aria-label="Retour aux collections">
              ←
            </Link>
            <span className="brand">{data ? data.user.username : "Profil"}</span>
          </div>
          <Link href={back} className="soc-profile-toplink">
            🗂️ Collections
          </Link>
        </div>
      </header>
      <main className="soc-main">{body}</main>
    </div>
  );
}

function Gate({ emoji, title, href, cta, children }: { emoji: string; title: string; href: string; cta: string; children: React.ReactNode }) {
  return (
    <div className="soc-gate" role="alert">
      <span className="soc-gate-emoji" aria-hidden="true">
        {emoji}
      </span>
      <h1>{title}</h1>
      <p className="muted">{children}</p>
      <a className="btn" href={href}>
        {cta}
      </a>
    </div>
  );
}

function ProfileView({ data, gid, setData }: { data: Profile; gid: string; setData: (p: Profile) => void }) {
  const { user, stats, cards } = data;
  const [open, setOpen] = useState<PubCard | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState("");

  const pinned = data.showcase.length > 0;
  const showcase = pinned ? data.showcase : cards.slice(0, SHOWCASE_MAX);

  const startEdit = () => {
    setDraft(data.showcase.map((c) => c.id));
    setSaveError("");
    setSaved("");
    setEditing(true);
  };
  const toggle = (id: string) => {
    setSaveError("");
    setDraft((d) => (d.includes(id) ? d.filter((x) => x !== id) : d.length >= SHOWCASE_MAX ? d : [...d, id]));
  };
  const save = async () => {
    setSaving(true);
    setSaveError("");
    try {
      const r = await api<{ showcase: string[] }>("social/showcase", { body: { groupId: gid, cardIds: draft } });
      const next = r.showcase.map((id) => cards.find((c) => c.id === id)).filter(Boolean) as PubCard[];
      setData({ ...data, showcase: next });
      setEditing(false);
      setSaved(next.length ? "Vitrine mise à jour, ça claque ! ✨" : "Vitrine vidée : on affiche tes 3 plus belles cartes.");
    } catch (e) {
      setSaveError(messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const joined = new Date(user.joinedAt).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const fights = stats.wins + stats.losses;
  const tiles: { emoji: string; label: string; value: React.ReactNode; hint?: string }[] = [
    { emoji: "🗂️", label: "Cartes", value: stats.cardCount },
    { emoji: "⭐", label: "Score de collection", value: stats.score },
    { emoji: "👑", label: "Meilleure rareté", value: stats.bestRarity ?? "—" },
    { emoji: "✨", label: "Holos", value: stats.holo },
    { emoji: "🎟️", label: "Éditions limitées", value: stats.editions },
    { emoji: "👥", label: "Personnes différentes", value: stats.distinctPeople },
    { emoji: "📸", label: "Captures", value: stats.captures },
    { emoji: "🤝", label: "Échanges", value: stats.trades },
    { emoji: "⚔️", label: "Elo", value: stats.elo, hint: fights ? `${stats.wins} V · ${stats.losses} D` : "Aucun combat" },
    { emoji: "🪩", label: "Points de soirée", value: stats.partyPoints },
  ];
  if (stats.appearances !== null)
    tiles.push({ emoji: "🌟", label: user.isMe ? "Cartes à ton effigie" : "Cartes à son effigie", value: stats.appearances });

  const typeCounts = useMemo(() => TYPES.map((t) => ({ type: t, count: cards.filter((c) => c.type === t).length })), [cards]);

  return (
    <div className="stack soc-profile">
      <section className="soc-profile-hero" aria-labelledby="soc-profile-name">
        <span className="soc-avatar soc-profile-avatar" aria-hidden="true">
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <div className="soc-profile-id">
          <h1 id="soc-profile-name">
            {user.username}
            {user.isMe && <span className="soc-profile-you"> (toi)</span>}
          </h1>
          <p>
            {data.rank > 0 && (
              <span className="soc-profile-rank">
                {data.rank === 1 ? "🥇" : data.rank === 2 ? "🥈" : data.rank === 3 ? "🥉" : "🏅"} #{data.rank} du groupe
              </span>
            )}{" "}
            <span>Membre depuis {joined}</span>
          </p>
        </div>
        {!user.isMe && stats.cardCount > 0 && (
          <Link className="btn dark small" href={marketHref(gid)}>
            🤝 Échanger au Marché
          </Link>
        )}
      </section>

      <dl className="soc-stats">
        {tiles.map((t) => (
          <div key={t.label} className="soc-stat">
            <dt>
              <span aria-hidden="true">{t.emoji}</span> {t.label}
            </dt>
            <dd>
              {t.value}
              {t.hint && <small>{t.hint}</small>}
            </dd>
          </div>
        ))}
      </dl>

      {/* --- Vitrine --- */}
      <section className="soc-vitrine-wrap" aria-labelledby="soc-vitrine-title">
        <div className="soc-head">
          <h2 id="soc-vitrine-title" className="soc-sub" style={{ marginTop: 0 }}>
            <span aria-hidden="true">🏛️</span> La vitrine
          </h2>
          {user.isMe && !editing && cards.length > 0 && (
            <button type="button" className="btn small" onClick={startEdit}>
              ✏️ Modifier ma vitrine
            </button>
          )}
        </div>
        <div aria-live="polite" role="status">
          {saved && !editing && <div className="ok">{saved}</div>}
        </div>

        {editing ? (
          <div className="stack">
            <p className="small">
              Choisis jusqu&apos;à {SHOWCASE_MAX} cartes, <b>dans l&apos;ordre</b> : la n°1 trône au centre et devient ta carte joyau dans l&apos;annuaire.
            </p>
            <ol className="soc-vit-slots" aria-label="Cartes choisies">
              {Array.from({ length: SHOWCASE_MAX }, (_, i) => {
                const c = cards.find((x) => x.id === draft[i]);
                return (
                  <li key={i} className={c ? "filled" : undefined}>
                    <span className="soc-vit-num">{i + 1}</span>
                    {c ? (
                      <>
                        <span className="soc-name">{c.nickname}</span>
                        <button type="button" className="soc-vit-x" onClick={() => toggle(c.id)} aria-label={`Retirer ${c.nickname} de la vitrine`}>
                          ×
                        </button>
                      </>
                    ) : (
                      <span className="muted small">Libre</span>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="soc-vit-pick" role="group" aria-label="Tes cartes">
              {cards.map((c) => {
                const pos = draft.indexOf(c.id);
                const full = pos < 0 && draft.length >= SHOWCASE_MAX;
                return (
                  <div key={c.id} className={`soc-vit-pick-item${pos >= 0 ? " on" : ""}${full ? " off" : ""}`}>
                    <button
                      type="button"
                      className="soc-vit-pick-btn"
                      aria-pressed={pos >= 0}
                      aria-disabled={full || undefined}
                      aria-label={`${c.nickname}, ${c.title}${pos >= 0 ? `, position ${pos + 1} dans la vitrine` : ""}`}
                      onClick={() => !full && toggle(c.id)}
                    />
                    <TCard card={c} />
                    {pos >= 0 && (
                      <span className="soc-vit-badge" aria-hidden="true">
                        {pos + 1}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            {saveError && (
              <p className="soc-inline-error" role="alert">
                {saveError}
              </p>
            )}
            <div className="row soc-vit-actions">
              <button type="button" className="btn" onClick={save} disabled={saving}>
                {saving ? "On installe les spots…" : `Enregistrer (${draft.length}/${SHOWCASE_MAX})`}
              </button>
              <button type="button" className="btn ghost" onClick={() => setEditing(false)} disabled={saving}>
                Annuler
              </button>
              {draft.length > 0 && (
                <button type="button" className="soc-link-btn" onClick={() => setDraft([])} disabled={saving}>
                  Tout retirer
                </button>
              )}
            </div>
          </div>
        ) : showcase.length > 0 ? (
          <>
            <ol className="soc-vitrine" data-n={showcase.length}>
              {showcase.map((c, i) => (
                <li key={c.id} className={`soc-vitrine-slot s${i + 1}`}>
                  <TCard card={c} onClick={() => setOpen(c)} />
                  <span className="soc-vitrine-plinth">
                    <span className="soc-sr">Place </span>
                    {i + 1}
                    <EditionBadge edition={c.edition} />
                  </span>
                </li>
              ))}
            </ol>
            {!pinned && (
              <p className="muted small" style={{ textAlign: "center" }}>
                {user.isMe
                  ? "Vitrine automatique : tes 3 plus belles cartes. Choisis les tiennes pour frimer comme il faut !"
                  : `${user.username} n'a rien épinglé : voici ses plus belles cartes.`}
              </p>
            )}
          </>
        ) : (
          <SocEmpty emoji="🕳️" title="Vitrine vide">
            {user.isMe ? "Capture ta première carte pour l'exposer ici." : `${user.username} n'a pas encore de carte à exposer.`}
          </SocEmpty>
        )}
      </section>

      {/* --- Répartition + types --- */}
      <div className="soc-two">
        <section className="panel stack" aria-labelledby="soc-rar-title">
          <h3 id="soc-rar-title">Répartition par rareté</h3>
          <RarityBar counts={data.byRarity} big />
          <ul className="soc-rlegend">
            {data.byRarity.map((r) => (
              <li key={r.rarity} data-zero={r.count === 0 || undefined}>
                <i className="soc-dot soc-r" data-r={r.rarity} aria-hidden="true" />
                <span>{r.label}</span>
                <b>{r.count}</b>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel stack" aria-labelledby="soc-types-title">
          <div className="soc-head">
            <h3 id="soc-types-title">Potédex des types</h3>
            <b className="soc-types-count">
              {stats.typesOwned}/{stats.typesTotal}
            </b>
          </div>
          <div
            className="soc-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={stats.typesTotal}
            aria-valuenow={stats.typesOwned}
            aria-label="Types collectionnés"
          >
            <span style={{ width: `${stats.typesTotal ? (stats.typesOwned / stats.typesTotal) * 100 : 0}%` }} />
          </div>
          <ul className="soc-types">
            {typeCounts.map((t) => (
              <li key={t.type} className={t.count ? "on" : undefined} style={{ ["--tc" as string]: TYPE_INFO[t.type].color }} title={TYPE_INFO[t.type].blurb}>
                <span>{t.type}</span>
                {t.count ? <b>×{t.count}</b> : <span className="soc-sr"> (pas encore)</span>}
              </li>
            ))}
          </ul>
          {stats.typesOwned === stats.typesTotal && stats.typesTotal > 0 && <p className="soc-good small">Potédex complet, respect. 🎉</p>}
        </section>
      </div>

      {/* --- Trophées --- */}
      <section className="stack" aria-labelledby="soc-trophies-title">
        <h2 id="soc-trophies-title" className="soc-sub">
          <span aria-hidden="true">🏆</span> Trophées de soirée
          {data.trophies.length > 0 && <span className="soc-badge">{data.trophies.length}</span>}
        </h2>
        {data.trophies.length === 0 ? (
          <p className="muted small">
            Pas encore de trophée. {user.isMe ? "La prochaine soirée, c'est la tienne !" : "La prochaine soirée sera peut-être la bonne."}
          </p>
        ) : (
          <ul className="soc-trophies">
            {data.trophies.map((t, i) => (
              <li key={i} className="soc-trophy">
                <span className="soc-trophy-emoji" aria-hidden="true">
                  {t.emoji}
                </span>
                <b>{t.title}</b>
                <span className="small">
                  {t.value} {t.unit}
                </span>
                <span className="muted small">
                  {t.partyName} · {new Date(t.at).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Collection cards={cards} byRarity={data.byRarity} isMe={user.isMe} username={user.username} onOpen={setOpen} />

      {open && (
        <CardModal card={open} gid={gid} ownerName={user.username} mine={user.isMe} showOwnerLink={false} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

function Collection({
  cards,
  byRarity,
  isMe,
  username,
  onOpen,
}: {
  cards: PubCard[];
  byRarity: RarityCount[];
  isMe: boolean;
  username: string;
  onOpen: (c: PubCard) => void;
}) {
  const [rarity, setRarity] = useState("");
  const [type, setType] = useState("");
  const [holo, setHolo] = useState(false);
  const [edition, setEdition] = useState(false);
  const [sort, setSort] = useState<SortKey>("prestige");

  const list = useMemo(() => {
    const out = cards.filter((c) => (!rarity || c.rarity === rarity) && (!type || c.type === type) && (!holo || c.holo) && (!edition || !!c.edition));
    // « prestige » = l'ordre envoyé par le serveur.
    if (sort === "recent") out.sort((a, b) => b.createdAt - a.createdAt);
    if (sort === "power") out.sort((a, b) => cardPower(b) - cardPower(a));
    return out;
  }, [cards, rarity, type, holo, edition, sort]);

  const filtered = !!rarity || !!type || holo || edition;
  const reset = () => {
    setRarity("");
    setType("");
    setHolo(false);
    setEdition(false);
  };
  const ownedTypes = TYPES.filter((t) => cards.some((c) => c.type === t));

  return (
    <section className="stack" aria-labelledby="soc-allcards-title">
      <h2 id="soc-allcards-title" className="soc-sub">
        <span aria-hidden="true">🗂️</span> {isMe ? "Toute ma collection" : "Toute la collection"}
        <span className="soc-badge">{cards.length}</span>
      </h2>
      {cards.length === 0 ? (
        <SocEmpty emoji="📭" title="Classeur vide">
          {isMe ? "Dégaine l'appareil photo : ta première carte t'attend." : `${username} n'a encore capturé personne. La honte.`}
        </SocEmpty>
      ) : (
        <>
          <div className="chips" role="group" aria-label="Filtrer par rareté">
            <button type="button" className="chip" aria-pressed={rarity === ""} onClick={() => setRarity("")}>
              Toutes
            </button>
            {RARITIES.map((r) => {
              const n = byRarity.find((x) => x.rarity === r.id)?.count ?? 0;
              if (!n) return null;
              return (
                <button key={r.id} type="button" className="chip soc-chip-r" aria-pressed={rarity === r.id} onClick={() => setRarity(rarity === r.id ? "" : r.id)}>
                  <i className="soc-dot soc-r" data-r={r.id} aria-hidden="true" />
                  {r.label} <span className="soc-chip-n">{n}</span>
                </button>
              );
            })}
          </div>
          <div className="soc-filters">
            <label>
              <span className="soc-sr">Type</span>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Tous les types</option>
                {ownedTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="soc-sr">Trier par</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                <option value="prestige">Tri : prestige</option>
                <option value="recent">Tri : récentes</option>
                <option value="power">Tri : puissance</option>
              </select>
            </label>
            <button type="button" className="chip" aria-pressed={holo} onClick={() => setHolo(!holo)}>
              ✨ Holo
            </button>
            <button type="button" className="chip" aria-pressed={edition} onClick={() => setEdition(!edition)}>
              🎟️ Édition limitée
            </button>
          </div>
          <p className="muted small" aria-live="polite">
            {filtered ? `${plural(list.length, "carte", "cartes")} sur ${cards.length}` : plural(cards.length, "carte", "cartes")}
            {filtered && (
              <>
                {" · "}
                <button type="button" className="soc-link-btn" onClick={reset}>
                  Effacer les filtres
                </button>
              </>
            )}
          </p>
          {list.length === 0 ? (
            <SocEmpty emoji="🔍" title="Aucune carte ne correspond">
              Essaie d&apos;enlever un filtre.
            </SocEmpty>
          ) : (
            <ul className="soc-gallery">
              {list.map((c) => (
                <li key={c.id} className="soc-gallery-item">
                  <div className="soc-gallery-card">
                    <TCard card={c} onClick={() => onOpen(c)} />
                  </div>
                  {(c.edition || c.pendingConsent) && (
                    <div className="soc-gallery-cap">
                      {c.pendingConsent && <span className="soc-pill-warn">En attente d&apos;accord</span>}
                      <EditionBadge edition={c.edition} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
