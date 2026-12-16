import { sendNotification, setVapidDetails } from "web-push";

/**
 * Notifications push (Web Push, standard des navigateurs, sans service tiers).
 * Variables d'environnement : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:… ou https://…).
 * Sans clés, le push est simplement désactivé : la boîte de réception dans l'app continue de marcher.
 * Générer une paire : `npx web-push generate-vapid-keys`.
 */
export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } };

let ready: boolean | null = null;
export function pushConfigured(): boolean {
  if (ready !== null) return ready;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (ready = false);
  setVapidDetails(process.env.VAPID_SUBJECT || "https://people-collection.vercel.app", pub, priv);
  return (ready = true);
}
export const vapidPublicKey = () => (pushConfigured() ? process.env.VAPID_PUBLIC_KEY! : null);

/** Envoie à un abonnement. Renvoie "gone" si le navigateur l'a révoqué (à supprimer). */
export async function sendPush(sub: PushSub, payload: { title: string; body: string; url: string; tag?: string }): Promise<"ok" | "gone" | "error"> {
  if (!pushConfigured()) return "error";
  try {
    await sendNotification(sub, JSON.stringify(payload), { TTL: 60 * 60 * 6, urgency: "normal" });
    return "ok";
  } catch (e: any) {
    if (e?.statusCode === 404 || e?.statusCode === 410) return "gone";
    console.error("push", e?.statusCode ?? e);
    return "error";
  }
}
