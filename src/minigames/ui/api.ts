/** Appels au serveur des mini-jeux, et horloge calée sur celle du serveur. */

let skew = 0;

/** L'heure du serveur, estimée à partir de la dernière réponse reçue. Les chronos s'appuient dessus. */
export const serverNow = () => Date.now() + skew;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function call<T = any>(gid: string, path: string, body?: Record<string, unknown>): Promise<T> {
  const sent = Date.now();
  const url = body ? `/api/minigames/${path}` : `/api/minigames/${path}${path.includes("?") ? "&" : "?"}g=${encodeURIComponent(gid)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify({ ...body, groupId: gid }) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Pas de réseau. Vérifie ta connexion et réessaie.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || `Erreur ${res.status}`);
  if (typeof data.now === "number") skew = data.now - (sent + Date.now()) / 2;
  return data as T;
}
