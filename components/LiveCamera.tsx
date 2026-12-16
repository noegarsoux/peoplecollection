"use client";
// Appareil photo en direct. C'est la seule façon de créer une carte : pas d'import
// depuis la galerie, pour qu'on ne puisse pas envoyer une capture d'écran ou une image trouvée.
// À l'ouverture, le serveur délivre un jeton de capture à usage unique, renvoyé avec la photo.
import { useCallback, useEffect, useRef, useState } from "react";
import { Icone } from "@/src/design/icons";
import { api } from "./ui";

export type Shot = { blob: Blob; preview: string; ticket: string };

const MAX_SIDE = 1024;

export function LiveCamera({ groupId, onShot }: { groupId: string; onShot: (s: Shot) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [status, setStatus] = useState<"idle" | "starting" | "live" | "error">("idle");
  const [err, setErr] = useState("");
  const [ticket, setTicket] = useState("");

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const start = useCallback(
    async (mode: "environment" | "user") => {
      setStatus("starting");
      setErr("");
      stop();
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setErr("Ce navigateur ne donne pas accès à l'appareil photo. Ouvre le jeu dans Safari ou Chrome.");
        return;
      }
      try {
        const [media, t] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false }),
          api<{ ticket: string }>("capture/start", { body: { groupId } }),
        ]);
        stream.current = media;
        setTicket(t.ticket);
        if (video.current) {
          video.current.srcObject = media;
          await video.current.play().catch(() => {});
        }
        setStatus("live");
      } catch (e: any) {
        stop();
        setStatus("error");
        setErr(
          e?.name === "NotAllowedError"
            ? "L'accès à l'appareil photo est refusé. Autorise-le dans les réglages du navigateur, puis réessaie."
            : e?.name === "NotFoundError" || e?.name === "OverconstrainedError"
              ? "Aucun appareil photo trouvé sur cet appareil."
              : e?.message || "Impossible d'ouvrir l'appareil photo.",
        );
      }
    },
    [groupId, stop],
  );

  useEffect(() => stop, [stop]);

  const shoot = () => {
    const v = video.current;
    if (!v || !v.videoWidth || !ticket) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return setErr("La photo n'a pas pu être enregistrée. Réessaie.");
        stop();
        setStatus("idle");
        onShot({ blob, preview: URL.createObjectURL(blob), ticket });
      },
      "image/jpeg",
      0.85,
    );
  };

  // Fermé : un viseur vide. Tout le cadre ouvre l'appareil.
  if (status === "idle" || status === "error")
    return (
      <div className="drop" role="button" tabIndex={0} data-feel-role="capture-drop" onClick={() => start(facing)} onKeyDown={(e) => e.key === "Enter" && start(facing)}>
        <div className="drop-invite">
          <p className="pc-voix">Vise. Cadre. Déclenche.</p>
          <span className="btn">Ouvrir l'appareil photo</span>
          <span className="muted small">Une seule personne bien visible, en vrai devant toi. Les photos de la galerie et les photos d'écran ne passent pas.</span>
          {err && <div className="error">{err}</div>}
        </div>
      </div>
    );

  // Ouvert : l'image en direct dans le viseur, et les commandes du boîtier dessous.
  return (
    <div className="stack">
      <div className="viseur" data-etat={status}>
        <video ref={video} playsInline muted autoPlay style={{ transform: facing === "user" ? "scaleX(-1)" : undefined }} />
        <span className="viseur-croix" aria-hidden="true" />
        {status === "live" && (
          <span className="viseur-info" data-coin="hg">
            <span className="pc-voyant" aria-hidden="true" />
            En direct
          </span>
        )}
        {status === "starting" && <div className="loader" style={{ position: "absolute", inset: 0, alignContent: "center" }}><div className="spin" /></div>}
      </div>
      <div className="boitier">
        <button className="pc-touche" data-cadre type="button" onClick={() => { const next = facing === "user" ? "environment" : "user"; setFacing(next); start(next); }}>
          <Icone nom="echanger" />
          <span className="pc-sr">Changer de caméra</span>
        </button>
        <button className="declencheur" type="button" disabled={status !== "live"} onClick={shoot} data-feel-role="shoot">
          <span className="pc-sr">Prendre la photo</span>
        </button>
        <span />
      </div>
    </div>
  );
}
