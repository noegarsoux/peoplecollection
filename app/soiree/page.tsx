"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/components/ui";
import "@/src/social/ui/party.css";

type JoinResult = { partyId: string; groupId: string; joinedGroup: boolean; isNew: boolean; refilled: boolean };
type ApiError = Error & { status?: number };

// Même alphabet que les codes générés par le serveur (sans 0/O/1/I).
const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);

export default function JoinPartyPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [welcome, setWelcome] = useState<JoinResult | null>(null);
  const autoTried = useRef(false);

  async function join(value: string) {
    const c = cleanCode(value);
    if (c.length < 5) {
      setError(new Error("Le code fait 5 caractères : regarde l'écran de la soirée."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<JoinResult>("social/parties/join", { body: { code: c } });
      if (res.joinedGroup || res.refilled) {
        // On laisse le temps de lire la bonne nouvelle avant d'entrer.
        setWelcome(res);
        setTimeout(() => router.replace(`/soiree/${res.partyId}`), 2600);
      } else {
        router.replace(`/soiree/${res.partyId}`);
      }
    } catch (e) {
      setError(e as ApiError);
      setBusy(false);
    }
  }

  // Lien partagé : /soiree?code=ABCDE
  useEffect(() => {
    if (autoTried.current) return;
    autoTried.current = true;
    const shared = cleanCode(new URLSearchParams(window.location.search).get("code") ?? "");
    if (!shared) return;
    setCode(shared);
    if (shared.length === 5) join(shared);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (welcome) {
    return (
      <div className="pty-join">
        <div className="pty-join-card pty-pop" role="status">
          <p className="pty-kicker">Tu es dans la place</p>
          <h1>C'est parti !</h1>
          {welcome.joinedGroup && <p className="ok">Bienvenue dans le groupe ! Tes cartes de ce soir y resteront après la soirée.</p>}
          {welcome.refilled && <p className="ok">Cadeau d'arrivée : ta pellicule est rechargée à bloc.</p>}
          <a className="btn block" href={`/soiree/${welcome.partyId}`}>
            Entrer dans la soirée
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="pty-join">
      <form
        className="pty-join-card"
        onSubmit={(e) => {
          e.preventDefault();
          join(code);
        }}
      >
        <p className="pty-kicker">Mode soirée</p>
        <h1>Rejoins la soirée</h1>
        <p className="muted">Tape le code affiché sur l'écran de la soirée, ou demande-le à l'hôte.</p>
        <label>
          Code de la soirée
          <input
            className="pty-code-input"
            value={code}
            onChange={(e) => {
              setCode(cleanCode(e.target.value));
              setError(null);
            }}
            placeholder="ABCDE"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={5}
            aria-describedby={error ? "pty-join-error" : undefined}
            aria-invalid={error ? true : undefined}
            autoFocus
          />
        </label>
        {error && (
          <p className="error" id="pty-join-error" role="alert">
            {error.status === 401 ? (
              <>
                Connecte-toi d'abord, puis reviens avec ton code. <a href="/">Me connecter</a>
              </>
            ) : (
              error.message
            )}
          </p>
        )}
        <button className="btn block" disabled={busy || code.length < 5}>
          {busy ? "On t'ouvre la porte…" : "Entrer"}
        </button>
        <a className="pty-back" href="/">
          Retour au jeu
        </a>
      </form>
    </div>
  );
}
