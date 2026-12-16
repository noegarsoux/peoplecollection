"use client";
/**
 * La création du compte, dans l'univers du jeu : « ton casier ».
 * Même route que le formulaire de l'application (POST /api/auth/register), mêmes règles.
 * Si quoi que ce soit tourne mal, le formulaire classique reste accessible derrière.
 */
import { useRef, useState } from "react";
import { audio } from "../audio/engine.ts";
import { haptic } from "../haptics.ts";
import { Jetable, type JetableHandle, type Mood } from "../jetable/Jetable";
import { CASIER } from "../jetable/lines.ts";
import { shake } from "../motion/fx.ts";
import { HapticZone } from "../ui/HapticZone";
import { Dialogue } from "./Dialogue";

const USERNAME = /^[\p{L}\p{N}_.\- ]{2,20}$/u;

export function Casier({ onRegistered, onLogin }: { onRegistered: () => void; onLogin: () => void }) {
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [mood, setMood] = useState<Mood>("blase");
  const jet = useRef<JetableHandle>(null);
  const form = useRef<HTMLFormElement>(null);

  const refuse = (message: string) => {
    setErr(message);
    setMood("plisse");
    audio.play("denied");
    haptic("error");
    if (form.current) shake(form.current);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || ok) return;
    const name = username.trim();
    if (!USERNAME.test(name)) return refuse(CASIER.errors.short);
    if (password.length < 6) return refuse(CASIER.errors.password);
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: name, password }),
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return refuse(typeof data.error === "string" && data.error ? data.error : `Erreur ${res.status}`);
      setOk(true);
      setMood("content");
      jet.current?.flash();
      onRegistered();
    } catch {
      refuse(CASIER.errors.offline);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pl-step pl-casier">
      <div className="pl-casier-head">
        <Jetable ref={jet} mood={mood} size={120} sticker />
        <div className="pl-bubble pl-bubble-wide">
          <Dialogue lines={[ok ? CASIER.done : CASIER.intro]} tap={false} compact onMood={setMood} onSyllable={() => jet.current?.syllable()} />
        </div>
      </div>
      <form className="pl-form" ref={form} onSubmit={submit} noValidate>
        <div className="pl-form-head">
          <p className="pl-kicker">{CASIER.kicker}</p>
          <h2 className="pl-title pl-title-s">{CASIER.title}</h2>
        </div>
        <label className="pl-field">
          <span>
            {CASIER.username} <small>{CASIER.usernameHelp}</small>
          </span>
          <input value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} enterKeyHint="next" required />
        </label>
        <label className="pl-field">
          <span>
            {CASIER.password} <small>{CASIER.passwordHelp}</small>
          </span>
          <input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="new-password" minLength={6} enterKeyHint="go" required />
        </label>
        {err && (
          <p className="pl-error" role="alert" data-sound="none">
            {err}
          </p>
        )}
        <HapticZone block>
          <button type="submit" className="pl-cta" data-sound="tap.primary" disabled={busy || ok}>
            {busy ? CASIER.busy : CASIER.submit}
          </button>
        </HapticZone>
        <button type="button" className="pl-link" onClick={onLogin}>
          {CASIER.login}
        </button>
      </form>
    </div>
  );
}
