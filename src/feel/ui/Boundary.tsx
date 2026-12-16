"use client";
/**
 * Filet de sécurité : si une pièce du module plante (ou si son code n'arrive pas, après une mise en ligne),
 * elle disparaît en silence. Le jeu, lui, continue.
 */
import { Component, type ReactNode } from "react";
import { emit } from "../bus.ts";

const STALE = /ChunkLoadError|Loading chunk|dynamically imported module|importing a module script failed/i;

export class Boundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError(): { broken: boolean } {
    return { broken: true };
  }

  componentDidCatch(error: unknown): void {
    const text = `${(error as Error)?.name ?? ""} ${(error as Error)?.message ?? ""}`;
    // Un morceau de code introuvable : une nouvelle version est en ligne, on propose de recharger.
    if (STALE.test(text)) emit({ type: "sw", state: "update" });
    else if (typeof console !== "undefined") console.error("[feel]", error);
  }

  render(): ReactNode {
    return this.state.broken ? null : this.props.children;
  }
}
