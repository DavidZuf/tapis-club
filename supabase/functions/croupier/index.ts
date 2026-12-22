// Gégé, le croupier de Tapis Club.
// Il est le seul à connaître le paquet : il mélange, distribue, révèle le board et paie les pots.
// Le site lui envoie : sit, stand, start, act, tick, abort.
import { createClient } from "npm:@supabase/supabase-js@2";
import { Poker } from "../_shared/poker.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const j = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const rid = () => crypto.randomUUID().slice(0, 12);
const TURN_MS = 30000; // temps de base par décision
const BANK_MS = 60000; // time bank par joueur et par partie
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

type Players = Record<string, { uid?: string; name?: string }>;
type Res = { t?: any; error?: string; after?: () => Promise<void> };

/* ---------- les répliques de Gégé ---------- */
const INTRO = [
  "Les cartes sont mélangées. Personne n'a triché, j'ai regardé.",
  "Nouvelle main. Respirez, ce n'est que de l'argent imaginaire.",
  "Je distribue. Évitez de pleurer sur le tapis, il est neuf.",
  "Allez messieurs, on se concentre.",
];
function say(t: any, line: string) {
  t.log = (t.log || []).concat("Gégé : " + line).slice(-14);
  t.gege = { line, at: Date.now() };
}

/* ---------- calculs du palmarès utiles à la table ---------- */
async function beltHolder(): Promise<string | null> {
  const { data } = await sb.from("docs").select("data").eq("collection", "nights");
  const nights = (data || []).map((r: any) => r.data).sort((a: any, b: any) =>
    String(a.date).localeCompare(String(b.date)) || (a.created || 0) - (b.created || 0));
  let holder: string | null = null;
  for (const n of nights) {
    const net = Object.entries(n.entries || {}).map(([s, e]: any) => [s, (+e.out || 0) - (+e.in || 0)] as [string, number]);
    if (!net.length) continue;
    net.sort((a, b) => b[1] - a[1]);
    holder = net[0][0];
  }
  return holder;
}
async function topVote(): Promise<string | null> {
  const { data } = await sb.from("docs").select("data").eq("path", "votes/online").maybeSingle();
  const tally: Record<string, number> = {};
  Object.values((data?.data as any)?.v || {}).forEach((c: any) => (tally[c] = (tally[c] || 0) + 1));
  const e = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  return e.length ? e[0][0] : null;
}

/* ---------- distribution ---------- */
function deal(t: any, players: Players): Res {
  const d = Poker.deck();
  const r = Poker.newHand(t, d);
  const nt = r.t;
  nt.hands = nt.hands || {};
  nt.hand.players.forEach((p: string) => (nt.hands[p] = (nt.hands[p] || 0) + 1));
  if (Math.random() < 0.35) say(nt, pick(INTRO));
  const secret = { deck: d, hole: r.hole };
  const res = auto(nt, secret);
  const after = async () => {
    await sb.from("secret_hand").upsert({ id: 1, hand_no: nt.handNo, deck: d, hole: r.hole });
    const rows = nt.hand.players.map((p: string) => ({ slot: p, uid: players[p]?.uid || null, hand_no: nt.handNo, cards: r.hole[p] }));
    await sb.from("hole_cards").upsert(rows);
    if (res.after) await res.after();
  };
  return { t: res.t, after };
}

