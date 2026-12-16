"use client";
import { useCallback, useEffect, useState } from "react";
import { api, timeAgo } from "@/components/ui";
import { type FeedComment, type FeedItem, REACTIONS, type Reaction } from "@/src/social/types";
import { SocEmpty, SocError, SocLoading, plural, useHub } from "./SocShared";

const KIND_EMOJI: Record<string, string> = {
  capture: "📸",
  echange: "🔁",
  groupe: "👋",
  combat: "⚔️",
  consentement: "✅",
  suppression: "🧽",
  signalement: "🙈",
  revendication: "🪪",
  soiree: "🪩",
  defi: "🎯",
  edition: "🏷️",
};

const REACTION_LABEL: Record<Reaction, string> = {
  "🔥": "C'est chaud",
  "😂": "Mort de rire",
  "😱": "Choqué·e",
  "👑": "Royal",
  "💀": "Je suis mort·e",
  "🫶": "Trop mignon",
};

export function SocFeed() {
  const { gid, errorText } = useHub();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await api<{ items: FeedItem[] }>(`social/feed?g=${encodeURIComponent(gid)}`);
      setItems(r.items);
    } catch (e) {
      setError(errorText(e));
    }
  }, [gid, errorText]);

  useEffect(() => {
    setItems(null);
    load();
  }, [load]);

  const patch = (id: string, fn: (it: FeedItem) => FeedItem) => setItems((xs) => xs?.map((x) => (x.id === id ? fn(x) : x)) ?? xs);

  if (error && !items) return <SocError message={error} onRetry={load} />;
  if (!items) return <SocLoading label="On récupère les potins…" />;

  return (
    <section className="stack" aria-labelledby="soc-feed-title">
      <div className="soc-head">
        <h2 id="soc-feed-title">Le fil</h2>
        <button type="button" className="btn ghost small" onClick={load}>
          Rafraîchir
        </button>
      </div>
      {error && <SocError message={error} />}
      {items.length === 0 ? (
        <SocEmpty emoji="🦗" title="C'est calme ici…">
          Capture un pote, lance un échange ou organise une soirée : tout s'affiche ici.
        </SocEmpty>
      ) : (
        <ol className="soc-feed">
          {items.map((it) => (
            <SocFeedEvent key={it.id} item={it} onPatch={(fn) => patch(it.id, fn)} />
          ))}
        </ol>
      )}
    </section>
  );
}

function SocFeedEvent({ item, onPatch }: { item: FeedItem; onPatch: (fn: (it: FeedItem) => FeedItem) => void }) {
  const { gid, me, state, notify, errorText, openCard } = useHub();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const cardId = openCard && item.cardId && state?.cards.some((c) => c.id === item.cardId) ? item.cardId : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const counts = new Map(item.reactions.map((r) => [r.emoji, r]));

  const react = async (emoji: Reaction) => {
    const cur = counts.get(emoji);
    const mine = !cur?.mine;
    const apply = (it: FeedItem, isMine: boolean, count: number) => {
      const others = it.reactions.filter((r) => r.emoji !== emoji);
      const next = count > 0 ? [...others, { emoji, count, mine: isMine }] : others;
      return { ...it, reactions: REACTIONS.map((e) => next.find((r) => r.emoji === e)).filter(Boolean) as FeedItem["reactions"] };
    };
    const before = item;
    onPatch((it) => apply(it, mine, Math.max(0, (cur?.count ?? 0) + (mine ? 1 : -1))));
    try {
      const r = await api<{ emoji: Reaction; count: number; mine: boolean }>(`social/feed/${item.id}/react`, { body: { groupId: gid, emoji } });
      onPatch((it) => apply(it, r.mine, r.count));
    } catch (e) {
      onPatch(() => before);
      setError(errorText(e));
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ comment: FeedComment }>(`social/feed/${item.id}/comment`, { body: { groupId: gid, text: clean } });
      onPatch((it) => ({ ...it, comments: [...it.comments, r.comment] }));
      setText("");
      notify("Commentaire publié.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: FeedComment) => {
    setError("");
    onPatch((it) => ({ ...it, comments: it.comments.filter((x) => x.id !== c.id) }));
    try {
      await api(`social/feed/${item.id}/uncomment`, { body: { groupId: gid, commentId: c.id } });
      notify("Commentaire supprimé.");
    } catch (err) {
      onPatch((it) => ({ ...it, comments: [...it.comments, c].sort((a, b) => a.at - b.at) }));
      setError(errorText(err));
    }
  };

  const panelId = `soc-comments-${item.id}`;
  return (
    <li className="soc-event" data-kind={item.kind}>
      <div className="soc-event-main">
        <span className="soc-event-icon" aria-hidden="true">
          {KIND_EMOJI[item.kind] ?? "✨"}
        </span>
        <div className="soc-event-body">
          <p>{item.text}</p>
          <time className="muted small" dateTime={new Date(item.at).toISOString()}>
            {timeAgo(item.at)}
          </time>
          {cardId && (
            <button type="button" className="soc-link-btn" onClick={() => openCard!(cardId)}>
              Voir la carte
            </button>
          )}
        </div>
      </div>
      <div className="soc-reactions" role="group" aria-label="Réactions">
        {REACTIONS.map((emoji) => {
          const r = counts.get(emoji);
          return (
            <button
              key={emoji}
              type="button"
              className={`soc-react${r?.mine ? " mine" : ""}${r?.count ? " has" : ""}`}
              aria-pressed={Boolean(r?.mine)}
              aria-label={`${REACTION_LABEL[emoji]} (${r?.count ?? 0})`}
              onClick={() => react(emoji)}
            >
              <span aria-hidden="true">{emoji}</span>
              {r?.count ? <b aria-hidden="true">{r.count}</b> : null}
            </button>
          );
        })}
        <button type="button" className="soc-react soc-comment-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
          <span aria-hidden="true">💬</span> {item.comments.length ? plural(item.comments.length, "commentaire", "commentaires") : "Commenter"}
        </button>
      </div>
      {error && (
        <p className="soc-inline-error" role="alert">
          {error}
        </p>
      )}
      {open && (
        <div className="soc-comments" id={panelId}>
          {item.comments.length > 0 && (
            <ul aria-live="polite">
              {item.comments.map((c) => (
                <li key={c.id} className="soc-comment">
                  <div>
                    <b>{c.userId === me.id ? "Toi" : c.username}</b> <span>{c.text}</span>
                    <span className="muted small"> · {timeAgo(c.at)}</span>
                  </div>
                  {c.userId === me.id && (
                    <button type="button" className="soc-link-btn" onClick={() => remove(c)} aria-label={`Supprimer mon commentaire « ${c.text} »`}>
                      Supprimer
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form className="soc-comment-form" onSubmit={send}>
            <label className="soc-sr" htmlFor={`${panelId}-input`}>
              Ton commentaire
            </label>
            <input
              id={`${panelId}-input`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={200}
              placeholder="Balance ton meilleur commentaire…"
              autoComplete="off"
            />
            <button type="submit" className="btn small" disabled={busy || !text.trim()}>
              {busy ? "…" : "Envoyer"}
            </button>
          </form>
        </div>
      )}
    </li>
  );
}
