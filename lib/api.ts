"use client";

const ENV_API = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
const CUSTOM_API = "https://popote-api.manech.fun";
const WORKERS_API = "https://popote-api.popote-maison.workers.dev";

/**
 * Liste ordonnée d'endpoints API :
 * - En local : http://localhost:8787
 * - En prod : domaine propre `popote-api.manech.fun` en priorité (évite les pare-feux/antivirus
 *   bloquant `*.workers.dev`), puis bascule transparente sur `workers.dev` si besoin.
 */
function buildEndpoints(): string[] {
  if (!ENV_API) return ["http://localhost:8787"];
  if (ENV_API.startsWith("http://localhost") || ENV_API.startsWith("http://127.0.0.1")) return [ENV_API];
  return [...new Set([CUSTOM_API, ENV_API, WORKERS_API].filter(Boolean))];
}

const ENDPOINTS = buildEndpoints();
let activeEndpoint = ENDPOINTS[0];

const TOKEN = "popote_device";
let memoryToken = "";
const memoryStore = new Map<string, string>();

export function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return memoryStore.get(key) ?? null; }
}
export function safeSet(key: string, val: string): void {
  memoryStore.set(key, val);
  try { localStorage.setItem(key, val); } catch { /* mode privé / stockage bloqué */ }
}
export function safeRemove(key: string): void {
  memoryStore.delete(key);
  try { localStorage.removeItem(key); } catch { /* ignoré */ }
}

function generateToken(): string {
  const b = new Uint8Array(32);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(b);
  } else {
    for (let i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
  }
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Jeton secret de l'appareil : c'est lui qui est validé via Telegram. Ne lève jamais d'erreur. */
export function deviceToken(): string {
  if (memoryToken) return memoryToken;
  let t = safeGet(TOKEN);
  if (!t) {
    t = generateToken();
    safeSet(TOKEN, t);
  }
  memoryToken = t;
  return t;
}

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const method = init.method ?? "GET";
  // Les routes /api/auth/* envoient le jeton dans le corps : requête CORS simple (sans préflight OPTIONS)
  const isPublicAuth = path.startsWith("/api/auth/");
  const headers: Record<string, string> = isPublicAuth
    ? { "Content-Type": "text/plain;charset=UTF-8" }
    : { "Content-Type": "application/json", Authorization: `Bearer ${deviceToken()}` };
  const body = init.body === undefined ? undefined : JSON.stringify(init.body);

  // Essaie d'abord l'endpoint actif, puis bascule automatiquement sur les autres endpoints si échec réseau
  const order = [activeEndpoint, ...ENDPOINTS.filter((u) => u !== activeEndpoint)];

  for (const base of order) {
    try {
      const r = await fetch(`${base}${path}`, { method, headers, body, cache: "no-store" });
      activeEndpoint = base;
      const data = await r.json().catch(() => ({ error: "Réponse illisible du serveur." }));
      return { ok: r.ok, status: r.status, data };
    } catch {
      // Essaie l'endpoint suivant
    }
  }
  return { ok: false, status: 0, data: { error: "Pas de connexion au serveur." } as T & { error?: string } };
}

export type Live = { type: "status"; status: string } | { type: "change"; week: string };

/** Connexion temps réel au serveur, avec reconnexion automatique et bascule d'endpoint. */
export function live(onMessage: (m: Live) => void, onOpen?: () => void): () => void {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 0;
  let ping: ReturnType<typeof setInterval> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const connect = () => {
    if (stopped) return;
    const base = retry % 2 === 0 ? activeEndpoint : ENDPOINTS[retry % ENDPOINTS.length];
    try {
      ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws`);
    } catch {
      timer = setTimeout(connect, 5000);
      return;
    }
    ws.onopen = () => {
      retry = 0;
      activeEndpoint = base;
      ws?.send(JSON.stringify({ type: "auth", token: deviceToken() }));
      ping = setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: "ping" })), 30_000);
      onOpen?.();
    };
    ws.onmessage = (e) => {
      try { const m = JSON.parse(e.data); if (m.type === "status" || m.type === "change") onMessage(m); } catch { /* ignoré */ }
    };
    ws.onclose = () => {
      clearInterval(ping);
      if (!stopped) timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** retry++));
    };
  };
  connect();
  return () => { stopped = true; clearTimeout(timer); clearInterval(ping); ws?.close(); };
}