/* Gégé révèle ce qui doit l'être, paie, commente */
function auto(t: any, secret: { deck: string[]; hole: Record<string, string[]> }): Res {
  const h = t.hand;
  const outBefore = (t.out || []).length;
  if (h && h.need && ["flop", "turn", "river", "showdown"].includes(h.need)) {
    if (Poker.isRunout(h)) {
      // tapis suivi : on retourne d'abord les cartes, puis une rue par réveil (environ 1,8 s)
      if (!h.runout) { t = Poker.revealAll(t, secret.hole).t; say(t, pick(["TAPIS ! Cartes sur table.", "Tapis suivi. On retourne tout.", "C'est l'heure de vérité, messieurs."])); return { t }; }
      t = Poker.advance(t, secret.deck, secret.hole, true).t;
      if (t.hand) t.hand.runAt = Date.now();
    } else t = Poker.advance(t, secret.deck, secret.hole).t;
  }
  return comment(t, secret, outBefore);
}
function comment(t: any, secret: { hole: Record<string, string[]> } | null, outBefore: number): Res {
  const h = t.hand;
  if (h && h.result && !h.commented) {
    h.commented = true;
    const w = h.result.winners[0];
    const shown = Object.keys(h.shown || {}).length;
    if (!shown) say(t, `${w.p} ramasse ${w.a} sans montrer. On ne saura jamais.`);
    else {
      const hole = secret?.hole?.[w.p];
      const ranks = hole ? hole.map((c) => c[0]).sort().join("") : "";
      if (ranks === "27" && hole && hole[0][1] !== hole[1][1]) say(t, `${w.p} GAGNE AVEC 7-2. Je démissionne.`);
      else say(t, `${w.p} gagne ${w.a} avec ${w.hand || "la meilleure main"}.`);
    }
  }
  const newOut = (t.out || []).slice(outBefore);
  newOut.forEach((v: string) => {
    const by = t.elimBy?.[v];
    if (v === t.champion && by) say(t, `LA PRIME EST TOMBÉE ! ${by} vient de sortir le champion ${v}.`);
    else say(t, `${v} quitte la table. Merci pour les jetons.`);
  });
  if (t.status === "finished" && !t.saved) {
    t.saved = true;
    say(t, `${t.winner} remporte la partie. Le reste, à la vaisselle.`);
    const snap = clone(t);
    return { t, after: () => saveResults(snap) };
  }
  return { t };
}
async function saveResults(t: any) {
  const ranking = [t.winner].concat((t.out || []).slice().reverse()).filter((s: string, i: number, a: string[]) => s && a.indexOf(s) === i);
  const pts: Record<string, number> = {};
  const scale = [10, 6, 4, 2];
  ranking.forEach((s: string, i: number) => (pts[s] = scale[i] || 1));
  if (t.champion && t.elimBy?.[t.champion]) {
    const k = t.elimBy[t.champion];
    pts[k] = (pts[k] || 0) + 5;
    if (k === t.challenger) pts[k] += 5;
  }
  const id = rid();
  await sb.from("docs").insert({
    path: "onlineResults/" + id, collection: "onlineResults",
    data: { id, date: today(), created: Date.now(), ranking, points: pts, elimBy: t.elimBy || {}, champion: t.champion || null,
      challenger: t.challenger || null, stats: t.stats || {}, hands: t.hands || {}, low: t.low || {} },
  });
  await sb.from("docs").upsert({ path: "votes/online", collection: "votes", data: { v: {} }, updated_at: new Date().toISOString() });
}
async function loadSecret(handNo: number) {
  const { data } = await sb.from("secret_hand").select("*").eq("id", 1).maybeSingle();
  if (!data || data.hand_no !== handNo) return null;
  return { deck: data.deck as string[], hole: data.hole as Record<string, string[]> };
}

