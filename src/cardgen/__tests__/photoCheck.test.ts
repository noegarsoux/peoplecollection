import assert from "node:assert/strict";
import { test } from "node:test";
import { finalizeAnalysis } from "../finalize.ts";
import { REFUSAL_MESSAGE } from "../fallback.ts";
import { CAPTURE_MAX_AGE_MS, checkTicket, inspectLivePhoto } from "../photoCheck.ts";
import { CARD_PROMPT } from "../prompt.ts";
import { canape } from "./fixtures.ts";

const seg = (marker: number, body: number[]) => [0xff, marker, ((body.length + 2) >> 8) & 0xff, (body.length + 2) & 0xff, ...body];
const chars = (s: string) => [...s].map((c) => c.charCodeAt(0));
const sof = (w: number, h: number) => seg(0xc0, [8, h >> 8, h & 0xff, w >> 8, w & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const jfif = seg(0xe0, [...chars("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const jpeg = (...segments: number[][]) => new Uint8Array([0xff, 0xd8, ...segments.flat(), ...seg(0xda, [1, 2, 3]), 9, 9, 0xff, 0xd9]);

test("un JPEG de canvas (JFIF, sans métadonnées, 1024 px max) passe", () => {
  assert.deepEqual(inspectLivePhoto(jpeg(jfif, sof(768, 1024))), { ok: true, width: 768, height: 1024 });
});

test("une capture d'écran PNG est refusée", () => {
  const r = inspectLivePhoto(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  assert.equal(r.ok, false);
  assert.ok("reason" in r && r.reason === "format" && r.detail.includes("PNG"));
});

test("une photo de galerie avec EXIF est refusée", () => {
  const r = inspectLivePhoto(jpeg(seg(0xe1, [...chars("Exif"), 0, 0, 0x4d, 0x4d]), sof(800, 600)));
  assert.ok("reason" in r && r.reason === "metadonnees");
});

test("une image exportée avec XMP ou un bloc Photoshop est refusée", () => {
  const xmp = inspectLivePhoto(jpeg(jfif, seg(0xe1, chars("http://ns.adobe.com/xap/1.0/\0<x/>")), sof(800, 600)));
  assert.ok("reason" in xmp && xmp.reason === "metadonnees");
  const ps = inspectLivePhoto(jpeg(jfif, seg(0xed, chars("Photoshop 3.0\0")), sof(800, 600)));
  assert.ok("reason" in ps && ps.reason === "metadonnees");
});

test("une image plus grande que ce que produit la caméra du jeu est refusée", () => {
  const r = inspectLivePhoto(jpeg(jfif, sof(4032, 3024)));
  assert.ok("reason" in r && r.reason === "dimensions");
});

test("un fichier tronqué ou vide est refusé sans planter", () => {
  for (const bytes of [new Uint8Array([]), new Uint8Array([0xff, 0xd8]), new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1]), jpeg(jfif)]) {
    assert.equal(inspectLivePhoto(bytes).ok, false);
  }
});

test("jeton de capture : bon joueur, bon groupe, ni trop tôt ni trop tard", () => {
  const t = { uid: "u1", gid: "g1", at: 1_000_000 };
  assert.equal(checkTicket(t, "u1", "g1", t.at + 5000).ok, true);
  assert.equal(checkTicket(null, "u1", "g1", t.at + 5000).ok, false); // absent, expiré ou déjà utilisé
  assert.equal(checkTicket(t, "u2", "g1", t.at + 5000).ok, false);
  assert.equal(checkTicket(t, "u1", "g2", t.at + 5000).ok, false);
  assert.equal(checkTicket(t, "u1", "g1", t.at + 200).ok, false); // envoi instantané : script
  assert.equal(checkTicket(t, "u1", "g1", t.at + CAPTURE_MAX_AGE_MS + 1).ok, false);
});

test("détection IA : une note d'écran élevée annule la capture, même si le modèle accepte", () => {
  const a = finalizeAnalysis({ ...canape, screenScore: 8, screenClues: ["bord de moniteur", "moiré"] });
  assert.equal(a.refused, true);
  assert.equal(a.refusalCategory, "ecran");
  assert.equal(finalizeAnalysis({ ...canape, screenScore: 3, screenClues: ["télé allumée derrière"] }).refused, false);
  assert.equal(finalizeAnalysis({ ...canape, screenScore: undefined }).refused, false);
});

test("détection IA : le refus pour écran affiche notre message", () => {
  const a = finalizeAnalysis({ ...canape, refused: true, refusalCategory: "ecran", refusalReason: "" });
  assert.equal(a.refusalReason, REFUSAL_MESSAGE.ecran);
});

test("le prompt décrit les indices d'écran et le risque de faux positif", () => {
  for (const needle of ["moiré", "bord d'écran", "interface", "screenScore", "faux positifs"]) assert.ok(CARD_PROMPT.includes(needle), needle);
});
