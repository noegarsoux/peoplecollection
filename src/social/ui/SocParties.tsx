"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet, api } from "@/components/ui";
import type { Party, PartyStatus } from "@/src/social/types";
import { SocEmpty, SocError, SocLoading, formatDate, plural, useHub } from "./SocShared";

type PartyRow = Party & { status: PartyStatus; attendeeCount: number };

const MAX_HOURS = 14;

export function SocParties() {
  const { gid, errorText } = useHub();
  const router = useRouter();
  const [parties, setParties] = useState<PartyRow[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await api<{ parties: PartyRow[] }>(`social/parties?g=${encodeURIComponent(gid)}`);
      setParties(r.parties);
    } catch (e) {
      setError(errorText(e));
    }
  }, [gid, errorText]);

  useEffect(() => {
    setParties(null);
    load();
  }, [load]);

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean) router.push(`/soiree?code=${encodeURIComponent(clean)}`);
  };

  const live = parties?.filter((p) => p.status === "live") ?? [];
  const upcoming = (parties?.filter((p) => p.status === "scheduled") ?? []).sort((a, b) => a.startsAt - b.startsAt);
  const past = (parties?.filter((p) => p.status === "ended") ?? []).sort((a, b) => (b.endedAt ?? b.endsAt) - (a.endedAt ?? a.endsAt));

  return (
    <section className="stack" aria-labelledby="soc-parties-title">
      <div className="soc-head">
        <h2 id="soc-parties-title">Soirées</h2>
        <button type="button" className="btn small" onClick={() => setCreating(true)}>
          + Organiser
        </button>
      </div>
      <p className="muted small">
        Pendant une soirée, chaque carte capturée est numérotée dans une édition limitée, des défis tombent et des trophées sont remis à la fin.
      </p>

      <form className="soc-join" onSubmit={join}>
        <label htmlFor="soc-party-code">Rejoindre par code</label>
        <div className="soc-join-row">
          <input
            id="soc-party-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="EX. K7QPZ"
            maxLength={8}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="soc-code-input"
          />
          <button type="submit" className="btn dark" disabled={!code.trim()}>
            Go
          </button>
        </div>
      </form>

      {error && <SocError message={error} onRetry={load} />}
      {!parties && !error && <SocLoading label="On cherche la fête…" />}

      {parties && (
        <>
          {live.map((p) => (
            <a key={p.id} className="soc-party live" href={`/soiree/${p.id}`}>
              <span className="soc-live-dot" aria-hidden="true" />
              <span className="soc-party-kicker">En ce moment</span>
              <b className="soc-party-name">{p.name}</b>
              {p.theme && <span className="soc-party-theme">Thème : {p.theme}</span>}
              <span className="small">
                {plural(p.attendeeCount, "invité·e", "invité·es")} · jusqu&apos;à {new Date(p.endsAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} · code <b>{p.code}</b>
              </span>
              <span className="btn small soc-party-cta">Entrer dans la soirée →</span>
            </a>
          ))}

          <h3 className="soc-sub">À venir</h3>
          {upcoming.length === 0 ? (
            <p className="muted small">Rien de prévu. Le prochain apéro ne va pas s&apos;organiser tout seul !</p>
          ) : (
            <div className="list">
              {upcoming.map((p) => (
                <a key={p.id} className="soc-party" href={`/soiree/${p.id}`}>
                  <span className="soc-party-kicker">{formatDate(p.startsAt)}</span>
                  <b className="soc-party-name">{p.name}</b>
                  {p.theme && <span className="soc-party-theme">Thème : {p.theme}</span>}
                  <span className="muted small">
                    Édition limitée de {p.editionSize} cartes · code <b>{p.code}</b>
                  </span>
                </a>
              ))}
            </div>
          )}

          <h3 className="soc-sub">Passées</h3>
          {past.length === 0 ? (
            live.length + upcoming.length === 0 ? (
              <SocEmpty emoji="🪩" title="Aucune soirée pour l'instant">
                Organise la première : défis, édition limitée et trophées garantis.
              </SocEmpty>
            ) : (
              <p className="muted small">Pas encore de souvenirs. Ça arrive !</p>
            )
          ) : (
            <div className="list">
              {past.map((p) => (
                <article key={p.id} className="soc-party past">
                  <span className="soc-party-kicker">{new Date(p.startsAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</span>
                  <b className="soc-party-name">{p.name}</b>
                  <span className="muted small">{plural(p.attendeeCount, "invité·e", "invité·es")}</span>
                  {p.awards && p.awards.length > 0 ? (
                    <ul className="soc-awards" aria-label="Trophées">
                      {p.awards.map((a) => (
                        <li key={a.key}>
                          <span aria-hidden="true">{a.emoji}</span>
                          <span>
                            <b>{a.title}</b> · {a.username}
                            <span className="muted small">
                              {" "}
                              ({a.value} {a.unit})
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="muted small">Pas de trophée remis.</span>
                  )}
                  <a className="soc-link-btn" href={`/soiree/${p.id}`}>
                    Revoir la soirée →
                  </a>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {creating && (
        <SocCreateParty
          onClose={() => setCreating(false)}
          onCreated={(p) => {
            setCreating(false);
            router.push(`/soiree/${p.id}`);
          }}
        />
      )}
    </section>
  );
}

function localInputValue(ts: number) {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function SocCreateParty({ onClose, onCreated }: { onClose: () => void; onCreated: (p: Party) => void }) {
  const { gid, notify, errorText } = useHub();
  const [name, setName] = useState("");
  const [theme, setTheme] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [startsAt, setStartsAt] = useState(() => {
    const d = new Date(Date.now() + 2 * 3_600_000);
    d.setMinutes(0, 0, 0);
    return localInputValue(d.getTime());
  });
  const [hours, setHours] = useState("5");
  const [editionSize, setEditionSize] = useState("25");
  const [refill, setRefill] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    let start = 0;
    if (when === "later") {
      start = new Date(startsAt).getTime();
      if (!Number.isFinite(start) || start < Date.now() - 60_000) return setError("Choisis une date dans le futur.");
    }
    setBusy(true);
    try {
      const r = await api<{ party: Party }>("social/parties", {
        body: { groupId: gid, name, theme, startsAt: start || undefined, durationHours: Number(hours), editionSize: Number(editionSize), refillFilms: refill },
      });
      notify(`« ${r.party.name} » est créée ! Code : ${r.party.code}`);
      onCreated(r.party);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose} label="Organiser une soirée">
      <form className="stack" onSubmit={submit}>
        <h2>Organiser une soirée</h2>
        <label>
          Nom de la soirée
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required minLength={2} placeholder="La crémaillère de Sam" />
        </label>
        <label>
          Thème (facultatif)
          <input value={theme} onChange={(e) => setTheme(e.target.value)} maxLength={80} placeholder="Années 80, tout en paillettes…" />
        </label>
        <fieldset className="soc-fieldset">
          <legend>Début</legend>
          <div className="soc-seg">
            <label className="soc-radio">
              <input type="radio" name="soc-when" checked={when === "now"} onChange={() => setWhen("now")} />
              <span>Maintenant</span>
            </label>
            <label className="soc-radio">
              <input type="radio" name="soc-when" checked={when === "later"} onChange={() => setWhen("later")} />
              <span>Plus tard</span>
            </label>
          </div>
          {when === "later" && (
            <label>
              Date et heure
              <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
            </label>
          )}
        </fieldset>
        <div className="soc-two">
          <label>
            Durée (heures)
            <input type="number" inputMode="numeric" min={1} max={MAX_HOURS} value={hours} onChange={(e) => setHours(e.target.value)} />
          </label>
          <label>
            Édition limitée
            <input type="number" inputMode="numeric" min={5} max={200} value={editionSize} onChange={(e) => setEditionSize(e.target.value)} aria-describedby="soc-edition-help" />
          </label>
        </div>
        <p id="soc-edition-help" className="muted small">
          Les {editionSize || "N"} premières cartes capturées pendant la soirée sont numérotées (n° 1/{editionSize || "N"}…). La première et la dernière ont une finition or.
        </p>
        <label className="soc-switch">
          <input type="checkbox" checked={refill} onChange={(e) => setRefill(e.target.checked)} />
          <span>
            <b>Pellicule rechargée à l&apos;arrivée</b>
            <span className="muted small">Chaque invité·e repart avec la pellicule pleine en rejoignant la soirée.</span>
          </span>
        </label>
        {error && <SocError message={error} />}
        <button type="submit" className="btn block" disabled={busy || name.trim().length < 2}>
          {busy ? "Préparation des confettis…" : "Créer la soirée"}
        </button>
      </form>
    </Sheet>
  );
}
