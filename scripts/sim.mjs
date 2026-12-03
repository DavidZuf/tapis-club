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
// relance à tapis incomplète : ne rouvre pas les relances
{
  let t={status:'playing',seats:['a','b','c'],startStack:1000,every:10,handNo:0,out:[],elimBy:{},stats:{allins:{},folds:{}},stacks:{a:1000,b:1000,c:130}};
  const d=P.deck();let r=P.newHand(t,d);t=r.t; // bouton c ? on joue jusqu'à la situation voulue
  // force la situation : a relance à 100, c (130 au total) fait tapis à 130 (+30 < relance min), b suit ; a ne doit pas pouvoir relancer
  t.hand.toAct=t.hand.players.find(p=>p!=='c'&&!t.hand.folded[p]);
  const seq=[];const first=t.hand.toAct;
  let x=P.act(t,first,'raise',100);if(x.err)throw new Error('raise '+x.err);t=x.t;
  while(t.hand.toAct&&t.hand.toAct!==first){const p=t.hand.toAct;x=p==='c'?P.act(t,p,'allin'):P.act(t,p,'call');if(x.err)throw new Error(p+' '+x.err);t=x.t;}
  if(t.hand.toAct===first){const bad=P.act(t,first,'raise',400);if(!bad.err)throw new Error('la relance aurait dû être refusée');const ok=P.act(t,first,'call');if(ok.err)throw new Error(ok.err);}
  console.log('OK : relance incomplète bien verrouillée');
  const hp=P.potsOf({contrib:{a:130,b:130,c:130},bets:{a:130,b:130,c:130},folded:{},allin:{c:true},players:['a','b','c']});
}
{ const r=P.potsOf({contrib:{a:300,b:300,c:100},bets:{},folded:{},allin:{c:true},players:['a','b','c']});
  if(r.length!==2||r[0].amt!==300||r[1].amt!==400)throw new Error('pots '+JSON.stringify(r)); console.log('OK : pot principal 300 + pot annexe 400');
  const b=P.bestCards(['As','Ks','Qs','Js','Ts','2d','3c']); if(P.handName(b.score)!=='Quinte flush'||b.five.length!==5)throw new Error('best5'); console.log('OK : meilleure combinaison', b.five.join(' '));}
