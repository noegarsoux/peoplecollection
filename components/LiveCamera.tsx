"use client";
// Appareil photo en direct. C'est la seule façon de créer une carte : pas d'import
// depuis la galerie, pour qu'on ne puisse pas envoyer une capture d'écran ou une image trouvée.
// À l'ouverture, le serveur délivre un jeton de capture à usage unique, renvoyé avec la photo.
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon, api } from "./ui";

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

  if (status === "idle" || status === "error")
    return (
      <div className="drop" role="button" tabIndex={0} onClick={() => start(facing)} onKeyDown={(e) => e.key === "Enter" && start(facing)}>
        <div className="stack" style={{ justifyItems: "center" }}>
          <span style={{ width: 56, height: 56, color: "var(--red)" }}>{Icon.camera}</span>
          <b>Ouvrir l'appareil photo</b>
          <span className="muted small">Une seule personne bien visible, en vrai devant toi. Les photos de la galerie et les photos d'écran ne passent pas.</span>
          {err && <div className="error">{err}</div>}
        </div>
      </div>
    );

  return (
    <div className="stack">
      <div style={{ position: "relative", borderRadius: "var(--radius)", overflow: "hidden", background: "#000", minHeight: 340 }}>
        <video ref={video} playsInline muted autoPlay style={{ width: "100%", display: "block", maxHeight: "70dvh", objectFit: "cover", transform: facing === "user" ? "scaleX(-1)" : undefined }} />
        {status === "starting" && <div className="loader" style={{ position: "absolute", inset: 0 }}><div className="spin" /></div>}
      </div>
      <div className="row" style={{ justifyContent: "center" }}>
        <button className="btn ghost" type="button" onClick={() => { const next = facing === "user" ? "environment" : "user"; setFacing(next); start(next); }}>Changer de caméra</button>
        <button className="btn" type="button" disabled={status !== "live"} onClick={shoot}>Prendre la photo</button>
      </div>
    </div>
  );
}
