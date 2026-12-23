// Notifications sur le téléphone (Web Push).
// - op "key"  : renvoie la clé publique (créée au premier appel, gardée côté serveur).
// - op "send" : envoie une notification aux membres abonnés pour un événement du club
//   (nouveau message, partie en ligne lancée, soirée lancée). Le contenu est relu en base,
//   jamais pris du message du site.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const j = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const URL_ = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// Les clés VAPID vivent dans la table secret_hand (aucun accès depuis le site), ligne 99.
const KEY_ROW = 99;
async function keys() {
  const { data } = await admin.from("secret_hand").select("deck").eq("id", KEY_ROW).maybeSingle();
  if (data?.deck?.publicKey) return data.deck as { publicKey: string; privateKey: string; last?: Record<string, number> };
  const k = webpush.generateVAPIDKeys();
  await admin.from("secret_hand").upsert({ id: KEY_ROW, hand_no: 0, deck: { ...k, last: {} }, hole: {} });
  return { ...k, last: {} };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const auth = req.headers.get("Authorization") || "";
    const user = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: me } = await user.rpc("my_slot");
    if (!me) return j({ error: "membres seulement" }, 403);
    const body = await req.json();
    const K = await keys();
    if (body.op === "key") return j({ key: K.publicKey });
    if (body.op !== "send") return j({ error: "op" }, 400);

    const { data: ps } = await admin.from("docs").select("path,data").like("path", "players/%");
    const nm: Record<string, string> = {};
    (ps || []).forEach((p: any) => (nm[p.path.split("/")[1]] = p.data?.pseudo || p.data?.name || p.path.split("/")[1]));
    const who = (s: string) => nm[s] || s;

    let msg: { title: string; body: string; url: string; tag: string } | null = null;
    let skip: (s: string) => boolean = (s) => s === me;
    let gap = 0; // anti-spam en secondes par type d'événement
    if (body.type === "chat") {
      const id = String(body.id || "").slice(0, 40);
      const { data } = await admin.from("docs").select("data").eq("path", "chat/" + id).maybeSingle();
      const m = data?.data;
      if (!m || m.by !== me || Date.now() - (m.at || 0) > 120000) return j({ sent: 0 });
      msg = { title: who(m.by), body: String(m.text).slice(0, 180), url: "/#chat", tag: "tapis-chat" };
    } else if (body.type === "game") {
      const { data } = await admin.from("docs").select("data").eq("path", "online/table").maybeSingle();
      const t = data?.data;
      if (!t || t.status !== "playing") return j({ sent: 0 });
      const seats: string[] = t.seats || [];
      skip = (s) => seats.includes(s);
      msg = { title: "Partie en ligne lancée", body: `${seats.map(who).join(", ")} sont à la table. Viens prendre ta place.`, url: "/#enligne", tag: "tapis-game" };
      gap = 600;
    } else if (body.type === "night") {
      const { data } = await admin.from("docs").select("data").eq("path", "live/night").maybeSingle();
      const L = data?.data;
      if (!L || !L.players) return j({ sent: 0 });
      msg = { title: "La soirée commence", body: `${L.host ? "Chez " + who(L.host) + " · " : ""}${Object.keys(L.players).length} joueurs, cave à ${L.buyIn} €.`, url: "/#live", tag: "tapis-night" };
      gap = 1800;
    } else return j({ error: "type" }, 400);

    if (gap) {
      const last = (K.last || {})[body.type] || 0;
      if (Date.now() - last < gap * 1000) return j({ sent: 0, reason: "déjà envoyé" });
      await admin.from("secret_hand").update({ deck: { ...K, last: { ...(K.last || {}), [body.type]: Date.now() } } }).eq("id", KEY_ROW);
    }

    webpush.setVapidDetails("mailto:tapis-club@example.com", K.publicKey, K.privateKey);
    const { data: subs } = await admin.from("docs").select("path,data").like("path", "push/%");
    let sent = 0;
    await Promise.all((subs || []).map(async (r: any) => {
      const d = r.data || {};
      if (!d.sub || !d.slot || skip(d.slot)) return;
      if (d.prefs && d.prefs[body.type] === false) return;
      try {
        await webpush.sendNotification(d.sub, JSON.stringify(msg), { TTL: 3600, urgency: "high" });
        sent++;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await admin.from("docs").delete().eq("path", r.path); // abonnement expiré
      }
    }));
    return j({ sent });
  } catch (e) {
    return j({ error: String(e).slice(0, 200) }, 500);
  }
});
