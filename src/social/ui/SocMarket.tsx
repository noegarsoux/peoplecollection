"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RARITIES, type Card, type RarityId, rarityIndex, rarityOf } from "@/lib/game";
import { Sheet, TCard, api, timeAgo } from "@/components/ui";
import type { BaseTrade, Listing } from "@/src/social/types";
import { SocCardPicker, SocCardStrip, SocEmpty, SocError, SocLoading, type StateCard, plural, toClientCard, tradable, useHub } from "./SocShared";

type MarketListing = Listing & { sellerName: string; card: Card; minRarityLabel: string | null };

export function SocMarket() {
  const { gid, me, state, reloadState, errorText } = useHub();
  const [listings, setListings] = useState<MarketListing[] | null>(null);
  const [error, setError] = useState("");
  const [selling, setSelling] = useState(false);
  const [offerOn, setOfferOn] = useState<MarketListing | null>(null);
  const [counterOf, setCounterOf] = useState<BaseTrade | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await api<{ listings: MarketListing[] }>(`social/market?g=${encodeURIComponent(gid)}`);
      setListings(r.listings);
    } catch (e) {
      setError(errorText(e));
    }
  }, [gid, errorText]);

  useEffect(() => {
    setListings(null);
    load();
  }, [load]);

  const refreshAll = useCallback(async () => {
    await Promise.all([load(), reloadState()]);
  }, [load, reloadState]);

  if (error && !listings) return <SocError message={error} onRetry={load} />;
  if (!listings || !state) return <SocLoading label="Ouverture des étals…" />;

  const mine = listings.filter((l) => l.sellerId === me.id);
  const others = listings.filter((l) => l.sellerId !== me.id);
  const names = new Map(state.members.map((m) => [m.userId, m.username]));
  const received = state.trades.filter((t) => t.to === me.id && t.status === "pending");
  const sent = state.trades.filter((t) => t.from === me.id && t.status === "pending");

  return (
    <section className="stack" aria-labelledby="soc-market-title">
      <div className="soc-head">
        <h2 id="soc-market-title">Le marché</h2>
        <span className="soc-coins" aria-label={`${state.member.coins} jetons`}>
          🪙 {state.member.coins}
        </span>
      </div>
      <div className="soc-market-hero">
        <p>
          Mets une carte en vitrine, dis ce que tu veux en échange, et laisse les offres pleuvoir. Les annonces durent 7 jours, les propositions 3 jours.
        </p>
        <button type="button" className="btn dark" onClick={() => setSelling(true)}>
          Mettre une carte en annonce
        </button>
      </div>
      {error && <SocError message={error} />}

      {received.length > 0 && (
        <SocNegotiate trades={received} names={names} onCounter={setCounterOf} onDone={refreshAll} />
      )}

      <h3 className="soc-sub">Annonces du groupe</h3>
      {others.length === 0 ? (
        <SocEmpty emoji="🧺" title="Le marché est vide">
          Personne n&apos;a encore mis de carte en vente. Montre l&apos;exemple !
        </SocEmpty>
      ) : (
        <div className="soc-listings">
          {others.map((l) => (
            <SocListing key={l.id} listing={l} action={<button type="button" className="btn small" onClick={() => setOfferOn(l)}>Faire une offre</button>} />
          ))}
        </div>
      )}

      {mine.length > 0 && (
        <>
          <h3 className="soc-sub">Mes annonces</h3>
          <div className="soc-listings">
            {mine.map((l) => (
              <SocListing key={l.id} listing={l} action={<SocCloseListing listing={l} onDone={load} />} />
            ))}
          </div>
        </>
      )}

      {sent.length > 0 && <SocSentTrades trades={sent} names={names} onDone={refreshAll} />}

      {received.length === 0 && (
        <>
          <h3 className="soc-sub">Négocier</h3>
          <p className="muted small">Aucune proposition en attente pour toi. Quand on te propose un échange, tu pourras l&apos;accepter, le refuser ou faire une contre-offre ici.</p>
        </>
      )}

      {selling && <SocSellSheet listings={listings} onClose={() => setSelling(false)} onDone={load} />}
      {offerOn && <SocOfferSheet listing={offerOn} onClose={() => setOfferOn(null)} onDone={refreshAll} />}
      {counterOf && <SocCounterSheet trade={counterOf} name={names.get(counterOf.from) ?? "?"} onClose={() => setCounterOf(null)} onDone={refreshAll} />}
    </section>
  );
}

