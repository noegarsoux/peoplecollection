// Contrôles anti-triche sur le fichier reçu, avant tout appel à l'IA.
//
// L'app ne propose que la caméra en direct : la photo est dessinée dans un canvas
// puis encodée en JPEG par le navigateur. Un tel fichier est un JPEG de 1024 px
// au plus, sans métadonnées EXIF ni XMP. Un fichier qui ne ressemble pas à ça
// (capture d'écran PNG, photo de galerie avec EXIF, image retouchée) n'a pas pu
// sortir de notre caméra.
//
// Ce n'est pas une preuve : quelqu'un qui fabrique sa requête à la main peut imiter
// ce format. C'est une couche parmi d'autres (jeton de capture, détection par l'IA).

export const LIVE_MAX_SIDE = 1024;
/** Délai minimal et maximal entre l'ouverture de la caméra et l'envoi. */
export const CAPTURE_MIN_AGE_MS = 1500;
export const CAPTURE_MAX_AGE_MS = 10 * 60 * 1000;

export type PhotoCheck =
  | { ok: true; width: number; height: number }
  | { ok: false; reason: "format" | "metadonnees" | "dimensions" | "illisible"; detail: string };

export const PHOTO_CHECK_MESSAGE =
  "Cette image ne vient pas de l'appareil photo du jeu. Les captures d'écran et les photos de la galerie ne comptent pas : vise quelqu'un en vrai.";

const ascii = (bytes: Uint8Array, start: number, len: number) =>
  String.fromCharCode(...bytes.subarray(start, Math.min(bytes.length, start + len)));

/** Lit les segments d'un JPEG jusqu'aux données d'image. */
export function inspectLivePhoto(bytes: Uint8Array, maxSide = LIVE_MAX_SIDE): PhotoCheck {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    const png = bytes.length > 3 && bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG";
    return { ok: false, reason: "format", detail: png ? "fichier PNG (capture d'écran probable)" : "pas un JPEG" };
  }
  let i = 2;
  let size: { width: number; height: number } | null = null;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) return { ok: false, reason: "illisible", detail: "segment JPEG invalide" };
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; } // octets de remplissage
    if (marker === 0xda || marker === 0xd9) break; // début des données d'image ou fin de fichier
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2) return { ok: false, reason: "illisible", detail: "segment JPEG invalide" };
    const body = i + 4;
    if (marker === 0xe1) {
      const head = ascii(bytes, body, 32);
      if (head.startsWith("Exif")) return { ok: false, reason: "metadonnees", detail: "métadonnées EXIF (photo importée)" };
      if (head.startsWith("http://ns.adobe.com/")) return { ok: false, reason: "metadonnees", detail: "métadonnées XMP (image retouchée ou exportée)" };
    }
    if (marker === 0xed) return { ok: false, reason: "metadonnees", detail: "bloc Photoshop" };
    // SOF0 à SOF15, sauf DHT (C4), JPG (C8) et DAC (CC) : dimensions de l'image.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc && body + 5 <= bytes.length) {
      size = { height: (bytes[body + 1] << 8) | bytes[body + 2], width: (bytes[body + 3] << 8) | bytes[body + 4] };
    }
    i = body + len - 2;
  }
  if (!size || !size.width || !size.height) return { ok: false, reason: "illisible", detail: "dimensions introuvables" };
  if (Math.max(size.width, size.height) > maxSide) {
    return { ok: false, reason: "dimensions", detail: `${size.width}x${size.height}, plus grand que ce que produit la caméra du jeu` };
  }
  return { ok: true, ...size };
}

export type CaptureTicket = { uid: string; gid: string; at: number };

/** Vérifie le jeton de capture relu en base (déjà supprimé, donc à usage unique). */
export function checkTicket(ticket: CaptureTicket | null, uid: string, gid: string, now: number): { ok: true } | { ok: false; message: string } {
  if (!ticket || ticket.uid !== uid || ticket.gid !== gid) {
    return { ok: false, message: "Cette capture a expiré ou a déjà servi. Rouvre l'appareil photo et reprends la photo." };
  }
  const age = now - ticket.at;
  if (age < CAPTURE_MIN_AGE_MS) return { ok: false, message: "Trop rapide pour être une vraie photo. Reprends-la tranquillement." };
  if (age > CAPTURE_MAX_AGE_MS) return { ok: false, message: "Cette capture a expiré. Rouvre l'appareil photo et reprends la photo." };
  return { ok: true };
}
