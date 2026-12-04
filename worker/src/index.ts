import { DurableObject } from "cloudflare:workers";
import {
  CATEGORIES, DEFAULT_STAPLES, MEALS, addDays as addDaysIso, dayLabel, dayName, fmtQty, foodKey,
  guessCategory, isCategory, isTheme, isWeekStart, nameKey, normalizeCategory,
  weekStartOf, weekdayOf,
  type Category, type WeekState,
} from "../../lib/types";
import { dishTitle, eatersLabel, excludedFor, headcount, ingredientPeople, neededByItem, visibleWeekItems } from "../../lib/compute";

export interface Env {
  FAMILY: DurableObjectNamespace<Family>;
  ALLOWED_ORIGINS: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_ADMIN_CHAT_ID?: string;
  TELEGRAM_PLAN_CHAT_ID?: string;
  CRON_SECRET?: string;
  TELEGRAM_API_URL?: string; // tests locaux uniquement
  TEST_NOW?: string;         // date simulée, tests locaux uniquement
}

/* ------------------------------------------------------------------ */
/* Point d'entrée : CORS puis délégation à l'unique Durable Object     */
/* ------------------------------------------------------------------ */
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = (req.headers.get("Origin") ?? "").trim();
    const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const isAllowed = !origin || allowed.includes(origin.toLowerCase());
    const reqHeaders = req.headers.get("Access-Control-Request-Headers");
    const cors: Record<string, string> = origin && isAllowed
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers": reqHeaders || "Authorization, Content-Type, Cache-Control, Pragma",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Max-Age": "86400",
          Vary: "Origin",
        }
      : {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": reqHeaders || "Authorization, Content-Type, Cache-Control, Pragma",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Max-Age": "86400",
        };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (new URL(req.url).pathname.startsWith("/internal/")) return new Response("Introuvable", { status: 404, headers: cors });

    try {
      const stub = env.FAMILY.get(env.FAMILY.idFromName("family"));
      const res = await stub.fetch(req);
      if (res.webSocket) return res;
      const out = new Response(res.body, res);
      for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
      return out;
    } catch (e) {
      console.error(JSON.stringify({ level: "error", component: "worker_entry", err: String(e) }));
      return new Response(JSON.stringify({ error: "Erreur serveur, réessayez." }), {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8", ...cors },
      });
    }
  },

  // Déclenché chaque vendredi à 14 h et 15 h UTC : le Durable Object filtre 16 h exactes (Europe/Paris)
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const stub = env.FAMILY.get(env.FAMILY.idFromName("family"));
    ctx.waitUntil(stub.fetch("https://popote.internal/internal/friday", { method: "POST" }));
  },
} satisfies ExportedHandler<Env>;

/* ------------------------------------------------------------------ */
class Bad extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}
type Row = Record<string, SqlStorageValue>;
type Body = Record<string, unknown>;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

const str = (v: unknown, max = 80) => {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (!s || s.length > max) throw new Bad("Texte invalide");
  return s;
};
const optStr = (v: unknown, max = 80) => {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return s.slice(0, max);
};
const unitOf = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 20) : "");
const num = (v: unknown, min = 0, max = 100000): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(typeof v === "string" ? v.replace(",", ".") : v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Bad("Nombre invalide");
  return n;
};
const peopleOf = (v: unknown) => {
  const n = num(v, 1, 50);
  return n === null ? null : Math.round(n);
};
const idOf = (v: unknown) => {
  if (typeof v !== "string" || !/^[0-9a-f-]{36}$/.test(v)) throw new Bad("Identifiant invalide");
  return v;
};
const sourceOf = (v: unknown) => (v === "placard" ? "placard" : "courses");
const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const bool = (v: SqlStorageValue) => v === 1;

