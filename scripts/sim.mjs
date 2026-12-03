// 300 parties aléatoires : aucun jeton ne doit se perdre, chaque partie doit finir.
import { Poker as P } from "../web/poker.js";
const e = (c) => P.handName(P.best(c));
console.assert(e(["As","Ks","Qs","Js","Ts","2d","3c"]) === "Quinte flush");
console.assert(e(["Ah","2d","3c","4s","5h","Kd","Kc"]) === "Quinte");
let hands = 0;
for (let g = 0; g < 300; g++) {
  let t = { status: "playing", seats: ["a","b","c","d","e"].slice(0, 2 + (g % 4)), startStack: 1000, every: 10, handNo: 0, out: [], elimBy: {}, stats: { allins: {}, folds: {} } };
  t.stacks = Object.fromEntries(t.seats.map((s) => [s, 1000]));
  const total = t.seats.length * 1000;
  while (t.status === "playing") {
    const d = P.deck(); const r = P.newHand(t, d); t = r.t; hands++;
    for (let k = 0; t.hand.need !== "deal" && t.status === "playing"; k++) {
      if (k > 200) throw new Error("main bloquée");
      if (t.hand.need) { t = P.advance(t, d, r.hole).t; continue; }
      const p = t.hand.toAct, x = Math.random(), toCall = t.hand.currentBet - (t.hand.bets[p] || 0);
      let res = x < .15 ? P.act(t, p, "fold") : x < .55 ? P.act(t, p, toCall > 0 ? "call" : "check") : x < .85 ? P.act(t, p, "raise", t.hand.currentBet + t.hand.minRaise + Math.floor(Math.random() * 100)) : P.act(t, p, "allin");
      if (res.err) res = P.act(t, p, toCall > 0 ? "call" : "check");
      if (res.err) throw new Error(res.err);
      t = res.t;
    }
    const sum = Object.values(t.stacks).reduce((a, b) => a + b, 0);
    if (sum !== total) throw new Error("jetons perdus");
  }
}
console.log("OK : 300 parties,", hands, "mains, aucun jeton perdu");
