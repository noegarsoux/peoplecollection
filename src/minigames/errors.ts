/** Erreur métier, avec le code HTTP à renvoyer et un message prêt à afficher au joueur. */
export class GameError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const fail = (status: number, message: string): never => {
  throw new GameError(status, message);
};