const PLURAL = new Set(["tranche", "boîte", "paquet", "botte", "gousse", "cube", "pincée"]);
function qtyText(q: number, unit: string) {
  if (!q) return "";
  const n = fmtQty(q);
  if (!unit || unit === "pièce") return `× ${n}`;
  return PLURAL.has(unit) && q > 1 ? `${n} ${unit}s` : `${n} ${unit}`;
}
const catOf = (r: Row): Category => normalizeCategory(r.category, String(r.name ?? ""));

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL, created_at TEXT NOT NULL, decided_at TEXT, last_seen TEXT);
CREATE TABLE IF NOT EXISTS weeks (id TEXT PRIMARY KEY, week_start TEXT NOT NULL UNIQUE, default_people INTEGER NOT NULL DEFAULT 4, configured INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS slots (id TEXT PRIMARY KEY, week_id TEXT NOT NULL, day INTEGER NOT NULL, meal TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, people INTEGER, UNIQUE (week_id, day, meal));
CREATE TABLE IF NOT EXISTS attendance (slot_id TEXT NOT NULL, name_key TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (slot_id, name_key));
CREATE TABLE IF NOT EXISTS exclusions (ingredient_id TEXT NOT NULL, name_key TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (ingredient_id, name_key));
CREATE TABLE IF NOT EXISTS staples (name_key TEXT PRIMARY KEY, name TEXT NOT NULL, theme TEXT NOT NULL, unit TEXT NOT NULL DEFAULT '', qty_per_person REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, week_id TEXT NOT NULL, name TEXT NOT NULL, source TEXT NOT NULL, quantity REAL, unit TEXT NOT NULL DEFAULT '', per_person INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS items_week ON items(week_id);
CREATE TABLE IF NOT EXISTS dishes (id TEXT PRIMARY KEY, week_id TEXT NOT NULL, name TEXT NOT NULL, slot_id TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS dishes_week ON dishes(week_id);
CREATE TABLE IF NOT EXISTS dish_ingredients (id TEXT PRIMARY KEY, dish_id TEXT NOT NULL, item_id TEXT NOT NULL, qty_per_person REAL NOT NULL DEFAULT 0, UNIQUE (dish_id, item_id));
CREATE TABLE IF NOT EXISTS ingredient_memory (name_key TEXT PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL, unit TEXT NOT NULL DEFAULT '', quantity REAL, per_person INTEGER NOT NULL DEFAULT 0, last_week TEXT NOT NULL, uses INTEGER NOT NULL DEFAULT 1);
`;

/* ------------------------------------------------------------------ */
/* Durable Object : base SQLite + WebSockets temps réel de la famille   */
/* ------------------------------------------------------------------ */
export class Family extends DurableObject<Env> {
  sql: SqlStorage;
  touchedWeeks: string[] = [];
  admin: string;
  botToken: string;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.admin = (env.TELEGRAM_ADMIN_CHAT_ID ?? "").trim();
    this.botToken = (env.TELEGRAM_BOT_TOKEN ?? "").trim();
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);

    // Migrations additives sans perte de données
    this.addColumn("slots", "guests", "INTEGER NOT NULL DEFAULT 0");
    this.addColumn("items", "category", "TEXT NOT NULL DEFAULT ''");
    this.addColumn("items", "manual", "INTEGER NOT NULL DEFAULT 1");
    this.addColumn("ingredient_memory", "category", "TEXT NOT NULL DEFAULT ''");
    this.addColumn("ingredient_memory", "qty_per_person", "REAL");

    this.sql.exec("DROP TABLE IF EXISTS whatsapp");

    // Ingrédients de référence initiaux
    if (!this.one("SELECT key FROM meta WHERE key = 'staples_seeded'")) {
      for (const [name, theme, qty, unit] of DEFAULT_STAPLES) {
        this.sql.exec(
          "INSERT OR IGNORE INTO staples (name_key, name, theme, unit, qty_per_person) VALUES (?, ?, ?, ?, ?)",
          nameKey(name), name, theme, unit, qty,
        );
      }
      this.sql.exec("INSERT INTO meta (key, value) VALUES ('staples_seeded', ?)", now());
    }

    // Backfill unique des quantités par personne dans ingredient_memory depuis staples et dish_ingredients
    if (!this.one("SELECT key FROM meta WHERE key = 'memory_qty_backfilled'")) {
      for (const st of this.q("SELECT * FROM staples")) {
        const key = String(st.name_key);
        const existing = this.one("SELECT qty_per_person FROM ingredient_memory WHERE name_key = ?", key);
        if (!existing) {
          this.sql.exec(
            `INSERT OR IGNORE INTO ingredient_memory (name_key, name, source, unit, quantity, qty_per_person, per_person, last_week, uses, category)
             VALUES (?, ?, ?, ?, NULL, ?, 1, '', 0, ?)`,
            key, String(st.name), st.theme === "epice" ? "placard" : "courses",
            String(st.unit ?? ""), Number(st.qty_per_person ?? 0) || null, guessCategory(String(st.name)),
          );
        } else if (existing.qty_per_person == null && Number(st.qty_per_person ?? 0) > 0) {
          this.sql.exec("UPDATE ingredient_memory SET qty_per_person = ? WHERE name_key = ?", Number(st.qty_per_person), key);
        }
      }
      const past = this.q(`
        SELECT i.name, i.unit, i.category, i.source, di.qty_per_person
        FROM dish_ingredients di JOIN items i ON i.id = di.item_id
        WHERE di.qty_per_person > 0
        ORDER BY di.rowid DESC
      `);
      const seen = new Set<string>();
      for (const r of past) {
        const key = nameKey(String(r.name));
        if (seen.has(key)) continue;
        seen.add(key);
        const existing = this.one("SELECT qty_per_person FROM ingredient_memory WHERE name_key = ?", key);
        if (!existing) {
          this.sql.exec(
            `INSERT OR IGNORE INTO ingredient_memory (name_key, name, source, unit, quantity, qty_per_person, per_person, last_week, uses, category)
             VALUES (?, ?, ?, ?, NULL, ?, 1, '', 1, ?)`,
            key, String(r.name), sourceOf(r.source), String(r.unit ?? ""), Number(r.qty_per_person), catOf(r),
          );
        } else if (existing.qty_per_person == null) {
          this.sql.exec("UPDATE ingredient_memory SET qty_per_person = ? WHERE name_key = ?", Number(r.qty_per_person), key);
        }
      }
      this.sql.exec("INSERT INTO meta (key, value) VALUES ('memory_qty_backfilled', ?)", now());
    }

    // Fusion unique des doublons existants (ex. « Tomate » et « Tomates », « Œufs » et « Oeufs »)
    if (!this.one("SELECT key FROM meta WHERE key = 'items_deduped_v1'")) {
      this.dedupeAllWeeks();
      this.sql.exec("INSERT INTO meta (key, value) VALUES ('items_deduped_v1', ?)", now());
    }
  }

  /** Fusionne deux articles identiques d'une même semaine (quantités, plats et exclusions). */
  mergeItems(keepId: string, dupId: string) {
    if (keepId === dupId) return;
    const keep = this.one("SELECT * FROM items WHERE id = ?", keepId);
    const dup = this.one("SELECT * FROM items WHERE id = ?", dupId);
    if (!keep || !dup) return;

    // 1. Transfère et additionne les ingrédients de plats
    const dupIngs = this.q("SELECT * FROM dish_ingredients WHERE item_id = ?", dupId);
    for (const di of dupIngs) {
      const existing = this.one("SELECT id, qty_per_person FROM dish_ingredients WHERE dish_id = ? AND item_id = ?", di.dish_id, keepId);
      if (existing) {
        const sumQty = Number(existing.qty_per_person ?? 0) + Number(di.qty_per_person ?? 0);
        this.sql.exec("UPDATE dish_ingredients SET qty_per_person = ? WHERE id = ?", sumQty, existing.id);
        this.sql.exec("UPDATE OR IGNORE exclusions SET ingredient_id = ? WHERE ingredient_id = ?", existing.id, di.id);
        this.sql.exec("DELETE FROM exclusions WHERE ingredient_id = ?", di.id);
        this.sql.exec("DELETE FROM dish_ingredients WHERE id = ?", di.id);
      } else {
        this.sql.exec("UPDATE dish_ingredients SET item_id = ? WHERE id = ?", keepId, di.id);
      }
    }

    // 2. Fusionne les quantités manuelles, unités, état coché et source
    const keepUnit = String(keep.unit ?? "");
    const dupUnit = String(dup.unit ?? "");
    const unit = keepUnit || dupUnit;
    const keepQty = keep.quantity == null ? null : Number(keep.quantity);
    const dupQty = dup.quantity == null ? null : Number(dup.quantity);
    let quantity = keepQty;
    let perPerson = bool(keep.per_person);
    if (keepQty != null && dupQty != null && (!keepUnit || !dupUnit || keepUnit === dupUnit) && bool(keep.per_person) === bool(dup.per_person)) {
      quantity = keepQty + dupQty;
    } else if (keepQty == null && dupQty != null) {
      quantity = dupQty;
      perPerson = bool(dup.per_person);
    }
    const manual = bool(keep.manual) || bool(dup.manual) ? 1 : 0;
    const checked = bool(keep.checked) && bool(dup.checked) ? 1 : 0;
    const source = String(keep.source) === "courses" || String(dup.source) === "courses" ? "courses" : "placard";
    const category = isCategory(keep.category) && keep.category !== "autre" ? keep.category : catOf(dup);

    this.sql.exec(
      "UPDATE items SET unit = ?, quantity = ?, per_person = ?, manual = ?, checked = ?, source = ?, category = ? WHERE id = ?",
      unit, quantity, perPerson ? 1 : 0, manual, checked, source, category, keepId,
    );
    this.sql.exec("DELETE FROM items WHERE id = ?", dupId);
  }

  dedupeAllWeeks() {
    for (const w of this.q("SELECT id FROM weeks")) {
      const items = this.q("SELECT id, name FROM items WHERE week_id = ? ORDER BY created_at", w.id);
      const byKey = new Map<string, string>();
      for (const it of items) {
        const k = foodKey(String(it.name));
        const keepId = byKey.get(k);
        if (keepId) this.mergeItems(keepId, String(it.id));
        else byKey.set(k, String(it.id));
      }
    }
    // Déduplique aussi ingredient_memory
    const mems = this.q("SELECT * FROM ingredient_memory ORDER BY uses DESC, last_week DESC");
    const seenMem = new Set<string>();
    for (const m of mems) {
      const k = foodKey(String(m.name));
      if (seenMem.has(k)) this.sql.exec("DELETE FROM ingredient_memory WHERE name_key = ?", m.name_key);
      else seenMem.add(k);
    }
  }

  addColumn(table: string, col: string, def: string) {
    if (!this.q(`PRAGMA table_info(${table})`).some((c) => c.name === col)) {
      this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  }

  q(query: string, ...args: SqlStorageValue[]): Row[] {
    return this.sql.exec(query, ...args).toArray() as Row[];
  }
  one(query: string, ...args: SqlStorageValue[]): Row | undefined {
    return this.q(query, ...args)[0];
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    try {
      switch (`${req.method} ${url.pathname}`) {
        case "GET /ws": return this.openSocket(req);
        case "POST /api/auth/request": return await this.authRequest(req);
        case "POST /api/auth/status": return await this.authStatus(req);
        case "GET /api/data": {
          await this.member(req);
          return json(this.state(this.weekParam(url.searchParams.get("week"))));
        }
        case "GET /api/horizon": {
          await this.member(req);
          const base = this.weekParam(url.searchParams.get("week"));
          return json({ weeks: [0, 7, 14].map((n) => this.state(addDaysIso(base, n))) });
        }
        case "POST /api/plan/validate": return await this.validatePlan(req);
        case "POST /internal/friday": return await this.fridayRecap(false);
        case "POST /api/cron/friday": {
          const secret = (this.env.CRON_SECRET ?? "").trim();
          const auth = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
          if (!secret || !safeEqual(auth, secret)) return json({ error: "Non autorisé" }, 401);
          const force = url.searchParams.get("force") === "1";
          return await this.fridayRecap(force);
        }
        case "POST /api/data": {
          const dev = await this.member(req);
          const b = (await req.json()) as Body;
          const week = this.weekParam(b.week);
          this.ctx.storage.transactionSync(() => this.apply(this.ensureWeek(week), b, String(dev.name)));
          this.notifyFamily(week);
          for (const other of this.touchedWeeks) if (other !== week) this.notifyFamily(other);
          this.touchedWeeks = [];
          return json(this.state(week));
        }
        case "POST /telegram/webhook": return await this.telegram(req);
        case "GET /telegram/setup": return await this.setupWebhook(url);
        case "GET /": return json({ ok: true, service: "popote-api" });
        default: return json({ error: "Introuvable" }, 404);
      }
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      console.error(JSON.stringify({ level: "error", path: url.pathname, err: String(e) }));
      return json({ error: "Erreur serveur, réessayez." }, 500);
    }
  }

  /* ---------------- Appareils & accès (inchangé) ---------------- */
  async deviceByToken(token: unknown): Promise<Row | undefined> {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return undefined;
    return this.one("SELECT * FROM devices WHERE token_hash = ?", await sha256(token));
  }

  async member(req: Request) {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const dev = await this.deviceByToken(token);
    if (!dev || dev.status !== "approved") throw new Bad("Session expirée", 401);
    return dev;
  }

  async authRequest(req: Request) {
    const b = (await req.json().catch(() => ({}))) as Body;
    const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
    if (name.length < 1 || name.length > 40) throw new Bad("Saisissez un prénom (40 caractères max).");
    if (typeof b.token !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(b.token)) throw new Bad("Appareil non reconnu, rechargez la page.");
    const hash = await sha256(b.token);
    const existing = this.one("SELECT * FROM devices WHERE token_hash = ?", hash);
    const sameName = existing && nameKey(String(existing.name)) === nameKey(name);

    if (existing && sameName && existing.status === "approved") {
      this.sql.exec("UPDATE devices SET last_seen = ? WHERE id = ?", now(), existing.id);
      return json({ id: existing.id, status: "approved", name: existing.name });
    }
    if (existing && sameName && existing.status === "rejected") return json({ id: existing.id, status: "rejected" });
    if (existing && sameName && existing.status === "pending" && Date.now() - Date.parse(String(existing.created_at)) < 10 * 60_000) {
      return json({ id: existing.id, status: "pending" });
    }
    const recent = this.one("SELECT COUNT(*) AS n FROM devices WHERE status = 'pending' AND created_at > ?", new Date(Date.now() - 3600_000).toISOString());
    if (Number(recent?.n ?? 0) >= 20) throw new Bad("Trop de demandes en attente, réessayez plus tard.", 429);

    const id = existing ? String(existing.id) : uuid();
    if (existing) this.sql.exec("UPDATE devices SET name = ?, status = 'pending', created_at = ?, decided_at = NULL WHERE id = ?", name, now(), id);
    else this.sql.exec("INSERT INTO devices (id, name, token_hash, status, created_at) VALUES (?, ?, ?, 'pending', ?)", id, name, hash, now());

    if (!this.admin) throw new Bad("Veuillez patienter.", 503);
    const known = this.q("SELECT name FROM devices WHERE status = 'approved' AND id != ?", id).some((d) => nameKey(String(d.name)) === nameKey(name));
    const sent = await this.tg("sendMessage", {
      chat_id: this.admin,
      parse_mode: "HTML",
      text: `🍲 Nouvelle demande d'accès à Popote\n\n👤 Prénom : <b>${esc(name)}</b>\n📱 ${known ? "Déjà membre, se connecte depuis un nouvel appareil" : "Première connexion"}`,
      reply_markup: {
        inline_keyboard: [[
          { text: `✅ Accepter ${name}`.slice(0, 60), callback_data: `ok:${id}` },
          { text: `❌ Refuser ${name}`.slice(0, 60), callback_data: `no:${id}` },
        ]],
      },
    });
    if (!sent.ok) this.sql.exec("UPDATE devices SET created_at = ? WHERE id = ?", new Date(0).toISOString(), id);
    if (!sent.ok) throw new Bad("Veuillez patienter.", 502);
    return json({ id, status: "pending" });
  }

  async authStatus(req: Request) {
    const b = (await req.json().catch(() => ({}))) as Body;
    const dev = await this.deviceByToken(b.token);
    if (!dev) return json({ status: "unknown" });
    if (dev.status === "approved") this.sql.exec("UPDATE devices SET last_seen = ? WHERE id = ?", now(), dev.id);
    return json({ id: dev.id, status: dev.status, name: dev.name });
  }

  /* ---------------- Telegram ---------------- */
  async tg(method: string, body: Body): Promise<{ ok?: boolean; [k: string]: unknown }> {
    const res = await fetch(`${this.env.TELEGRAM_API_URL ?? "https://api.telegram.org"}/bot${this.botToken}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const out = (await res.json().catch(() => ({}))) as { ok?: boolean };
    if (!out.ok) console.error(JSON.stringify({ level: "error", component: "telegram", method, out }));
    return out;
  }

  webhookSecret() {
    return hmac(this.botToken, "popote-webhook").then((h) => h.slice(0, 48));
  }

  async setupWebhook(url: URL) {
    const hook = `${url.origin}/telegram/webhook`;
    const res = await this.tg("setWebhook", { url: hook, secret_token: await this.webhookSecret(), allowed_updates: ["message", "callback_query"] });
    return json({ webhook: hook, ok: res.ok === true, description: res.description ?? null });
  }

  parisNowParts() {
    const d = this.env.TEST_NOW ? new Date(this.env.TEST_NOW) : new Date();
    return Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Paris",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        weekday: "short",
        hour: "2-digit",
        hourCycle: "h23",
      }).formatToParts(d).map((p) => [p.type, p.value]),
    );
  }

  async telegram(req: Request) {
    if (!safeEqual(req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "", await this.webhookSecret())) return json({ error: "forbidden" }, 403);
    const update = (await req.json().catch(() => null)) as any;

    const msg = update?.message;
    if (msg?.text && /^\/(start|id)\b/.test(msg.text)) {
      const admin = this.admin;
      await this.tg("sendMessage", {
        chat_id: msg.chat.id,
        text: admin ? `Bonjour ! Identifiant de cette conversation : ${msg.chat.id}` : `Identifiant de cette conversation : ${msg.chat.id}\nEnregistrez-le comme TELEGRAM_ADMIN_CHAT_ID pour recevoir les demandes d'accès.`,
      });
      return json({ ok: true });
    }

    // « /recap » : récap de la semaine en cours (vendredi soir → jeudi)
    if (msg?.text && /^\/recap\b/.test(msg.text)) {
      const plan = (this.env.TELEGRAM_PLAN_CHAT_ID ?? "").trim();
      const allowed = [this.admin, plan].filter(Boolean);
      if (allowed.includes(String(msg.chat?.id)) || allowed.includes(String(msg.from?.id))) {
        const parts = this.parisNowParts();
        const todayIso = `${parts.year}-${parts.month}-${parts.day}`;
        const week = weekStartOf(new Date(`${todayIso}T12:00:00Z`));
        for (const text of Family.chunks(`📋 <b>Récap de la semaine</b>\n\n${this.weekReport(week)}`)) {
          await this.tg("sendMessage", { chat_id: msg.chat.id, parse_mode: "HTML", text });
        }
      }
      return json({ ok: true });
    }

    const cb = update?.callback_query;
    if (!cb?.data) return json({ ok: true });
    const admin = this.admin;
    if (String(cb.message?.chat?.id) !== admin && String(cb.from?.id) !== admin) {
      await this.tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Action réservée à l'administrateur." });
      return json({ ok: true });
    }
    const m = /^(ok|no):([0-9a-f-]{36})$/.exec(cb.data);
    if (!m) return json({ ok: true });
    const status = m[1] === "ok" ? "approved" : "rejected";
    const dev = this.one("SELECT id, name FROM devices WHERE id = ?", m[2]);
    if (!dev) {
      await this.tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Demande introuvable." });
      return json({ ok: true });
    }
    this.sql.exec("UPDATE devices SET status = ?, decided_at = ? WHERE id = ?", status, now(), dev.id);
    this.notifyDevice(String(dev.id), status);
    await this.tg("answerCallbackQuery", { callback_query_id: cb.id, text: status === "approved" ? "Accès accordé" : "Accès refusé" });
    if (cb.message) {
      await this.tg("editMessageText", {
        chat_id: cb.message.chat.id, message_id: cb.message.message_id, parse_mode: "HTML",
        text: `${status === "approved" ? "✅" : "❌"} <b>${esc(String(dev.name))}</b> : accès ${status === "approved" ? "accordé" : "refusé"}.`,
      });
    }
    return json({ ok: true });
  }

  /* ---------------- Temps réel (WebSocket Hibernation) ---------------- */
  openSocket(req: Request) {
    if (req.headers.get("Upgrade") !== "websocket") return json({ error: "WebSocket attendu" }, 426);
    const origin = (req.headers.get("Origin") ?? "").trim().toLowerCase();
    const allowed = this.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (origin && allowed.length && !allowed.includes(origin)) return json({ error: "forbidden" }, 403);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({});
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    let msg: Body;
    try { msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); } catch { return; }
    if (msg.type === "ping") return ws.send(JSON.stringify({ type: "pong" }));
    if (msg.type === "auth") {
      const dev = await this.deviceByToken(msg.token);
      if (!dev) { ws.send(JSON.stringify({ type: "status", status: "unknown" })); return ws.close(4001, "unknown"); }
      ws.serializeAttachment({ id: dev.id, status: dev.status });
      ws.send(JSON.stringify({ type: "status", status: dev.status }));
    }
  }

  webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code === 1005 ? 1000 : code); } catch { /* déjà fermé */ }
  }

  notifyFamily(week: string) {
    const data = JSON.stringify({ type: "change", week });
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as { status?: string } | null;
      if (a?.status === "approved") try { ws.send(data); } catch { /* socket fermée */ }
    }
  }

  notifyDevice(id: string, status: string) {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as { id?: string } | null;
      if (a?.id !== id) continue;
      ws.serializeAttachment({ id, status });
      try { ws.send(JSON.stringify({ type: "status", status })); } catch { /* socket fermée */ }
    }
  }

  /* ---------------- Données de la semaine (Vendredi soir → Jeudi) ---------------- */
  weekParam(v: unknown) {
    if (typeof v !== "string" || !isWeekStart(v)) throw new Bad("Semaine invalide (doit commencer un vendredi)");
    return v;
  }

  weekParamAny(v: unknown) {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Bad("Semaine invalide");
    return v;
  }

  ensureWeek(weekStart: string): Row {
    let week = this.one("SELECT * FROM weeks WHERE week_start = ?", weekStart);
    if (week) return week;
    const prev = this.one("SELECT default_people FROM weeks WHERE week_start < ? ORDER BY week_start DESC LIMIT 1", weekStart);
    const id = uuid();
    this.sql.exec("INSERT INTO weeks (id, week_start, default_people, configured) VALUES (?, ?, ?, 1)", id, weekStart, prev?.default_people ?? 4);
    for (let i = 0; i < 14; i++) {
      const day = i >> 1;
      const meal = i % 2 ? "dinner" : "lunch";
      // La semaine commence le vendredi soir : vendredi midi est inactif par défaut
      const active = day === 0 && meal === "lunch" ? 0 : 1;
      this.sql.exec("INSERT INTO slots (id, week_id, day, meal, active) VALUES (?, ?, ?, ?, ?)", uuid(), id, day, meal, active);
    }
    week = this.one("SELECT * FROM weeks WHERE id = ?", id)!;
    return week;
  }

  state(weekStart: string) {
    const w = this.ensureWeek(weekStart);
    const wid = String(w.id);
    const items = this.q("SELECT * FROM items WHERE week_id = ? ORDER BY created_at", wid).map((r) => ({
      ...r,
      per_person: bool(r.per_person),
      checked: bool(r.checked),
      manual: r.manual === undefined || r.manual === null ? true : bool(r.manual),
      category: catOf(r),
    }));
    const dishes = this.q("SELECT * FROM dishes WHERE week_id = ? ORDER BY created_at", wid);
    const ingredients = this.q(
      "SELECT di.* FROM dish_ingredients di JOIN dishes d ON d.id = di.dish_id WHERE d.week_id = ? ORDER BY di.rowid",
      wid,
    );
    const allMemory = this.q("SELECT * FROM ingredient_memory ORDER BY uses DESC, last_week DESC, name ASC LIMIT 300").map((r) => ({
      ...r,
      per_person: bool(r.per_person),
      qty_per_person: r.qty_per_person == null ? null : Number(r.qty_per_person),
      category: catOf(r),
    }));
    const present = new Set(items.map((i) => nameKey(String((i as unknown as Row).name))));
    const recents = allMemory.filter((r) => !present.has(String((r as unknown as Row).name_key)) && Number((r as unknown as Row).uses ?? 0) > 0).slice(0, 40);

    return {
      week: { ...w, configured: bool(w.configured) },
      slots: this.q("SELECT * FROM slots WHERE week_id = ? ORDER BY day, meal DESC", wid).map((r) => ({
        ...r,
        active: bool(r.active),
        people: r.people == null ? null : Number(r.people),
        guests: Number(r.guests ?? 0),
      })),
      attendance: this.q("SELECT a.slot_id, a.name_key, a.name FROM attendance a JOIN slots s ON s.id = a.slot_id WHERE s.week_id = ? ORDER BY a.name", wid),
      items,
      dishes,
      ingredients,
      recents,
      memory: allMemory,
      exclusions: this.q(
        `SELECT e.ingredient_id, e.name_key, e.name FROM exclusions e JOIN dish_ingredients di ON di.id = e.ingredient_id
         JOIN dishes d ON d.id = di.dish_id WHERE d.week_id = ? ORDER BY e.name`,
        wid,
      ),
      plan: [0, 7, 14].map((n) => this.planWeek(addDaysIso(weekStart, n))),
      staples: this.q("SELECT * FROM staples ORDER BY name"),
      library: this.library(weekStart),
      validated: this.validated(weekStart),
    };
  }

  /* ---------------- Validation & Cron Telegram ---------------- */
  validated(weekStart: string) {
    const r = this.one("SELECT value FROM meta WHERE key = ?", `validated_${weekStart}`);
    if (!r) return null;
    try { return JSON.parse(String(r.value)) as { by: string; at: string }; } catch { return null; }
  }

  /** Récapitulatif HTML Telegram d'une semaine unique (Lundi → Dimanche) : Planning puis Courses hors placard. */
  weekReport(weekStart: string): string {
    const st = this.state(weekStart) as unknown as WeekState;
    const needed = neededByItem(st);
    const visible = visibleWeekItems(st);
    const total = (i: WeekState["items"][number]) => {
      if (i.quantity != null && i.quantity > 0) return i.per_person ? i.quantity * st.week.default_people : i.quantity;
      return needed.get(i.id) ?? 0;
    };
    const active = st.slots.filter((s) => s.active);
    const plannedCount = st.dishes.filter((d) => d.slot_id && active.some((s) => s.id === d.slot_id)).length;
    const blocks: string[] = [];

    blocks.push([
      `🗓 <b>Semaine du ven. ${dayLabel(weekStart, 0)} soir au jeu. ${dayLabel(weekStart, 6)}</b>`,
      `<i>${plannedCount} plat${plannedCount > 1 ? "s" : ""} · ${active.length} créneau${active.length > 1 ? "x" : ""} actif${active.length > 1 ? "s" : ""}</i>`,
    ].join("\n"));

    // 1. Courses (Marché) uniquement pour cette semaine, hors placard
    const courses = visible.filter((i) => i.source === "courses" && !i.checked);
    blocks.push("🛒 <b>COURSES (MARCHÉ)</b>" + (courses.length ? "" : "\n<i>Rien à acheter cette semaine</i>"));
    for (const cat of CATEGORIES) {
      const list = courses.filter((i) => i.category === cat.id).sort((a, b) => a.name.localeCompare(b.name, "fr"));
      if (!list.length) continue;
      blocks.push([
        `${cat.tgIcon} <b>${cat.label}</b>`,
        ...list.map((i) => {
          const q = qtyText(total(i), i.unit);
          return `▫️ ${esc(i.name)}${q ? ` — <b>${q}</b>` : ""}`;
        }),
      ].join("\n"));
    }

    // 2. Planning de la semaine concernée uniquement (Vendredi soir → Jeudi)
    blocks.push("🍽 <b>PLANNING DE LA SEMAINE</b>" + (active.length ? "" : "\n<i>Aucun repas actif</i>"));
    for (let day = 0; day < 7; day++) {
      const meals = active
        .filter((x) => x.day === day)
        .sort((a, b) => (a.meal === "lunch" ? -1 : 1) - (b.meal === "lunch" ? -1 : 1));
      if (!meals.length) continue;
      const dayLines: string[] = [];
      for (const s of meals) {
        const h = headcount(st, s.id);
        const dishes = st.dishes.filter((x) => x.slot_id === s.id);
        const inner: string[] = [];
        for (const d of dishes) {
          const title = esc(dishTitle(st, d));
          const parts = st.ingredients
            .filter((i) => i.dish_id === d.id)
            .map((ing) => {
              const item = st.items.find((x) => x.id === ing.item_id);
              if (!item) return "";
              const q = ing.qty_per_person ? qtyText(ing.qty_per_person * ingredientPeople(st, d, ing.id), item.unit) : "";
              const sauf = excludedFor(st, d, ing.id);
              return `${esc(item.name)}${q ? ` <b>${q}</b>` : ""}${sauf.length ? ` <i>(sauf ${esc(sauf.join(", "))})</i>` : ""}`;
            })
            .filter(Boolean);
          inner.push(parts.length ? `<b>${title}</b>\n${parts.join(" · ")}` : `<b>${title}</b>`);
        }
        if (!dishes.length) inner.push("<i>Aucun plat assigné</i>");
        inner.push(`<i>👥 ${esc(eatersLabel(h))}</i>`);
        dayLines.push(
          `${s.meal === "lunch" ? "☀️" : "🌙"} <b>${MEALS[s.meal]}</b> · ${h.count} pers.`,
          `<blockquote>${inner.join("\n")}</blockquote>`,
        );
      }
      blocks.push([`<b>${dayName(weekStart, day).toUpperCase()} ${dayLabel(weekStart, day)}</b>`, ...dayLines].join("\n"));
    }

    return blocks.join("\n\n");
  }

  static chunks(text: string, max = 3900): string[] {
    const parts: string[] = [];
    let cur = "";
    for (const block of text.split("\n\n")) {
      if (cur && cur.length + block.length + 2 > max) { parts.push(cur); cur = ""; }
      cur = cur ? `${cur}\n\n${block}` : block.slice(0, max);
    }
    if (cur) parts.push(cur);
    return parts;
  }

  /**
   * Cron hebdomadaire : chaque vendredi à 16h00 (Europe/Paris).
   * Envoie UNIQUEMENT la semaine qui démarre ce vendredi soir (vendredi soir → jeudi).
   */
  async fridayRecap(force = false) {
    const parts = this.parisNowParts();
    if (!force && (parts.weekday !== "Fri" || parts.hour !== "16")) {
      return json({ skipped: "pas vendredi 16h00 à Paris", paris: `${parts.weekday} ${parts.year}-${parts.month}-${parts.day} ${parts.hour}h` });
    }
    const chat = (this.env.TELEGRAM_PLAN_CHAT_ID ?? "").trim() || this.admin;
    if (!chat || !this.botToken) return json({ skipped: "bot non configuré" });

    const todayIso = `${parts.year}-${parts.month}-${parts.day}`;
    // Ce vendredi ouvre la semaine à venir (vendredi soir → jeudi)
    const upcomingWeek = isWeekStart(todayIso) ? todayIso : weekStartOf(new Date(`${todayIso}T12:00:00Z`));
    const key = `friday_recap_${upcomingWeek}`;
    if (!force && this.one("SELECT key FROM meta WHERE key = ?", key)) {
      return json({ skipped: "déjà envoyé", week: upcomingWeek });
    }

    const header = `🔔 <b>Rappel du vendredi — Semaine à venir</b>`;
    let sent = 0;
    for (const text of Family.chunks(`${header}\n\n${this.weekReport(upcomingWeek)}`)) {
      if ((await this.tg("sendMessage", { chat_id: chat, parse_mode: "HTML", text })).ok) sent++;
    }
    if (sent > 0) {
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", key, now());
    }
    console.log(JSON.stringify({ level: "info", event: "friday_recap", todayIso, upcomingWeek, sent }));
    return json({ ok: sent > 0, week: upcomingWeek, sent });
  }

  /** Bouton « Valider et envoyer sur Telegram » : 1 semaine ou les 3 semaines du planning. */
  async validatePlan(req: Request) {
    const dev = await this.member(req);
    const b = (await req.json().catch(() => ({}))) as Body;
    const first = this.weekParam(b.week);
    const allThree = b.scope === "all";
    const chat = (this.env.TELEGRAM_PLAN_CHAT_ID ?? "").trim() || this.admin;
    if (!chat || !this.botToken) throw new Bad("Le bot Telegram n'est pas configuré.", 503);

    const weeks = allThree ? [0, 7, 14].map((n) => addDaysIso(first, n)) : [first];
    if (allThree) {
      const head = await this.tg("sendMessage", {
        chat_id: chat,
        parse_mode: "HTML",
        text: `✅ <b>Planning 3 semaines validé par ${esc(String(dev.name))}</b>\n<i>Du ven. ${dayLabel(first, 0)} au jeu. ${dayLabel(weeks[2], 6)}</i>`,
      });
      if (!head.ok) throw new Bad("Telegram n'a pas accepté le message, réessayez.", 502);
    }
    const at = now();
    for (const week of weeks) {
      const bodyText = allThree
        ? this.weekReport(week)
        : `✅ <b>Semaine validée par ${esc(String(dev.name))}</b>\n\n${this.weekReport(week)}`;
      for (const text of Family.chunks(bodyText)) {
        const r = await this.tg("sendMessage", { chat_id: chat, parse_mode: "HTML", text });
        if (!r.ok) throw new Bad("Telegram n'a pas accepté le message, réessayez.", 502);
      }
      this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", `validated_${week}`, JSON.stringify({ by: String(dev.name), at }));
      this.notifyFamily(week);
    }
    return json({ ok: true, weeks, validated: { by: String(dev.name), at } });
  }

  /* ---------------- Bibliothèque & helpers plats ---------------- */
  planWeek(weekStart: string) {
    const w = this.ensureWeek(weekStart);
    const slots = this.q("SELECT id, day, meal, active FROM slots WHERE week_id = ? ORDER BY day, meal DESC", w.id);
    const dishes = this.q("SELECT id, name, slot_id FROM dishes WHERE week_id = ? AND slot_id IS NOT NULL", w.id);
    return {
      week_start: weekStart,
      slots: slots.map((s) => ({
        id: s.id,
        day: s.day,
        meal: s.meal,
        active: bool(s.active),
        taken: dishes.filter((d) => d.slot_id === s.id).map((d) => this.dishLabel(String(d.id), String(d.name ?? ""))),
      })),
    };
  }

  dishLabel(dishId: string, storedName?: string) {
    if (storedName && storedName.trim()) return storedName.trim();
    const names = this.q("SELECT i.name FROM dish_ingredients di JOIN items i ON i.id = di.item_id WHERE di.dish_id = ? ORDER BY di.rowid", dishId).map((r) => String(r.name));
    return names.length ? names.join(", ") : "Plat sans nom";
  }

  library(current: string) {
    const out: { week_start: string; dishes: { id: string; day: number | null; meal: string | null; name: string; ingredients: Row[] }[] }[] = [];
    const weeks = this.q(
      `SELECT w.id, w.week_start FROM weeks w WHERE w.week_start != ? AND EXISTS (SELECT 1 FROM dishes d WHERE d.week_id = w.id)
       ORDER BY w.week_start DESC LIMIT 30`,
      current,
    );
    for (const w of weeks) {
      const dishes = this.q(
        `SELECT d.id, d.name, s.day, s.meal FROM dishes d LEFT JOIN slots s ON s.id = d.slot_id WHERE d.week_id = ?
         ORDER BY s.day IS NULL, s.day, s.meal DESC, d.created_at`,
        w.id,
      ).map((d) => {
        const ingredients = this.libraryIngredients(String(d.id));
        const label = this.dishLabel(String(d.id), String(d.name ?? ""));
        return {
          id: String(d.id),
          day: d.day == null ? null : Number(d.day),
          meal: d.meal == null ? null : String(d.meal),
          name: label,
          ingredients,
        };
      }).filter((d) => d.ingredients.length || d.name);
      if (dishes.length) out.push({ week_start: String(w.week_start), dishes });
    }
    return out;
  }

  libraryIngredients(dishId: string) {
    return this.q(
      `SELECT i.name, i.unit, i.source, i.category, di.qty_per_person FROM dish_ingredients di JOIN items i ON i.id = di.item_id
       WHERE di.dish_id = ? ORDER BY di.rowid`,
      dishId,
    ).map((r) => ({ ...r, name: String(r.name), category: catOf(r) }));
  }

  /* ---------------- Mémoire d'ingrédients & création de plats ---------------- */
  remember(
    weekStart: string,
    it: {
      name: string;
      source?: string;
      unit?: string;
      quantity?: number | null;
      qty_per_person?: number | null;
      per_person?: boolean;
      category?: Category;
      updateDefault?: boolean;
      bumpUses?: boolean;
    },
  ) {
    const key = nameKey(it.name);
    const existing = this.one("SELECT * FROM ingredient_memory WHERE name_key = ?", key);
    const cat = it.category ?? (existing ? catOf(existing) : guessCategory(it.name));
    const source = it.source ? sourceOf(it.source) : existing ? sourceOf(existing.source) : "courses";
    const unit = it.unit !== undefined && (it.unit !== "" || it.updateDefault) ? it.unit : String(existing?.unit ?? "");
    const existingQpp = existing?.qty_per_person == null ? null : Number(existing.qty_per_person);
    let qpp = existingQpp;
    if (it.qty_per_person !== undefined && it.qty_per_person !== null && it.qty_per_person > 0) {
      if (it.updateDefault || existingQpp == null || existingQpp === 0) qpp = it.qty_per_person;
    } else if (it.updateDefault && it.qty_per_person === null) {
      qpp = null;
    }
    const quantity = it.quantity !== undefined ? it.quantity : (existing?.quantity == null ? null : Number(existing.quantity));
    const perPerson = it.per_person !== undefined ? it.per_person : existing ? bool(existing.per_person) : true;
    const uses = Number(existing?.uses ?? 0) + (it.bumpUses === false ? 0 : 1);

    this.sql.exec(
      `INSERT INTO ingredient_memory (name_key, name, source, unit, quantity, qty_per_person, per_person, last_week, uses, category)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(name_key) DO UPDATE SET
         name = excluded.name,
         source = excluded.source,
         unit = excluded.unit,
         quantity = excluded.quantity,
         qty_per_person = excluded.qty_per_person,
         per_person = excluded.per_person,
         last_week = excluded.last_week,
         uses = excluded.uses,
         category = excluded.category`,
      key, it.name, source, unit, quantity, qpp, perPerson ? 1 : 0, weekStart, uses, cat,
    );

    // Synchronise aussi la table staples si l'ingrédient en fait partie et qu'on met à jour la valeur par défaut
    if (it.updateDefault && qpp != null) {
      this.sql.exec("UPDATE staples SET qty_per_person = ?, unit = ? WHERE name_key = ?", qpp, unit, key);
    }
  }

  createDish(wk: Row, slot: string | null, rawName: string, list: Body[]) {
    const label = rawName.trim() || list.map((g) => str(g.name)).join(", ").slice(0, 80);
    const dishId = uuid();
    this.sql.exec("INSERT INTO dishes (id, week_id, name, slot_id, created_at) VALUES (?, ?, ?, ?, ?)", dishId, wk.id, label, slot, now());
    for (const g of list) {
      const qty = num(g.qty_per_person) ?? 0;
      const itemId = this.dishItem(wk, g, qty);
      this.sql.exec(
        `INSERT INTO dish_ingredients (id, dish_id, item_id, qty_per_person) VALUES (?, ?, ?, ?)
         ON CONFLICT(dish_id, item_id) DO UPDATE SET qty_per_person = excluded.qty_per_person`,
        uuid(), dishId, itemId, qty,
      );
    }
    if (!this.touchedWeeks.includes(String(wk.week_start))) this.touchedWeeks.push(String(wk.week_start));
    return dishId;
  }

  dishItem(wk: Row, g: Body, qtyPerPerson = 0): string {
    const name = str(g.name);
    const key = nameKey(name);
    const fKey = foodKey(name);
    const unit = unitOf(g.unit);
    const saveDefault = g.save_default === true;
    const explicitCat = isCategory(g.category) ? g.category : undefined;
    const explicitSource = g.source === "courses" || g.source === "placard" ? g.source : undefined;
    const existing = this.q("SELECT id, source, unit, category FROM items WHERE week_id = ?", wk.id).find((i) => foodKey(String(i.name)) === fKey);

    if (existing) {
      const nextSource = explicitSource ?? String(existing.source);
      if (explicitSource && explicitSource !== String(existing.source)) {
        this.sql.exec("UPDATE items SET source = ? WHERE id = ?", explicitSource, existing.id);
      }
      if (nextSource === "courses") this.sql.exec("UPDATE items SET checked = 0 WHERE id = ?", existing.id);
      if (unit && (!String(existing.unit ?? "") || saveDefault)) this.sql.exec("UPDATE items SET unit = ? WHERE id = ?", unit, existing.id);
      if (explicitCat && (!String(existing.category ?? "") || saveDefault)) this.sql.exec("UPDATE items SET category = ? WHERE id = ?", explicitCat, existing.id);
      this.remember(String(wk.week_start), {
        name,
        source: nextSource,
        unit: unit || String(existing.unit ?? ""),
        qty_per_person: qtyPerPerson > 0 ? qtyPerPerson : undefined,
        category: explicitCat ?? catOf(existing),
        updateDefault: saveDefault,
      });
      return String(existing.id);
    }

    const mem = this.one("SELECT source, unit, category FROM ingredient_memory WHERE name_key = ?", key)
      ?? this.q("SELECT name, source, unit, category FROM ingredient_memory").find((m) => foodKey(String(m.name)) === fKey);
    const staple = this.one("SELECT theme, unit FROM staples WHERE name_key = ?", key);
    const defaultSource = explicitSource ?? (mem ? sourceOf(mem.source) : staple?.theme === "epice" ? "placard" : "courses");
    const finalUnit = unit || String(mem?.unit ?? staple?.unit ?? "");
    const finalCat = explicitCat ?? (mem ? catOf(mem) : guessCategory(name));
    const id = uuid();

    this.sql.exec(
      "INSERT INTO items (id, week_id, name, source, quantity, unit, per_person, manual, created_at, category) VALUES (?, ?, ?, ?, NULL, ?, 0, 0, ?, ?)",
      id, wk.id, name, defaultSource, finalUnit, now(), finalCat,
    );
    this.remember(String(wk.week_start), {
      name,
      source: defaultSource,
      unit: finalUnit,
      qty_per_person: qtyPerPerson > 0 ? qtyPerPerson : undefined,
      category: finalCat,
      updateDefault: saveDefault,
    });
    return id;
  }

  addItem(week: Row, b: Body): string {
    const name = str(b.name);
    const key = nameKey(name);
    const fKey = foodKey(name);
    const dup = this.q("SELECT id, name, unit, quantity, per_person, category FROM items WHERE week_id = ?", week.id).find((i) => foodKey(String(i.name)) === fKey);
    const qty = num(b.quantity);
    const unit = unitOf(b.unit);
    const perPerson = b.per_person === true || b.per_person === 1;
    const explicitCat = isCategory(b.category) ? b.category : undefined;
    const src = sourceOf(b.source);

    if (dup) {
      const f: Record<string, SqlStorageValue> = { manual: 1, checked: 0, source: src };
      const dupUnit = String(dup.unit ?? "");
      if (unit && !dupUnit) f.unit = unit;
      const dupQty = dup.quantity == null ? null : Number(dup.quantity);
      if (qty !== null) {
        if (dupQty !== null && (!dupUnit || !unit || dupUnit === unit) && bool(dup.per_person) === perPerson) {
          f.quantity = dupQty + qty;
        } else {
          f.quantity = qty;
          f.per_person = perPerson ? 1 : 0;
        }
      }
      if (explicitCat) f.category = explicitCat;
      this.patch("items", f, "id = ?", dup.id);
      this.remember(String(week.week_start), {
        name: String(dup.name),
        source: src,
        unit: unit || dupUnit,
        quantity: (f.quantity as number | null | undefined) ?? dupQty,
        qty_per_person: perPerson && qty ? qty : undefined,
        per_person: perPerson,
        category: explicitCat ?? catOf(dup),
        updateDefault: b.save_default === true || (perPerson && qty != null && qty > 0),
      });
      return String(dup.id);
    }

    const mem = this.one("SELECT category, unit FROM ingredient_memory WHERE name_key = ?", key);
    const finalCat = explicitCat ?? (mem ? catOf(mem) : guessCategory(name));
    const finalUnit = unit || String(mem?.unit ?? "");
    const id = uuid();
    this.sql.exec(
      "INSERT INTO items (id, week_id, name, source, quantity, unit, per_person, manual, created_at, category) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)",
      id, week.id, name, src, qty, finalUnit, perPerson ? 1 : 0, now(), finalCat,
    );
    this.remember(String(week.week_start), {
      name,
      source: src,
      unit: finalUnit,
      quantity: qty,
      qty_per_person: perPerson && qty ? qty : undefined,
      per_person: perPerson,
      category: finalCat,
      updateDefault: b.save_default === true || (perPerson && qty != null && qty > 0),
    });
    return id;
  }

  cleanupOrphanAutoItems(weekId: string) {
    this.sql.exec(
      `DELETE FROM items WHERE week_id = ? AND manual = 0 AND id NOT IN (SELECT item_id FROM dish_ingredients)`,
      weekId,
    );
  }

  patch(table: string, fields: Record<string, SqlStorageValue>, where: string, ...args: SqlStorageValue[]) {
    const keys = Object.keys(fields);
    if (!keys.length) return;
    this.sql.exec(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE ${where}`, ...keys.map((k) => fields[k]), ...args);
  }

  slotOf(v: unknown, w: string) {
    const s = this.one("SELECT id FROM slots WHERE id = ? AND week_id = ?", idOf(v), w);
    if (!s) throw new Bad("Créneau introuvable");
    return String(s.id);
  }

  setPresence(slotId: string, me: string, present: boolean) {
    if (present) this.sql.exec("INSERT OR IGNORE INTO attendance (slot_id, name_key, name) VALUES (?, ?, ?)", slotId, nameKey(me), me);
    else this.sql.exec("DELETE FROM attendance WHERE slot_id = ? AND name_key = ?", slotId, nameKey(me));
  }

  apply(week: Row, b: Body, me: string) {
    const w = String(week.id);
    switch (b.op) {
      case "attend.set":
        return this.setPresence(this.slotOf(b.slot_id, w), me, b.present === true);
      case "attend.all":
        for (const s of this.q("SELECT id FROM slots WHERE week_id = ? AND active = 1", w)) this.setPresence(String(s.id), me, b.present === true);
        return;
      case "week.update": {
        const f: Record<string, SqlStorageValue> = {};
        if (b.default_people !== undefined) f.default_people = peopleOf(b.default_people) ?? week.default_people;
        if (typeof b.configured === "boolean") f.configured = b.configured ? 1 : 0;
        return this.patch("weeks", f, "id = ?", w);
      }
      case "slots.preset":
        if (b.preset === "dinner") return this.sql.exec("UPDATE slots SET active = CASE meal WHEN 'dinner' THEN 1 ELSE 0 END WHERE week_id = ?", w);
        return this.sql.exec("UPDATE slots SET active = CASE WHEN day = 0 AND meal = 'lunch' THEN 0 ELSE 1 END WHERE week_id = ?", w);
      case "slot.update": {
        const f: Record<string, SqlStorageValue> = {};
        if (typeof b.active === "boolean") f.active = b.active ? 1 : 0;
        if ("people" in b) f.people = b.people === null ? null : peopleOf(b.people);
        if ("guests" in b) f.guests = Math.round(num(b.guests, 0, 30) ?? 0);
        return this.patch("slots", f, "id = ? AND week_id = ?", idOf(b.id), w);
      }
      case "item.add":
        return this.addItem(week, b);
      case "item.update": {
        const id = idOf(b.id);
        const f: Record<string, SqlStorageValue> = {};
        if (b.name !== undefined) f.name = str(b.name);
        if (b.source !== undefined) f.source = sourceOf(b.source);
        if ("quantity" in b) f.quantity = num(b.quantity);
        if (b.unit !== undefined) f.unit = unitOf(b.unit);
        if (typeof b.per_person === "boolean") f.per_person = b.per_person ? 1 : 0;
        if (typeof b.checked === "boolean") f.checked = b.checked ? 1 : 0;
        if (isCategory(b.category)) f.category = b.category;
        this.patch("items", f, "id = ? AND week_id = ?", id, w);
        // Si le renommage correspond à un autre article déjà présent dans la semaine, on les fusionne
        if (typeof f.name === "string") {
          const fk = foodKey(f.name);
          const same = this.q("SELECT id, name FROM items WHERE week_id = ? AND id != ?", w, id).find((r) => foodKey(String(r.name)) === fk);
          if (same) {
            this.mergeItems(String(same.id), id);
            return;
          }
        }
        const it = this.one("SELECT * FROM items WHERE id = ?", id);
        if (!it) return;
        // Mémorise systématiquement tout changement de nom, catégorie, source, unité ou quantité
        if ("name" in f || "unit" in f || "quantity" in f || "category" in f || "source" in f || "per_person" in f) {
          const isPer = bool(it.per_person);
          const qVal = it.quantity == null ? null : Number(it.quantity);
          this.remember(String(week.week_start), {
            name: String(it.name),
            source: String(it.source),
            unit: String(it.unit ?? ""),
            quantity: qVal,
            qty_per_person: isPer && qVal ? qVal : undefined,
            per_person: isPer,
            category: catOf(it),
            updateDefault: b.save_default === true || "category" in f || "unit" in f || (isPer && qVal != null && qVal > 0),
            bumpUses: false,
          });
        }
        return;
      }
      case "item.delete": {
        const id = idOf(b.id);
        if (!this.one("SELECT id FROM items WHERE id = ? AND week_id = ?", id, w)) return;
        this.sql.exec("DELETE FROM exclusions WHERE ingredient_id IN (SELECT id FROM dish_ingredients WHERE item_id = ?)", id);
        this.sql.exec("DELETE FROM dish_ingredients WHERE item_id = ?", id);
        return this.sql.exec("DELETE FROM items WHERE id = ?", id);
      }
      case "items.uncheckAll":
        return this.sql.exec("UPDATE items SET checked = 0 WHERE week_id = ?", w);
      case "recent.add": {
        const r = this.one("SELECT * FROM ingredient_memory WHERE name_key = ?", str(b.name_key));
        if (!r) throw new Bad("Ingrédient introuvable");
        return this.addItem(week, {
          name: r.name,
          source: r.source,
          unit: r.unit,
          quantity: r.quantity ?? r.qty_per_person,
          per_person: r.quantity != null ? bool(r.per_person) : r.qty_per_person != null,
          category: catOf(r),
        });
      }
      case "recent.forget":
        return this.sql.exec("DELETE FROM ingredient_memory WHERE name_key = ?", str(b.name_key));
      case "memory.update": {
        const name = str(b.name);
        const qpp = num(b.qty_per_person);
        const unit = unitOf(b.unit);
        const cat = isCategory(b.category) ? b.category : undefined;
        const src = b.source ? sourceOf(b.source) : undefined;
        this.remember(String(week.week_start), {
          name,
          unit,
          qty_per_person: qpp,
          category: cat,
          source: src,
          updateDefault: true,
          bumpUses: false,
        });
        return;
      }
      case "dish.create": {
        const list = Array.isArray(b.ingredients) ? (b.ingredients as Body[]).slice(0, 40) : [];
        const rawName = optStr(b.name);
        if (!rawName && !list.length) throw new Bad("Donnez un nom ou ajoutez un ingrédient");
        if (b.slot_id) {
          const slot = this.slotOf(b.slot_id, w);
          this.createDish(week, slot, rawName, list);
          return;
        }
        const targets = Array.isArray(b.targets) ? (b.targets as Body[]).slice(0, 42) : [];
        if (targets.length) {
          const allowed = [0, 7, 14].map((n) => addDaysIso(String(week.week_start), n));
          for (const t of targets) {
            const ws = this.weekParam(t.week);
            if (!allowed.includes(ws)) throw new Bad("Semaine hors plage");
            const wk = this.ensureWeek(ws);
            const s = this.one("SELECT id FROM slots WHERE week_id = ? AND day = ? AND meal = ?", wk.id, Number(t.day), t.meal === "lunch" ? "lunch" : "dinner");
            if (!s) throw new Bad("Repas introuvable");
            this.createDish(wk, String(s.id), rawName, list);
          }
          return;
        }
        this.createDish(week, null, rawName, list);
        return;
      }
      case "dish.duplicate": {
        const slot = b.slot_id ? this.slotOf(b.slot_id, w) : null;
        if (b.id) {
          const srcDish = this.one("SELECT id, name FROM dishes WHERE id = ?", idOf(b.id));
          if (!srcDish) throw new Bad("Plat introuvable");
          const list = this.libraryIngredients(String(srcDish.id)) as unknown as Body[];
          this.createDish(week, slot, optStr(b.name) || String(srcDish.name ?? ""), list);
          return;
        }
        const list = Array.isArray(b.ingredients) ? (b.ingredients as Body[]).slice(0, 40) : [];
        this.createDish(week, slot, optStr(b.name), list);
        return;
      }
      case "week.copy": {
        const from = this.one("SELECT * FROM weeks WHERE week_start = ?", this.weekParamAny(b.from));
        if (!from) throw new Bad("Semaine source introuvable");
        const ws = this.weekParam(b.to);
        if (String(from.week_start) === ws) throw new Bad("Choisissez une semaine différente");
        const to = this.ensureWeek(ws);
        const dishes = this.q(
          "SELECT d.id, d.name, s.day, s.meal FROM dishes d LEFT JOIN slots s ON s.id = d.slot_id WHERE d.week_id = ? ORDER BY d.created_at",
          from.id,
        );
        for (const d of dishes) {
          const list = this.libraryIngredients(String(d.id)) as unknown as Body[];
          if (!list.length && !d.name) continue;
          let slot: string | null = null;
          if (d.day != null) {
            const wd = weekdayOf(String(from.week_start), Number(d.day));
            const day = [0, 1, 2, 3, 4, 5, 6].find((i) => weekdayOf(ws, i) === wd)!;
            const s = this.one("SELECT id, active FROM slots WHERE week_id = ? AND day = ? AND meal = ?", to.id, day, String(d.meal));
            if (s) {
              if (!bool(s.active)) this.sql.exec("UPDATE slots SET active = 1 WHERE id = ?", s.id);
              slot = String(s.id);
            }
          }
          this.createDish(to, slot, String(d.name ?? ""), list);
        }
        return;
      }
      case "staple.add": {
        const name = str(b.name, 60);
        const unit = unitOf(b.unit);
        const qpp = num(b.qty_per_person) ?? 0;
        const cat = isCategory(b.category) ? b.category : guessCategory(name);
        this.sql.exec(
          `INSERT INTO staples (name_key, name, theme, unit, qty_per_person) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(name_key) DO UPDATE SET name = excluded.name, theme = excluded.theme, unit = excluded.unit, qty_per_person = excluded.qty_per_person`,
          nameKey(name), name, isTheme(b.theme) ? b.theme : "proteine", unit, qpp,
        );
        this.remember(String(week.week_start), {
          name,
          unit,
          qty_per_person: qpp > 0 ? qpp : null,
          category: cat,
          updateDefault: true,
          bumpUses: false,
        });
        return;
      }
      case "staple.delete":
        return this.sql.exec("DELETE FROM staples WHERE name_key = ?", str(b.name_key));
      case "ing.exclude": {
        const ing = this.one("SELECT di.id FROM dish_ingredients di JOIN dishes d ON d.id = di.dish_id WHERE di.id = ? AND d.week_id = ?", idOf(b.id), w);
        if (!ing) throw new Bad("Ingrédient introuvable");
        if (b.excluded === true) this.sql.exec("INSERT OR IGNORE INTO exclusions (ingredient_id, name_key, name) VALUES (?, ?, ?)", ing.id, nameKey(me), me);
        else this.sql.exec("DELETE FROM exclusions WHERE ingredient_id = ? AND name_key = ?", ing.id, nameKey(me));
        return;
      }
      case "dish.add": {
        const slot = b.slot_id ? this.slotOf(b.slot_id, w) : null;
        return this.sql.exec("INSERT INTO dishes (id, week_id, name, slot_id, created_at) VALUES (?, ?, ?, ?, ?)", uuid(), w, str(b.name), slot, now());
      }
      case "dish.update": {
        const f: Record<string, SqlStorageValue> = {};
        if (b.name !== undefined) f.name = str(b.name);
        if ("slot_id" in b) {
          const slot = b.slot_id ? this.slotOf(b.slot_id, w) : null;
          f.slot_id = slot;
        }
        return this.patch("dishes", f, "id = ? AND week_id = ?", idOf(b.id), w);
      }
      case "dish.delete": {
        const id = idOf(b.id);
        if (!this.one("SELECT id FROM dishes WHERE id = ? AND week_id = ?", id, w)) return;
        this.sql.exec("DELETE FROM exclusions WHERE ingredient_id IN (SELECT id FROM dish_ingredients WHERE dish_id = ?)", id);
        this.sql.exec("DELETE FROM dish_ingredients WHERE dish_id = ?", id);
        this.sql.exec("DELETE FROM dishes WHERE id = ?", id);
        this.cleanupOrphanAutoItems(w);
        return;
      }
      case "ing.set": {
        const dish = this.one("SELECT id FROM dishes WHERE id = ? AND week_id = ?", idOf(b.dish_id), w);
        if (!dish) throw new Bad("Plat introuvable");
        const qty = num(b.qty_per_person) ?? 0;
        const saveDefault = b.save_default === true;
        let itemId: string;
        if (b.item_id) {
          const it = this.one("SELECT id, name, unit, category FROM items WHERE id = ? AND week_id = ?", idOf(b.item_id), w);
          if (!it) throw new Bad("Ingrédient introuvable");
          itemId = String(it.id);
          const nextUnit = b.unit !== undefined ? unitOf(b.unit) : String(it.unit ?? "");
          if (b.unit !== undefined && nextUnit !== String(it.unit ?? "")) {
            this.sql.exec("UPDATE items SET unit = ? WHERE id = ?", nextUnit, itemId);
          }
          this.remember(String(week.week_start), {
            name: String(it.name),
            unit: nextUnit,
            qty_per_person: qty > 0 ? qty : undefined,
            category: catOf(it),
            updateDefault: saveDefault,
            bumpUses: false,
          });
        } else {
          itemId = this.dishItem(week, b, qty);
        }
        return this.sql.exec(
          `INSERT INTO dish_ingredients (id, dish_id, item_id, qty_per_person) VALUES (?, ?, ?, ?)
           ON CONFLICT(dish_id, item_id) DO UPDATE SET qty_per_person = excluded.qty_per_person`,
          uuid(), dish.id, itemId, qty,
        );
      }
      case "ing.delete": {
        const ing = this.one("SELECT di.id FROM dish_ingredients di JOIN dishes d ON d.id = di.dish_id WHERE di.id = ? AND d.week_id = ?", idOf(b.id), w);
        if (!ing) throw new Bad("Ingrédient introuvable");
        this.sql.exec("DELETE FROM exclusions WHERE ingredient_id = ?", ing.id);
        this.sql.exec("DELETE FROM dish_ingredients WHERE id = ?", ing.id);
        this.cleanupOrphanAutoItems(w);
        return;
      }
      default:
        throw new Bad("Action inconnue");
    }
  }
}