function wishText(l: MarketListing) {
  const parts: string[] = [];
  if (l.minRarity) parts.push(`une carte ${l.minRarityLabel ?? rarityOf(l.minRarity).label} ou mieux`);
  if (l.wantCoins) parts.push(`${l.wantCoins} jetons`);
  if (!parts.length) return "Ouvert à toute proposition";
  return `Veut ${parts.join(" ou ")}`;
}

function SocListing({ listing, action }: { listing: MarketListing; action: React.ReactNode }) {
  const { gid, state } = useHub();
  const card = toClientCard(listing.card, gid, state);
  const daysLeft = Math.max(0, Math.ceil((listing.expiresAt - Date.now()) / 86_400_000));
  return (
    <article className="soc-listing">
      <div className="soc-listing-card">
        <TCard card={card} />
      </div>
      <div className="soc-listing-info">
        <span className="muted small">
          {listing.sellerName} · {timeAgo(listing.createdAt)}
        </span>
        <b>{card.nickname}</b>
        <span className="soc-wish">{wishText(listing)}</span>
        {listing.wish && <q className="soc-quote">{listing.wish}</q>}
        <span className="muted small">Encore {plural(daysLeft, "jour", "jours")}</span>
        <div className="row">{action}</div>
      </div>
    </article>
  );
}

function SocCloseListing({ listing, onDone }: { listing: MarketListing; onDone: () => void }) {
  const { gid, notify, errorText } = useHub();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className="btn ghost small"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await api(`social/market/${listing.id}/close`, { body: { groupId: gid } });
            notify("Annonce retirée.");
            onDone();
          } catch (e) {
            setError(errorText(e));
            setBusy(false);
          }
        }}
      >
        {busy ? "…" : "Retirer l'annonce"}
      </button>
      {error && <span className="soc-inline-error" role="alert">{error}</span>}
    </>
  );
}

function SocSellSheet({ listings, onClose, onDone }: { listings: MarketListing[]; onClose: () => void; onDone: () => void }) {
  const { gid, me, state, notify, errorText } = useHub();
  const [cardId, setCardId] = useState<string[]>([]);
  const [wish, setWish] = useState("");
  const [minRarity, setMinRarity] = useState<RarityId | "">("");
  const [wantCoins, setWantCoins] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const listed = new Set(listings.map((l) => l.cardId));
  const myCards = (state?.cards ?? []).filter((c) => c.ownerId === me.id && tradable(c) && !listed.has(c.id));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardId[0]) return setError("Choisis la carte à mettre en vente.");
    setBusy(true);
    setError("");
    try {
      await api("social/market", { body: { groupId: gid, cardId: cardId[0], wish, minRarity: minRarity || null, wantCoins: Number(wantCoins) || null } });
      notify("Ton annonce est en ligne !");
      onDone();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose} label="Mettre une carte en annonce">
      <form className="stack" onSubmit={submit}>
        <h2>Nouvelle annonce</h2>
        <fieldset className="soc-fieldset">
          <legend>Quelle carte ?</legend>
          <SocCardPicker cards={myCards} selected={cardId} onChange={setCardId} single label="Mes cartes échangeables" empty="Aucune carte disponible : elles sont peut-être déjà en annonce ou en attente d'accord." />
        </fieldset>
        <label>
          Ce que tu aimerais (facultatif)
          <input value={wish} onChange={(e) => setWish(e.target.value)} maxLength={120} placeholder="Ex. une carte de Léa, un Chaos, des jetons…" />
        </label>
        <div className="soc-two">
          <label>
            Rareté minimale
            <select value={minRarity} onChange={(e) => setMinRarity(e.target.value as RarityId | "")}>
              <option value="">Peu importe</option>
              {RARITIES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} ou mieux
                </option>
              ))}
            </select>
          </label>
          <label>
            Jetons demandés
            <input type="number" inputMode="numeric" min={0} step={1} value={wantCoins} onChange={(e) => setWantCoins(e.target.value)} placeholder="0" />
          </label>
        </div>
        <p className="muted small">
          Si tu fixes une rareté <i>et</i> des jetons, l&apos;un <i>ou</i> l&apos;autre suffira. Rien n&apos;est échangé sans ton accord : tu valides chaque offre.
        </p>
        {error && <SocError message={error} />}
        <button type="submit" className="btn block" disabled={busy || !cardId[0]}>
          {busy ? "Publication…" : "Publier l'annonce"}
        </button>
      </form>
    </Sheet>
  );
}

