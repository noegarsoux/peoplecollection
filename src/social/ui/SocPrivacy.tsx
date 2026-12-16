"use client";
import { useCallback, useEffect, useState } from "react";
import type { Card } from "@/lib/game";
import { TCard, api, timeAgo } from "@/components/ui";
import type { PrivacySettings } from "@/src/social/types";
import { SocConfirm, SocEmpty, SocError, SocLoading, type StateCard, toClientCard, useHub } from "./SocShared";

type Appearance = { group: { id: string; name: string }; card: Card; pending: boolean; ownerName: string };

export function SocPrivacy() {
  const { errorText, notify } = useHub();
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [appearances, setAppearances] = useState<Appearance[] | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await api<{ settings: PrivacySettings; appearances: Appearance[] }>("social/privacy");
      setSettings(r.settings);
      setAppearances(r.appearances);
    } catch (e) {
      setError(errorText(e));
    }
  }, [errorText]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (patch: Partial<PrivacySettings>) => {
    if (!settings) return;
    const before = settings;
    setSettings({ ...settings, ...patch });
    setSaving(true);
    setError("");
    try {
      const r = await api<{ settings: PrivacySettings }>("social/privacy", { body: patch });
      setSettings(r.settings);
      notify("Préférences enregistrées.");
    } catch (e) {
      setSettings(before);
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  if (error && !settings) return <SocError message={error} onRetry={load} />;
  if (!settings || !appearances) return <SocLoading label="On ferme les rideaux…" />;

  const pendingCount = appearances.filter((a) => a.pending).length;

  return (
    <section className="stack" aria-labelledby="soc-privacy-title">
      <div className="soc-head">
        <h2 id="soc-privacy-title">Vie privée</h2>
        {saving && (
          <span className="muted small" role="status">
            Enregistrement…
          </span>
        )}
      </div>
      <div className="soc-privacy-intro">
        <span aria-hidden="true">🛡️</span>
        <p>
          C&apos;est ta tête, c&apos;est toi qui décides. Les photos ne sont visibles que par les membres du groupe, jamais publiques, et tu peux supprimer à tout
          moment une carte où tu apparais.
        </p>
      </div>
      {error && <SocError message={error} />}

      <fieldset className="soc-fieldset soc-setting">
        <legend>Quand quelqu&apos;un me prend en photo</legend>
        <label className="soc-radio-card">
          <input type="radio" name="soc-consent" checked={settings.consentMode === "auto"} onChange={() => save({ consentMode: "auto" })} />
          <span>
            <b>Publier tout de suite</b>
            <span className="muted small">La carte apparaît direct dans le groupe. Tu pourras toujours la supprimer plus tard ci-dessous.</span>
          </span>
        </label>
        <label className="soc-radio-card">
          <input type="radio" name="soc-consent" checked={settings.consentMode === "ask"} onChange={() => save({ consentMode: "ask" })} />
          <span>
            <b>Me demander d&apos;abord</b>
            <span className="muted small">
              La carte reste invisible (sauf pour toi et la personne qui l&apos;a prise) tant que tu ne l&apos;as pas validée. Refuser la supprime, photo comprise.
            </span>
          </span>
        </label>
      </fieldset>

      <label className="soc-switch">
        <input type="checkbox" checked={settings.blockCapture} onChange={(e) => save({ blockCapture: e.target.checked })} />
        <span>
          <b>Ne pas apparaître sur de nouvelles cartes</b>
          <span className="muted small">
            Personne ne pourra créer de carte en te taguant. Les cartes existantes restent : gère-les dans « Mes apparitions ». Attention, ça ne marche que si on te
            tague : dans le doute, dis-le aussi à tes potes.
          </span>
        </span>
      </label>

      <label className="soc-switch">
        <input type="checkbox" checked={settings.showInStarBoard} onChange={(e) => save({ showInStarBoard: e.target.checked })} />
        <span>
          <b>Apparaître dans « Stars du groupe »</b>
          <span className="muted small">Ce classement compte combien de cartes te représentent. Décoche pour en sortir, sans rien changer d&apos;autre.</span>
        </span>
      </label>

      <h3 className="soc-sub">
        Mes apparitions {pendingCount > 0 && <span className="soc-badge">{pendingCount} en attente</span>}
      </h3>
      <p className="muted small">Toutes les cartes où tu es tagué·e, dans tous tes groupes.</p>
      {appearances.length === 0 ? (
        <SocEmpty emoji="🫥" title="Tu n'es sur aucune carte">
          Pour l&apos;instant, personne ne t&apos;a capturé·e (ou tagué·e). Profites-en.
        </SocEmpty>
      ) : (
        <ul className="soc-appearances" aria-live="polite">
          {appearances.map((a) => (
            <SocAppearance key={a.card.id} item={a} onGone={() => setAppearances((xs) => xs?.filter((x) => x.card.id !== a.card.id) ?? xs)} onApproved={() => setAppearances((xs) => xs?.map((x) => (x.card.id === a.card.id ? { ...x, pending: false } : x)) ?? xs)} />
          ))}
        </ul>
      )}

      <SocUntagged />
    </section>
  );
}

function SocAppearance({ item, onGone, onApproved }: { item: Appearance; onGone: () => void; onApproved: () => void }) {
  const { state, notify, errorText, reloadState } = useHub();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const card = toClientCard(item.card, item.group.id, state);

  const answer = async (approve: boolean) => {
    setBusy(true);
    setError("");
    try {
      await api(`social/consent/${item.card.id}`, { body: { groupId: item.group.id, approve } });
      if (approve) {
        notify(`Carte « ${item.card.title} » validée. Elle est maintenant visible dans ${item.group.name}.`);
        onApproved();
      } else {
        notify("Carte supprimée, photo comprise.");
        onGone();
      }
      reloadState();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`soc-appearance${item.pending ? " pending" : ""}`}>
      <div className="soc-appearance-card">
        <TCard card={card} />
      </div>
      <div className="soc-appearance-info">
        {item.pending && <span className="soc-pill-warn">Attend ton accord</span>}
        <b>
          {item.card.nickname} · {item.card.title}
        </b>
        <span className="muted small">
          {item.group.name} · à {item.ownerName} · {timeAgo(item.card.createdAt)}
        </span>
        {error && (
          <span className="soc-inline-error" role="alert">
            {error}
          </span>
        )}
        <div className="row">
          {item.pending && (
            <button type="button" className="btn small" disabled={busy} onClick={() => answer(true)}>
              Accepter
            </button>
          )}
          <SocConfirm
            label={item.pending ? "Refuser" : "Supprimer"}
            question="La carte et sa photo seront supprimées pour de bon."
            confirmLabel="Oui, supprimer"
            onConfirm={() => answer(false)}
            disabled={busy}
          />
        </div>
      </div>
    </li>
  );
}

/** Cartes que j'ai capturées d'une personne sans compte (ou pas taguée) : lui envoyer le lien. */
function SocUntagged() {
  const { state, me } = useHub();
  if (!state) return null;
  const cards = state.cards.filter((c) => c.creatorId === me.id && !c.subjectUserId);
  return (
    <>
      <h3 className="soc-sub">Mes photos de personnes non taguées</h3>
      <p className="muted small">
        Tu as pris quelqu&apos;un qui n&apos;est pas (encore) dans le groupe ? Envoie-lui son lien : elle ou il pourra voir sa carte, la supprimer, masquer la photo ou
        la revendiquer. C&apos;est la moindre des politesses 😇
      </p>
      {cards.length === 0 ? (
        <p className="muted small">Aucune carte concernée dans ce groupe.</p>
      ) : (
        <ul className="soc-appearances">
          {cards.map((c) => (
            <SocClaimLink key={c.id} card={c} />
          ))}
        </ul>
      )}
    </>
  );
}

function SocClaimLink({ card }: { card: StateCard }) {
  const { gid, notify, errorText } = useHub();
  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ token: string; expiresAt: number }>("social/claims", { body: { groupId: gid, cardId: card.id } });
      setLink({ url: `${window.location.origin}/revendiquer/${r.token}`, expiresAt: r.expiresAt });
      notify("Lien prêt à être envoyé.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      notify("Lien copié.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copie impossible : sélectionne le lien à la main.");
    }
  };

  const share = async () => {
    if (!link) return;
    try {
      await navigator.share({
        title: "Ta carte People Collection",
        text: `Je t'ai transformé·e en carte « ${card.title} » 😄 Tu peux la voir, la garder, masquer la photo ou la supprimer ici :`,
        url: link.url,
      });
    } catch {
      /* partage annulé */
    }
  };

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <li className="soc-appearance">
      <div className="soc-appearance-card">
        <TCard card={card} />
      </div>
      <div className="soc-appearance-info">
        <b>
          {card.nickname} · {card.title}
        </b>
        <span className="muted small">Capturée {timeAgo(card.createdAt)}</span>
        {error && (
          <span className="soc-inline-error" role="alert">
            {error}
          </span>
        )}
        {!link ? (
          <button type="button" className="btn small" disabled={busy} onClick={create}>
            {busy ? "…" : "Envoyer le lien à la personne photographiée"}
          </button>
        ) : (
          <div className="soc-claim-link">
            <label className="soc-sr" htmlFor={`soc-link-${card.id}`}>
              Lien de revendication
            </label>
            <input id={`soc-link-${card.id}`} readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} />
            <div className="row">
              <button type="button" className="btn small dark" onClick={copy}>
                {copied ? "Copié ✓" : "Copier"}
              </button>
              {canShare && (
                <button type="button" className="btn small" onClick={share}>
                  Partager…
                </button>
              )}
            </div>
            <span className="muted small">Valable jusqu&apos;au {new Date(link.expiresAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}. Garde-le pour la personne concernée : il donne le pouvoir de supprimer la carte.</span>
          </div>
        )}
      </div>
    </li>
  );
}
