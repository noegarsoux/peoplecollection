export type SocialErrorCode =
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "invalid"
  | "conflict"
  | "rate_limited";

const STATUS: Record<SocialErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  conflict: 409,
  rate_limited: 429,
};

/** Erreur métier : le message est en français et peut être affiché tel quel. */
export class SocialError extends Error {
  readonly code: SocialErrorCode;
  readonly status: number;
  constructor(code: SocialErrorCode, message: string) {
    super(message);
    this.name = "SocialError";
    this.code = code;
    this.status = STATUS[code];
  }
}

export const fail = (code: SocialErrorCode, message: string): never => {
  throw new SocialError(code, message);
};

export function assert(cond: unknown, code: SocialErrorCode, message: string): asserts cond {
  if (!cond) throw new SocialError(code, message);
}