function SocOfferSheet({ listing, onClose, onDone }: { listing: MarketListing; onClose: () => void; onDone: () => void }) {
  const { gid, me, state, notify, errorText } = useHub();
  const [give, setGive] = useState<string[]>([]);
  const [coins, setCoins] = useState(listing.wantCoins ? String(listing.wantCoins) : "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const myCards = useMemo(() => (state?.cards ?? []).filter((c) => c.ownerId === me.id && tradable(c)), [state, me.id]);
  const target = toClientCard(listing.card, gid, state);

  const coinsN = Math.max(0, Math.floor(Number(coins) || 0));
  const rarityOk = !listing.minRarity || give.some((id) => {
    const c = myCards.find((x) => x.id === id);
    return c && rarityIndex(c.rarity) >= rarityIndex(listing.minRarity!);
  });
  const coinsOk = !listing.wantCoins || coinsN >= listing.wantCoins;
  const ok = listing.minRarity && listing.wantCoins ? rarityOk || coinsOk : rarityOk && coinsOk;
  const tooPoor = coinsN > (state?.member.coins ?? 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`social/market/${listing.id}/offer`, { body: { groupId: gid, give, coins: coinsN, message } });
      notify(`Offre envoyée à ${listing.sellerName} !`);
      onDone();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose} label={`Faire une offre pour ${target.nickname}`}>
      <form className="stack" onSubmit={submit}>
        <h2>Offre pour {target.nickname}</h2>
        <div className="soc-offer-target">
          <div className="soc-strip-item">
            <TCard card={target} />
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <span className="muted small">Annonce de {listing.sellerName}</span>
            <b>{wishText(listing)}</b>
            {listing.wish && <q className="soc-quote">{listing.wish}</q>}
          </div>
        </div>
        <fieldset className="soc-fieldset">
          <legend>Tes cartes à proposer (5 max)</legend>
          <SocCardPicker cards={myCards} selected={give} onChange={setGive} label="Mes cartes" empty="Tu n'as aucune carte échangeable. Tu peux proposer des jetons." />
        </fieldset>
        <div className="soc-two">
          <label>
            Jetons (tu en as {state?.member.coins ?? 0})
            <input type="number" inputMode="numeric" min={0} step={1} value={coins} onChange={(e) => setCoins(e.target.value)} placeholder="0" aria-invalid={tooPoor} />
          </label>
          <label>
            Petit mot (facultatif)
            <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} placeholder="Allez, fais-moi plaisir 🙏" />
          </label>
        </div>
        <p className={`small ${ok ? "soc-good" : "muted"}`} aria-live="polite">
          {tooPoor ? "Tu n'as pas assez de jetons." : ok ? "✓ Ton offre remplit les conditions de l'annonce." : `Pour que ça passe : ${wishText(listing).replace(/^Veut /, "")}.`}
        </p>
        {error && <SocError message={error} />}
        <button type="submit" className="btn block" disabled={busy || tooPoor || !ok || (give.length === 0 && coinsN === 0)}>
          {busy ? "Envoi…" : "Envoyer l'offre"}
        </button>
      </form>
    </Sheet>
  );
}

