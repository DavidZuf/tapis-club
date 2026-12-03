/* Moteur Texas Hold'em No Limit pour Tapis Club — pur JS, sans dépendance.
   Utilisé tel quel par le site (web/poker.js) et par Gégé le croupier (supabase/functions/_shared/poker.js).
   Les deux fichiers doivent rester identiques : npm run check le vérifie. */
const R='23456789TJQKA', S='shdc';
const SUIT={s:'♠',h:'♥',d:'♦',c:'♣'};
const HANDS=['Carte haute','Paire','Deux paires','Brelan','Quinte','Couleur','Full','Carré','Quinte flush'];

function deck(){const d=[];for(const r of R)for(const s of S)d.push(r+s);
  const a=new Uint32Array(d.length);crypto.getRandomValues(a);
  for(let i=d.length-1;i>0;i--){const j=a[i]%(i+1);[d[i],d[j]]=[d[j],d[i]];}return d;}

function eval5(c){
  const v=c.map(x=>R.indexOf(x[0])).sort((a,b)=>b-a), su=c.map(x=>x[1]);
  const fl=su.every(s=>s===su[0]);
  const u=[...new Set(v)];let st=-1;
  if(u.length===5){if(u[0]-u[4]===4)st=u[0];else if(u.join()==='12,3,2,1,0')st=3;}
  const cnt={};v.forEach(x=>cnt[x]=(cnt[x]||0)+1);
  const g=Object.entries(cnt).map(([k,n])=>[n,+k]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
  const k=g.map(x=>x[1]);
  if(st>=0&&fl)return[8,st];
  if(g[0][0]===4)return[7,...k];
  if(g[0][0]===3&&g[1][0]===2)return[6,...k];
  if(fl)return[5,...v];
  if(st>=0)return[4,st];
  if(g[0][0]===3)return[3,...k];
  if(g[0][0]===2&&g[1][0]===2)return[2,...k];
  if(g[0][0]===2)return[1,...k];
  return[0,...v];
}
function cmp(a,b){for(let i=0;i<Math.max(a.length,b.length);i++){const d=(a[i]||0)-(b[i]||0);if(d)return d;}return 0;}
function best(cards){let b=null;const n=cards.length;
  for(let a=0;a<n;a++)for(let b1=a+1;b1<n;b1++){const five=cards.filter((_,i)=>i!==a&&i!==b1);
    if(five.length!==5)continue;const s=eval5(five);if(!b||cmp(s,b)>0)b=s;}
  if(n===6)for(let a=0;a<n;a++){const s=eval5(cards.filter((_,i)=>i!==a));if(!b||cmp(s,b)>0)b=s;}
  if(n===5)b=eval5(cards);return b;}
const handName=s=>HANDS[s[0]];
/* Les 5 meilleures cartes parmi 5 à 7 (pour faire briller la combinaison gagnante) */
function bestCards(cards){let b=null,five=null;const n=cards.length;
  if(n<=5)return{score:eval5(cards.slice(0,5)),five:cards.slice(0,5)};
  for(let a=0;a<n;a++)for(let c=a+1;c<n;c++){const f=cards.filter((_,i)=>i!==a&&i!==c);if(f.length!==5)continue;const sc=eval5(f);if(!b||cmp(sc,b)>0){b=sc;five=f;}}
  if(n===6)for(let a=0;a<n;a++){const f=cards.filter((_,i)=>i!==a);const sc=eval5(f);if(!b||cmp(sc,b)>0){b=sc;five=f;}}
  return{score:b,five};}

/* ---------- état de table ---------- */
const clone=o=>JSON.parse(JSON.stringify(o));
function order(t,list){return t.seats.filter(s=>list.includes(s));}
function after(list,from){const i=list.indexOf(from);return list.slice(i+1).concat(list.slice(0,i+1));}
function live(h){return h.players.filter(p=>!h.folded[p]);}
function canAct(h){return live(h).filter(p=>!h.allin[p]);}
function nextActor(h,from){return after(h.players,from).find(p=>!h.folded[p]&&!h.allin[p])||null;}
function blindsFor(handNo,every){const lvl=Math.floor((handNo-1)/(every||10));const bb=Math.min(20*Math.pow(2,lvl),3200);return{sb:bb/2,bb,lvl};}
function pay(t,h,p,x){x=Math.max(0,Math.min(x,t.stacks[p]));t.stacks[p]-=x;h.bets[p]=(h.bets[p]||0)+x;h.contrib[p]=(h.contrib[p]||0)+x;if(t.stacks[p]===0){h.allin[p]=true;}return x;}
function log(t,s){t.log=(t.log||[]).concat(s).slice(-14);}

/* Le croupier lance une main : renvoie la nouvelle table et les cartes privées de chacun */
function newHand(t0,d){
  const t=clone(t0);const act=t.seats.filter(s=>t.stacks[s]>0);
  t.handNo=(t.handNo||0)+1;
  const {sb,bb}=blindsFor(t.handNo,t.every);
  const prevBtn=t.button&&t.seats.includes(t.button)?t.button:t.seats[t.seats.length-1];
  const btn=after(t.seats,prevBtn).find(s=>t.stacks[s]>0);t.button=btn;
  const ord=after(act,btn);// commence après le bouton, finit par le bouton
  const players=order(t,act);
  const start={};players.forEach(p=>start[p]=t.stacks[p]);
  const h={phase:'preflop',board:[],players,folded:{},allin:{},bets:{},contrib:{},acted:{},locked:{},last:{},actions:[],start,currentBet:bb,minRaise:bb,sb,bb,need:null,enc:{},shown:{},result:null,turnAt:Date.now()};
  let sbP,bbP;if(act.length===2){sbP=btn;bbP=ord[0];}else{sbP=ord[0];bbP=ord[1];}
  h.sbP=sbP;h.bbP=bbP;
  pay(t,h,sbP,sb);pay(t,h,bbP,bb);h.actions.push({p:sbP,a:'sb',amt:h.bets[sbP]||0,ph:'preflop'},{p:bbP,a:'bb',amt:h.bets[bbP]||0,ph:'preflop'});t.seq=(t.seq||0)+1;
  const hole={};players.forEach((p,i)=>hole[p]=[d[i*2],d[i*2+1]]);
  h.toAct=nextActor(h,bbP);
  t.hand=h;
  if(!h.toAct||(canAct(h).length===1&&(h.bets[canAct(h)[0]]||0)>=Math.max(...live(h).map(p=>h.bets[p]||0)))){h.toAct=null;h.need='flop';}
  log(t,`— Main ${t.handNo} · blindes ${sb}/${bb}`);
  return{t,hole};
}

/* Une action d'un joueur. Renvoie {t} ou {err} */
function act(t0,p,a,amt){
  const t=clone(t0),h=t.hand;
  if(!h||h.toAct!==p||h.need)return{err:"Ce n'est pas ton tour"};
  const toCall=h.currentBet-(h.bets[p]||0);const stack=t.stacks[p];
  t.stats=t.stats||{allins:{},folds:{}};h.last=h.last||{};h.actions=h.actions||[];h.locked=h.locked||{};
  const wasBet=h.currentBet;let label='',amtLog=0;
  if(a==='fold'){h.folded[p]=true;t.stats.folds[p]=(t.stats.folds[p]||0)+1;log(t,`${p} se couche`);label='Fold';}
  else if(a==='check'){if(toCall>0)return{err:'Tu dois suivre ou relancer'};log(t,`${p} checke`);label='Check';}
  else if(a==='call'){if(toCall<=0){log(t,`${p} checke`);label='Check';}else{amtLog=pay(t,h,p,toCall);log(t,h.allin[p]?`${p} suit à tapis`:`${p} suit ${toCall}`);label=h.allin[p]?'All-in':'Call';}}
  else if(a==='raise'||a==='allin'){
    let to=a==='allin'?(h.bets[p]||0)+stack:Math.floor(amt);
    const maxTo=(h.bets[p]||0)+stack;to=Math.min(to,maxTo);
    if(to<=h.currentBet){amtLog=pay(t,h,p,toCall);log(t,`${p} suit à tapis`);label='All-in';}
    else{
      if(h.locked[p])return{err:'Relance impossible : la relance à tapis précédente était incomplète. Suis ou couche-toi.'};
      if(to<h.currentBet+h.minRaise&&to<maxTo)return{err:`Relance minimum à ${h.currentBet+h.minRaise}`};
      const inc=to-h.currentBet;
      if(inc>=h.minRaise){h.minRaise=inc;h.acted={};h.locked={};}
      else{/* relance à tapis incomplète : ceux qui ont déjà parlé peuvent seulement suivre ou se coucher */Object.keys(h.acted).forEach(x=>{if(h.acted[x])h.locked[x]=true;});}
      h.currentBet=to;pay(t,h,p,to-(h.bets[p]||0));amtLog=to;label=h.allin[p]?'All-in':(wasBet>0?'Raise':'Bet');
      log(t,h.allin[p]?`${p} fait TAPIS (${to})`:`${p} relance à ${to}`);
    }
    if(h.allin[p])t.stats.allins[p]=(t.stats.allins[p]||0)+1;
  } else return{err:'Action inconnue'};
  h.acted[p]=true;h.last[p]=label;h.actions.push({p,a:label,amt:amtLog,ph:h.phase});t.seq=(t.seq||0)+1;
  const L=live(h);
  if(L.length===1){award(t,[[L[0]]],null);return{t};}
  const C=canAct(h);const maxBet=Math.max(...L.map(x=>h.bets[x]||0));
  let done;
  if(C.length===0||(C.length===1&&(h.bets[C[0]]||0)>=maxBet))done=true;
  else done=C.every(x=>h.acted[x]&&(h.bets[x]||0)===h.currentBet);
  if(done){h.toAct=null;h.need={preflop:'flop',flop:'turn',turn:'river',river:'showdown'}[h.phase];}
  else{h.toAct=nextActor(h,p);h.turnAt=Date.now();}
  return{t};
}

/* Le croupier révèle la suite (flop/turn/river) ou fait l'abattage. d = paquet privé, hole = cartes privées */
/* one=true : une seule étape (une rue, ou l'abattage) — sert au déroulé carte par carte après un tapis */
function advance(t0,d,hole,one){
  const t=clone(t0),h=t.hand;const n=h.players.length;
  while(h.need&&h.need!=='showdown'&&h.need!=='deal'){
    const ph=h.need;
    if(ph==='flop')h.board=d.slice(2*n,2*n+3);
    if(ph==='turn')h.board=d.slice(2*n,2*n+4);
    if(ph==='river')h.board=d.slice(2*n,2*n+5);
    h.phase=ph;h.bets={};h.acted={};h.locked={};h.currentBet=0;h.minRaise=h.bb;
    const keep={};Object.entries(h.last||{}).forEach(([k,v])=>{if(v==='Fold'||h.allin[k])keep[k]=h.folded[k]?'Fold':'All-in';});h.last=keep;
    (h.actions=h.actions||[]).push({p:'gege',a:ph,board:h.board.slice(),ph});t.seq=(t.seq||0)+1;
    const C=canAct(h);
    if(C.length>=2){h.toAct=nextActor(h,t.button);h.need=null;h.turnAt=Date.now();}
    else h.need={flop:'turn',turn:'river',river:'showdown'}[ph];
    if(one)return{t};
  }
  if(h.need==='showdown'){
    const L=live(h);L.forEach(p=>h.shown[p]=hole[p]);
    h.best5={};L.forEach(p=>{h.best5[p]=bestCards(hole[p].concat(h.board)).five;});h.phase='showdown';
    const sc={};L.forEach(p=>sc[p]=best(hole[p].concat(h.board)));
    // pots
    const lv=[...new Set(L.map(p=>h.contrib[p]||0))].sort((a,b)=>a-b);
    const all=Object.keys(h.contrib);let prev=0;const pots=[];
    lv.forEach((L1,i)=>{let amt=0;all.forEach(p=>{const c=h.contrib[p]||0;amt+=Math.min(c,L1)-Math.min(c,prev);});
      if(i===lv.length-1)all.forEach(p=>{const c=h.contrib[p]||0;if(c>L1)amt+=c-L1;});
      const el=L.filter(p=>(h.contrib[p]||0)>=L1);let w=[];
      el.forEach(p=>{if(!w.length||cmp(sc[p],sc[w[0]])>0)w=[p];else if(cmp(sc[p],sc[w[0]])===0)w.push(p);});
      pots.push({amt,w});prev=L1;});
    award(t,pots.map(x=>x.w),sc,pots.map(x=>x.amt));
  }
  return{t};
}

function award(t,winnersPerPot,sc,amounts){
  const h=t.hand;let won={};
  if(!amounts){const tot=Object.values(h.contrib).reduce((a,b)=>a+b,0);amounts=[tot];}
  winnersPerPot.forEach((w,i)=>{const ord=after(h.players,t.button).filter(p=>w.includes(p));const share=Math.floor(amounts[i]/w.length);let rem=amounts[i]-share*w.length;
    ord.forEach(p=>{let x=share+(rem>0?1:0);if(rem>0)rem--;t.stacks[p]+=x;won[p]=(won[p]||0)+x;});});
  const W=Object.entries(won).sort((a,b)=>b[1]-a[1]);
  h.result={winners:W.map(([p,a])=>({p,a,hand:sc&&sc[p]?handName(sc[p]):null}))};
  h.phase='done';h.need='deal';h.toAct=null;h.doneAt=Date.now();t.seq=(t.seq||0)+1;
  const end={};h.players.forEach(p=>end[p]=t.stacks[p]);
  t.history=(t.history||[]).concat({no:t.handNo,sb:h.sb,bb:h.bb,board:h.board.slice(),actions:(h.actions||[]).slice(),players:h.players.slice(),start:h.start||{},end,shown:Object.assign({},h.shown),best5:h.best5||null,result:h.result,at:Date.now()}).slice(-15);
  W.forEach(([p,a])=>log(t,`${p} ramasse ${a}${sc&&sc[p]?' avec '+handName(sc[p]):''}`));
  // éliminations
  const top=W[0][0];
  const busted=h.players.filter(p=>t.stacks[p]===0&&!(t.out||[]).includes(p)).sort((a,b)=>(h.contrib[a]||0)-(h.contrib[b]||0));
  t.out=t.out||[];t.elimBy=t.elimBy||{};
  busted.forEach(p=>{t.out.push(p);t.elimBy[p]=top;log(t,`${p} est éliminé par ${top}`);});
  t.low=t.low||{};
  t.seats.forEach(p=>{if(t.stacks[p]>0){const r=t.stacks[p]/t.startStack;if(t.low[p]===undefined||r<t.low[p])t.low[p]=r;}});
  const alive=t.seats.filter(p=>t.stacks[p]>0);
  if(alive.length<=1){t.status='finished';t.winner=alive[0]||top;h.need=null;}
}

/* Pots déjà ramassés (sans les mises du tour en cours), découpés en pot principal + pots annexes */
function potsOf(h){if(!h||!h.contrib)return[];const col={};Object.keys(h.contrib).forEach(p=>col[p]=(h.contrib[p]||0)-((h.bets||{})[p]||0));
  const L=live(h);const caps=[...new Set(L.filter(p=>h.allin[p]).map(p=>h.contrib[p]||0))].sort((a,b)=>a-b).concat(Infinity);
  let prev=0;const pots=[];caps.forEach(c=>{let amt=0;Object.keys(col).forEach(p=>{amt+=Math.max(0,Math.min(col[p],c)-Math.min(col[p],prev));});
    if(amt>0)pots.push({amt,eligible:L.filter(p=>c===Infinity?!h.allin[p]||(h.contrib[p]||0)>=prev:(h.contrib[p]||0)>=c)});prev=c;});
  return pots;}
/* Tapis suivi : plus personne ne peut miser, on retourne les cartes avant de dérouler le board */
function isRunout(h){return !!(h&&h.need&&['flop','turn','river','showdown'].includes(h.need)&&live(h).length>=2&&canAct(h).length<2);}
function revealAll(t0,hole){const t=clone(t0),h=t.hand;h.runout=true;h.runAt=Date.now();live(h).forEach(p=>{h.shown[p]=hole[p];});t.seq=(t.seq||0)+1;return{t};}
export const Poker={isRunout,revealAll,potsOf,deck,best,bestCards,cmp,handName,newHand,act,advance,blindsFor,live,canAct,SUIT};
