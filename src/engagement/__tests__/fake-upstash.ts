/**
 * Faux serveur Upstash (REST) en mémoire, branché sur `fetch`, pour tester le service de bout en bout
 * sans base réelle. Ne couvre que les commandes utilisées par src/engagement.
 */
type Val = string | Map<string, string> | string[] | Set<string> | Map<string, number>;

export function installFakeUpstash() {
  const data = new Map<string, Val>();
  const str = (v: unknown) => String(v);
  const hash = (k: string) => (data.get(k) as Map<string, string>) ?? (data.set(k, new Map()), data.get(k) as Map<string, string>);
  const list = (k: string) => (data.get(k) as string[]) ?? (data.set(k, []), data.get(k) as string[]);
  const set = (k: string) => (data.get(k) as Set<string>) ?? (data.set(k, new Set()), data.get(k) as Set<string>);
  const zset = (k: string) => (data.get(k) as Map<string, number>) ?? (data.set(k, new Map()), data.get(k) as Map<string, number>);
  const num = (x: string) => (x === "-inf" ? -Infinity : x === "+inf" ? Infinity : Number(x));

  function run(cmd: unknown[]): unknown {
    const [name, ...a] = cmd.map(str);
    switch (name.toLowerCase()) {
      case "get": return (data.get(a[0]) as string) ?? null;
      case "set": {
        const nx = a.slice(2).some((x) => x.toLowerCase() === "nx");
        if (nx && data.has(a[0])) return null;
        data.set(a[0], a[1]);
        return "OK";
      }
      case "mget": return a.map((k) => (data.get(k) as string) ?? null);
      case "del": return a.reduce((n, k) => n + (data.delete(k) ? 1 : 0), 0);
      case "expire": return 1;
      case "incr": { const v = Number(data.get(a[0]) ?? 0) + 1; data.set(a[0], String(v)); return v; }
      case "hget": return hash(a[0]).get(a[1]) ?? null;
      case "hset": { const h = hash(a[0]); let n = 0; for (let i = 1; i < a.length; i += 2) { if (!h.has(a[i])) n++; h.set(a[i], a[i + 1]); } return n; }
      case "hincrby": { const h = hash(a[0]); const v = Number(h.get(a[1]) ?? 0) + Number(a[2]); h.set(a[1], String(v)); return v; }
      case "hsetnx": { const h = hash(a[0]); if (h.has(a[1])) return 0; h.set(a[1], a[2]); return 1; }
      case "hdel": { const h = hash(a[0]); return a.slice(1).reduce((n, f) => n + (h.delete(f) ? 1 : 0), 0); }
      case "hkeys": return [...hash(a[0]).keys()];
      case "hgetall": { const h = data.get(a[0]) as Map<string, string> | undefined; return h ? [...h].flat() : []; }
      case "lpush": { const l = list(a[0]); for (const v of a.slice(1)) l.unshift(v); return l.length; }
      case "ltrim": { const l = list(a[0]); const end = Number(a[2]) < 0 ? l.length + Number(a[2]) : Number(a[2]); data.set(a[0], l.slice(Number(a[1]), end + 1)); return "OK"; }
      case "lrange": { const l = list(a[0]); const end = Number(a[2]) < 0 ? l.length + Number(a[2]) : Number(a[2]); return l.slice(Number(a[1]), end + 1); }
      case "sadd": { const s = set(a[0]); let n = 0; for (const v of a.slice(1)) if (!s.has(v)) (s.add(v), n++); return n; }
      case "srem": { const s = set(a[0]); return a.slice(1).reduce((n, v) => n + (s.delete(v) ? 1 : 0), 0); }
      case "smembers": return [...set(a[0])];
      case "sismember": return set(a[0]).has(a[1]) ? 1 : 0;
      case "zadd": { const z = zset(a[0]); for (let i = 1; i < a.length; i += 2) z.set(a[i + 1], Number(a[i])); return 1; }
      case "zrem": { const z = zset(a[0]); return a.slice(1).reduce((n, m) => n + (z.delete(m) ? 1 : 0), 0); }
      case "zscore": { const z = zset(a[0]); return z.has(a[1]) ? String(z.get(a[1])) : null; }
      case "zincrby": { const z = zset(a[0]); z.set(a[2], (z.get(a[2]) ?? 0) + Number(a[1])); return String(z.get(a[2])); }
      case "zrange": {
        const flags = a.slice(3).map((x) => x.toLowerCase());
        let entries = [...zset(a[0])].sort((x, y) => x[1] - y[1]);
        if (flags.includes("byscore")) entries = entries.filter(([, s]) => s >= num(a[1]) && s <= num(a[2]));
        if (flags.includes("rev")) entries.reverse();
        if (!flags.includes("byscore")) { const end = Number(a[2]) < 0 ? entries.length + Number(a[2]) : Number(a[2]); entries = entries.slice(Number(a[1]), end + 1); }
        return flags.includes("withscores") ? entries.flatMap(([m, s]) => [m, String(s)]) : entries.map(([m]) => m);
      }
      default: throw new Error(`commande non simulée : ${name}`);
    }
  }

  const enc = (v: unknown, b64: boolean): unknown =>
    !b64 ? v : typeof v === "string" ? Buffer.from(v).toString("base64") : Array.isArray(v) ? v.map((x) => enc(x, b64)) : v;

  const exec = (path: string, body: unknown, b64: boolean) =>
    path.includes("/pipeline") || path.includes("/multi-exec")
      ? (body as unknown[][]).map((c) => { try { return { result: enc(run(c), b64) }; } catch (e) { return { error: String(e) }; } })
      : { result: enc(run(body as unknown[]), b64) };
  if (process.env.FAKE_UPSTASH_NO_FETCH) return { data, exec };

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (!u.startsWith("https://fake-upstash.local")) return realFetch(url, init);
    const headers = new Headers(init?.headers);
    const b64 = headers.get("upstash-encoding") === "base64";
    const body = JSON.parse(String(init?.body));
    const out = exec(u, body, b64);
    return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  process.env.KV_REST_API_URL = "https://fake-upstash.local";
  process.env.KV_REST_API_TOKEN = "test";
  return { data, exec };
}