function tradeSummary(t: BaseTrade) {
  const bits = [];
  if (t.give.length) bits.push(plural(t.give.length, "carte", "cartes"));
  if (t.coinsGive) bits.push(`${t.coinsGive} jetons`);
  return bits.join(" + ") || "rien";
}

function SocNegotiate({ trades, names, onCounter, onDone }: { trades: BaseTrade[]; names: Map<string, string>; onCounter: (t: BaseTrade) => void; onDone: () => void }) {
  const { gid, state, notify, errorText } = useHub();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const cards = state?.cards ?? [];

  const answer = async (t: BaseTrade, action: "accept" | "decline") => {
    setBusy(t.id);
    setError("");
    try {
      await api(`trades/${t.id}`, { body: { groupId: gid, action } });
      notify(action === "accept" ? "Échange conclu ! Les cartes ont changé de main." : "Proposition refusée.");
      await onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="stack">
      <h3 className="soc-sub">
        Négocier <span className="soc-badge">{trades.length}</span>
      </h3>
      {error && <SocError message={error} />}
      {trades.map((t) => (
        <article key={t.id} className="soc-trade">
          <header className="soc-trade-head">
            <b>{names.get(t.from) ?? "Quelqu'un"}</b>
            <span className="muted small">
              {t.counterOf ? "contre-offre" : t.listingId ? "offre sur ton annonce" : "proposition"} · {timeAgo(t.createdAt)}
            </span>
          </header>
          {t.message && <q className="soc-quote">{t.message}</q>}
          <div className="soc-trade-sides">
            <div>
              <span className="soc-side-label">Te donne · {tradeSummary(t)}</span>
              <SocCardStrip ids={t.give} cards={cards} emptyText={t.coinsGive ? `${t.coinsGive} jetons` : "Rien"} />
              {t.give.length > 0 && t.coinsGive > 0 && <span className="small">+ {t.coinsGive} jetons</span>}
            </div>
            <div>
              <span className="soc-side-label">Te demande{t.coinsTake ? ` · ${t.coinsTake} jetons` : ""}</span>
              <SocCardStrip ids={t.take} cards={cards} emptyText={t.coinsTake ? `${t.coinsTake} jetons` : "Rien"} />
            </div>
          </div>
          <div className="row">
            <button type="button" className="btn small" disabled={busy === t.id} onClick={() => answer(t, "accept")}>
              Accepter
            </button>
            <button type="button" className="btn dark small" disabled={busy === t.id} onClick={() => onCounter(t)}>
              Contre-offre
            </button>
            <button type="button" className="btn ghost small" disabled={busy === t.id} onClick={() => answer(t, "decline")}>
              Refuser
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

function SocSentTrades({ trades, names, onDone }: { trades: BaseTrade[]; names: Map<string, string>; onDone: () => void }) {
  const { gid, state, notify, errorText } = useHub();
  const [error, setError] = useState("");
  const cards = state?.cards ?? [];
  return (
    <div className="stack">
      <h3 className="soc-sub">Mes propositions en cours</h3>
      {error && <SocError message={error} />}
      {trades.map((t) => (
        <article key={t.id} className="soc-trade sent">
          <header className="soc-trade-head">
            <span>
              Pour <b>{names.get(t.to) ?? "?"}</b>
            </span>
            <span className="muted small">{timeAgo(t.createdAt)}</span>
          </header>
          <div className="soc-trade-sides">
            <div>
              <span className="soc-side-label">Tu donnes{t.coinsGive ? ` · ${t.coinsGive} jetons` : ""}</span>
              <SocCardStrip ids={t.give} cards={cards} emptyText="Aucune carte" />
            </div>
            <div>
              <span className="soc-side-label">Tu demandes{t.coinsTake ? ` · ${t.coinsTake} jetons` : ""}</span>
              <SocCardStrip ids={t.take} cards={cards} emptyText="Aucune carte" />
            </div>
          </div>
          <div className="row">
            <SocCancelTrade
              onConfirm={async () => {
                setError("");
                try {
                  await api(`trades/${t.id}`, { body: { groupId: gid, action: "cancel" } });
                  notify("Proposition annulée.");
                  await onDone();
                } catch (e) {
                  setError(errorText(e));
                }
              }}
            />
          </div>
        </article>
      ))}
    </div>
  );
}

function SocCancelTrade({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn ghost small"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await onConfirm();
        setBusy(false);
      }}
    >
      {busy ? "…" : "Annuler ma proposition"}
    </button>
  );
}

function SocCounterSheet({ trade, name, onClose, onDone }: { trade: BaseTrade; name: string; onClose: () => void; onDone: () => void }) {
  const { gid, me, state, notify, errorText } = useHub();
  // On part du miroir de leur proposition : ce qu'ils voulaient de moi, contre ce qu'ils offraient.
  const [give, setGive] = useState<string[]>(trade.take);
  const [take, setTake] = useState<string[]>(trade.give);
  const [coinsGive, setCoinsGive] = useState(trade.coinsTake ? String(trade.coinsTake) : "");
  const [coinsTake, setCoinsTake] = useState(trade.coinsGive ? String(trade.coinsGive) : "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cards: StateCard[] = state?.cards ?? [];
  const myCards = cards.filter((c) => c.ownerId === me.id && tradable(c));
  const theirCards = cards.filter((c) => c.ownerId === trade.from && tradable(c));
  const cg = Math.max(0, Math.floor(Number(coinsGive) || 0));
  const ct = Math.max(0, Math.floor(Number(coinsTake) || 0));
  const tooPoor = cg > (state?.member.coins ?? 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`social/trades/${trade.id}/counter`, { body: { groupId: gid, give, take, coinsGive: cg, coinsTake: ct, message } });
      notify(`Contre-offre envoyée à ${name}. Sa proposition d'origine est refusée.`);
      onDone();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose} label={`Contre-offre à ${name}`}>
      <form className="stack" onSubmit={submit}>
        <h2>Contre-offre à {name}</h2>
        <p className="muted small">On a pré-rempli avec l&apos;inverse de sa proposition : ajuste à ta sauce. Envoyer une contre-offre refuse automatiquement la proposition reçue.</p>
        <fieldset className="soc-fieldset">
          <legend>Je donne (5 max)</legend>
          <SocCardPicker cards={myCards} selected={give} onChange={setGive} label="Mes cartes" empty="Tu n'as pas de carte échangeable." />
        </fieldset>
        <fieldset className="soc-fieldset">
          <legend>Je veux de {name} (5 max)</legend>
          <SocCardPicker cards={theirCards} selected={take} onChange={setTake} label={`Cartes de ${name}`} empty={`${name} n'a pas de carte échangeable.`} />
        </fieldset>
        <div className="soc-two">
          <label>
            Jetons que je donne
            <input type="number" inputMode="numeric" min={0} step={1} value={coinsGive} onChange={(e) => setCoinsGive(e.target.value)} placeholder="0" aria-invalid={tooPoor} />
          </label>
          <label>
            Jetons que je demande
            <input type="number" inputMode="numeric" min={0} step={1} value={coinsTake} onChange={(e) => setCoinsTake(e.target.value)} placeholder="0" />
          </label>
        </div>
        <label>
          Message (facultatif)
          <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} placeholder={`Presque ! Mais ajoute ${rarityOf("legendaire").a} 😏`} />
        </label>
        {tooPoor && <p className="soc-inline-error" role="alert">Tu n&apos;as pas assez de jetons.</p>}
        {error && <SocError message={error} />}
        <button type="submit" className="btn block" disabled={busy || tooPoor || give.length + take.length === 0}>
          {busy ? "Envoi…" : "Envoyer la contre-offre"}
        </button>
      </form>
    </Sheet>
  );
}
