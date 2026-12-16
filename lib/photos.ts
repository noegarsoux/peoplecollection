import { put, get as blobGet, del as blobDel } from "@vercel/blob";

// Stockage des photos, au même endroit pour tous les modules.
// En production : Vercel Blob privé (les photos ne sortent que par /api/photo/:id après contrôle
// d'appartenance au groupe). En développement, si PHOTOS_DIR est défini, les photos vont dans ce
// dossier local : la capture marche alors de bout en bout sans compte Vercel.

const localDir = () => process.env.PHOTOS_DIR || "";

async function localPath(pathname: string) {
  const path = await import("node:path");
  // turbopackIgnore : dossier choisi à l'exécution, à ne pas embarquer dans le déploiement.
  const root = path.resolve(/* turbopackIgnore: true */ localDir());
  const full = path.resolve(/* turbopackIgnore: true */ root, pathname);
  if (!full.startsWith(root + path.sep)) throw new Error("chemin de photo invalide");
  return full;
}

/** Enregistre une photo et renvoie le chemin à garder sur la carte (`Card.photo`). */
export async function savePhoto(pathname: string, bytes: Buffer, contentType: string): Promise<string> {
  if (localDir()) {
    const { mkdir, writeFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const full = await localPath(pathname);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, bytes);
    return pathname;
  }
  const blob = await put(pathname, bytes, { access: "private", contentType, addRandomSuffix: true });
  return blob.pathname;
}

/** Ouvre une photo. `null` si elle n'existe plus. */
export async function readPhoto(pathname: string): Promise<{ body: BodyInit; contentType: string } | null> {
  if (localDir()) {
    const { readFile } = await import("node:fs/promises");
    try {
      return { body: new Uint8Array(await readFile(await localPath(pathname))), contentType: "image/jpeg" };
    } catch {
      return null;
    }
  }
  const res = await blobGet(pathname, { access: "private" });
  if (!res || !res.stream) return null;
  return { body: res.stream as unknown as BodyInit, contentType: res.blob?.contentType || "image/jpeg" };
}

/** Efface une photo. Ne lève pas d'erreur si elle a déjà disparu. */
export async function deletePhoto(pathname: string): Promise<void> {
  if (localDir()) {
    const { rm } = await import("node:fs/promises");
    await rm(await localPath(pathname), { force: true });
    return;
  }
  await blobDel(pathname);
}
