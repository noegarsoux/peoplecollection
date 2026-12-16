"use client";
/**
 * L'Arrière-salle : coquille de la page /jeux. Charge l'état de la salle et les cartes du groupe,
 * puis affiche l'écran demandé par l'adresse (#/ring, #/arene, #/tournoi/…).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { appHref } from "@/components/nav";
import { cardFonts } from "@/src/cards/fonts";
import { HUB } from "../copy";
import type { HubState, PublicCard } from "../types";
import { ApiError, call } from "./api";
import { setMuted } from "./fx";
import { AperoGate, LinkBtn, Btn, Loader, RoomContext, Voice } from "./room";
import type { Room } from "./room";
import s from "./room.module.css";
import Arena from "./Arena";
import Boards from "./Boards";
import Flash from "./Flash";
import HigherLower from "./HigherLower";
import Hub from "./Hub";
import Pli from "./Pli";
import Quiz from "./Quiz";
import Ring from "./Ring";
import Tournament from "./Tournament";
import Tournee from "./Tournee";

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* navigation privée : le réglage ne sera pas gardé */
  }
};

/** Fond de la salle : posé aussi sur la page, pour les zones de rebond du défilement. */
const ROOM_BG = "#14100e";

export default function GamesApp() {
  const [gid, setGid] = useState<string | null>(null);
  const [state, setState] = useState<HubState | null>(null);
  const [cards, setCards] = useState<PublicCard[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [route, setRoute] = useState("/");
  const [apero, setAperoOn] = useState(false);
  const [sound, setSoundOn] = useState(true);
  const [gate, setGate] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setGid(new URLSearchParams(location.search).get("g") || read("pc_group") || "");
    setAperoOn(read("mg_apero") === "1");
    const on = read("mg_son") !== "0";
    setSoundOn(on);
    setMuted(!on);
    const onHash = () => setRoute(location.hash.replace(/^#/, "") || "/");
    onHash();
    window.addEventListener("hashchange", onHash);
    const before = document.body.style.background;
    document.body.style.background = ROOM_BG;
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.body.style.background = before;
    };
  }, []);

  const cardCount = useRef(-1);
  const refresh = useCallback(async () => {
    if (!gid) return;
    try {
      const next = await call<HubState>(gid, "state");
      setState(next);
      setError(null);
      if (next.pool.cards !== cardCount.current) {
        const pool = await call<{ cards: PublicCard[] }>(gid, "pool");
        cardCount.current = next.pool.cards;
        setCards(pool.cards);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue."));
    }
  }, [gid]);

  useEffect(() => {
    if (gid) void refresh();
  }, [gid, refresh]);

  // Au retour sur l'onglet, la salle se remet à jour.
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [refresh]);

  const go = useCallback((to: string) => {
    if (location.hash.replace(/^#/, "") === to) setRoute(to);
    else location.hash = to;
    window.scrollTo({ top: 0 });
  }, []);

  const say = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3800);
  }, []);

  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const home = appHref(gid, "quetes");

  const room = useMemo<Room | null>(() => {
    if (!gid || !state) return null;
    return {
      gid,
      state,
      cards,
      byId,
      refresh,
      setCoins: (coins) => setState((cur) => (cur ? { ...cur, me: { ...cur.me, coins } } : cur)),
      patch: (fn) => setState((cur) => (cur ? fn(cur) : cur)),
      go,
      home,
      apero,
      setApero: (on) => {
        if (on && read("mg_apero_ok") !== "1") return setGate(true);
        setAperoOn(on);
        write("mg_apero", on ? "1" : "0");
      },
      sound,
      setSound: (on) => {
        setSoundOn(on);
        setMuted(!on);
        write("mg_son", on ? "1" : "0");
      },
      say,
    };
  }, [gid, state, cards, byId, refresh, go, home, apero, sound, say]);

  const shell = `${s.room} ${cardFonts}`;
  if (gid === null) return <div className={shell} />;
  if (gid === "" || error?.status === 401 || error?.status === 403)
    return (
      <div className={shell}>
        <div className={s.gate}>
          <h1 className={s.sign}>{HUB.name}</h1>
          <Voice big>{error?.status === 403 ? "Tu ne fais pas partie de ce groupe." : "La salle est réservée aux membres d'un groupe. Connecte-toi et choisis ton groupe d'abord."}</Voice>
          <LinkBtn href="/">Retour au jeu</LinkBtn>
        </div>
      </div>
    );
  if (error && !state)
    return (
      <div className={shell}>
        <div className={s.gate}>
          <h1 className={s.sign}>{HUB.name}</h1>
          <Voice big>{error.message}</Voice>
          <Btn onClick={() => void refresh()}>Réessayer</Btn>
          <LinkBtn kind="ghost" href={home}>
            Retour au jeu
          </LinkBtn>
        </div>
      </div>
    );
  if (!room)
    return (
      <div className={shell}>
        <Loader label="On ouvre la salle…" />
      </div>
    );

  const [head, arg] = route.split("/").filter(Boolean);
  const closed = !room.state.pool.enough;
  let screen;
  if (closed || !head) screen = <Hub />;
  else if (head === "hl") screen = <HigherLower key={route} daily={arg === "defi"} />;
  else if (head === "quiz") screen = <Quiz key={route} mode={arg === "robot" ? "robot" : "potes"} />;
  else if (head === "ring") screen = <Ring focus={arg} />;
  else if (head === "arene") screen = <Arena />;
  else if (head === "tournoi") screen = <Tournament key={arg ?? "nouveau"} id={arg} />;
  else if (head === "pli") screen = <Pli />;
  else if (head === "flash") screen = <Flash />;
  else if (head === "tournee") screen = <Tournee />;
  else if (head === "classements") screen = <Boards />;
  else screen = <Hub />;

  return (
    <RoomContext.Provider value={room}>
      <div className={shell}>
        {screen}
        {toast && (
          <div className={s.toast} role="status" key={toast}>
            {toast}
          </div>
        )}
        {gate && (
          <AperoGate
            onNo={() => setGate(false)}
            onYes={() => {
              write("mg_apero_ok", "1");
              write("mg_apero", "1");
              setAperoOn(true);
              setGate(false);
            }}
          />
        )}
      </div>
    </RoomContext.Provider>
  );
}
