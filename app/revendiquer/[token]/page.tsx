"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { TYPE_INFO, type CardType, type RarityId, type Stats } from "@/lib/game";
import { appHref } from "@/components/nav";
import { api } from "@/components/ui";
import { SocConfirm, SocError, SocLoading, messageOf, statusOf } from "@/src/social/ui/SocShared";
import "@/src/social/ui/hub.css";

type ClaimView = {
  groupName: string;
  capturedBy: string;
  ownedBy: string;
  card: {
    nickname: string;
    title: string;
    type: CardType;
    rarity: RarityId;
    rarityLabel: string;
    holo: boolean;
    flavor: string;
    traits: string[];
    stats: Stats;
    createdAt: number;
    hasPhoto: boolean;
    photoHidden: boolean;
  };
  claimed: boolean;
  /** Carte prise dans la rue : pas de revendication possible, seulement masquer ou supprimer. */
  stranger?: boolean;
};

type Outcome = { kind: "deleted" } | { kind: "hidden" } | { kind: "claimed"; groupId: string; joined: boolean };

export default function ClaimPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token ?? "");
  const base = `social/claims/${encodeURIComponent(token)}`;
  const [view, setView] = useState<ClaimView | null>(null);
  const [gone, setGone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "hide" | "claim">("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setView(await api<ClaimView>(base));
    } catch (e) {
      if (statusOf(e) === 404) setGone(messageOf(e));
      else setError(messageOf(e));
    }
  }, [base]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async () => {
    setError("");
    try {
      await api(`${base}/delete`, { method: "POST", body: {} });
      setOutcome({ kind: "deleted" });
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const hide = async () => {
    setBusy("hide");
    setError("");
    try {
      await api(`${base}/hide`, { method: "POST", body: {} });
      setOutcome({ kind: "hidden" });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  const claim = async () => {
    setBusy("claim");
    setError("");
    setNeedsLogin(false);
    try {
      const r = await api<{ ok: true; groupId: string; joined: boolean }>(`${base}/claim`, { method: "POST", body: {} });
      setOutcome({ kind: "claimed", groupId: r.groupId, joined: r.joined });
    } catch (e) {
      if (statusOf(e) === 401) setNeedsLogin(true);
      else setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="soc-claim-page">
      <header className="soc-claim-top">
        <span className="brand">People Collection</span>
      </header>
      <main className="soc-claim-main">
        <div aria-live="polite">
          {!view && !gone && !error && <SocLoading label="On retrouve ta carte…" />}
          {gone && (
            <div className="soc-gate">
              <span className="soc-gate-emoji" aria-hidden="true">
                🕳️
              </span>
              <h1>Lien introuvable</h1>
              <p className="muted">{gone}</p>
              <p className="muted small">
                Les liens durent 30 jours et disparaissent dès que la carte est supprimée ou revendiquée. Si tu penses qu&apos;une photo de toi circule encore,
                demande un nouveau lien à la personne qui l&apos;a prise.
              </p>
            </div>
          )}
          {!view && error && <SocError message={error} onRetry={load} />}
        </div>

        {view && outcome && <SocClaimOutcome outcome={outcome} view={view} />}

        {view && !outcome && (
          <div className="stack">
            <div className="soc-claim-intro">
              <p className="soc-kicker">Psst… c&apos;est toi ?</p>
              <h1>
                {view.capturedBy} t&apos;a transformé·e en carte !
              </h1>
              <p className="muted">
                Dans le groupe <b>{view.groupName}</b>, on joue à collectionner les gens : une photo, et une IA invente une carte avec des stats. Le groupe est privé,
                la photo n&apos;est visible que par ses membres, et comme c&apos;est ta tête, <b>c&apos;est toi qui as le dernier mot</b>.
              </p>
            </div>

            <SocClaimCard token={token} view={view} />

            {view.claimed ? (
              <div className="ok">Cette carte a déjà été revendiquée par un compte. Tu peux quand même la supprimer ou masquer la photo.</div>
            ) : null}

            <h2 className="soc-sub">Qu&apos;est-ce que tu veux en faire ?</h2>
            {error && <SocError message={error} />}

            <div className="soc-choices">
              {!view.stranger && (
              <article className="soc-choice good">
                <h3>
                  <span aria-hidden="true">🙌</span> C&apos;est moi, je la revendique
                </h3>
                <p className="small">
                  La carte est officiellement liée à ton compte et tu rejoins le groupe. Tu pourras ensuite valider ou supprimer chaque carte où tu apparais, et
                  jouer avec les autres.
                </p>
                <button type="button" className="btn" onClick={claim} disabled={busy !== "" || view.claimed}>
                  {busy === "claim" ? "Un instant…" : "C'est moi, je la revendique"}
                </button>
                {needsLogin && (
                  <div className="soc-login-hint" role="alert">
                    <b>Il te faut un compte pour ça.</b>
                    <p className="small">
                      Crée-en un (pseudo + mot de passe, rien d&apos;autre) ou connecte-toi, puis <b>reviens sur ce lien</b> et appuie de nouveau sur le bouton. Garde
                      cet onglet ouvert !
                    </p>
                    <a className="btn dark small" href="/" target="_blank" rel="noopener">
                      Créer un compte ou se connecter
                    </a>
                  </div>
                )}
              </article>
              )}

              <article className="soc-choice">
                <h3>
                  <span aria-hidden="true">🙈</span> Masquer ma photo
                </h3>
                <p className="small">
                  La carte reste dans le jeu, mais ta photo est cachée pour tout le groupe (seul·e l&apos;admin du groupe peut encore la voir, pour modérer). Pratique si
                  la photo ne te plaît pas mais que le surnom te fait rire.
                </p>
                <button type="button" className="btn ghost" onClick={hide} disabled={busy !== "" || view.card.photoHidden}>
                  {view.card.photoHidden ? "Photo déjà masquée" : busy === "hide" ? "Un instant…" : "Masquer ma photo"}
                </button>
              </article>

              <article className="soc-choice danger">
                <h3>
                  <span aria-hidden="true">🧽</span> Supprimer ma carte
                </h3>
                <p className="small">
                  La carte disparaît du jeu et <b>la photo est effacée de nos serveurs</b>. C&apos;est définitif, et tu n&apos;as pas besoin de compte pour ça. Le
                  groupe verra juste que la carte a été retirée.
                </p>
                <SocConfirm
                  className="btn soc-danger"
                  label="Supprimer ma carte"
                  question="Sûr·e ? La carte et la photo seront effacées pour de bon."
                  confirmLabel="Oui, tout effacer"
                  onConfirm={remove}
                  disabled={busy !== ""}
                />
              </article>
            </div>

            <p className="muted small soc-claim-foot">
              Tu peux aussi ignorer ce lien : il expire dans 30 jours, mais la carte, elle, reste dans le groupe tant que personne ne la supprime.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

function SocClaimCard({ token, view }: { token: string; view: ClaimView }) {
  const c = view.card;
  return (
    <div className="soc-claim-card tcard" data-r={c.rarity} style={{ ["--type" as string]: TYPE_INFO[c.type]?.color }}>
      <div className="inner soc-claim-inner">
        <div className="head">
          <span className="name">{c.nickname}</span>
          <span className="pv">{c.stats.pv * 3} PV</span>
        </div>
        <div className={`photo${c.hasPhoto ? "" : " hidden"}`}>
          {c.hasPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/social/claims/${encodeURIComponent(token)}/photo`} alt={`Photo de ${c.nickname} sur la carte`} />
          ) : (
            <span className="soc-claim-nophoto">{c.photoHidden ? "Photo masquée" : "Pas de photo"}</span>
          )}
          <span className="badge">{c.type}</span>
        </div>
        <div className="foot">
          <span className="title">{c.title}</span>
          <span className="mini-stats">
            <span>ATQ {c.stats.atk}</span>
            <span>DEF {c.stats.def}</span>
            <span>VIT {c.stats.vit}</span>
          </span>
          {c.flavor && <span className="soc-claim-flavor">« {c.flavor} »</span>}
          <span className="rarity">
            <span>
              {c.rarityLabel}
              {c.holo ? " · Holo" : ""}
            </span>
            <span>à {view.ownedBy}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function SocClaimOutcome({ outcome, view }: { outcome: Outcome; view: ClaimView }) {
  if (outcome.kind === "deleted")
    return (
      <div className="soc-gate" role="status">
        <span className="soc-gate-emoji" aria-hidden="true">
          🧽
        </span>
        <h1>C&apos;est effacé</h1>
        <p className="muted">La carte de {view.card.nickname} a été retirée du jeu et la photo supprimée. Ce lien ne marche plus.</p>
      </div>
    );
  if (outcome.kind === "hidden")
    return (
      <div className="soc-gate" role="status">
        <span className="soc-gate-emoji" aria-hidden="true">
          🙈
        </span>
        <h1>Photo masquée</h1>
        <p className="muted">Le groupe {view.groupName} ne voit plus ta photo. Tu peux encore revenir sur ce lien pour supprimer la carte{view.stranger ? "" : " ou la revendiquer"}.</p>
        <button type="button" className="btn ghost" onClick={() => window.location.reload()}>
          Revenir à ma carte
        </button>
      </div>
    );
  return (
    <div className="soc-gate" role="status">
      <span className="soc-gate-emoji" aria-hidden="true">
        🎉
      </span>
      <h1>Bienvenue dans le jeu !</h1>
      <p className="muted">
        La carte « {view.card.title} » est officiellement la tienne{outcome.joined ? ` et tu as rejoint ${view.groupName}` : ""}. Dans le QG, section Réglages, tu
        choisis si tu veux valider chaque nouvelle carte où tu apparais.
      </p>
      <a className="btn" href={appHref(outcome.groupId, "qg/reglages")}>
        Régler ma vie privée dans le jeu
      </a>
    </div>
  );
}