/* ---------- les ordres ---------- */
async function handle(cur: any, me: string, body: any, players: Players): Promise<Res> {
  const op = body?.op;
  const now = Date.now();
  if (op === "sit") {
    if (cur && cur.status === "playing") {
      // On peut prendre sa place pendant la partie : on joue à partir de la main suivante.
      if (cur.seats.includes(me)) return {};
      if (cur.seats.length >= 9) return { error: "Table pleine" };
      const t = clone(cur);
      t.seats.push(me);
      t.stacks = Object.assign({}, t.stacks, { [me]: t.startStack || 1000 });
      t.bank = Object.assign({}, t.bank, { [me]: BANK_MS });
      t.joined = Object.assign({}, t.joined, { [me]: t.handNo || 0 });
      const who = players[me]?.name || me;
      say(t, pick([`${who} s'installe. Il joue à la prochaine main.`, `Place pour ${who}. Jetons sur la table, cartes à la prochaine.`, `${who} prend un siège. Ça va saigner.`]));
      return { t };
    }
    const t = cur && cur.status === "lobby" ? clone(cur) : { status: "lobby", seats: [], startStack: 1000, every: 10 };
    if (t.seats.includes(me)) return {};
    if (t.seats.length >= 9) return { error: "Table pleine" };
    t.seats.push(me);
    return { t };
  }
  if (op === "stand") {
    if (!cur || cur.status !== "lobby") return {};
    const t = clone(cur);
    t.seats = t.seats.filter((s: string) => s !== me);
    return { t };
  }
  if (op === "rematch") {
    if (!cur) return { error: "Pas de partie" };
    if (cur.status === "playing") return {};
    if (cur.status === "finished") {
      const seats = (cur.seats || []).filter((s: string) => players[s]);
      if (!seats.includes(me)) seats.push(me);
      const lobby = { status: "lobby", seats, startStack: 1000, every: 10 };
      const r = await handle(lobby, me, { op: "start" }, players);
      if (r.t) say(r.t, pick(["Revanche ! Les mêmes, on recommence.", "On remet ça. Le perdant paie sa tournée.", `Revanche demandée par ${me}. Courage.`]));
      return r;
    }
    return handle(cur, me, { op: "start" }, players);
  }
  if (op === "start") {
    if (!cur || cur.status !== "lobby") return { error: "Personne n'est assis" };
    if (!cur.seats.includes(me)) return { error: "Assieds-toi d'abord" };
    if (cur.seats.length < 2) return { error: "Il faut au moins deux joueurs" };
    const holder = await beltHolder();
    const t = Object.assign(clone(cur), {
      status: "playing", stacks: Object.fromEntries(cur.seats.map((s: string) => [s, cur.startStack || 1000])),
      handNo: 0, out: [], elimBy: {}, stats: { allins: {}, folds: {} }, hands: {}, low: {}, log: [],
      champion: holder && cur.seats.includes(holder) ? holder : null, challenger: await topVote(),
      bank: Object.fromEntries(cur.seats.map((s: string) => [s, BANK_MS])), turnMs: TURN_MS, history: [], seq: 0,
      hand: null, button: null, saved: false, started: now, dealer: "gege",
    });
    say(t, t.champion ? `Bienvenue. Il y a une prime sur la tête de ${t.champion}.` : "Bienvenue au Tapis Club. Bonne chance, vous en aurez besoin.");
    return deal(t, players);
  }
  if (op === "act") {
    if (!cur || cur.status !== "playing" || !cur.hand) return { error: "Pas de partie en cours" };
    if (body.seq != null && Number(body.seq) !== (cur.seq || 0)) return { error: "La situation a changé, rejoue ton coup" };
    const allinBefore = !!cur.hand.allin?.[me];
    const r = Poker.act(cur, me, String(body.action), Number(body.amount) || 0);
    if (r.err) return { error: r.err };
    let t = r.t;
    t.bank = t.bank || {};
    const over = Math.max(0, now - (cur.hand.turnAt || now) - (cur.turnMs || TURN_MS));
    if (over > 0) t.bank[me] = Math.max(0, (t.bank[me] ?? BANK_MS) - over);
    if (!allinBefore && t.hand.allin?.[me] && Math.random() < 0.6) say(t, pick([`${me} pousse tout. Courage ou inconscience ?`, `${me} fait tapis. Je sens la sueur d'ici.`]));
    if (t.hand.need && t.hand.need !== "deal") {
      const secret = await loadSecret(t.handNo);
      if (!secret) return { error: "Gégé a perdu son paquet, relancez la partie" };
      return auto(t, secret);
    }
    return comment(t, null, (cur.out || []).length);
  }
  if (op === "tick") {
    if (!cur || cur.status !== "playing") return {};
    const h = cur.hand;
    if (!h || (h.need === "deal" && now - (h.doneAt || 0) >= 4500)) return deal(clone(cur), players);
    if (h.runout && h.need && h.need !== "deal" && now - (h.runAt || 0) >= 1700) {
      const secret = await loadSecret(cur.handNo);
      if (secret) return auto(clone(cur), secret);
    }
    const limit = (cur.turnMs || TURN_MS) + ((cur.bank || {})[h.toAct] ?? BANK_MS) + 1500;
    if (h.toAct && !h.need && now - (h.turnAt || 0) > limit) {
      const p = h.toAct;
      const r = Poker.act(cur, p, "fold");
      if (r.err) return {};
      const t = r.t;
      t.bank = t.bank || {};
      t.bank[p] = 0;
      say(t, `${p} dort. Je le couche.`);
      if (t.hand.need && t.hand.need !== "deal") {
        const secret = await loadSecret(t.handNo);
        if (secret) return auto(t, secret);
      }
      return comment(t, null, (cur.out || []).length);
    }
    return {};
  }
  if (op === "show") {
    const h = cur?.hand;
    if (!h || h.phase !== "done" || !h.result) return { error: "Rien à montrer" };
    if (!h.result.winners.some((w: any) => w.p === me)) return { error: "Seul le gagnant peut montrer" };
    if (h.shown?.[me]) return {};
    const secret = await loadSecret(cur.handNo);
    if (!secret?.hole?.[me]) return { error: "Trop tard" };
    const t = clone(cur);
    t.hand.shown = Object.assign({}, t.hand.shown, { [me]: secret.hole[me] });
    const last = (t.history || [])[t.history.length - 1];
    if (last && last.no === t.handNo) last.shown = Object.assign({}, last.shown, { [me]: secret.hole[me] });
    say(t, pick([`${me} montre ses cartes. Respect.`, `${me} montre : c'était pas du bluff.`, `${me} retourne ses cartes, la table est en PLS.`]));
    t.seq = (t.seq || 0) + 1;
    return { t };
  }
  if (op === "abort") {
    if (!cur) return {};
    return { t: { status: "lobby", seats: cur.seats || [], startStack: 1000, every: 10 } };
  }
  return { error: "Ordre inconnu" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await sb.auth.getUser(jwt);
    if (!user) return j({ error: "Non connecté" }, 401);
    const { data: pl } = await sb.from("docs").select("path,data").eq("collection", "players");
    const players: Players = Object.fromEntries((pl || []).map((r: any) => [r.path.split("/")[1], r.data]));
    const me = Object.keys(players).find((s) => players[s].uid === user.id || (Array.isArray((players[s] as any).uids) && (players[s] as any).uids.includes(user.id)));
    if (!me) return j({ error: "Tu n'es pas membre du club" }, 403);
    const body = await req.json().catch(() => ({}));
    for (let attempt = 0; attempt < 4; attempt++) {
      const { data: row } = await sb.from("docs").select("data").eq("path", "online/table").maybeSingle();
      const cur = row?.data || null;
      const v = cur?.version || 0;
      const res = await handle(cur, me, body, players);
      if (res.error) return j({ error: res.error }, 400);
      if (!res.t) return j({ ok: true });
      res.t.version = v + 1;
      res.t.updated = Date.now();
      let ok = false;
      if (!row) {
        const { error } = await sb.from("docs").insert({ path: "online/table", collection: "online", data: res.t });
        ok = !error;
      } else {
        let q = sb.from("docs").update({ data: res.t, updated_at: new Date().toISOString() }).eq("path", "online/table");
        q = v ? q.eq("data->>version", String(v)) : q.is("data->>version", null);
        const { data: upd } = await q.select("path");
        ok = !!upd && upd.length > 0;
      }
      if (ok) {
        if (res.after) await res.after();
        return j({ ok: true });
      }
    }
    return j({ error: "La table est occupée, réessaie" }, 409);
  } catch (e) {
    return j({ error: String((e as Error)?.message || e) }, 500);
  }
});
