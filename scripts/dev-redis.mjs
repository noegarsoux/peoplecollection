#!/usr/bin/env node
// Upstash local pour le développement : un petit serveur HTTP qui parle le protocole REST
// d'Upstash (celui qu'utilise @upstash/redis) et relaie les commandes à un vrai redis-server.
// Aucune dépendance npm. Sert à lancer tout le jeu sur sa machine sans compte Upstash :
//
//   node scripts/dev-redis.mjs            # démarre redis-server (en mémoire) + la passerelle
//   KV_REST_API_URL=http://127.0.0.1:8079 KV_REST_API_TOKEN=local npm run dev
//
// Variables : DEV_REDIS_HTTP_PORT (8079), DEV_REDIS_PORT (6390), DEV_REDIS_EXTERNAL=1 pour
// se brancher sur un Redis déjà lancé au lieu d'en démarrer un, DEV_REDIS_DIR pour garder
// les données entre deux lancements (sinon tout est en mémoire).
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { connect } from "node:net";
import { mkdirSync } from "node:fs";

const HTTP_PORT = Number(process.env.DEV_REDIS_HTTP_PORT || 8079);
const REDIS_PORT = Number(process.env.DEV_REDIS_PORT || 6390);
const TOKEN = process.env.KV_REST_API_TOKEN || "local";

// --- redis-server -------------------------------------------------------------
let child = null;
if (!process.env.DEV_REDIS_EXTERNAL) {
  const args = ["--port", String(REDIS_PORT), "--bind", "127.0.0.1"];
  if (process.env.DEV_REDIS_DIR) {
    mkdirSync(process.env.DEV_REDIS_DIR, { recursive: true });
    args.push("--dir", process.env.DEV_REDIS_DIR, "--appendonly", "yes");
  } else args.push("--save", "", "--appendonly", "no");
  child = spawn("redis-server", args, { stdio: ["ignore", "ignore", "inherit"] });
  child.on("error", () => {
    console.error("redis-server introuvable. Installe Redis (brew install redis, apt install redis-server) ou lance-le toi-même avec DEV_REDIS_EXTERNAL=1.");
    process.exit(1);
  });
  child.on("exit", (code) => process.exit(code ?? 0));
}
const stop = () => {
  child?.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

// --- client RESP minimal ------------------------------------------------------
class RespError extends Error {}

function encode(cmd) {
  const parts = cmd.map((a) => Buffer.from(typeof a === "string" ? a : String(a)));
  return Buffer.concat([Buffer.from(`*${parts.length}\r\n`), ...parts.flatMap((p) => [Buffer.from(`$${p.length}\r\n`), p, Buffer.from("\r\n")])]);
}

// Renvoie [valeur, nouvelle position] ou null s'il manque des octets.
function parse(buf, pos) {
  const eol = buf.indexOf("\r\n", pos);
  if (eol < 0) return null;
  const line = buf.toString("utf8", pos + 1, eol);
  const next = eol + 2;
  switch (String.fromCharCode(buf[pos])) {
    case "+":
      return [{ status: line }, next];
    case "-":
      return [new RespError(line), next];
    case ":":
      return [Number(line), next];
    case "$": {
      const n = Number(line);
      if (n < 0) return [null, next];
      if (buf.length < next + n + 2) return null;
      return [buf.toString("utf8", next, next + n), next + n + 2];
    }
    case "*": {
      const n = Number(line);
      if (n < 0) return [null, next];
      const out = [];
      let p = next;
      for (let i = 0; i < n; i++) {
        const r = parse(buf, p);
        if (!r) return null;
        out.push(r[0]);
        p = r[1];
      }
      return [out, p];
    }
    default:
      throw new Error(`réponse Redis inattendue : ${buf.toString("utf8", pos, Math.min(buf.length, pos + 40))}`);
  }
}

let socket = null;
let pending = Buffer.alloc(0);
const waiters = [];
function connection() {
  if (socket && !socket.destroyed) return socket;
  socket = connect(REDIS_PORT, "127.0.0.1");
  pending = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    for (;;) {
      if (!pending.length || !waiters.length) break;
      const r = parse(pending, 0);
      if (!r) break;
      pending = pending.subarray(r[1]);
      waiters.shift().resolve(r[0]);
    }
  });
  const fail = (e) => {
    while (waiters.length) waiters.shift().reject(e);
    socket = null;
  };
  socket.on("error", fail);
  socket.on("close", () => fail(new Error("connexion Redis fermée")));
  return socket;
}
function send(cmd) {
  return new Promise((resolve, reject) => {
    waiters.push({ resolve, reject });
    connection().write(encode(cmd));
  });
}
// Une requête HTTP à la fois sur la connexion : une transaction ne se mélange pas avec le reste.
let chain = Promise.resolve();
const exclusive = (fn) => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
};

// --- traduction vers le format Upstash ------------------------------------------
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
function toJson(v, base64) {
  if (v === null || typeof v === "number") return v;
  if (typeof v === "string") return base64 ? b64(v) : v;
  if (Array.isArray(v)) return v.map((x) => toJson(x, base64));
  if (v && typeof v.status === "string") return v.status === "OK" || !base64 ? v.status : b64(v.status);
  return v;
}
const reply = (v, base64) => (v instanceof RespError ? { error: v.message } : { result: toJson(v, base64) });

async function handle(path, body, base64) {
  if (path.endsWith("/pipeline")) {
    return exclusive(async () => {
      const out = [];
      for (const cmd of body) out.push(reply(await send(cmd), base64));
      return out;
    });
  }
  if (path.endsWith("/multi-exec")) {
    return exclusive(async () => {
      await send(["MULTI"]);
      for (const cmd of body) {
        const queued = await send(cmd);
        if (queued instanceof RespError) {
          await send(["DISCARD"]);
          return { error: queued.message };
        }
      }
      const res = await send(["EXEC"]);
      if (res instanceof RespError) return { error: res.message };
      return (res ?? []).map((v) => reply(v, base64));
    });
  }
  return exclusive(async () => reply(await send(body), base64));
}

createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", async () => {
    const json = (status, data) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return json(401, { error: "Unauthorized" });
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "[]");
      const out = await handle((req.url || "/").split("?")[0], body, req.headers["upstash-encoding"] === "base64");
      json(!Array.isArray(out) && out.error ? 400 : 200, out);
    } catch (e) {
      json(500, { error: String(e?.message ?? e) });
    }
  });
}).listen(HTTP_PORT, "127.0.0.1", () => {
  console.log(`Upstash local prêt : KV_REST_API_URL=http://127.0.0.1:${HTTP_PORT} KV_REST_API_TOKEN=${TOKEN}`);
});
