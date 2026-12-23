import {Poker} from './poker.js';
import {createTable,createPractice} from './table.js';
import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/+esm';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
window.Poker=Poker;
{
/* ================= utilitaires ================= */
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eur=n=>(n>0?'+':n<0?'−':'')+Math.abs(Math.round(n*100)/100).toLocaleString('fr-FR')+' €';
const eurAbs=n=>(Math.round(n*100)/100).toLocaleString('fr-FR')+' €';
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const pd=s=>{const [y,m,d]=String(s).split('-').map(Number);return new Date(y,(m||1)-1,d||1);};
const fdate=s=>pd(s).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'});
const days=s=>Math.max(0,Math.round((new Date(new Date().toDateString())-pd(s))/864e5));
const until=s=>Math.max(0,Math.round((pd(s)-new Date(new Date().toDateString()))/864e5));
const MONTHS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const COLORS=['#f2c14e','#e5383b','#7ee2a8','#6ab7ff','#ff9f43','#c58cff','#f6efe0','#ff7eb6','#55e0d4','#b5d86a'];
const rid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
const pick=a=>a[Math.floor(Math.random()*a.length)];
let toastT;function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,2600);}
function status(m){const s=$('#status');if(!m){s.hidden=true;return;}s.textContent=m;s.hidden=false;}
function modal(html,cls=''){$('#sheet').className='sheet '+cls;$('#sheet').innerHTML='<button class="x" data-close aria-label="Fermer">×</button>'+html;$('#modal').hidden=false;}
function closeModal(){$('#modal').hidden=true;$('#sheet').innerHTML='';}
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal'||e.target.closest('[data-close]'))closeModal();});
async function sha(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s.trim().toUpperCase()));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}

/* sons synthétisés */
let AC;function ac(){try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();return AC;}catch(e){return null;}}
function quack(){const a=ac();if(!a)return;const t=a.currentTime;[0,.18].forEach(d=>{const o=a.createOscillator(),g=a.createGain(),f=a.createBiquadFilter();o.type='sawtooth';f.type='bandpass';f.frequency.value=1100;f.Q.value=4;o.frequency.setValueAtTime(520,t+d);o.frequency.exponentialRampToValueAtTime(260,t+d+.16);g.gain.setValueAtTime(.0001,t+d);g.gain.exponentialRampToValueAtTime(.5,t+d+.02);g.gain.exponentialRampToValueAtTime(.0001,t+d+.17);o.connect(f).connect(g).connect(a.destination);o.start(t+d);o.stop(t+d+.2);});}
function beep(n=3){const a=ac();if(!a)return;const t=a.currentTime;for(let i=0;i<n;i++){const o=a.createOscillator(),g=a.createGain();o.frequency.value=i===n-1?1320:880;g.gain.setValueAtTime(.0001,t+i*.35);g.gain.exponentialRampToValueAtTime(.4,t+i*.35+.02);g.gain.exponentialRampToValueAtTime(.0001,t+i*.35+.25);o.connect(g).connect(a.destination);o.start(t+i*.35);o.stop(t+i*.35+.3);}}
function splat(){const a=ac();if(!a)return;const t=a.currentTime,len=a.sampleRate*.25,b=a.createBuffer(1,len,a.sampleRate),d=b.getChannelData(0);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3);const s=a.createBufferSource(),f=a.createBiquadFilter();f.type='lowpass';f.frequency.value=900;s.buffer=b;s.connect(f).connect(a.destination);s.start(t);}

/* ================= état ================= */
let sb=null,db=null,fxChan=null,uid=null,isOwner=false;let clubCode='';
const S={players:{},nights:[],memories:[],planning:null,live:null,table:null,results:[],config:null,votes:null,loaded:{}};
let view='accueil',me=null,season=null,boardMode='cash',myCards=null,myCardsHand=-1,myKeys=null,dealerPriv={};
const DEFAULT_CODE='TAPIS';

/* ================= accès joueurs ================= */
const P=s=>S.players[s]||{name:s};
const nm=s=>s?(P(s).pseudo||P(s).name||s):'?';
const safeUrl=u=>typeof u==='string'&&(/^https:\/\//.test(u)||/^\/[a-z0-9/_.-]+$/i.test(u))?u.replace(/'/g,'%27'):'';
const photo=s=>safeUrl(P(s).photo);
const ini=s=>(nm(s)[0]||'?').toUpperCase();
function av(s,cls=''){const u=photo(s);return `<span class="av ${cls}" style="${u?`background-image:url('${u}')`:''}">${u?'':esc(ini(s))}</span>`;}
const owned=p=>!!p&&(p.uid===uid||(Array.isArray(p.uids)&&p.uids.includes(uid)));
const taken=p=>!!p&&(!!p.uid||!!p.pseudo||(Array.isArray(p.uids)&&p.uids.length>0));
const slots=()=>Object.keys(S.players).sort((a,b)=>nm(a).localeCompare(nm(b)));
const slugify=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||rid();

/* ================= calculs palmarès ================= */
const present=e=>e&&((+e.in||0)!==0||(+e.out||0)!==0);
function nightNet(n){const r={};Object.entries(n.entries||{}).forEach(([s,e])=>{if(present(e))r[s]=(+e.out||0)-(+e.in||0);});return r;}
function nightWinner(n){const r=Object.entries(nightNet(n)).sort((a,b)=>b[1]-a[1]);return r.length?r[0][0]:null;}
const sortedNights=()=>S.nights.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))||(a.created||0)-(b.created||0));
function belt(){let holder=null,since=null,def=0,reigns={};
  sortedNights().forEach(n=>{const w=nightWinner(n);if(!w)return;if(w===holder)def++;else{holder=w;since=n.date;def=0;}reigns[w]=(reigns[w]||0)+1;});
  return{holder,since,def};}
function seasons(){const y=new Set(S.nights.map(n=>String(n.date).slice(0,4)));S.results.forEach(r=>y.add(String(r.date).slice(0,4)));y.add(String(new Date().getFullYear()));return [...y].sort().reverse();}
const inSeason=d=>!season||season==='all'||String(d).startsWith(season);
function cashTable(){const T={};const add=s=>T[s]=T[s]||{s,n:0,w:0,net:0,best:-Infinity};
  sortedNights().filter(n=>inSeason(n.date)).forEach(n=>{const net=nightNet(n),w=nightWinner(n);Object.entries(net).forEach(([s,v])=>{add(s);T[s].n++;T[s].net+=v;T[s].best=Math.max(T[s].best,v);});if(w)T[w].w++;});
  return Object.values(T).sort((a,b)=>b.net-a.net);}
function pointsTable(){const T={};S.results.filter(r=>inSeason(r.date)).forEach(r=>{Object.entries(r.points||{}).forEach(([s,v])=>{T[s]=T[s]||{s,pts:0,g:0,w:0};T[s].pts+=v;T[s].g++;});if(r.ranking&&r.ranking[0]){const w=r.ranking[0];T[w]=T[w]||{s:w,pts:0,g:0,w:0};T[w].w++;}});return Object.values(T).sort((a,b)=>b.pts-a.pts);}
function elims(){const L=[];S.nights.filter(n=>inSeason(n.date)).forEach(n=>(n.elims||[]).forEach(e=>e.by&&L.push(e)));S.results.filter(r=>inSeason(r.date)).forEach(r=>Object.entries(r.elimBy||{}).forEach(([v,b])=>L.push({victim:v,by:b})));return L;}
function rivals(s){const by={},vic={};elims().forEach(e=>{if(e.victim===s)by[e.by]=(by[e.by]||0)+1;if(e.by===s)vic[e.victim]=(vic[e.victim]||0)+1;});
  const top=o=>Object.entries(o).sort((a,b)=>b[1]-a[1])[0]||null;return{nemesis:top(by),prey:top(vic)};}
function badges(){
  const B=[];const max=(o,dir=1)=>{const e=Object.entries(o).filter(([,v])=>v!==0);if(!e.length)return null;return e.sort((a,b)=>dir*(b[1]-a[1]))[0];};
  const allins={},folds={},hands={},phx={},kills={};
  S.nights.filter(n=>inSeason(n.date)).forEach(n=>{Object.entries(n.allins||{}).forEach(([s,v])=>allins[s]=(allins[s]||0)+v);if(n.phoenix&&n.phoenix===nightWinner(n))phx[n.phoenix]=(phx[n.phoenix]||0)+1;});
  S.results.filter(r=>inSeason(r.date)).forEach(r=>{const st=r.stats||{};Object.entries(st.allins||{}).forEach(([s,v])=>allins[s]=(allins[s]||0)+v);Object.entries(st.folds||{}).forEach(([s,v])=>folds[s]=(folds[s]||0)+v);Object.entries(r.hands||{}).forEach(([s,v])=>hands[s]=(hands[s]||0)+v);const w=r.ranking&&r.ranking[0];if(w&&r.low&&r.low[w]!==undefined&&r.low[w]<.1)phx[w]=(phx[w]||0)+1;});
  elims().forEach(e=>kills[e.by]=(kills[e.by]||0)+1);
  const rate={};Object.keys(folds).forEach(s=>{if((hands[s]||0)>=10)rate[s]=folds[s]/hands[s];});
  const ct=cashTable();const mec=ct.length?ct[ct.length-1]:null;
  const bb=S.memories.filter(m=>m.kind==='badbeat'&&inSeason(m.date)&&m.victim).sort((a,b)=>Object.keys(b.fires||{}).length-Object.keys(a.fires||{}).length)[0];
  const k=max(allins),r=max(rate),p=max(phx),c=max(kills);
  B.push({id:'kam',t:'Kamikaze',d:'Le plus de tapis',s:k&&k[0],v:k&&k[1]+' tapis'});
  B.push({id:'roc',t:'Le Rocher',d:'Se couche le plus (en ligne)',s:r&&r[0],v:r&&Math.round(r[1]*100)+' % de folds'});
  B.push({id:'phx',t:'Le Phénix',d:'Gagne après avoir frôlé la mort',s:p&&p[0],v:p&&p[1]+' remontée'+(p[1]>1?'s':'')});
  B.push({id:'mec',t:'Le Mécène',d:'Finance la saison des autres',s:mec&&mec.net<0?mec.s:null,v:mec&&mec.net<0?eur(mec.net):null});
  B.push({id:'chs',t:'Le Chasseur',d:'Le plus d’éliminations',s:c&&c[0],v:c&&c[1]+' victimes'});
  B.push({id:'bb',t:'Bad Beat de l’année',d:'Le souvenir le plus douloureux',s:bb&&bb.victim,v:bb&&bb.title});
  return B;}
const CHIPCOL={kam:'#e5383b',roc:'#5d6d7e',phx:'#ff7a1a',mec:'#c9932f',chs:'#1c1c1c',bb:'#1f5fbf'};
const ICONS={kam:'<svg viewBox="0 0 24 24" fill="none" stroke="#ff8a3d" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="14" r="6"/><path d="M14 9l3-3M17 3v3h3M19 8l2-1"/></svg>',
  roc:'<svg viewBox="0 0 24 24" fill="none" stroke="#a7c2b4" stroke-width="2" stroke-linejoin="round"><path d="M3 19l4-8 3 3 4-8 7 13z"/></svg>',
  phx:'<svg viewBox="0 0 24 24" fill="none" stroke="#e5383b" stroke-width="2" stroke-linecap="round"><path d="M12 21c-4 0-6-3-6-6 0-4 4-5 3-10 3 2 4 4 4 6 1-1 1-3 1-4 3 3 4 5 4 8 0 3-2 6-6 6z"/></svg>',
  mec:'<svg viewBox="0 0 24 24" fill="none" stroke="#f2c14e" stroke-width="2"><circle cx="12" cy="12" r="8"/><path d="M15 9a3 3 0 1 0 0 6M8 11h5M8 13h5"/></svg>',
  chs:'<svg viewBox="0 0 24 24" fill="none" stroke="#f6efe0" stroke-width="2"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>',
  bb:'<svg viewBox="0 0 24 24" fill="none" stroke="#6ab7ff" stroke-width="2" stroke-linecap="round"><path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/></svg>'};

/* ================= rendu ================= */
let rq=0;function render(){cancelAnimationFrame(rq);rq=requestAnimationFrame(doRender);}
function renderRdv(){const el=$('#rdv');if(!el)return;const p=S.planning||{};const fd=d=>pd(d).toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'});
  const host=p.host?' · chez '+nm(p.host):'';let main,sub;
  if(p.chosen&&p.chosen>=today()){const n=until(p.chosen);main=fd(p.chosen)+host;sub=n===0?'C\u2019est ce soir':n===1?'Demain':'Dans '+n+' jours';}
  else{const ds=(p.dates||[]).filter(x=>x.d>=today()).sort((a,b)=>Object.keys(b.votes||{}).length-Object.keys(a.votes||{}).length||a.d.localeCompare(b.d));
    if(ds.length){main=fd(ds[0].d)+' ?';sub=Object.keys(ds[0].votes||{}).length+' dispo · vote';}else{main='Pas encore de date';sub='Propose une soirée';}}
  el.innerHTML=`<small>Prochain rendez-vous</small><b>${esc(main)}</b><span>${esc(sub)}</span>`;}
function doRender(){setBg(BG[view]);renderRdv();
  const el=$('#v-'+view);const ae=document.activeElement;
  if(view!=='chat'&&!(view==='enligne'&&(tableInst||practiceInst))&&ae&&el.contains(ae)&&/INPUT|TEXTAREA|SELECT/.test(ae.tagName)&&ae.type!=='range'){ae.addEventListener('blur',render,{once:true});return;}
  document.querySelectorAll('.nav a').forEach(a=>a.classList.toggle('on',a.dataset.v===view));
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-'+view));
  const mb=$('#meBtn');if(me){const u=photo(me);mb.style.backgroundImage=u?`url('${u}')`:'';mb.textContent=u?'':ini(me);}
  ({accueil:rAccueil,soiree:rSoiree,enligne:rOnline,souvenirs:rSouvenirs,planning:rPlanning,chat:rChat,live:rLive})[view](el);syncChatBar();chatDot();document.body.classList.toggle('pkplay',view==='enligne'&&!!(tableInst||practiceInst));
}
const BG={live:'billard-nuit',accueil:'budweiser',soiree:'billard-nuit',enligne:'champagne',souvenirs:'miami',planning:'citrons',chat:'palmiers'};
const GATE_BG='accueil-billard';
let bgCur='',bgFlip=0;
function setBg(name){if(!name||name===bgCur)return;bgCur=name;const ls=document.querySelectorAll('#bgphoto i');if(ls.length<2)return;
  const next=ls[bgFlip^=1],prev=ls[bgFlip^1];const img=new Image();img.onload=()=>{next.style.backgroundImage=`url('/bg/${name}.jpg')`;next.classList.add('on');prev.classList.remove('on');};img.src='/bg/'+name+'.jpg';}
function route(){const h=location.hash.slice(1);view=['accueil','soiree','enligne','souvenirs','planning','chat','live'].includes(h)?h:'accueil';render();syncChatBar();}
window.addEventListener('hashchange',route);

/* ---------- ACCUEIL / PALMARÈS ---------- */
function beltSVG(){
  const yr=season&&season!=='all'?season:String(new Date().getFullYear());
  const cx=300,cy=128;
  const star=(n,r1,r2,rot=0)=>Array.from({length:n*2},(_,i)=>{const r=i%2?r2:r1,a=rot+i*Math.PI/n;return (cx+Math.cos(a)*r).toFixed(1)+','+(cy+Math.sin(a)*r).toFixed(1);}).join(' ');
  const gems=Array.from({length:16},(_,i)=>{const a=-Math.PI/2+i*Math.PI/8;return `<circle cx="${(cx+Math.cos(a)*63).toFixed(1)}" cy="${(cy+Math.sin(a)*63).toFixed(1)}" r="${i%4===0?4.4:2.9}" fill="url(#${i%4===0?'ruby':i%2?'diam':'emer'})" stroke="#6b4a10" stroke-width=".8"/>`;}).join('');
  const side=(x,suit,red,flip)=>`<g transform="translate(${x} ${cy}) scale(${flip?-.86:.86} .86)">
    <path d="M-34 -44 Q0 -56 34 -44 L38 0 Q34 40 0 52 Q-34 40 -38 0Z" fill="url(#gold)" stroke="#5c3d08" stroke-width="2"/>
    <path d="M-27 -36 Q0 -46 27 -36 L30 0 Q27 32 0 42 Q-27 32 -30 0Z" fill="url(#enamel)" stroke="url(#goldEdge)" stroke-width="2.5"/>
    <text x="0" y="13" text-anchor="middle" font-size="40" fill="${red?'url(#rubyText)':'url(#gold)'}" font-family="serif">${suit}</text>
    ${[[-24,-30],[24,-30],[-25,26],[25,26]].map(([a,b2])=>`<circle cx="${a}" cy="${b2}" r="2.6" fill="#fff4c9" stroke="#7a5212" stroke-width=".8"/>`).join('')}
  </g>`;
  return `<svg viewBox="0 0 600 260" role="img" aria-label="La Ceinture du Tapis Club">
<defs>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6cf"/><stop offset=".22" stop-color="#f6d77a"/><stop offset=".5" stop-color="#d9a637"/><stop offset=".72" stop-color="#a8701a"/><stop offset="1" stop-color="#f1cf6e"/></linearGradient>
  <linearGradient id="goldEdge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff8d6"/><stop offset=".5" stop-color="#b98322"/><stop offset="1" stop-color="#ffe9a1"/></linearGradient>
  <radialGradient id="enamel" cx=".5" cy=".35" r=".75"><stop offset="0" stop-color="#2b2b2b"/><stop offset="1" stop-color="#070707"/></radialGradient>
  <linearGradient id="leather" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a3a"/><stop offset=".12" stop-color="#1b1b1b"/><stop offset=".85" stop-color="#0a0a0a"/><stop offset="1" stop-color="#262626"/></linearGradient>
  <pattern id="grain" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r=".7" fill="rgba(255,255,255,.05)"/><circle cx="4.5" cy="4" r=".6" fill="rgba(0,0,0,.35)"/></pattern>
  <radialGradient id="ruby" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffd0d0"/><stop offset=".35" stop-color="#e5383b"/><stop offset="1" stop-color="#5c0b10"/></radialGradient>
  <radialGradient id="emer" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#d6ffe6"/><stop offset=".35" stop-color="#2fae64"/><stop offset="1" stop-color="#0b3d22"/></radialGradient>
  <radialGradient id="diam" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#d7e8ff"/><stop offset="1" stop-color="#7b8ca8"/></radialGradient>
  <linearGradient id="rubyText" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a8a"/><stop offset="1" stop-color="#b3161d"/></linearGradient>
  <linearGradient id="ribbon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e5383b"/><stop offset="1" stop-color="#8e161b"/></linearGradient>
  <linearGradient id="shine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <path id="arcTop" d="M ${cx-73} ${cy} A 73 73 0 0 1 ${cx+73} ${cy}"/>
  <path id="arcBot" d="M ${cx-83} ${cy} A 83 83 0 0 0 ${cx+83} ${cy}"/>
  <clipPath id="plates"><polygon points="${star(16,106,92,-Math.PI/2)}"/><rect x="60" y="78" width="140" height="100"/><rect x="400" y="78" width="140" height="100"/></clipPath>
</defs>
<!-- sangle en cuir -->
<path d="M8 104 Q300 72 592 104 L592 156 Q300 124 8 156Z" fill="url(#leather)"/>
<path d="M8 104 Q300 72 592 104 L592 156 Q300 124 8 156Z" fill="url(#grain)"/>
<path d="M12 111 Q300 80 588 111M12 149 Q300 117 588 149" stroke="#c9932f" stroke-width="1.6" stroke-dasharray="5 4" fill="none" opacity=".9"/>
${[30,52,74].map(x=>`<ellipse cx="${x}" cy="130" rx="3.5" ry="4.5" fill="#000" stroke="#555" stroke-width="1"/>`).join('')}
<rect x="548" y="110" width="28" height="40" rx="5" fill="url(#gold)" stroke="#5c3d08" stroke-width="2"/><rect x="556" y="118" width="12" height="24" rx="3" fill="#0a0a0a"/>
<!-- plaques latérales -->
${side(96,'♠',false,false)}${side(166,'♥',true,false)}${side(434,'♦',true,true)}${side(504,'♣',false,true)}
<!-- plaque centrale -->
<polygon points="${star(16,110,96,-Math.PI/2)}" fill="#5c3d08"/>
<polygon points="${star(16,106,92,-Math.PI/2)}" fill="url(#gold)" stroke="#fff3c4" stroke-width="1.2"/>
<circle cx="${cx}" cy="${cy}" r="88" fill="url(#enamel)" stroke="url(#goldEdge)" stroke-width="5"/>
<circle cx="${cx}" cy="${cy}" r="81" fill="none" stroke="#d9a637" stroke-width="1" stroke-dasharray="2 3"/>
<text font-family="Denora, Georgia, serif" font-size="14" letter-spacing="2.5" fill="url(#gold)"><textPath href="#arcTop" startOffset="50%" text-anchor="middle">CHAMPION DU CLUB</textPath></text>
<text font-family="Denora, Georgia, serif" font-size="13" letter-spacing="3.5" fill="url(#gold)"><textPath href="#arcBot" startOffset="50%" text-anchor="middle">★ TAPIS CLUB ★</textPath></text>
${gems}
<circle cx="${cx}" cy="${cy}" r="54" fill="url(#gold)" stroke="#5c3d08" stroke-width="2"/>
<circle cx="${cx}" cy="${cy}" r="49" fill="#1a1206"/>
<!-- lauriers -->
${[-1,1].map(k=>`<g transform="translate(${cx} ${cy}) scale(${k} 1)">${Array.from({length:6},(_,i)=>{const a=(100+i*17)*Math.PI/180;const x=Math.cos(a)*57,y=Math.sin(a)*57;return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="7" ry="3.2" transform="rotate(${(100+i*17+70)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="url(#gold)" stroke="#6b4a10" stroke-width=".6"/>`;}).join('')}</g>`).join('')}
<!-- couronne -->
<g transform="translate(${cx} ${cy-102})">
  <path d="M-30 14 L-34 -12 L-17 2 L0 -20 L17 2 L34 -12 L30 14Z" fill="url(#gold)" stroke="#5c3d08" stroke-width="1.8"/>
  <rect x="-31" y="12" width="62" height="9" rx="2" fill="url(#gold)" stroke="#5c3d08" stroke-width="1.4"/>
  <circle cx="0" cy="-20" r="4.5" fill="url(#ruby)"/><circle cx="-34" cy="-12" r="3.5" fill="url(#emer)"/><circle cx="34" cy="-12" r="3.5" fill="url(#emer)"/>
  <circle cx="-14" cy="16.5" r="2.4" fill="url(#diam)"/><circle cx="0" cy="16.5" r="2.4" fill="url(#ruby)"/><circle cx="14" cy="16.5" r="2.4" fill="url(#diam)"/>
</g>
<!-- ruban saison -->
<g transform="translate(${cx} ${cy+108})">
  <path d="M-74 -12 L-90 -2 L-74 8 Z M74 -12 L90 -2 L74 8Z" fill="#6d1014"/>
  <rect x="-70" y="-14" width="140" height="22" rx="3" fill="url(#ribbon)" stroke="#f3d27a" stroke-width="1.2"/>
  <text x="0" y="2" text-anchor="middle" font-family="Denora, Georgia, serif" font-size="13" letter-spacing="3" fill="#fff4d6">SAISON ${esc(yr)}</text>
</g>
<!-- reflet qui passe -->
<g clip-path="url(#plates)"><rect class="belt-shine" x="-140" y="0" width="120" height="260" fill="url(#shine)" transform="skewX(-18)"/></g>
</svg>`;}


/* ---------- badges : de vrais jetons de casino ---------- */
document.addEventListener('pointermove',e=>{const b=e.target.closest&&e.target.closest('.bchip');document.querySelectorAll('.bchip.tilt').forEach(x=>{if(x!==b){x.classList.remove('tilt');const c=x.querySelector('.coin');c.style.removeProperty('--rx');c.style.removeProperty('--ry');}});
  if(!b||b.classList.contains('flipped'))return;const c=b.querySelector('.coin');const r=c.getBoundingClientRect();const x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
  b.classList.add('tilt');c.style.setProperty('--ry',(x*36).toFixed(1)+'deg');c.style.setProperty('--rx',(-y*36).toFixed(1)+'deg');},{passive:true});
const BADGE_RULE={kam:'Celui qui fait tapis le plus souvent, en soirée comme en ligne.',roc:'Le plus haut taux de mains couchées en ligne (10 mains minimum).',phx:'Gagner une soirée ou une partie après être tombé à moins de 10 % de son tapis.',mec:'Le plus gros perdant cumulé de la saison. Merci pour ta générosité.',chs:'Le plus d’éliminations : en soirée (qui a sorti qui) et en ligne.',bb:'La victime du bad beat le plus « enflammé » des souvenirs.'};
function badgeChip(x,i){const col=CHIPCOL[x.id]||'#e5383b';const u=x.s?photo(x.s):'';const id='bc'+i;
  const arc=(r,top)=>top?`M ${100-r} 100 A ${r} ${r} 0 0 1 ${100+r} 100`:`M ${100-r} 100 A ${r} ${r} 0 0 0 ${100+r} 100`;
  const inserts=Array.from({length:8},(_,k)=>`<rect x="92" y="4" width="16" height="22" rx="3" fill="#f6efe0" transform="rotate(${k*45} 100 100)"/><rect x="95.5" y="8" width="9" height="14" rx="1.5" fill="${col}" opacity=".55" transform="rotate(${k*45} 100 100)"/>`).join('');
  const dots=Array.from({length:24},(_,k)=>`<circle cx="100" cy="31" r="1.3" fill="#f6efe0" opacity=".7" transform="rotate(${k*15+7.5} 100 100)"/>`).join('');
  const face=(content)=>`<svg viewBox="0 0 200 200" aria-hidden="true"><defs>
      <radialGradient id="${id}b" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <radialGradient id="${id}e" cx=".5" cy=".38" r=".7"><stop offset="0" stop-color="#2c2c2c"/><stop offset="1" stop-color="#070707"/></radialGradient>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".5" stop-color="#d9a637"/><stop offset="1" stop-color="#9c6716"/></linearGradient>
      <clipPath id="${id}c"><circle cx="100" cy="100" r="33"/></clipPath>
      <path id="${id}t" d="${arc(54,true)}"/><path id="${id}u" d="${arc(62,false)}"/></defs>
    <circle cx="100" cy="100" r="98" fill="${col}"/>
    <g class="rim">${inserts}${dots}</g>
    <circle cx="100" cy="100" r="98" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="3"/>
    <circle cx="100" cy="100" r="74" fill="url(#${id}g)"/>
    <circle cx="100" cy="100" r="70" fill="url(#${id}e)"/>
    <circle cx="100" cy="100" r="66" fill="none" stroke="#d9a637" stroke-width=".8" stroke-dasharray="2 2.5"/>
    ${content}
    <circle cx="100" cy="100" r="98" fill="url(#${id}b)"/></svg>`;
  const front=face(`<text font-family="Denora, Georgia, serif" font-size="13" letter-spacing="2" fill="url(#${id}g)"><textPath href="#${id}t" startOffset="50%" text-anchor="middle">${esc(x.t.toUpperCase())}</textPath></text>
    ${x.s?`<circle cx="100" cy="100" r="36" fill="url(#${id}g)"/>${u?`<image href="${esc(u)}" x="67" y="67" width="66" height="66" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id}c)"/>`:`<circle cx="100" cy="100" r="33" fill="#123d2e"/><text x="100" y="111" text-anchor="middle" font-family="Denora, Georgia, serif" font-size="30" fill="#f2c14e">${esc(ini(x.s))}</text>`}`
      :`<circle cx="100" cy="100" r="34" fill="none" stroke="#a7c2b4" stroke-width="1.5" stroke-dasharray="4 4"/><text x="100" y="112" text-anchor="middle" font-family="Denora, Georgia, serif" font-size="34" fill="#a7c2b4">?</text>`}
    <g transform="translate(100 150) scale(.62) translate(-12 -12)">${ICONS[x.id].replace('<svg viewBox="0 0 24 24"','<svg width="24" height="24" viewBox="0 0 24 24"')}</g>`);
  const back=face(`<text x="100" y="78" text-anchor="middle" font-family="Denora, Georgia, serif" font-size="12" letter-spacing="2" fill="url(#${id}g)">${esc(x.t.toUpperCase())}</text>
    <foreignObject x="48" y="84" width="104" height="58"><div xmlns="http://www.w3.org/1999/xhtml" class="rule">${esc(BADGE_RULE[x.id]||x.d)}</div></foreignObject>
    <text x="100" y="156" text-anchor="middle" font-family="Denora, Georgia, serif" font-size="14" fill="#f2c14e">${esc(x.v||'À prendre')}</text>`);
  return `<button class="bchip ${x.s?'owned':'nobody'}" style="--c:${col};--d:${i}" data-flip aria-label="${esc(x.t)} : ${x.s?esc(nm(x.s)):'personne'}"><span class="float"><span class="coin">
    <span class="cface front">${front}</span><span class="cface back">${back}</span></span><span class="shadow"></span></span>
    <b class="bt">${esc(x.t)}</b><span class="bh">${x.s?`<b>${esc(nm(x.s))}</b> · ${esc(x.v||'')}`:'Personne pour l’instant'}</span></button>`;}
function rAccueil(el){
  if(!season)season=seasons()[0];
  const b=belt(),ct=cashTable(),pt=pointsTable(),B=badges();
  const nextP=S.planning&&S.planning.chosen?S.planning.chosen:null;
  const unr=unreadMsgs();const unrB=unr.length?`<a class="unreadbar" href="#chat">${av(unr[unr.length-1].by)}<div><b>${unr.length>1?unr.length+' messages non lus dans le chat':'1 message non lu dans le chat'}</b><span>${esc(nm(unr[unr.length-1].by))} : ${esc(String(unr[unr.length-1].text).slice(0,100))}</span></div><em>Lire</em></a>`:'';
  const tg=T();const gameB=tg&&tg.status==='playing'&&me?`<a class="unreadbar gamebar" href="#enligne"><span class="gdot"></span><div><b>${(tg.seats||[]).includes(me)?'Ta partie en ligne continue':'Partie en ligne en cours'}</b><span>${(tg.seats||[]).length} joueurs · ${(tg.seats||[]).slice(0,4).map(nm).join(', ')}${(tg.seats||[]).length>4?'…':''}</span></div><em>${(tg.seats||[]).includes(me)?'Y retourner':'Rejoindre'}</em></a>`:'';
  const ps=pushStatus();let hidePB=false;try{hidePB=!!localStorage.getItem('tapis.pushHide');}catch(e){}
  const pushB=me&&!hidePB&&(ps==='off'||ps==='ios-home')?`<div class="unreadbar pushbar"><span class="pb-i">🔔</span><div><b>Reçois les messages et les parties sur ton téléphone</b><span>Même quand le site est fermé.</span></div><button class="btn sm" data-act="pushmodal">Activer</button><button class="pb-x" data-act="pushhide" aria-label="Masquer">×</button></div>`:'';
  el.innerHTML=gameB+unrB+pushB+`
  <div class="hero champbox" id="champbox"><div class="moneybg" aria-hidden="true"><i></i></div><div class="sheen" aria-hidden="true"></div>
    <div class="belt">${beltSVG()}${b.holder?`<span class="face" style="${photo(b.holder)?`background-image:url('${photo(b.holder)}')`:''}">${photo(b.holder)?'':esc(ini(b.holder))}</span>`:''}</div>
    <div class="holder">
      ${b.holder?`<p class="mute">Détenteur de la Ceinture</p><h1><span>${esc(nm(b.holder))}</span></h1>
      <div class="kpis"><div class="kpi"><b>${days(b.since)}</b><span>jours de règne</span></div><div class="kpi"><b>${b.def}</b><span>défense${b.def>1?'s':''} réussie${b.def>1?'s':''}</span></div><div class="kpi"><b>${S.nights.length}</b><span>soirées jouées</span></div></div>
      <span class="bounty">Prime sur sa tête en ligne · +5 pokints</span>`
      :`<h1>La Ceinture <span>attend son premier champion</span></h1><p class="mute">Le premier qui plume la table la garde.</p><div class="row" style="margin-top:12px"><a class="btn" href="#soiree">Lancer une soirée</a><button class="btn ghost" data-act="past">Saisir une soirée passée</button></div>`}
      ${nextP?`<p style="margin-top:14px">Prochaine soirée : <b>${esc(fdate(nextP))}</b>${S.planning.host?' chez '+esc(nm(S.planning.host)):''} · <a href="#planning">voir</a></p>`:''}
    </div>
  </div>

  <div class="sec"><div class="row" style="justify-content:space-between"><h2>Classement</h2>
    <div class="row"><div class="seg" role="tablist"><button class="${boardMode==='cash'?'on':''}" data-mode="cash">Argent réel</button><button class="${boardMode==='pts'?'on':''}" data-mode="pts">Pokints</button></div>
    <select id="season" style="width:auto">${seasons().map(y=>`<option value="${y}" ${y===season?'selected':''}>Saison ${y}</option>`).join('')}<option value="all" ${season==='all'?'selected':''}>Depuis toujours</option></select></div></div>
    <div class="panel scroll" style="margin-top:12px">${boardMode==='cash'?
      (ct.length?`<table><thead><tr><th></th><th>Joueur</th><th class="r">Soirées</th><th class="r">Victoires</th><th class="r">Bilan</th></tr></thead><tbody>${ct.map((r,i)=>`<tr class="click" data-prof="${esc(r.s)}"><td class="rank">${i+1}</td><td><span class="who">${av(r.s)}${esc(nm(r.s))}${r.s===b.holder?' <span class="tag gold">Ceinture</span>':''}</span></td><td class="r">${r.n}</td><td class="r">${r.w}</td><td class="r num ${r.net>=0?'pos':'neg'}">${eur(r.net)}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Aucune soirée sur cette saison.</div>')
      :(pt.length?`<table><thead><tr><th></th><th>Joueur</th><th class="r">Parties</th><th class="r">Victoires</th><th class="r">Pokints</th></tr></thead><tbody>${pt.map((r,i)=>`<tr class="click" data-prof="${esc(r.s)}"><td class="rank">${i+1}</td><td><span class="who">${av(r.s)}${esc(nm(r.s))}</span></td><td class="r">${r.g}</td><td class="r">${r.w}</td><td class="r num">${r.pts}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Aucune partie en ligne terminée. <a href="#enligne">Ouvrir la table</a></div>')}
    </div></div>

  <div class="sec"><div class="row" style="justify-content:space-between"><h2>La courbe de la honte</h2><button class="btn ghost sm" data-act="fullchart">Plein écran</button></div>
    <div class="panel" id="chartBox"><div class="fig" id="chart"><svg></svg></div><div class="legend" id="legend"></div></div></div>

  <div class="sec"><h2>Les badges de la saison</h2><div class="chips">${B.map((x,i)=>badgeChip(x,i)).join('')}</div></div>

  <div class="sec"><div class="row" style="justify-content:space-between"><h2>Historique des soirées</h2><button class="btn ghost sm" data-act="past">Saisir une soirée passée</button></div>
    ${sortedNights().reverse().length?`<div class="panel scroll"><table><thead><tr><th>Date</th><th>Vainqueur</th><th class="r">Joueurs</th><th class="r">Gain</th></tr></thead><tbody>${sortedNights().reverse().map(n=>{const w=nightWinner(n);return `<tr class="click" data-night="${esc(n.id)}"><td>${esc(fdate(n.date))}</td><td><span class="who">${w?av(w)+esc(nm(w)):'—'}</span></td><td class="r">${Object.keys(nightNet(n)).length}</td><td class="r num pos">${w?eur(nightNet(n)[w]):''}</td></tr>`;}).join('')}</tbody></table></div>`:'<div class="empty">Rien encore. La première soirée écrira l’histoire.</div>'}
  </div>`;
  drawChart($('#chart svg'),$('#legend'));
  armChamp($('#champbox'));
}
/* La case du champion se redessine dès que les données changent : on garde l'état du survol à part. */
const champ={over:false,rich:false,tm:null,x:'50%',y:'50%',px:0,py:0};
function armChamp(box){if(!box)return;box.style.setProperty('--mx',champ.x);box.style.setProperty('--my',champ.y);box.style.setProperty('--px',champ.px);box.style.setProperty('--py',champ.py);
  if(champ.rich){box.classList.add('rich','instant');requestAnimationFrame(()=>requestAnimationFrame(()=>box.classList.remove('instant')));}}
document.addEventListener('pointermove',e=>{const box=e.target.closest&&e.target.closest('#champbox');
  if(box){const r=box.getBoundingClientRect();const x=(e.clientX-r.left)/r.width*100,y=(e.clientY-r.top)/r.height*100;
    champ.x=x.toFixed(1)+'%';champ.y=y.toFixed(1)+'%';champ.px=((x-50)/50).toFixed(3);champ.py=((y-50)/50).toFixed(3);
    box.style.setProperty('--px',champ.px);box.style.setProperty('--py',champ.py);if(!champ.rich){box.style.setProperty('--mx',champ.x);box.style.setProperty('--my',champ.y);}
    if(!champ.over){champ.over=true;clearTimeout(champ.tm);champ.tm=setTimeout(()=>{if(!champ.over)return;champ.rich=true;const b=document.getElementById('champbox');if(b)b.classList.add('rich');},60);}}
  else if(champ.over){champ.over=false;champ.rich=false;clearTimeout(champ.tm);const b=document.getElementById('champbox');if(b)b.classList.remove('rich');}},{passive:true});
document.addEventListener('pointerleave',()=>{champ.over=false;champ.rich=false;clearTimeout(champ.tm);const b=document.getElementById('champbox');if(b)b.classList.remove('rich');});
let chartRO;
function drawChart(svg,leg){
  if(!svg)return;const ns=sortedNights().filter(n=>inSeason(n.date));const box=svg.parentNode;
  if(!ns.length){box.innerHTML='<div class="empty" style="position:absolute;inset:0;display:grid;place-items:center">La courbe apparaîtra après la première soirée.</div>';leg.innerHTML='';return;}
  const ps=[...new Set(ns.flatMap(n=>Object.keys(nightNet(n))))];
  const series=ps.map((s,i)=>{let c=0;const pts=[0].concat(ns.map(n=>{c+=nightNet(n)[s]||0;return c;}));return{s,pts,col:COLORS[i%COLORS.length]};});
  const all=series.flatMap(x=>x.pts);const mn=Math.min(0,...all),mx=Math.max(0,...all);
  leg.innerHTML=series.map(x=>`<span><i style="background:${x.col}"></i>${esc(nm(x.s))} <span class="mute">${eur(x.pts[x.pts.length-1])}</span></span>`).join('');
  const draw=()=>{const W=svg.clientWidth,H=svg.clientHeight;if(!W)return;const narrow=W<520;const pl=narrow?8:54,pr=narrow?8:16,pt=14,pb=26;
    const X=i=>pl+i*(W-pl-pr)/Math.max(1,ns.length),Y=v=>pt+(mx-v)*(H-pt-pb)/Math.max(1,mx-mn);
    const ticks=[mn,mn/2,0,mx/2,mx].filter((v,i,a)=>a.indexOf(v)===i);
    let g=ticks.map(v=>`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(246,239,224,${v===0?.45:.1})"/>${narrow?'':`<text x="${pl-8}" y="${Y(v)+4}" text-anchor="end" font-size="12" fill="#a7c2b4">${Math.round(v)} €</text>`}`).join('');
    g+=ns.map((n,i)=>(ns.length<=12||i%Math.ceil(ns.length/8)===0)?`<text x="${X(i+1)}" y="${H-6}" text-anchor="middle" font-size="11" fill="#a7c2b4">${esc(pd(n.date).toLocaleDateString('fr-FR',{day:'numeric',month:'short'}))}</text>`:'').join('');
    g+=series.map(x=>`<polyline fill="none" stroke="${x.col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${x.pts.map((v,i)=>X(i)+','+Y(v)).join(' ')}"/><circle cx="${X(x.pts.length-1)}" cy="${Y(x.pts[x.pts.length-1])}" r="4.5" fill="${x.col}"/>`).join('');
    svg.innerHTML=g;};
  if(chartRO)chartRO.disconnect();chartRO=new ResizeObserver(draw);chartRO.observe(svg);draw();
}

/* ---------- PROFIL ---------- */
function futCard(p,{mini=false,flip=true}={}){
  const st=p.stats||{};const ovr=p.ovr||0;const tier=ovr>=80?'':ovr>=65?'silver':'red';
  const u=safeUrl(p.photo);
  return `<div class="fut ${mini?'mini':''} ${tier} ${flip?'flip':''}"><div class="in"><div class="face back"><img src="logo.webp" alt="" class="futlogo"></div>
  <div class="face front"><div class="ovr"><b>${ovr}</b><span>${esc(p.poste||'')}</span></div>
  <div class="ph" style="${u?`background-image:url('${u}')`:''}">${u?'':esc((p.pseudo||p.name||'?')[0].toUpperCase())}</div>
  <div class="nm">${esc(p.pseudo||p.name||'')}</div><div class="real">${esc(p.name||'')}</div>
  <div class="st">${STATS.map(k=>`<div><b>${st[k]??'–'}</b>${k}</div>`).join('')}</div></div></div></div>`;}
function openProfile(s){
  const p=P(s);const ct=cashTable().find(x=>x.s===s)||{n:0,w:0,net:0,best:0};const pt=pointsTable().find(x=>x.s===s);
  const rv=rivals(s);const B=badges().filter(b=>b.s===s);
  const bym={};S.nights.filter(n=>inSeason(n.date)).forEach(n=>{const v=nightNet(n)[s];if(v!==undefined){const m=pd(n.date).getMonth();bym[m]=(bym[m]||0)+v;}});
  const worst=Object.entries(bym).sort((a,b)=>a[1]-b[1])[0];
  modal(`<div style="padding-top:10px">${futCard(p,{flip:false})}</div>
  <h2 style="text-align:center;margin-top:16px">${esc(nm(s))}</h2>
  <p class="scout" style="text-align:center">${esc(p.scout||'')}</p>
  <div class="kpis" style="margin-top:18px"><div class="kpi"><b>${ct.n}</b><span>soirées</span></div><div class="kpi"><b>${ct.w}</b><span>victoires</span></div><div class="kpi"><b class="${ct.net>=0?'pos':'neg'}" style="font-size:24px">${eur(ct.net)}</b><span>bilan</span></div></div>
  <div class="grid2" style="gap:10px">
   <div class="panel"><span class="small mute">Sa Némésis</span><div class="who" style="margin-top:6px">${rv.nemesis?av(rv.nemesis[0])+`<span><b>${esc(nm(rv.nemesis[0]))}</b> <span class="small mute">l’a sorti ${rv.nemesis[1]} fois</span></span>`:'<span class="mute">Personne ne lui fait peur</span>'}</div></div>
   <div class="panel"><span class="small mute">Son souffre-douleur</span><div class="who" style="margin-top:6px">${rv.prey?av(rv.prey[0])+`<span><b>${esc(nm(rv.prey[0]))}</b> <span class="small mute">sorti ${rv.prey[1]} fois</span></span>`:'<span class="mute">N’a encore sorti personne</span>'}</div></div>
   <div class="panel"><span class="small mute">Meilleure soirée</span><div class="num pos" style="font-size:26px">${ct.n?eur(ct.best):'—'}</div></div>
   <div class="panel"><span class="small mute">Pire mois</span><div class="num" style="font-size:26px">${worst&&worst[1]<0?esc(MONTHS[worst[0]])+' <span class="neg" style="font-size:18px">'+eur(worst[1])+'</span>':'—'}</div></div>
  </div>
  ${pt?`<p style="margin-top:12px">En ligne : <b>${pt.pts} pokints</b> sur ${pt.g} partie${pt.g>1?'s':''}, ${pt.w} victoire${pt.w>1?'s':''}.</p>`:''}
  ${B.length?`<h3 style="margin-top:16px">Badges</h3><div class="row" style="margin-top:8px">${B.map(b=>`<span class="tag gold">${esc(b.t)}</span>`).join('')}</div>`:''}
  ${s===me?`<div class="row" style="margin-top:20px"><button class="btn ghost" data-act="editme">Modifier pseudo ou photo</button><button class="btn ghost" data-act="leave">Ce n\u2019est pas moi</button>${isOwner?'<button class="btn ghost" data-act="settings">Réglages du club</button>':''}</div>`:''}`);
}

/* ---------- SOIRÉE / TABLE PHYSIQUE ---------- */
const LEVELS=[[10,20],[20,40],[40,80],[50,100],[100,200],[200,400],[400,800],[500,1000]];
let setup={players:[],buyIn:20,host:'',dur:20};
function clockState(L){const t=L.timer||{};const dur=(L.dur||20)*60000;const el=(t.before||0)+(t.running?Date.now()-t.at:0);const lvl=Math.min(Math.floor(el/dur),LEVELS.length-1);return{lvl,rem:Math.max(0,dur-(el-lvl*dur)),running:!!t.running,el,dur};}
async function saveLive(L){try{await db.doc('live/night').set(L);}catch(e){toast('Échec de l’enregistrement');}}
function rSoiree(el){
  const L=S.live;
  if(!L||!L.players){
    if(!setup.players.length)setup.players=slots();
    el.innerHTML=`<div class="row" style="justify-content:space-between"><div><h1>Nouvelle soirée</h1><p class="mute">Minuteur, recaves, et à la fin on voit qui raque.</p></div><button class="btn ghost sm" data-act="qrlive">QR code · mode soirée</button></div>
    <div class="grid2" style="margin-top:18px"><div class="panel">
      <label>Qui est là ?</label><div class="toggles ppl">${slots().map(s=>`<button data-tog="${esc(s)}" class="${setup.players.includes(s)?'on':''}" aria-pressed="${setup.players.includes(s)}">${av(s)}<span>${esc(nm(s))}</span></button>`).join('')||'<span class="mute">Aucun joueur inscrit</span>'}</div>
      <div class="row" style="margin-top:6px"><div style="flex:1"><label for="buyin">Cave (€)</label><input id="buyin" type="number" min="1" step="1" inputmode="decimal" value="${setup.buyIn}"></div>
      <div style="flex:1"><label for="dur">Niveau de blindes</label><select id="dur">${[[12,'Turbo · 12 min'],[20,'Classique · 20 min'],[30,'Tranquille · 30 min']].map(([v,l])=>`<option value="${v}" ${setup.dur==v?'selected':''}>${l}</option>`).join('')}</select></div></div>
      <label for="host">Qui reçoit ?</label><select id="host"><option value="">—</option>${slots().map(s=>`<option value="${esc(s)}" ${(setup.host||(S.planning&&S.planning.host))===s?'selected':''}>${esc(nm(s))}</option>`).join('')}</select>
      <div class="row" style="margin-top:18px"><button class="btn" data-act="startnight" ${setup.players.length<2?'disabled':''}>Lancer la soirée</button></div>
    </div>
    <div class="panel"><h3>Une vieille soirée à rentrer ?</h3><p class="mute">Pour que la Ceinture dise la vérité.</p><button class="btn ghost" data-act="past">Saisir une soirée passée</button></div></div>`;
    return;}
  const c=clockState(L);const [sb,bb]=LEVELS[c.lvl];const nx=LEVELS[c.lvl+1];const b=belt();
  const ins=Object.values(L.players).reduce((a,p)=>a+(p.buyins||0),0)*L.buyIn;
  el.innerHTML=`<div class="row" style="justify-content:space-between"><h1>Soirée du ${esc(fdate(L.date))}</h1><div class="row">${L.host?'<span class="tag">Chez '+esc(nm(L.host))+'</span>':''}<button class="btn ghost sm" data-act="qrlive">QR code · mode soirée</button><a class="btn sm" href="#live">Micro &amp; journal${(L.notes||[]).length?' ('+L.notes.length+')':''}</a></div></div>
  <div class="grid2" style="margin-top:16px;align-items:start">
   <div><div class="clock" id="clock"><div class="lvl">Niveau ${c.lvl+1}</div><div class="time" id="ctime">--:--</div><div class="blinds">${sb} / ${bb}</div><div class="next">${nx?`Ensuite ${nx[0]} / ${nx[1]}`:'Dernier niveau'}</div></div>
    <div class="row" style="justify-content:center;margin-top:12px"><button class="btn ghost sm" data-clk="prev" aria-label="Niveau précédent">◀ Niveau</button><button class="btn sm" data-clk="toggle">${c.running?'Pause':'Démarrer'}</button><button class="btn ghost sm" data-clk="next" aria-label="Niveau suivant">Niveau ▶</button><button class="btn ghost sm" data-clk="fs">Plein écran</button></div>
    <div class="panel" style="margin-top:16px;text-align:center"><span class="mute small">Dans la caisse</span><div class="num" style="font-size:40px;color:var(--gold)">${eurAbs(ins)}</div><span class="small mute">Cave ${eurAbs(L.buyIn)}</span></div></div>
   <div><div class="plist">${Object.entries(L.players).map(([s,p])=>`<div class="prow ${p.out?'out':''}"><div><div class="who">${av(s)}<div><b>${esc(nm(s))}</b> ${s===b.holder?'<span class="tag gold">Ceinture · prime</span>':''} ${p.out?`<span class="tag red">Sorti${p.outBy?' par '+esc(nm(p.outBy)):''}</span>`:''}<div class="small mute">${p.buyins} cave${p.buyins>1?'s':''} · ${eurAbs(p.buyins*L.buyIn)} · ${p.allins||0} tapis</div></div></div></div>
     <div class="row" style="gap:6px;justify-content:flex-end"><div class="ctr" title="Recaves"><button data-rb="${esc(s)}" data-d="-1" aria-label="Retirer une cave">−</button><span class="num">${p.buyins}</span><button data-rb="${esc(s)}" data-d="1" aria-label="Ajouter une cave">+</button></div>
     <button class="btn ghost sm" data-allin="${esc(s)}">Tapis !</button>${p.out?`<button class="btn ghost sm" data-back="${esc(s)}">Recave</button>`:`<button class="btn red sm" data-out="${esc(s)}">Sorti</button>`}</div></div>`).join('')}</div>
    <div class="row" style="margin-top:16px"><button class="btn" data-act="endnight">Terminer et compter</button><button class="btn ghost sm" data-act="cancelnight">Annuler la soirée</button></div></div>
  </div>`;
  tickClock();
}
let lastLvl=-1;
function tickClock(){const L=S.live;const t=$('#ctime')||$('#ltime');if(!L||!t||(view!=='soiree'&&view!=='live'))return;const c=clockState(L);const last=c.lvl===LEVELS.length-1&&c.rem===0;const m=Math.floor(c.rem/60000),s=Math.floor(c.rem%60000/1000);t.textContent=last?'∞':String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');t.classList.toggle('warn',!last&&c.running&&c.rem<60000);
  if(lastLvl!==-1&&c.lvl!==lastLvl){beep(3);render();}lastLvl=c.lvl;}
setInterval(tickClock,250);

function settle(net){const cr=[],de=[];Object.entries(net).forEach(([s,v])=>{v=Math.round(v*100)/100;if(v>0)cr.push([s,v]);else if(v<0)de.push([s,-v]);});
  cr.sort((a,b)=>b[1]-a[1]);de.sort((a,b)=>b[1]-a[1]);const T=[];let i=0,j=0;
  while(i<de.length&&j<cr.length){const x=Math.min(de[i][1],cr[j][1]);if(x>0.005)T.push({from:de[i][0],to:cr[j][0],amt:Math.round(x*100)/100});de[i][1]-=x;cr[j][1]-=x;if(de[i][1]<0.005)i++;if(cr[j][1]<0.005)j++;}return T;}
function transfersHTML(T){return T.length?T.map(t=>`<div class="transfer">${av(t.from)}<b>${esc(nm(t.from))}</b><span class="arrow">→</span>${av(t.to)}<b>${esc(nm(t.to))}</b><span class="amt">${eurAbs(t.amt)}</span></div>`).join(''):'<p class="mute">Personne ne doit rien à personne.</p>';}

function nightForm({live,edit}){
  const L=live?S.live:null;const E=edit||null;const ps=L?Object.keys(L.players):[...new Set(slots().concat(E?Object.keys(E.entries||{}):[]))];
  modal(`<h2>${L?'Fin de soirée : on compte':E?'Modifier la soirée':'Saisir une soirée passée'}</h2>
  <p class="mute small">${L?'Entre ce que chacun a devant lui en jetons convertis en euros.':'Pour chaque joueur présent : ce qu’il a mis au total et ce avec quoi il est reparti. Laisse vide si absent.'}</p>
  ${L?'':`<label for="nf-date">Date</label><input id="nf-date" type="date" value="${today()}"><label for="nf-host">Chez qui ?</label><select id="nf-host"><option value="">—</option>${slots().map(s=>`<option value="${esc(s)}">${esc(nm(s))}</option>`).join('')}</select>`}
  <div class="panel" style="margin-top:12px;padding:10px 12px"><table><thead><tr><th>Joueur</th><th class="r">Misé</th><th class="r">Reparti avec</th></tr></thead><tbody>
  ${ps.map(s=>`<tr><td><span class="who">${av(s)}${esc(nm(s))}</span></td><td class="r">${L?`<span class="num">${eurAbs(L.players[s].buyins*L.buyIn)}</span><input type="hidden" data-in="${esc(s)}" value="${L.players[s].buyins*L.buyIn}">`:`<input data-in="${esc(s)}" type="number" step="0.01" inputmode="decimal" style="width:90px">`}</td><td class="r"><input data-out="${esc(s)}" type="number" step="0.01" inputmode="decimal" style="width:100px" ${L&&L.players[s].out?'value="0"':''}></td></tr>`).join('')}
  </tbody></table></div>
  <p id="nf-check" class="small" style="margin-top:8px"></p>
  <label for="nf-phx">Le Phénix de la soirée (gagné après avoir presque tout perdu)</label><select id="nf-phx"><option value="">Personne</option>${ps.map(s=>`<option value="${esc(s)}">${esc(nm(s))}</option>`).join('')}</select>
  <label for="nf-photo">${E&&E.photo?'Remplacer la photo (sinon on garde l\u2019actuelle)':'Photo de la soirée'}</label><input id="nf-photo" type="file" accept="image/*">
  <label for="nf-note">Le mot de la fin</label><input id="nf-note" maxlength="140" placeholder="Hugo a encore joué 7-2…">
  <div id="nf-tr" style="margin-top:12px"></div>
  <div class="row" style="margin-top:16px"><button class="btn" id="nf-save">Enregistrer la soirée</button></div>`);
  const sheet=$('#sheet');
  if(E){$('#nf-date').value=E.date||today();$('#nf-host').value=E.host||'';$('#nf-phx').value=E.phoenix||'';$('#nf-note').value=E.note||'';
    Object.entries(E.entries||{}).forEach(([s,x])=>{const i=sheet.querySelector(`[data-in="${CSS.escape(s)}"]`),o=sheet.querySelector(`[data-out="${CSS.escape(s)}"]`);if(i)i.value=x.in;if(o)o.value=x.out;});
    $('#nf-save').textContent='Enregistrer les modifications';}
  const read=()=>{const e={};sheet.querySelectorAll('[data-out]').forEach(i=>{const s=i.dataset.out;const inp=sheet.querySelector(`[data-in="${CSS.escape(s)}"]`);const a=parseFloat(inp.value),o=parseFloat(i.value);if((a||0)===0&&(o||0)===0&&!S.live)return;if(!isNaN(a)||!isNaN(o)){if(!isNaN(a)&&!isNaN(o))e[s]={in:a,out:o};else e[s]={in:a||0,out:o||0,partial:true};}});return e;};
  const upd=()=>{const e=read();const ti=Object.values(e).reduce((a,x)=>a+x.in,0),to=Object.values(e).reduce((a,x)=>a+x.out,0);const d=Math.round((to-ti)*100)/100;
    $('#nf-check').innerHTML=Object.keys(e).length?(Math.abs(d)<0.01?`<span class="pos">Le compte est bon : ${eurAbs(ti)} misés, ${eurAbs(to)} répartis.</span>`:`<span class="neg">Écart de ${eur(d)} entre ce qui a été misé (${eurAbs(ti)}) et ce qui est reparti (${eurAbs(to)}).</span>`):'';
    const net={};Object.entries(e).forEach(([s,x])=>net[s]=x.out-x.in);$('#nf-tr').innerHTML=Object.keys(e).length?'<h3>Qui paie qui</h3>'+transfersHTML(settle(net)):'';};
  sheet.addEventListener('input',upd);upd();
  $('#nf-save').onclick=async()=>{const e=read();if(Object.keys(e).length<2){toast('Il faut au moins deux joueurs');return;}
    Object.values(e).forEach(x=>delete x.partial);
    const btn=$('#nf-save');btn.disabled=true;btn.textContent='Enregistrement…';
    let ph=E?E.photo||null:null;const f=$('#nf-photo').files[0];if(f){ph=await upload(f)||ph;}
    const id=E?E.id:rid();const n={id,date:L?L.date:($('#nf-date').value||today()),host:L?L.host||'':$('#nf-host').value,entries:e,phoenix:$('#nf-phx').value||null,photo:ph,note:$('#nf-note').value.slice(0,140),created:E?E.created||Date.now():Date.now(),by:E?E.by||me:me};
    if(E){['buyIn','elims','allins','notes','debrief'].forEach(k=>{if(E[k]!==undefined)n[k]=E[k];});n.edited=Date.now();n.editedBy=me;}
    if(L){n.buyIn=L.buyIn;n.elims=Object.entries(L.players).filter(([,p])=>p.outBy).map(([s,p])=>({victim:s,by:p.outBy}));n.allins={};Object.entries(L.players).forEach(([s,p])=>{if(p.allins)n.allins[s]=p.allins;});if((L.notes||[]).length)n.notes=L.notes;}
    try{const prev=belt().holder;await db.doc('nights/'+id).set(n);if(L)await db.doc('live/night').delete();closeModal();
      if(E){toast('Soirée modifiée');return;}toast('Soirée enregistrée');const w=nightWinner(n);if(w)celebrate(w,prev,id);}
    catch(err){btn.disabled=false;btn.textContent='Enregistrer la soirée';toast('Échec : '+(err.code||'erreur'));}};
}
function celebrate(w,prev,id){modal(`<div style="text-align:center"><div class="belt" style="max-width:420px;margin:0 auto">${beltSVG()}<span class="face" style="${photo(w)?`background-image:url('${photo(w)}')`:''}">${photo(w)?'':esc(ini(w))}</span></div>
  <h1 style="margin-top:12px">${esc(nm(w))}</h1><p class="mute">${prev===w?'défend la Ceinture avec succès':'repart avec la Ceinture'}</p><div class="row" style="justify-content:center;margin-top:14px"><button class="btn" data-close>Champagne</button>${id?`<button class="btn ghost" data-debrief="${esc(id)}">Le débrief</button>`:''}</div></div>`);for(let i=0;i<10;i++)setTimeout(()=>fly(pick(['🏆','🔥','💰','🥂'])),i*120);}

function nightDetail(id){const n=S.nights.find(x=>x.id===id);if(!n)return;const net=nightNet(n);const rows=Object.entries(net).sort((a,b)=>b[1]-a[1]);
  modal(`<h2>Soirée du ${esc(fdate(n.date))}</h2><p class="mute">${n.host?'Chez '+esc(nm(n.host)):''}${n.note?' · « '+esc(n.note)+' »':''}</p>
  ${n.photo?`<img src="${esc(safeUrl(n.photo))}" alt="Photo de la soirée" style="width:100%;border-radius:14px;margin-top:10px">`:''}
  <div class="panel" style="margin-top:12px"><table><tbody>${rows.map(([s,v],i)=>`<tr><td class="rank">${i+1}</td><td><span class="who">${av(s)}${esc(nm(s))}${s===n.phoenix?' <span class="tag red">Phénix</span>':''}</span></td><td class="r small mute">${eurAbs(n.entries[s].in)} → ${eurAbs(n.entries[s].out)}</td><td class="r num ${v>=0?'pos':'neg'}">${eur(v)}</td></tr>`).join('')}</tbody></table></div>
  <h3 style="margin-top:14px">Qui paie qui</h3>${transfersHTML(settle(net))}
  ${(n.elims||[]).length?`<h3 style="margin-top:14px">Exécutions</h3><p class="small">${n.elims.map(e=>esc(nm(e.victim))+' sorti par '+esc(nm(e.by))).join(' · ')}</p>`:''}
  ${(n.notes||[]).length?`<h3 style="margin-top:14px">Journal</h3><div class="journal small">${n.notes.map(x=>`<div class="jn">${av(x.by)}<div><span>${esc(x.text)}</span><time>${hhmm(x.at)}</time></div></div>`).join('')}</div>`:''}
  <h3 style="margin-top:14px">Enregistrement de la soirée</h3>${n.transcript?`<p class="small mute">Transcription ${esc(n.transcript.source||'')} · ${(n.transcript.words||0).toLocaleString('fr-FR')} mots, gardée pour analyser la partie.</p><div class="row"><button class="btn ghost sm" data-transcript="${esc(n.id)}">Lire la transcription</button><button class="btn ghost sm" data-addtranscript="${esc(n.id)}">Remplacer</button></div>`:`<p class="small mute">Vous avez enregistré la soirée (Granola, dictaphone…) ? Colle la transcription ici, elle sera gardée pour analyser la partie.</p><button class="btn ghost sm" data-addtranscript="${esc(n.id)}">Ajouter la transcription</button>`}
  <div class="row" style="margin-top:16px"><button class="btn sm" data-debrief="${esc(n.id)}">${n.debrief?'Le débrief':'Générer le débrief'}</button><button class="btn ghost sm" data-editnight="${esc(n.id)}">Modifier</button>${isOwner||n.by===me?`<button class="btn ghost sm" data-delnight="${esc(n.id)}">Supprimer cette soirée</button>`:''}</div>`);}

/* ---------- SOUVENIRS ---------- */
const KINDS={legend:'Coup légendaire',badbeat:'Bad beat',night:'Soirée'};
function rSouvenirs(el){const ms=S.memories.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  el.innerHTML=`<div class="row" style="justify-content:space-between"><div><h1>Les souvenirs</h1><p class="mute">Les coups dont on parlera encore dans dix ans.</p></div><button class="btn" data-act="addmem">Ajouter un souvenir</button></div>
  <div class="mems" style="margin-top:18px">${ms.length?ms.map((m,i)=>`<article class="mem" data-mem="${esc(m.id)}" style="--rot:${[-1.5,1,-.5,1.8,-1][i%5]}deg">${m.photo?`<img src="${esc(safeUrl(m.photo))}" alt="" loading="lazy">`:`<div class="noimg">${esc(KINDS[m.kind]||'')}</div>`}
   <div class="k">${esc(KINDS[m.kind]||'')}</div><h3>${esc(m.title)}</h3><p>${esc(m.story)}</p><div class="meta"><span>${esc(fdate(m.date))}</span><button class="fire ${(m.fires||{})[me]?'on':''}" data-fire="${esc(m.id)}">🔥 ${Object.keys(m.fires||{}).length}</button></div></article>`).join(''):'<div class="empty" style="column-span:all">Rien encore. Balance la photo de ce fameux river.</div>'}</div>`;}
function memForm(){modal(`<h2>Nouveau souvenir</h2>
  <label for="m-photo">Photo</label><input id="m-photo" type="file" accept="image/*">
  <label for="m-title">Titre</label><input id="m-title" maxlength="70" placeholder="La quinte flush de Massoud">
  <label for="m-kind">Genre</label><select id="m-kind">${Object.entries(KINDS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>
  <label for="m-story">Raconte la main</label><textarea id="m-story" maxlength="1200" placeholder="Qui avait quoi, le board, qui a relancé, la tête de l'autre quand la river est tombée…"></textarea>
  <label>Qui était dans le coup ?</label><div class="toggles" id="m-who">${slots().map(s=>`<button type="button" data-w="${esc(s)}">${esc(nm(s))}</button>`).join('')}</div>
  <div id="m-vicw" hidden><label for="m-vic">La victime du bad beat</label><select id="m-vic"><option value="">—</option>${slots().map(s=>`<option value="${esc(s)}">${esc(nm(s))}</option>`).join('')}</select></div>
  <label for="m-date">Date</label><input id="m-date" type="date" value="${today()}">
  <div class="row" style="margin-top:16px"><button class="btn" id="m-save">Graver dans la légende</button></div>`);
  $('#m-who').onclick=e=>{const b=e.target.closest('[data-w]');if(b)b.classList.toggle('on');};
  $('#m-kind').onchange=e=>$('#m-vicw').hidden=e.target.value!=='badbeat';
  $('#m-save').onclick=async()=>{const title=$('#m-title').value.trim();if(!title){toast('Donne-lui un titre');return;}const b=$('#m-save');b.disabled=true;b.textContent='Envoi…';
    let ph=null;const f=$('#m-photo').files[0];if(f)ph=await upload(f);
    const id=rid();const m={id,title,kind:$('#m-kind').value,story:$('#m-story').value.trim(),players:[...document.querySelectorAll('#m-who .on')].map(x=>x.dataset.w),victim:$('#m-vic').value||null,date:$('#m-date').value||today(),photo:ph,fires:{},by:me,created:Date.now()};
    try{await db.doc('memories/'+id).set(m);closeModal();toast('Souvenir gravé');}catch(err){b.disabled=false;b.textContent='Graver dans la légende';toast('Échec : '+(err.code||'erreur'));}};}
function memDetail(id){const m=S.memories.find(x=>x.id===id);if(!m)return;modal(`<div class="memfull">${m.photo?`<img src="${esc(safeUrl(m.photo))}" alt="">`:''}
  <p class="small" style="color:var(--red);font-weight:700;margin-top:12px;text-transform:uppercase">${esc(KINDS[m.kind]||'')}</p><h2>${esc(m.title)}</h2><p class="mute small">${esc(fdate(m.date))}${m.by?' · raconté par '+esc(nm(m.by)):''}</p>
  <p style="white-space:pre-wrap;margin-top:12px">${esc(m.story)}</p>
  ${(m.players||[]).length?`<div class="row" style="margin-top:12px">${m.players.map(s=>`<span class="who">${av(s)}${esc(nm(s))}</span>`).join('')}</div>`:''}
  ${m.victim?`<p style="margin-top:10px">Victime : <b>${esc(nm(m.victim))}</b></p>`:''}
  <div class="row" style="margin-top:16px"><button class="btn ${(m.fires||{})[me]?'red':'ghost'}" data-fire="${esc(m.id)}">🔥 ${Object.keys(m.fires||{}).length}</button>${isOwner||m.by===me?`<button class="btn ghost sm" data-delmem="${esc(m.id)}">Supprimer</button>`:''}</div></div>`);}

/* ---------- PLANNING ---------- */
function hostSuggestion(){const c={};slots().forEach(s=>c[s]=0);S.nights.forEach(n=>{if(n.host&&c[n.host]!==undefined)c[n.host]++;});const last=sortedNights().slice(-1)[0];return Object.entries(c).filter(([s])=>!last||s!==last.host).sort((a,b)=>a[1]-b[1])[0]?.[0]||null;}
function rPlanning(el){const p=S.planning||{dates:[],items:[]};const ds=(p.dates||[]).slice().sort((a,b)=>a.d.localeCompare(b.d)).filter(x=>x.d>=today()||x.d===p.chosen);
  const bestN=Math.max(0,...ds.map(x=>Object.keys(x.votes||{}).length));const sug=hostSuggestion();
  el.innerHTML=`<h1>La prochaine</h1>${p.chosen?`<p style="font-size:20px;margin-top:6px">C’est calé : <b style="color:var(--gold)">${esc(pd(p.chosen).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}))}</b>${p.host?' chez <b>'+esc(nm(p.host))+'</b>':''} · ${until(p.chosen)===0?'c\u2019est ce soir':'dans '+until(p.chosen)+' jour'+(until(p.chosen)>1?'s':'')}</p>`:'<p class="mute">Balance des dates, coche quand t’es chaud.</p>'}
  <div class="grid2" style="margin-top:18px;align-items:start">
   <div class="panel"><h3>Quand ?</h3><div class="dates" style="margin-top:12px">${ds.length?ds.map(x=>{const v=Object.keys(x.votes||{});const mine=(x.votes||{})[me];return `<div class="date ${v.length===bestN&&bestN>0?'best':''}"><div class="d">${pd(x.d).getDate()}<small>${esc(pd(x.d).toLocaleDateString('fr-FR',{weekday:'short',month:'short'}))}</small></div>
     <div><div class="avs">${v.map(s=>av(s)).join('')||'<span class="small mute">Personne encore</span>'}</div>${x.d===p.chosen?'<span class="tag gold" style="margin-top:4px">Date retenue</span>':''}</div>
     <div class="row" style="gap:6px"><button class="btn sm ${mine?'':'ghost'}" data-dispo="${esc(x.d)}">${mine?'Dispo':'Je suis dispo'}</button>${x.d!==p.chosen?`<button class="btn ghost sm" data-choose="${esc(x.d)}">Retenir</button>`:''}</div></div>`;}).join(''):'<div class="empty">Aucune date proposée.</div>'}</div>
     <div class="row" style="margin-top:12px"><input type="date" id="newdate" min="${today()}" style="flex:1;width:auto"><button class="btn sm" data-act="adddate">Proposer</button></div></div>
   <div><div class="panel"><h3>Chez qui ?</h3><p class="small mute">Au tour de ${sug?'<b>'+esc(nm(sug))+'</b>':'quelqu’un'} d’après les dernières soirées.</p>
     <select id="phost" style="margin-top:8px"><option value="">—</option>${slots().map(s=>`<option value="${esc(s)}" ${p.host===s?'selected':''}>${esc(nm(s))}</option>`).join('')}</select></div>
    <div class="panel" style="margin-top:16px"><h3>Qui apporte quoi</h3>${(p.items||[]).map(it=>`<div class="item"><span>${esc(it.label)}</span>${it.by?`<span class="who" style="flex:none">${av(it.by)}${esc(nm(it.by))}</span>`:''}<button class="btn ghost sm" data-claim="${esc(it.id)}">${it.by===me?'Je lâche':'Je prends'}</button><button class="btn ghost sm" data-delitem="${esc(it.id)}" aria-label="Retirer">×</button></div>`).join('')||'<p class="mute small">Rien sur la liste.</p>'}
     <div class="row" style="margin-top:10px"><input id="newitem" maxlength="60" placeholder="Bières, chips, jetons…" style="flex:1;width:auto"><button class="btn sm" data-act="additem">Ajouter</button></div></div></div>
  </div>${foodHTML()}`;
  $('#phost').onchange=e=>savePlan({host:e.target.value});}
async function savePlan(patch){const p=Object.assign({dates:[],items:[],host:'',chosen:''},S.planning||{},patch);S.planning=p;render();try{await db.doc('planning/next').set(p);}catch(e){toast('Échec');}}

/* ---------- EN LIGNE ---------- */
const T=()=>S.table;
const GEGE=`<svg viewBox="0 0 64 64" class="gegesvg" aria-label="Gégé le croupier"><circle cx="32" cy="32" r="31" fill="#141414" stroke="#f2c14e" stroke-width="2"/><path d="M14 64c2-12 9-18 18-18s16 6 18 18" fill="#f6efe0"/><path d="M26 47l-6-3v8zM38 47l6-3v8z" fill="#e5383b"/><circle cx="32" cy="48" r="2.4" fill="#a8212a"/><ellipse cx="32" cy="30" rx="12" ry="14" fill="#d6a07a"/><path d="M19 26c0-11 26-11 26 0l-2-4c-6-5-16-5-22 0z" fill="#2b1a10"/><path d="M18 22h28l-3-6H21z" fill="#141414"/><rect x="17" y="21" width="30" height="3" rx="1" fill="#e5383b"/><circle cx="27" cy="30" r="1.6" fill="#141414"/><circle cx="37" cy="30" r="1.6" fill="#141414"/><path d="M26 37q6 3 12 0" stroke="#141414" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M25 34q7-3 14 0" stroke="#2b1a10" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`;
let tableInst=null,practiceInst=null;
function tableOpts(){return{me,nameOf:nm,photoOf:photo,
  act:(a,extra)=>croupier('act',{action:a,amount:extra.amount,seq:extra.seq}),
  show:()=>croupier('show'),
  onExit:()=>{if(practiceInst){stopPractice();render();}else location.hash='accueil';},
  join:()=>croupier('sit'),
  react:e=>{const id=rid();react(e,me,id);try{fxChan&&fxChan.send({type:'broadcast',event:'react',payload:{e,from:me,id}});}catch(err){}},
  says:()=>lastSay,toast,
  onChat:()=>{document.body.classList.toggle('chatopen');syncChatBar();if(document.body.classList.contains('chatopen'))setTimeout(()=>$('#chatIn')&&$('#chatIn').focus(),50);}};}
function stopPractice(){if(practiceInst){practiceInst.destroy();practiceInst=null;}document.body.classList.remove('pkplay');}
function startPractice(){const el=$('#v-enligne');if(tableInst){tableInst.destroy();tableInst=null;}stopPractice();
  el.innerHTML=`<div class="row" style="justify-content:space-between"><h2 style="font-size:clamp(20px,4vw,28px)">Entraînement contre 3 bots</h2><button class="btn ghost sm" data-act="quitpractice">Quitter l\u2019entraînement</button></div><div id="practiceRoot"></div>`;
  practiceInst=createPractice($('#practiceRoot'),Object.assign(tableOpts(),{onEnd:won=>{setTimeout(()=>{if(!practiceInst)return;toast(won?'Victoire ! Relance quand tu veux.':'Perdu. Une revanche ?');},1500);}}));document.body.classList.add('pkplay');}
function rOnline(el){
  const t=T();const b=belt();
  if(t&&t.status==='playing'&&practiceInst){stopPractice();toast('Une vraie partie commence !');}
  if(practiceInst)return;
  if(t&&t.status==='playing'){
    if(!tableInst||!el.querySelector('#tableRoot')){if(tableInst)tableInst.destroy();el.innerHTML='<div id="tableRoot"></div>';tableInst=createTable($('#tableRoot'),tableOpts());}
    tableInst.update(t,(t.hand&&(t.hand.players||[]).includes(me)&&myCardsHand===t.handNo)?myCards:null);
    return;}
  if(tableInst){tableInst.destroy();tableInst=null;document.body.classList.remove('chatopen');}
  if(!t||t.status!=='playing'){
    const seats=(t&&t.status==='lobby'?t.seats:[])||[];const v=S.votes&&S.votes.v||{};const tally={};Object.values(v).forEach(c=>tally[c]=(tally[c]||0)+1);const mx=Math.max(1,...Object.values(tally));
    const last=t&&t.status==='finished'?t:null;const res=S.results.slice().sort((a,b)=>(b.created||0)-(a.created||0)).slice(0,5);
    el.innerHTML=`<h1>La table en ligne</h1><p class="mute">1 000 pokints chacun. Blindes ×2 toutes les 10 mains. Le dernier debout prend 10 points.</p>
    ${last?`<div class="panel lastwin" style="margin-top:16px;border-color:var(--gold)"><div class="who">${av(last.winner,'lg')}<div style="flex:1"><span class="mute small">Dernière partie</span><h2>${esc(nm(last.winner))} remporte la partie</h2></div></div><div class="row" style="margin-top:12px"><button class="btn red" data-act="rematch">Rejouer avec les mêmes</button><button class="btn ghost sm" data-act="showlast">Voir le podium</button></div></div>`:''}
    <div class="grid2" style="margin-top:16px;align-items:start">
     <div class="panel"><h3>Autour de la table (${seats.length}/9)</h3><div class="plist" style="margin-top:12px">${seats.map(s=>`<div class="prow"><span class="who">${av(s)}<b>${esc(nm(s))}</b>${s===b.holder?' <span class="tag gold">Champion · prime +5</span>':''}${s===topVote(tally)?' <span class="tag red">Challenger</span>':''}</span></div>`).join('')||'<p class="mute">Personne n’est assis.</p>'}</div>
      <div class="row" style="margin-top:14px">${seats.includes(me)?'<button class="btn ghost" data-act="stand">Me lever</button>':'<button class="btn" data-act="sit">Rejoindre la table</button>'}<button class="btn red" data-act="startgame" ${seats.length<2||!seats.includes(me)?'disabled':''}>Distribuer</button></div>
      <p class="small mute" style="margin-top:10px">Gégé distribue. Personne ne voit le paquet.</p><button class="btn ghost sm" data-act="practice" style="margin-top:10px">S\u2019entraîner contre 3 bots</button></div>
     <div class="panel"><h3>Votez pour le challenger</h3><p class="small mute">+5 pokints s’il sort ${b.holder?esc(nm(b.holder)):'le champion'}.</p>
      <div class="vote" style="margin-top:10px">${slots().filter(s=>s!==b.holder).map(s=>`<button class="${v[me]===s?'on':''}" data-vote="${esc(s)}">${av(s)}<span style="flex:1"><b>${esc(nm(s))}</b><div class="bar" style="width:${(tally[s]||0)/mx*100}%"></div></span><span class="num">${tally[s]||0}</span></button>`).join('')}</div></div>
    </div>
    ${res.length?`<div class="sec"><h2>Dernières parties</h2><div class="panel scroll"><table><thead><tr><th>Date</th><th>Podium</th><th class="r">Points du vainqueur</th></tr></thead><tbody>${res.map(r=>`<tr><td>${esc(fdate(r.date))}</td><td>${(r.ranking||[]).slice(0,3).map((s,i)=>['🥇','🥈','🥉'][i]+' '+esc(nm(s))).join(' &nbsp; ')}</td><td class="r num">${r.points&&r.points[r.ranking[0]]||0}</td></tr>`).join('')}</tbody></table></div></div>`:''}`;
    return;}
}
function topVote(tally){const e=Object.entries(tally).sort((a,b)=>b[1]-a[1]);return e.length?e[0][0]:null;}
async function croupier(op,extra={},silent=op==='tick'){try{const {data,error}=await sb.functions.invoke('croupier',{body:Object.assign({op},extra)});
  if(error){let m='Gégé ne répond pas';try{const j=await error.context.json();if(j&&j.error)m=j.error;}catch(e){}if(!silent)toast(m);return false;}return true;}catch(e){if(!silent)toast('Gégé ne répond pas');return false;}}
let acting=false;
async function pkAction(a){if(acting)return;acting=true;const extra={action:a};if(a==='raise'){extra.amount=+$('#raiseAmt').value;}
  if(a==='afk'){acting=false;croupier('tick');return;}
  await croupier('act',extra);acting=false;}
let lastFinished=null;
function showResults(t,tries=0){const r=S.results.filter(x=>(x.created||0)>=(t.started||0)).sort((a,b)=>(b.created||0)-(a.created||0))[0];if(!r||!r.ranking){if(tries<6)setTimeout(()=>showResults(t,tries+1),800);return;}
  const w=r.ranking[0];const u=photo(w);const medals=['🥇','🥈','🥉'];
  const prime=r.champion&&r.elimBy&&r.elimBy[r.champion]?`<p class="small" style="margin-top:6px"><span class="tag red">Prime</span> ${esc(nm(r.elimBy[r.champion]))} a sorti le champion ${esc(nm(r.champion))}</p>`:'';
  modal(`<div class="winner" data-results="1"><p class="mute small">Partie terminée · ${(r.ranking||[]).length} joueurs</p>
   <div class="wface" style="${u?`background-image:url('${u}')`:''}">${u?'':esc(ini(w))}</div>
   <h1>${esc(nm(w))}</h1><p class="wsub">remporte la table${w===me?' — bien joué !':''}</p>${prime}
   <div class="panel" style="margin-top:14px;text-align:left">${r.ranking.map((s,i)=>`<div class="transfer"><span class="rank">${medals[i]||i+1}</span>${av(s)}<b>${esc(nm(s))}</b><span class="amt">+${r.points[s]||0}</span></div>`).join('')}</div>
   <div class="row" style="justify-content:center;margin-top:16px"><button class="btn ghost" data-close>Retour au lobby</button><button class="btn red" data-act="rematch">Rejouer</button></div>
   <p class="small mute" style="margin-top:8px">Rejouer relance une partie avec les mêmes joueurs.</p></div>`);
  for(let i=0;i<16;i++)setTimeout(()=>fly(pick(['🏆','🎉','💰','🔥','🃏']),i===0?nm(w):''),i*110);}
async function fetchMine(){const t=T();if(!t||!t.hand||!me){myCards=null;return;}if(myCardsHand===t.handNo&&myCards)return;
  if(!(t.hand.players||[]).includes(me)){myCards=null;myCardsHand=t.handNo;return;}
  const {data}=await sb.from('hole_cards').select('hand_no,cards').eq('slot',me).maybeSingle();
  if(data&&data.hand_no===t.handNo){myCards=data.cards;myCardsHand=t.handNo;render();}else if(myCardsHand!==t.handNo){myCards=null;}}
/* ================= BOUFFE (commande groupée, chacun paie sa part) ================= */
const JAP={name:'FSS',note:'Servis avec soupe et salade (+ riz pour N3, N4 et les compositions)',
  menus:[{id:'N1',price:14.5,desc:'8 california saumon avocat, 8 california « Royal »'},{id:'N2',price:12.9,desc:'8 california saumon avocat, 8 maki printemps'},
    {id:'N3',price:14.9,desc:'8 california saumon avocat, 6 sashimi saumon, 4 nêms poulet'},{id:'N4',price:14.9,desc:'4 california saumon avocat, 3 sashimi saumon, 2 sushi saumon, 4 nêms poulet'}],
  compo:[{id:'MC2',n:2,price:11.8},{id:'MC3',n:3,price:14.8},{id:'MC4',n:4,price:17.8},{id:'MC5',n:5,price:20.8}],
  plats:[{id:'p1',name:'6 raviolis poulet légumes'},{id:'p2',name:'8 california saumon avocat'},{id:'p3',name:'4 sushi',v:['variés','saumon']},
    {id:'p4',name:'6 sashimi',v:['variés','saumon']},{id:'p5',name:'8 maki',v:['saumon','thon']},{id:'p6',name:'4 brochettes',sub:'poulet, boulette, bœuf fromage, aile'}]};
const FOOD=()=>store.get('food/next')||{resto:'japonais',orders:{}};
let foodDraft=null;
const fprice=n=>n.toFixed(2).replace('.',',')+' €';
function orderLabel(o){if(!o)return'';const m=JAP.menus.find(x=>x.id===o.menu);if(m)return m.id+(o.note?' · '+o.note:'');
  const c=JAP.compo.find(x=>x.id===o.menu);if(!c)return'';const parts=(o.plats||[]).map(p=>{const pl=JAP.plats.find(x=>x.id===p.id);return (p.k>1?p.k+'× ':'')+(pl?pl.name:p.id)+(p.v?' '+p.v:'');});
  return c.id+' : '+parts.join(', ')+(o.note?' · '+o.note:'');}
function orderPrice(o){const m=JAP.menus.find(x=>x.id===o.menu)||JAP.compo.find(x=>x.id===o.menu);return m?m.price:0;}
function foodHTML(){const F=FOOD();const mine=F.orders&&F.orders[me];
  if(!foodDraft){foodDraft=mine?{menu:mine.menu,counts:Object.fromEntries((mine.plats||[]).map(p=>[p.id,p.k||1])),vars:Object.fromEntries((mine.plats||[]).filter(p=>p.v).map(p=>[p.id,p.v])),note:mine.note||''}:{menu:'',counts:{},vars:{},note:''};}
  const d=foodDraft;const c=JAP.compo.find(x=>x.id===d.menu);const tot=Object.values(d.counts).reduce((a,b)=>a+b,0);
  const who=slots();const done=who.filter(s=>F.orders&&F.orders[s]);
  return `<div class="panel food" style="margin-top:18px"><div class="row" style="justify-content:space-between"><h3>Ce soir on mange · ${esc(JAP.name)}</h3><span class="tag">${done.length}/${who.length} commandes</span></div>
   <p class="small mute">${esc(JAP.note)}</p>
   <div class="fmenus">${JAP.menus.map(m=>`<button class="fm ${d.menu===m.id?'on':''}" data-fmenu="${m.id}"><b>${m.id}</b><span>${fprice(m.price)}</span><small>${esc(m.desc)}</small></button>`).join('')}
    ${JAP.compo.map(m=>`<button class="fm compo ${d.menu===m.id?'on':''}" data-fmenu="${m.id}"><b>${m.id}</b><span>${fprice(m.price)}</span><small>${m.n} plats au choix</small></button>`).join('')}</div>
   ${c?`<div class="fplats"><p class="small">Choisis <b>${c.n} plats</b> : <span class="${tot===c.n?'pos':tot>c.n?'neg':''}">${tot}/${c.n}</span></p>${JAP.plats.map(p=>`<div class="fp"><div><b>${esc(p.name)}</b>${p.sub?`<small>${esc(p.sub)}</small>`:''}${p.v&&d.counts[p.id]?`<div class="fv">${p.v.map(v=>`<button class="${(d.vars[p.id]||p.v[0])===v?'on':''}" data-fvar="${p.id}|${esc(v)}">${esc(v)}</button>`).join('')}</div>`:''}</div>
     <div class="ctr"><button data-fcount="${p.id}|-1" aria-label="Retirer">−</button><span class="num">${d.counts[p.id]||0}</span><button data-fcount="${p.id}|1" aria-label="Ajouter" ${tot>=c.n?'disabled':''}>+</button></div></div>`).join('')}</div>`:''}
   <div class="row" style="margin-top:12px"><input id="fnote" maxlength="60" placeholder="Sans wasabi, sauce sucrée…" value="${esc(d.note)}" style="flex:1;width:auto"><button class="btn sm" data-act="foodsave" ${!d.menu||(c&&tot!==c.n)?'disabled':''}>${mine?'Modifier ma commande':'Valider ma commande'}</button></div>
   <div class="forders">${who.map(s=>{const o=F.orders&&F.orders[s];return `<div class="fo ${o?'':'none'}">${av(s)}<div><b>${esc(nm(s))}</b><span>${o?esc(orderLabel(o)):'Pas encore commandé'}</span></div>${o?`<em>${fprice(orderPrice(o))}</em>`:''}</div>`;}).join('')}</div>
   <div class="row" style="margin-top:12px"><button class="btn ghost sm" data-act="foodcopy" ${done.length?'':'disabled'}>Copier la commande</button>${mine?'<button class="btn ghost sm" data-act="foodcancel">Annuler la mienne</button>':''}<button class="btn ghost sm" data-act="foodreset">Nouvelle commande</button></div></div>`;}
function foodText(){const F=FOOD();const os=Object.entries(F.orders||{});const tally={};os.forEach(([,o])=>{const k=orderLabel(o);tally[k]=(tally[k]||0)+1;});
  const lines=Object.entries(tally).map(([k,n])=>(n>1?n+' × ':'')+k);const tot=os.reduce((a,[,o])=>a+orderPrice(o),0);
  return `Commande ${JAP.name} (${os.length} personnes)\n`+lines.map(l=>'- '+l).join('\n')+`\nTotal estimé : ${fprice(tot)}`;}

/* ================= MODE SOIRÉE LIVE (QR code + micro) ================= */
const strip=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
const STOP=new Set(['le','la','les','de','du','des','l','d','un','une','et','a']);
function aliases(){const out=[];Object.entries(S.players).forEach(([s,p])=>{const set=new Set();[p.name,p.pseudo,s.replace(/-/g,' ')].forEach(v=>{const n=strip(v);if(!n)return;set.add(n);n.split(' ').forEach(w=>{if(w.length>=3&&!STOP.has(w))set.add(w);});});
  if(s==='ouri'){set.add('houri');set.add('ouri');}set.forEach(a=>out.push([a,s]));});
  const cnt={};out.forEach(([a])=>cnt[a]=(cnt[a]||0)+1);return out.filter(([a])=>cnt[a]===1).sort((a,b)=>b[0].length-a[0].length);}
function findPlayers(t){const found=[];let txt=' '+t+' ';aliases().forEach(([a,s])=>{let i=txt.indexOf(' '+a+' ');while(i>=0){if(!found.some(f=>f.i<=i&&i<f.i+f.len))found.push({s,i,len:a.length+1});i=txt.indexOf(' '+a+' ',i+1);}});
  return found.sort((x,y)=>x.i-y.i);}
function parseVoice(raw){const t=strip(raw);const ps=findPlayers(t);const acts=[];const inGame=s=>S.live&&S.live.players&&S.live.players[s];
  if(/\b(pause)\b/.test(t))acts.push({type:'pause'});
  else if(/\b(reprise|reprend|on reprend|go|c est reparti)\b/.test(t))acts.push({type:'resume'});
  if(/niveau suivant|monte les blindes|blindes suivantes/.test(t))acts.push({type:'next'});
  if(/\b(sorti|sortie|sort|elimine|eliminee|dehors|saute|out|eject|degomme|bute)\b/.test(t)&&ps.length){const pi=t.indexOf(' par ');let victim,killer=null;
    if(pi>=0){victim=ps.find(p=>p.i<pi+1)||ps[0];killer=ps.find(p=>p.i>pi)||null;}
    else if(ps.length>=2&&/\b(a sorti|a elimine|sort|elimine|a degomme|degomme|a bute|bute|a saute)\b/.test(t)&&!/\b(est|s est)\b/.test(t)){killer=ps[0];victim=ps[1];}
    else victim=ps[0];
    if(inGame(victim.s))acts.push({type:'out',s:victim.s,by:killer&&killer.s!==victim.s&&inGame(killer.s)?killer.s:null});}
  else{if(/\b(recave|recaves|recavent|recavé|recaver|rachete|recharge|reprend une cave|une cave)\b/.test(t))ps.filter(p=>inGame(p.s)).forEach(p=>acts.push({type:'rebuy',s:p.s}));
    if(/\b(tapis|all in|allin|fait tapis)\b/.test(t))ps.filter(p=>inGame(p.s)).forEach(p=>acts.push({type:'allin',s:p.s}));}
  return acts;}
function actLabel(a){return a.type==='rebuy'?nm(a.s)+' recave':a.type==='allin'?nm(a.s)+' fait tapis':a.type==='out'?nm(a.s)+' sorti'+(a.by?' par '+nm(a.by):''):a.type==='pause'?'Pause':a.type==='resume'?'Reprise':'Niveau suivant';}
async function addLiveNote(text){if(!S.live)return;const L=JSON.parse(JSON.stringify(S.live));const acts=parseVoice(text);const c=clockState(L);
  acts.forEach(a=>{const p=a.s&&L.players[a.s];
    if(a.type==='rebuy'&&p){p.buyins++;if(p.out){p.out=false;p.outBy=null;}}
    if(a.type==='allin'&&p)p.allins=(p.allins||0)+1;
    if(a.type==='out'&&p){p.out=true;p.outBy=a.by||null;}
    if(a.type==='pause'&&c.running)L.timer={before:c.el,running:false};
    if(a.type==='resume'&&!c.running)L.timer={before:c.el,running:true,at:Date.now()};
    if(a.type==='next'){const lv=Math.min(LEVELS.length-1,c.lvl+1);L.timer={before:lv*c.dur,running:c.running,at:Date.now()};lastLvl=lv;}});
  L.notes=(L.notes||[]).concat({by:me,text:String(text).slice(0,300),at:Date.now(),acts:acts.map(actLabel)}).slice(-200);
  S.live=L;render();await saveLive(L);toast(acts.length?'✓ '+acts.map(actLabel).join(' · '):'Noté dans le journal');}
let rec=null,recOn=false;
function micSupported(){return !!(window.SpeechRecognition||window.webkitSpeechRecognition);}
function toggleMic(){const btn=$('#micBtn'),out=$('#micText');if(!micSupported()){toast('La dictée n’est pas dispo sur ce navigateur : écris ta note.');return;}
  if(recOn&&rec){rec.stop();return;}
  const R=window.SpeechRecognition||window.webkitSpeechRecognition;rec=new R();rec.lang='fr-FR';rec.interimResults=true;rec.continuous=false;rec.maxAlternatives=1;
  let finalTxt='';rec.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i];if(r.isFinal)finalTxt+=r[0].transcript;else interim+=r[0].transcript;}if(out)out.textContent=(finalTxt+interim)||'…';};
  rec.onstart=()=>{recOn=true;btn&&btn.classList.add('rec');if(out)out.textContent='Je t’écoute…';};
  rec.onerror=e=>{if(e.error==='not-allowed')toast('Autorise le micro pour dicter.');};
  rec.onend=()=>{recOn=false;btn&&btn.classList.remove('rec');const txt=finalTxt.trim();if(txt){if(out)out.textContent='« '+txt+' »';addLiveNote(txt);}else if(out)out.textContent='Appuie et parle';};
  try{rec.start();}catch(e){toast('Micro indisponible');}}
const MIC_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/></svg>';
function rLive(el){const L=S.live;
  if(!L||!L.players){el.innerHTML=`<div class="live"><h1>Mode soirée</h1><div class="empty">Pas de soirée en cours.<br><a class="btn" href="#soiree" style="margin-top:12px">Lancer une soirée</a></div>${foodHTML()}</div>`;return;}
  const c=clockState(L);const [sb,bb]=LEVELS[c.lvl];const notes=(L.notes||[]).slice().reverse();
  el.innerHTML=`<div class="live">
   <div class="lclock clock"><div class="lvl">Niveau ${c.lvl+1}</div><div class="time" id="ltime">--:--</div><div class="blinds">${sb} / ${bb}</div>
     <div class="row" style="justify-content:center;margin-top:8px"><button class="btn ghost sm" data-clk="toggle">${c.running?'Pause':'Démarrer'}</button><button class="btn ghost sm" data-clk="next">Niveau ▶</button></div></div>
   <div class="mic panel"><button class="micbtn" id="micBtn" data-act="mic" aria-label="Dicter une info">${MIC_SVG}</button><div class="mictxt"><b id="micText">${micSupported()?'Appuie et parle':'Écris ta note'}</b><small>« Hugo recave » · « Massoud sorti par Antoine » · « Shedo fait tapis » · « pause »</small></div>
     <form id="noteForm" class="row" style="flex-wrap:nowrap;margin-top:10px;width:100%"><input id="noteIn" maxlength="300" placeholder="Ou écris : bad beat de Houri sur la river…" style="flex:1;width:auto"><button class="btn sm">Noter</button></form></div>
   <div class="plist">${Object.entries(L.players).map(([s,p])=>`<div class="prow ${p.out?'out':''}"><div class="who">${av(s)}<div><b>${esc(nm(s))}</b><div class="small mute">${p.buyins} cave${p.buyins>1?'s':''} · ${p.allins||0} tapis${p.out?' · sorti'+(p.outBy?' par '+esc(nm(p.outBy)):''):''}</div></div></div>
     <div class="row" style="gap:6px;justify-content:flex-end"><button class="btn ghost sm" data-rb="${esc(s)}" data-d="1">+ Cave</button><button class="btn ghost sm" data-allin="${esc(s)}">Tapis</button>${p.out?`<button class="btn ghost sm" data-back="${esc(s)}">Revient</button>`:`<button class="btn red sm" data-out="${esc(s)}">Sorti</button>`}</div></div>`).join('')}</div>
   <div class="panel" style="margin-top:14px"><h3>Journal de la soirée</h3>${notes.length?`<div class="journal">${notes.map(n=>`<div class="jn">${av(n.by)}<div><span>${esc(n.text)}</span>${(n.acts||[]).length?`<em>${esc(n.acts.join(' · '))}</em>`:''}<time>${hhmm(n.at)}</time></div></div>`).join('')}</div>`:'<p class="mute small">Rien encore. Dicte les moments forts, ils finiront dans le débrief.</p>'}</div>
   ${foodHTML()}</div>`;
  const f=$('#noteForm');if(f)f.onsubmit=e=>{e.preventDefault();const v=$('#noteIn').value.trim();if(!v)return;$('#noteIn').value='';addLiveNote(v);};
  tickClock();}
let qrLib=null;
function loadQR(){return qrLib||(qrLib=new Promise((res,rej)=>{if(window.qrcode)return res(window.qrcode);const s=document.createElement('script');s.src='/vendor/qrcode.js';s.onload=()=>res(window.qrcode);s.onerror=rej;document.head.appendChild(s);}));}
async function showQR(){const url=location.origin+'/#live';modal(`<div style="text-align:center"><h2>Mode soirée sur ton téléphone</h2><p class="mute">Scanne, entre le code du club, et c’est parti.</p><div id="qrBox" class="qrbox">…</div><p class="small" style="margin-top:10px;word-break:break-all">${esc(url)}</p><button class="btn ghost sm" data-act="copylive">Copier le lien</button></div>`);
  try{const q=await loadQR();const g=q(0,'M');g.addData(url);g.make();$('#qrBox').innerHTML=g.createSvgTag({cellSize:6,margin:2});}catch(e){$('#qrBox').textContent='QR indisponible : utilise le lien.';}}

/* ================= NOTIFICATIONS SUR LE TÉLÉPHONE (Web Push) ================= */
const isIOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const isStandalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
let swReg=null;
if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').then(r=>{swReg=r;}).catch(()=>{});
  navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&e.data.go)location.href=e.data.go;});}
function pushOn(){try{return !!localStorage.getItem('tapis.push')&&window.Notification&&Notification.permission==='granted';}catch(e){return false;}}
function pushStatus(){if(isIOS&&!isStandalone())return 'ios-home';if(!('serviceWorker' in navigator)||!('PushManager' in window)||!window.Notification)return 'unsupported';
  if(Notification.permission==='denied')return 'denied';return pushOn()?'on':'off';}
function b64u(s){const p='='.repeat((4-s.length%4)%4);const b=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0));}
function pushModal(){const st=pushStatus();
  const body=st==='ios-home'?`<p>Sur iPhone, les notifications marchent quand Tapis Club est installé sur l'écran d'accueil :</p>
    <ol class="steps"><li>Dans Safari, touche le bouton <b>Partager</b> (le carré avec la flèche).</li><li>Choisis <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.</li><li>Ouvre Tapis Club depuis la nouvelle icône, puis reviens ici et touche <b>Activer</b>.</li></ol>`
   :st==='unsupported'?`<p>Ce navigateur ne sait pas recevoir de notifications. Sur Android, ouvre le site dans Chrome ; sur iPhone, dans Safari puis ajoute-le à l'écran d'accueil.</p>`
   :st==='denied'?`<p>Les notifications sont bloquées pour ce site. Autorise-les dans les réglages du navigateur (cadenas à côté de l'adresse, ou Réglages → Notifications sur iPhone), puis reviens ici.</p>`
   :st==='on'?`<p>C'est activé sur cet appareil. Tu reçois les nouveaux messages du chat, les parties en ligne qui démarrent et les soirées qui commencent.</p><button class="btn ghost" data-act="pushoff">Désactiver sur cet appareil</button>`
   :`<p>Tu recevras sur ce téléphone :</p><ul class="steps"><li>les nouveaux messages du chat,</li><li>les parties en ligne qui démarrent,</li><li>les soirées qui commencent.</li></ul><button class="btn" data-act="pushon">Activer les notifications</button>`;
  modal(`<h2>Notifications sur ton téléphone</h2>${body}`);}
async function enablePush(){try{
  const perm=await Notification.requestPermission();if(perm!=='granted'){toast('Notifications refusées');pushModal();return;}
  const reg=swReg||await navigator.serviceWorker.ready;
  const {data,error}=await sb.functions.invoke('notify',{body:{op:'key'}});if(error||!data||!data.key)throw error||new Error('clé');
  let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(data.key)});
  let dev;try{dev=localStorage.getItem('tapis.pushId');}catch(e){}if(!dev){dev=rid()+rid();try{localStorage.setItem('tapis.pushId',dev);}catch(e){}}
  await db.doc('push/'+dev).set({slot:me,sub:sub.toJSON(),ua:navigator.userAgent.slice(0,120),at:Date.now(),prefs:{chat:true,game:true,night:true}});
  try{localStorage.setItem('tapis.push',dev);}catch(e){}
  reg.showNotification('Tapis Club',{body:'C\u2019est bon, tu seras prévenu ici.',icon:'/icon-192.png',tag:'tapis-ok'});
  toast('Notifications activées');modal(`<h2>C'est activé</h2><p>Tu recevras les messages, les parties et les soirées sur cet appareil.</p>`);render();
 }catch(e){toast('Impossible d\u2019activer les notifications ici');}}
async function disablePush(){try{const reg=swReg||await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();if(sub)await sub.unsubscribe();
  const dev=localStorage.getItem('tapis.push');if(dev)await db.doc('push/'+dev).delete().catch(()=>{});localStorage.removeItem('tapis.push');}catch(e){}
  toast('Notifications désactivées sur cet appareil');pushModal();render();}
function notifyClub(type,extra={}){if(!sb)return;sb.functions.invoke('notify',{body:Object.assign({op:'send',type},extra)}).catch(()=>{});}

/* ================= TRANSCRIPTION DE SOIRÉE ================= */
// Le texte complet vit dans transcripts/{id} (pas chargé au démarrage) ; la soirée garde juste un résumé.
async function openTranscript(id){const n=S.nights.find(x=>x.id===id);modal(`<h2>Transcription</h2><p class="mute">Chargement…</p>`);
  const {data,error}=await sb.from('docs').select('data').eq('path','transcripts/'+id).maybeSingle();
  if(error||!data){modal(`<h2>Transcription</h2><p class="mute">Introuvable.</p>`);return;}
  const T=data.data;modal(`<h2>Transcription · ${esc(fdate(n?n.date:T.date))}</h2><p class="small mute">${esc(T.source||'')} · ${(T.words||0).toLocaleString('fr-FR')} mots · ajoutée par ${esc(nm(T.by))}</p>
   <input id="trq" placeholder="Chercher un mot (tapis, Antoine, as…)" style="width:100%;margin:8px 0">
   <div class="transcript" id="trBox">${esc(T.text)}</div>
   <div class="row" style="margin-top:12px"><button class="btn ghost sm" id="trCopy">Copier tout</button></div>`);
  const box=$('#trBox'),q=$('#trq');q.oninput=()=>{const v=q.value.trim();if(v.length<2){box.innerHTML=esc(T.text);return;}
    const re=new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
    const plain=T.text;let out='',last=0,m,c=0;while((m=re.exec(plain))&&c<500){out+=esc(T.text.slice(last,m.index))+'<mark>'+esc(T.text.slice(m.index,m.index+m[0].length))+'</mark>';last=m.index+m[0].length;c++;}
    box.innerHTML=out+esc(T.text.slice(last));const f=box.querySelector('mark');if(f)f.scrollIntoView({block:'center'});};
  $('#trCopy').onclick=()=>copyText(T.text);}
function addTranscript(id){modal(`<h2>Ajouter la transcription</h2><p class="mute">Colle le texte (Granola, notes vocales…) ou choisis un fichier .txt.</p>
  <input type="file" id="trFile" accept=".txt,.md,text/plain" style="margin:8px 0">
  <textarea id="trText" placeholder="Colle la transcription ici" style="width:100%;min-height:220px"></textarea>
  <div class="row" style="margin-top:12px"><button class="btn" id="trSave">Enregistrer</button></div>`);
  $('#trFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(f.size>2e6){toast('Fichier trop gros (2 Mo max)');return;}$('#trText').value=await f.text();};
  $('#trSave').onclick=async()=>{const txt=$('#trText').value.trim();if(txt.length<20){toast('Colle d\u2019abord la transcription');return;}
    const b=$('#trSave');b.disabled=true;b.textContent='Enregistrement…';
    try{await saveTranscript(id,txt,/granola/i.test(txt)?'Granola':'collée à la main');toast('Transcription gardée');nightDetail(id);}catch(e){b.disabled=false;b.textContent='Enregistrer';toast('Échec de l\u2019enregistrement');}};}
async function saveTranscript(id,text,source){const n=S.nights.find(x=>x.id===id);const words=(text.match(/\S+/g)||[]).length;
  const {error}=await sb.from('docs').upsert({path:'transcripts/'+id,collection:'transcripts',data:{night:id,date:n?n.date:'',source,words,text,by:me,at:Date.now()},updated_at:new Date().toISOString()});if(error)throw error;
  await db.doc('nights/'+id).update({transcript:{source,words,at:Date.now(),by:me}});}

/* ================= DÉBRIEF VISUEL ================= */
// Cartes : 'Ah' 'Td' … ; 'A?' = rang sans couleur connue ; '??' = dos.
const SUITS={h:'♥',d:'♦',c:'♣',s:'♠'};
function dCard(c,w=46){c=String(c||'??');const r=c[0]==='T'?'10':c[0],su=c[1];
  if(c==='??')return `<span class="pc back" style="--w:${w}px"></span>`;
  const sym=SUITS[su]||'';return `<span class="pc ${'hd'.includes(su)&&sym?'red':''} ${sym?'s-'+su:'nosuit'} ${r==='10'?'ten':''}" style="--w:${w}px"><span class="cr">${esc(r)}</span>${sym?`<i class="ci">${sym}</i><span class="cs">${sym}</span>`:''}</span>`;}
function nightStatsUpTo(n){const ns=sortedNights().filter(x=>String(x.date)<=String(n.date));const tot={};ns.forEach(x=>Object.entries(nightNet(x)).forEach(([s,v])=>tot[s]=(tot[s]||0)+v));return {tot,count:ns.length};}
function debriefVisual(n){const D=n.debriefData||{};const net=nightNet(n);const rows=Object.entries(net).sort((a,b)=>b[1]-a[1]);const bi=+n.buyIn||0;
  const caves=s=>bi?Math.round((+((n.entries[s]||{}).in)||0)/bi):0;const all=n.allins||{};const w=rows[0];
  const maxAbs=Math.max(1,...rows.map(r=>Math.abs(r[1])));
  const kpi=[[Object.keys(net).length,'joueurs'],[rows.reduce((a,[s])=>a+caves(s),0),'caves'],[Object.values(all).reduce((a,b)=>a+b,0),'tapis'],[eurAbs(Object.values(n.entries).reduce((a,e)=>a+(+e.in||0),0)),'sur la table']];
  const {tot,count}=nightStatsUpTo(n);const season=Object.entries(tot).sort((a,b)=>b[1]-a[1]);const smax=Math.max(1,...season.map(r=>Math.abs(r[1])));
  const hands=(D.hands||[]).map(h=>`<div class="dh"><div class="dh-top"><b>${esc(h.title)}</b>${h.tag?`<span class="tag">${esc(h.tag)}</span>`:''}</div>
     <div class="dh-play">${(h.players||[]).map(p=>`<div class="dh-p ${p.win?'win':''}">${p.s?av(p.s,'lg'):'<span class="av lg">?</span>'}<span>${esc(p.s?nm(p.s):(p.name||'?'))}</span><div class="dh-cards">${(p.cards||['??','??']).map(c=>dCard(c,42)).join('')}</div>${p.label?`<em>${esc(p.label)}</em>`:''}</div>`).join('')}
     ${h.board?`<div class="dh-board"><small>Board</small><div class="dh-cards">${h.board.map(c=>dCard(c,46)).join('')}</div></div>`:''}</div>
     <p>${esc(h.text||'')}</p></div>`).join('');
  return `<div class="dv">
   <div class="dv-hero"><div><small>Débrief de soirée</small><h2>${esc(fdate(n.date))}</h2>${n.host?`<span class="dv-host">${av(n.host)}chez ${esc(nm(n.host))}</span>`:''}</div>
     ${w?`<div class="dv-win">${av(w[0],'xl')}<span class="crown">👑</span><b>${esc(nm(w[0]))}</b><em>${eur(w[1])}</em></div>`:''}</div>
   ${D.intro?`<p class="dv-intro">${esc(D.intro)}</p>`:''}
   <div class="dv-kpis">${kpi.map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>
   <h3>Résultats</h3><div class="dv-res">${rows.map(([s,v],i)=>`<div class="dr">${av(s)}<div class="dr-n"><b>${i+1}. ${esc(nm(s))}</b><span>${caves(s)} cave${caves(s)>1?'s':''} · ${all[s]||0} tapis${s===n.phoenix?' · Phénix':''}</span></div>
     <div class="dr-bar"><i class="${v>=0?'pos':'neg'}" style="width:${Math.max(4,Math.abs(v)/maxAbs*100)}%"></i></div><em class="${v>=0?'pos':'neg'}">${eur(v)}</em></div>`).join('')}</div>
   ${hands?`<h3>Les coups de la soirée</h3><div class="dv-hands">${hands}</div>`:''}
   ${(D.tips||[]).length?`<h3>Ce qu’on peut mieux jouer</h3><div class="dv-tips">${D.tips.map((t,i)=>`<div class="dt"><span class="dt-i">${['♠','♥','♦','♣','★'][i%5]}</span><div><b>${esc(t.t)}</b><p>${esc(t.d)}</p></div></div>`).join('')}</div>`:''}
   <h3>La saison <span class="dv-num">après ${count} soirée${count>1?'s':''}</span></h3><div class="dv-res">${season.map(([s,v],i)=>`<div class="dr">${av(s)}<div class="dr-n"><b>${i+1}. ${esc(nm(s))}</b></div><div class="dr-bar"><i class="${v>=0?'pos':'neg'}" style="width:${Math.max(4,Math.abs(v)/smax*100)}%"></i></div><em class="${v>=0?'pos':'neg'}">${eur(v)}</em></div>`).join('')}</div>
   ${(D.ideas||[]).length?`<h3>Idées lancées à la table</h3><div class="dv-ideas">${D.ideas.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`:''}
   ${!n.debriefData?`<h3>Le mot de Gégé</h3><div class="debrief">${mdLite(n.debrief||'')}</div>`:''}
   ${D.gege?`<div class="dv-gege"><b>Gégé</b><span>${esc(D.gege)}</span></div>`:''}
   ${D.note?`<p class="small mute" style="margin-top:12px">${esc(D.note)}</p>`:''}
   <div class="row" style="margin-top:16px"><button class="btn ghost sm" data-copydebrief="${esc(n.id)}">Copier le texte</button>${n.transcript?`<button class="btn ghost sm" data-transcript="${esc(n.id)}">Transcription</button>`:''}<button class="btn ghost sm" data-regendebrief="${esc(n.id)}">Régénérer</button></div></div>`;}

/* ================= DÉBRIEF DE SOIRÉE ================= */
function debriefTemplate(n){const net=nightNet(n);const rows=Object.entries(net).sort((a,b)=>b[1]-a[1]);if(!rows.length)return'Pas assez de données pour un débrief.';
  const [w,wv]=rows[0],[l,lv]=rows[rows.length-1];const out=[];const bi=n.buyIn||0;
  out.push(`## Débrief du ${fdate(n.date)}${n.host?' chez '+nm(n.host):''}`);
  out.push(`**${nm(w)}** rafle la mise avec ${eur(wv)}.${n.phoenix===w?' Et il revient de loin : Phénix de la soirée.':''}`);
  if(lv<0)out.push(`**${nm(l)}** finance la soirée : ${eur(lv)}. Merci pour ta générosité.`);
  if(bi){const caves=Object.entries(n.entries).map(([s,e])=>[s,Math.round((+e.in||0)/bi)]).sort((a,b)=>b[1]-a[1]);if(caves[0]&&caves[0][1]>1)out.push(`Record de recaves : **${nm(caves[0][0])}** avec ${caves[0][1]} caves.`);}
  const al=Object.entries(n.allins||{}).sort((a,b)=>b[1]-a[1]);if(al[0])out.push(`Kamikaze du soir : **${nm(al[0][0])}**, ${al[0][1]} tapis.`);
  const kills={};(n.elims||[]).forEach(e=>{if(e.by)(kills[e.by]=kills[e.by]||[]).push(e.victim);});const k=Object.entries(kills).sort((a,b)=>b[1].length-a[1].length);
  if(k[0])out.push(`Exécuteur de la soirée : **${nm(k[0][0])}** a sorti ${k[0][1].map(nm).join(', ')}.`);
  const moments=(n.notes||[]).filter(x=>!(x.acts||[]).length||x.text.split(' ').length>4);
  if(moments.length){out.push('### Ce qu’on retiendra');moments.slice(0,8).forEach(m=>out.push('- '+m.text+' ('+nm(m.by)+')'));}
  out.push(pick(['Gégé : rendez-vous à la prochaine, et révisez vos probabilités.','Gégé : certains ont joué au poker, d’autres au loto.','Gégé : la Ceinture n’attend personne.']));
  return out.join('\n\n');}
function mdLite(t){return esc(t).replace(/^### (.*)$/gm,'<h3>$1</h3>').replace(/^## (.*)$/gm,'<h2>$1</h2>').replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/^- (.*)$/gm,'<li>$1</li>').replace(/(<li>.*<\/li>\n?)+/g,m=>'<ul>'+m+'</ul>').replace(/\n{2,}/g,'<br><br>').replace(/(<br>)+(?=<(h2|h3|ul))/g,'').replace(/(<\/(h2|h3|ul)>)(<br>)+/g,'$1');}
async function openDebrief(id,regen){const n=S.nights.find(x=>x.id===id);if(!n)return;
  if(n.debrief&&!regen){modal(debriefVisual(n),'wide');return;}
  modal(`<div class="debrief"><h2>Débrief en préparation…</h2><p class="mute">Gégé relit le journal de la soirée.</p></div>`);
  let text=null;
  try{const {data,error}=await sb.functions.invoke('debrief',{body:{id}});if(!error&&data&&data.text)text=data.text;}catch(e){}
  if(!text)text=debriefTemplate(n);
  try{await db.doc('nights/'+id).update({debrief:text});}catch(e){}
  modal(`<div class="debrief">${mdLite(text)}</div><div class="row" style="margin-top:14px"><button class="btn ghost sm" data-copydebrief="${esc(id)}">Copier</button><button class="btn ghost sm" data-regendebrief="${esc(id)}">Régénérer</button></div>`);}

/* ---------- CHAT ---------- */
/* Chat général : messages gardés (collection "chat"). Chat de table : messages en direct, affichés au-dessus du joueur. */
const QUICK=['Tu bluffes !','Couche-toi 😂','Nice hand','GG','Je sens la sueur','All-in ou rien','Gégé triche','Bien joué champion'];
let tableSays=[];const lastSay={};
function chatMsgs(){return [...store.keys()].filter(k=>k.startsWith('chat/')).map(k=>store.get(k)).filter(Boolean).sort((a,b)=>(a.at||0)-(b.at||0));}
function syncChatBar(){const bar=$('#chatBar');if(!bar)return;const t=T();const live=view==='enligne'&&t&&t.status==='playing'&&document.body.classList.contains('chatopen');const show=me&&(view==='chat'||live);
  bar.hidden=!show;bar.dataset.mode=view==='chat'?'chat':'table';document.body.classList.toggle('withbar',!!show);
  $('#chatIn').placeholder=view==='chat'?'Écris au club…':'Dis un truc à la table…';
  const q=$('#quickSay');q.hidden=view==='chat';if(view!=='chat'&&!q.childElementCount)q.innerHTML=QUICK.map(x=>`<button type="button" data-quick="${esc(x)}">${esc(x)}</button>`).join('');}
function chatSeen(){try{return +localStorage.getItem('tapis.chatSeen')||0;}catch(e){return 0;}}
function unreadMsgs(){if(view==='chat')return [];const seen=chatSeen();return chatMsgs().filter(m=>(m.at||0)>seen&&m.by!==me);}
function chatDot(){const d=$('#chatDot');
  if(view==='chat'){const last=chatMsgs().slice(-1)[0];if(last&&(last.at||0)>chatSeen()){try{localStorage.setItem('tapis.chatSeen',String(last.at));}catch(e){}}hideMsgPop();}
  const n=unreadMsgs().length;if(d){d.hidden=!n;d.textContent=n>9?'9+':n?String(n):'';}
  document.title=(n?'('+n+') ':'')+'Tapis Club';}
/* nouveaux messages : bannière + petit son + notification si l'onglet est en fond */
let chatKnown=null,popT;
function chatPing(){const a=ac();if(!a)return;const t=a.currentTime;[[660,0],[990,.12]].forEach(([f,d])=>{const o=a.createOscillator(),g=a.createGain();o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,t+d);g.gain.exponentialRampToValueAtTime(.12,t+d+.02);g.gain.exponentialRampToValueAtTime(.0001,t+d+.35);o.connect(g).connect(a.destination);o.start(t+d);o.stop(t+d+.4);});}
function hideMsgPop(){const p=$('#msgPop');if(p)p.classList.remove('on');}
function showMsgPop(html,sticky){let p=$('#msgPop');if(!p){p=document.createElement('a');p.id='msgPop';p.className='msgpop';p.href='#chat';p.setAttribute('role','status');p.addEventListener('click',()=>hideMsgPop());document.body.appendChild(p);}
  p.innerHTML=html+'<span class="go">Lire</span>';p.classList.remove('on');void p.offsetWidth;p.classList.add('on');clearTimeout(popT);if(!sticky)popT=setTimeout(hideMsgPop,9000);}
function onChatSnap(){const ms=chatMsgs();
  if(chatKnown===null){chatKnown=new Set(ms.map(m=>m.id));const u=unreadMsgs();
    if(me&&u.length&&view!=='chat'){const l=u[u.length-1];showMsgPop(`${av(l.by)}<div><b>${u.length>1?u.length+' messages non lus':'Nouveau message'}</b><span>${esc(nm(l.by))} : ${esc(String(l.text).slice(0,90))}</span></div>`,true);}
    return;}
  const fresh=ms.filter(m=>!chatKnown.has(m.id));fresh.forEach(m=>chatKnown.add(m.id));
  const others=fresh.filter(m=>m.by!==me);if(!others.length||!me)return;const l=others[others.length-1];
  if(view!=='chat'){showMsgPop(`${av(l.by)}<div><b>${esc(nm(l.by))}</b><span>${esc(String(l.text).slice(0,120))}</span></div>`);chatPing();}
  if(document.hidden&&!pushOn()&&window.Notification&&Notification.permission==='granted'){try{const n=new Notification('Tapis Club · '+nm(l.by),{body:String(l.text).slice(0,140),icon:'/icon-192.png',tag:'tapis-chat'});n.onclick=()=>{window.focus();location.hash='chat';n.close();};}catch(e){}}}
const hhmm=t=>new Date(t).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
const dday=t=>{const d=new Date(t),n=new Date();const y=new Date(n);y.setDate(n.getDate()-1);return d.toDateString()===n.toDateString()?'Aujourd’hui':d.toDateString()===y.toDateString()?'Hier':d.toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});};
function rChat(el){if(!el.querySelector('.chatlist'))el.innerHTML=`<div class="row" style="justify-content:space-between"><h1>Le chat du club</h1>${pushOn()?'':'<button class="btn ghost sm" data-act="pushmodal">Notifications sur mon téléphone</button>'}</div><div class="chatlist" id="chatList"></div>`;
  const list=$('#chatList');const atBottom=list.scrollHeight-list.scrollTop-list.clientHeight<80||!list.dataset.init;
  const ms=chatMsgs();let lastDay='';
  list.innerHTML=ms.length?ms.map(m=>{const day=dday(m.at||0);const sep=day!==lastDay?`<div class="daysep">${esc(day)}</div>`:'';lastDay=day;const mine=m.by===me;
    return sep+`<div class="msg ${mine?'mine':''}">${mine?'':av(m.by)}<div class="bub">${mine?'':`<b>${esc(nm(m.by))}</b>`}<span>${esc(m.text)}</span><time>${hhmm(m.at||0)}</time></div>${mine||isOwner?`<button class="del" data-delmsg="${esc(m.id)}" aria-label="Supprimer le message">×</button>`:''}</div>`;}).join(''):'<div class="empty">Silence radio. Lance les hostilités.</div>';
  list.dataset.init=1;if(atBottom)list.scrollTop=list.scrollHeight;}
$('#chatBar').addEventListener('submit',async e=>{e.preventDefault();const i=$('#chatIn');const text=i.value.trim().slice(0,200);if(!text||!me)return;i.value='';
  if($('#chatBar').dataset.mode==='chat'){const id=Date.now().toString(36)+rid().slice(0,6);try{await db.doc('chat/'+id).set({id,by:me,text,at:Date.now()});notifyClub('chat',{id});}catch(err){toast('Message non envoyé');i.value=text;}}
  else sayAtTable(text);});
$('#chatBar').addEventListener('click',e=>{const b=e.target.closest('[data-quick]');if(b)sayAtTable(b.dataset.quick);});
function sayAtTable(text){const id=rid();hearSay({from:me,text,id});try{fxChan&&fxChan.send({type:'broadcast',event:'say',payload:{from:me,text,id}});}catch(e){}}
const seenSay=new Set();
function hearSay(d){if(!d||!d.text||seenSay.has(d.id))return;seenSay.add(d.id);const text=String(d.text).slice(0,200),from=String(d.from||'');
  lastSay[from]={text,at:Date.now()};tableSays=tableSays.concat({from,text,at:Date.now()}).slice(-30);
  if(view==='enligne'&&tableInst){tableInst.refreshSays();setTimeout(()=>tableInst&&tableInst.refreshSays(),6200);}
  else if(T()&&T().status==='playing'&&from!==me)toast(nm(from)+' : '+text);}

/* réactions */
const seenFx=new Set();
function fly(e,who){const f=document.createElement('div');f.className='fly';f.style.left=(8+Math.random()*84)+'%';f.style.setProperty('--r',(Math.random()*80-40)+'deg');f.textContent=e;if(who){const s=document.createElement('small');s.textContent=who;f.appendChild(s);}$('#fx').appendChild(f);setTimeout(()=>f.remove(),2500);}
function react(e,from,id){if(seenFx.has(id))return;seenFx.add(id);fly(e,nm(from));if(e==='🦆')quack();if(e==='🍅')splat();}

/* ================= événements ================= */
document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-act],[data-mode],[data-prof],[data-night],[data-tog],[data-clk],[data-rb],[data-allin],[data-out],[data-back],[data-mem],[data-fire],[data-dispo],[data-choose],[data-claim],[data-delitem],[data-vote],[data-pk],[data-react],[data-delnight],[data-editnight],[data-delmem],[data-delmsg],[data-outby],[data-flip],[data-fmenu],[data-fcount],[data-fvar],[data-copydebrief],[data-regendebrief],[data-debrief],[data-transcript],[data-addtranscript]');
  if(!t)return;const d=t.dataset;
  if(d.fire!==undefined){e.stopPropagation();const m=S.memories.find(x=>x.id===d.fire);if(!m||!me)return;const f=Object.assign({},m.fires||{});if(f[me])delete f[me];else{f[me]=1;fly('🔥');}
    try{await db.doc('memories/'+m.id).set(Object.assign({},m,{fires:f}));}catch(err){toast('Échec');}if(!$('#modal').hidden)setTimeout(()=>memDetail(m.id),150);return;}
  if(d.flip!==undefined){t.classList.toggle('flipped');return;}
  if(d.fmenu){const n=$('#fnote');if(n)foodDraft.note=n.value;foodDraft.menu=foodDraft.menu===d.fmenu?'':d.fmenu;if(!JAP.compo.find(x=>x.id===foodDraft.menu)){foodDraft.counts={};foodDraft.vars={};}render();return;}
  if(d.fcount){const [id,dd]=d.fcount.split('|');const n=$('#fnote');if(n)foodDraft.note=n.value;foodDraft.counts[id]=Math.max(0,(foodDraft.counts[id]||0)+(+dd));if(!foodDraft.counts[id])delete foodDraft.counts[id];render();return;}
  if(d.fvar){const [id,v]=d.fvar.split('|');foodDraft.vars[id]=v;render();return;}
  if(d.debrief){openDebrief(d.debrief,false);return;}
  if(d.transcript){openTranscript(d.transcript);return;}
  if(d.addtranscript){addTranscript(d.addtranscript);return;}
  if(d.regendebrief){openDebrief(d.regendebrief,true);return;}
  if(d.copydebrief){const n=S.nights.find(x=>x.id===d.copydebrief);if(n&&n.debrief)copyText(n.debrief.replace(/\*\*/g,'').replace(/^#+ /gm,''));return;}
  if(d.mode){boardMode=d.mode;render();}
  else if(d.prof)openProfile(d.prof);
  else if(d.night)nightDetail(d.night);
  else if(d.mem)memDetail(d.mem);
  else if(d.tog){const i=setup.players.indexOf(d.tog);i>=0?setup.players.splice(i,1):setup.players.push(d.tog);render();}
  else if(d.clk){const L=JSON.parse(JSON.stringify(S.live));const c=clockState(L);L.timer=L.timer||{before:0,running:false};
    if(d.clk==='toggle'){ac();if(c.running){L.timer={before:c.el,running:false};}else{L.timer={before:c.el,running:true,at:Date.now()};}}
    if(d.clk==='next'||d.clk==='prev'){const lv=Math.max(0,Math.min(LEVELS.length-1,c.lvl+(d.clk==='next'?1:-1)));L.timer={before:lv*c.dur,running:c.running,at:Date.now()};lastLvl=lv;}
    if(d.clk==='fs'){const ck=$('#clock');try{document.fullscreenElement?document.exitFullscreen():ck.requestFullscreen();}catch(err){toast('Plein écran indisponible ici');}return;}
    S.live=L;render();saveLive(L);}
  else if(d.rb){const L=JSON.parse(JSON.stringify(S.live));const p=L.players[d.rb];p.buyins=Math.max(1,p.buyins+(+d.d));S.live=L;render();saveLive(L);}
  else if(d.allin){const L=JSON.parse(JSON.stringify(S.live));L.players[d.allin].allins=(L.players[d.allin].allins||0)+1;S.live=L;render();saveLive(L);fly('💣',nm(d.allin));}
  else if(d.back){const L=JSON.parse(JSON.stringify(S.live));const p=L.players[d.back];p.out=false;p.outBy=null;p.buyins++;S.live=L;render();saveLive(L);}
  else if(d.out){const ps=Object.keys(S.live.players).filter(s=>s!==d.out&&!S.live.players[s].out);modal(`<h2>${esc(nm(d.out))} est sorti</h2><p class="mute">Par qui ?</p><div class="vote" style="margin-top:12px">${ps.map(s=>`<button data-outby="${esc(s)}" data-v="${esc(d.out)}">${av(s)}<b>${esc(nm(s))}</b></button>`).join('')}<button data-outby="" data-v="${esc(d.out)}"><b>Personne en particulier</b></button></div>`);}
  else if(d.outby!==undefined){const L=JSON.parse(JSON.stringify(S.live));L.players[d.v].out=true;L.players[d.v].outBy=d.outby||null;S.live=L;closeModal();render();saveLive(L);fly('💀',nm(d.v));
    const b=belt().holder;if(d.v===b&&d.outby)toast(nm(d.outby)+' a fait tomber le champion !');}
  else if(d.dispo){const p=JSON.parse(JSON.stringify(S.planning));const x=p.dates.find(y=>y.d===d.dispo);x.votes=x.votes||{};x.votes[me]?delete x.votes[me]:x.votes[me]=1;savePlan(p);}
  else if(d.choose)savePlan({chosen:d.choose});
  else if(d.claim){const p=JSON.parse(JSON.stringify(S.planning));const it=p.items.find(y=>y.id===d.claim);it.by=it.by===me?null:me;savePlan(p);}
  else if(d.delitem){const p=JSON.parse(JSON.stringify(S.planning));p.items=p.items.filter(y=>y.id!==d.delitem);savePlan(p);}
  else if(d.vote){try{const v=Object.assign({},S.votes&&S.votes.v||{});v[me]=d.vote;S.votes={v};render();await db.doc('votes/online').set({v});}catch(err){toast('Vote non enregistré');}}
  else if(d.react){const id=rid();react(d.react,me,id);try{fxChan&&fxChan.send({type:'broadcast',event:'react',payload:{e:d.react,from:me,id}});}catch(err){}}
  else if(d.editnight){const n=S.nights.find(x=>x.id===d.editnight);if(n)nightForm({live:false,edit:n});}
  else if(d.delnight){if(t.dataset.sure){await db.doc('nights/'+d.delnight).delete();closeModal();toast('Soirée supprimée');}else{t.dataset.sure=1;t.textContent='Sûr ? Clique encore pour supprimer définitivement';}}
  else if(d.delmsg){await db.doc('chat/'+d.delmsg).delete().catch(()=>toast('Échec'));}
  else if(d.delmem){if(t.dataset.sure){await db.doc('memories/'+d.delmem).delete();closeModal();toast('Souvenir supprimé');}else{t.dataset.sure=1;t.textContent='Sûr ? Clique encore';}}
  else if(d.act)actions[d.act]&&actions[d.act](t);
});
document.addEventListener('change',e=>{if(e.target.id==='season'){season=e.target.value;render();}if(e.target.id==='buyin')setup.buyIn=Math.max(1,+e.target.value||20);if(e.target.id==='dur')setup.dur=+e.target.value;if(e.target.id==='host')setup.host=e.target.value;});
$('#meBtn').onclick=()=>me&&openProfile(me);

async function copyText(t){try{await navigator.clipboard.writeText(t);toast('Copié');}catch(e){modal('<h2>À copier</h2><textarea style="width:100%;min-height:200px">'+esc(t)+'</textarea>');}}
const actions={
  pushmodal:()=>pushModal(),
  pushon:()=>enablePush(),
  pushoff:()=>disablePush(),
  pushhide:()=>{try{localStorage.setItem('tapis.pushHide','1');}catch(e){}render();},
  notifon:async t=>{try{const r=await Notification.requestPermission();if(r==='granted'){toast('Tu seras prévenu quand le site est ouvert en fond');t.remove();new Notification('Tapis Club',{body:'C\u2019est bon, je te préviens des messages.',icon:'/icon-192.png'});}else toast('Notifications refusées');}catch(e){toast('Pas dispo sur ce navigateur');}},
  qrlive:showQR,
  copylive:()=>copyText(location.origin+'/#live'),
  mic:toggleMic,
  foodsave:async()=>{const d=foodDraft;const n=$('#fnote');if(n)d.note=n.value.slice(0,60);const o={menu:d.menu,note:d.note||'',at:Date.now()};
    if(JAP.compo.find(x=>x.id===d.menu))o.plats=Object.entries(d.counts).map(([id,k])=>{const pl=JAP.plats.find(x=>x.id===id);const r={id,k};if(pl&&pl.v)r.v=d.vars[id]||pl.v[0];return r;});
    const F=JSON.parse(JSON.stringify(FOOD()));F.orders=F.orders||{};F.orders[me]=o;try{await db.doc('food/next').set(F);toast('Commande notée');}catch(e){toast('Échec');}render();},
  foodcancel:async()=>{const F=JSON.parse(JSON.stringify(FOOD()));if(F.orders)delete F.orders[me];foodDraft=null;try{await db.doc('food/next').set(F);}catch(e){toast('Échec');}render();},
  foodcopy:()=>copyText(foodText()),
  foodreset:async t=>{if(!t.dataset.sure){t.dataset.sure=1;t.textContent='Sûr ? Ça efface les commandes de tout le monde';return;}foodDraft=null;try{await db.doc('food/next').set({resto:'japonais',orders:{},reset:Date.now()});}catch(e){toast('Échec');}render();},
  past:()=>nightForm({live:false}),
  endnight:()=>nightForm({live:true}),
  addmem:memForm,
  fullchart:()=>{modal('<h2>La courbe de la honte</h2><div class="fig" style="min-height:60vh;margin-top:12px"><svg id="bigchart"></svg></div><div class="legend" id="biglegend"></div>');drawChart($('#bigchart'),$('#biglegend'));},
  startnight:async()=>{const L={date:today(),host:setup.host||(S.planning&&S.planning.host)||'',buyIn:setup.buyIn,dur:setup.dur,timer:{before:0,running:false},players:{},started:Date.now()};
    setup.players.forEach(s=>L.players[s]={buyins:1,allins:0,out:false,outBy:null});S.live=L;lastLvl=-1;render();await saveLive(L);notifyClub('night');},
  cancelnight:t=>{if(t.dataset.sure){db.doc('live/night').delete();S.live=null;render();}else{t.dataset.sure=1;t.textContent='Sûr ? Re-clique pour tout effacer';}},
  adddate:()=>{const v=$('#newdate').value;if(!v)return;const p=JSON.parse(JSON.stringify(S.planning||{dates:[],items:[]}));p.dates=p.dates||[];if(!p.dates.find(x=>x.d===v))p.dates.push({d:v,votes:{[me]:1}});savePlan(p);},
  additem:()=>{const v=$('#newitem').value.trim();if(!v)return;const p=JSON.parse(JSON.stringify(S.planning||{dates:[],items:[]}));p.items=(p.items||[]).concat({id:rid(),label:v.slice(0,60),by:null});$('#newitem').value='';savePlan(p);},
  sit:()=>croupier('sit'),
  stand:()=>croupier('stand'),
  startgame:async t=>{t.disabled=true;await croupier('start');t.disabled=false;if(T()&&T().status==='playing')notifyClub('game');},
  practice:()=>startPractice(),
  quitpractice:()=>{stopPractice();render();},
  rematch:async t=>{t.disabled=true;t.textContent='Gégé mélange…';const ok=await croupier('rematch');if(ok){closeModal();location.hash='enligne';}else{t.disabled=false;t.textContent='Rejouer';}},
  showlast:()=>{const t=T();if(t)showResults(t);},
  abort:t=>{if(t.dataset.sure){croupier('abort');}else{t.dataset.sure=1;t.textContent='Sûr ? La partie sera perdue';}},
  leave:async t=>{if(!t.dataset.sure){t.dataset.sure=1;t.textContent='Sûr ? Re-clique pour déconnecter cet appareil';return;}await sb.rpc('leave_player');location.reload();},
  editme:()=>{const p=P(me);modal(`<h2>Mon profil</h2><label for="e-ps">Pseudo</label><input id="e-ps" maxlength="22" value="${esc(p.pseudo||'')}"><label for="e-ph">Nouvelle photo</label><input id="e-ph" type="file" accept="image/*"><div class="row" style="margin-top:16px"><button class="btn" id="e-save">Enregistrer</button></div>`);
    $('#e-save').onclick=async()=>{const b=$('#e-save');b.disabled=true;const patch={pseudo:$('#e-ps').value.trim()||p.pseudo};const f=$('#e-ph').files[0];if(f){const id=await upload(f);if(id)patch.photo=id;}try{await db.doc('players/'+me).update(patch);closeModal();toast('Profil mis à jour');}catch(e){b.disabled=false;toast('Échec');}};},
  settings:()=>{modal(`<h2>Réglages du club</h2><p class="mute small">Visible seulement par toi, l\u2019admin.</p><label for="s-code">Nouveau code secret</label><input id="s-code" maxlength="20" placeholder="TAPIS au départ"><div class="row" style="margin-top:12px"><button class="btn" id="s-save">Changer le code</button></div>
    <h3 style="margin-top:20px">Libérer une carte joueur</h3><p class="small mute">Si quelqu’un s’est trompé de nom à l’inscription.</p><div class="toggles" style="margin-top:8px">${slots().filter(s=>taken(P(s))).map(s=>`<button data-free="${esc(s)}">${esc(nm(s))}</button>`).join('')}</div>`);
    $('#s-save').onclick=async()=>{const c=$('#s-code').value.trim();if(c.length<3){toast('3 caractères minimum');return;}const {error}=await sb.rpc('set_code',{p_code:c});toast(error?'Échec : '+error.message:'Code changé. Préviens les potes !');};
    $('#sheet').querySelectorAll('[data-free]').forEach(b=>b.onclick=async()=>{const s=b.dataset.free;const {error}=await sb.rpc('free_player',{p_slot:s});toast(error?'Échec':P(s).name+' est libéré');closeModal();});}
};
async function upload(f){try{if(f.size>20*1024*1024){toast('Photo trop lourde (20 Mo max)');return null;}const blob=await shrink(f);const path=(me||'new')+'/'+rid()+'.jpg';
  const {error}=await sb.storage.from('photos').upload(path,blob,{contentType:blob.type||'image/jpeg',upsert:false});if(error){toast('Photo non envoyée');return null;}
  return sb.storage.from('photos').getPublicUrl(path).data.publicUrl;}catch(e){toast('Photo non envoyée');return null;}}
function shrink(f){return new Promise(res=>{if(!/^image\/(jpeg|png|webp)/.test(f.type)){res(f);return;}const img=new Image();const u=URL.createObjectURL(f);img.onload=()=>{const m=1600,k=Math.min(1,m/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);c.toBlob(b=>{URL.revokeObjectURL(u);res(b||f);},'image/jpeg',.85);};img.onerror=()=>res(f);img.src=u;});}

/* ================= ONBOARDING ================= */
const STATS=['BLF','LEC','PAT','CHA','TIL','TAP'];
const STAT_NAMES={BLF:'Bluff',LEC:'Lecture',PAT:'Patience',CHA:'Chatte',TIL:'Tilt',TAP:'Tapis'};
const POSTES={BLF:'BLUFFEUR',LEC:'MENTALISTE',PAT:'ROCHER',CHA:'MIRACULÉ',TIL:'TILTEUR',TAP:'KAMIKAZE'};
const SCOUT={BLF:['Ment comme il respire. Même à sa mère.','Capable de relancer avec 7-2 en te regardant droit dans les yeux.'],
  LEC:['Lit les cartes à travers le dos. On soupçonne un pacte.','Voit ton bluff avant que tu ne le décides.'],
  PAT:['Peut se coucher pendant trois heures sans cligner des yeux.','Un iceberg. Mais un iceberg qui finit souvent 4e.'],
  CHA:['Aucune technique, juste une chance indécente.','Touche la river comme d’autres touchent le loto.'],
  TIL:['Une mauvaise main et c’est la troisième guerre mondiale.','À surveiller après 23 h. Et après un bad beat. Et en général.'],
  TAP:['Connaît un seul bouton : tapis.','Joue chaque main comme si c’était la dernière. Souvent, c’est la dernière.']};
const PS_A=['Le Requin','Le Pigeon','Monsieur','Le Baron','Le Kamikaze','Le Pharaon','Le Moustique','Le Comte','Le Sorcier','Le Fantôme','Le Bulldozer','La Légende'];
const PS_B=['de la River','du Flop','au Tapis','Sans Paire','du 7-2','des Abysses','Masqué','de Minuit','qui Tilte','du Turn','à Lunettes','Fold'];
const REFUS=['Le videur te regarde de haut en bas. Non.','Même pas en rêve, champion.','Ton nom n’est pas sur la liste.','Essaie encore. Ou va jouer au Uno.','Le videur fait craquer ses doigts.'];
let ob={step:'code',slot:null,name:'',pseudo:'',photo:null,stats:null,rerolls:0};

function gate(html){setBg(GATE_BG);$('#gate').innerHTML=`<div class="box">${html}</div>`;$('#gate').hidden=false;$('#app').hidden=true;}
const BOUNCER=`<svg class="bouncer" viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="76" fill="#0a2e22" stroke="#2b1a10" stroke-width="6"/><path d="M30 160c4-34 24-50 50-50s46 16 50 50" fill="#141414"/><path d="M68 112l12 18 12-18" fill="#f6efe0"/><path d="M78 118h4l2 22h-8z" fill="#e5383b"/><ellipse cx="80" cy="70" rx="30" ry="34" fill="#c98a5c"/><path d="M50 60c0-22 60-22 60 0v-8c0-14-60-14-60 0z" fill="#141414"/><rect x="52" y="64" width="24" height="12" rx="4" fill="#141414"/><rect x="84" y="64" width="24" height="12" rx="4" fill="#141414"/><path d="M76 68h8" stroke="#141414" stroke-width="3"/><path d="M70 92q10 5 20 0" stroke="#7a4a2c" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M112 76c6 0 6 10 0 10" fill="#c98a5c"/><path d="M114 78c4 2 4 8 0 10" stroke="#f2c14e" stroke-width="2" fill="none"/></svg>`;
function obCode(){gate(`<img src="logo.webp" alt="Tapis Club" class="gatelogo"><div class="bouncer-sm">${BOUNCER}</div><h1>Halte. T’es sur la liste ?</h1><p class="mute">Réservé aux habitués. Le code.</p>
  <form id="codef"><input class="codein" id="code" autocomplete="off" autocapitalize="characters" aria-label="Code secret"><button class="btn" style="width:100%">Entrer</button></form><p id="refus" class="mute" style="min-height:1.5em;margin-top:12px"></p>`);
  $('#code').focus();
  $('#codef').onsubmit=async e=>{e.preventDefault();const c=$('#code').value;const {data:ok}=await sb.rpc('check_code',{p_code:c});
    if(ok){clubCode=c;next();}else{const b=$('#gate .box');b.classList.remove('shake');void b.offsetWidth;b.classList.add('shake');$('#refus').textContent=pick(REFUS);}};}
let sessionOk=false;
function obWho(){const ss=slots();gate(`<h1>Montre ta carte</h1><p class="mute">Retourne celle à ton nom.</p>
  <div class="pick">${ss.map(s=>{const p=P(s);return `<button data-claim-slot="${esc(s)}" class="${p.photo?'hasph':''}" style="${p.photo?`background-image:linear-gradient(180deg,transparent 45%,rgba(0,0,0,.85)),url('${safeUrl(p.photo)}')`:''}">${esc(p.name)}<small>${taken(p)?esc(p.pseudo||'déjà signé'):'libre'}</small></button>`;}).join('')}</div>
  <details ${ss.length?"":"open"}><summary class="mute">Je ne suis pas dans la liste</summary><form id="newf" class="row" style="margin-top:10px"><input id="newname" maxlength="24" placeholder="Ton prénom" style="flex:1;width:auto"><button class="btn sm">Créer ma carte</button></form></details>`);
  $('#gate').querySelectorAll('[data-claim-slot]').forEach(b=>b.onclick=()=>{const s=b.dataset.claimSlot;const p=P(s);
    if(taken(p))return obItsMe(s);
    ob.slot=s;ob.name=p.name;ob.photo=p.photo||null;ob.step='pseudo';obPseudo();});
  $('#newf').onsubmit=e=>{e.preventDefault();const n=$('#newname').value.trim();if(!n)return;let s=slugify(n);while(S.players[s])s+='-'+Math.floor(Math.random()*9);ob.slot=s;ob.name=n;ob.photo=null;ob.isNew=true;obPseudo();};}
function obItsMe(s){const p=P(s);gate(`<h1>C’est bien toi ?</h1><div style="margin:18px 0">${futCard(p,{flip:false})}</div>
  <div class="row" style="justify-content:center"><button class="btn ghost" id="notme">Non, retour</button><button class="btn" id="itsme">Oui, c’est moi</button></div>`);
  setTimeout(()=>$('.fut')&&$('.fut').classList.add('flip'),200);
  $('#notme').onclick=obWho;
  $('#itsme').onclick=async()=>{const b=$('#itsme');b.disabled=true;b.textContent='Entrée…';const {error}=await sb.rpc('claim_player',{p_slot:s,p_code:clubCode,p_profile:{}});
    if(error){b.disabled=false;b.textContent='Oui, c’est moi';toast('Échec : '+error.message);return;}
    me=s;await loadAll();toast('Re-bonjour '+nm(s));enter();};}
function obPseudo(){gate(`<h1>Salut ${esc(ob.name)}.<br>Ton nom de joueur ?</h1><p class="mute">C’est lui qu’on gravera sur la Ceinture.</p>
  <form id="psf"><input id="ps" maxlength="22" value="${esc(ob.pseudo)}" placeholder="Le Requin du Flop" style="font-size:22px;text-align:center;margin-top:16px">
  <div class="row" style="margin-top:12px;justify-content:center"><button type="button" class="btn ghost" id="insp">Inspire-moi</button><button class="btn">Suivant</button></div></form>`);
  $('#insp').onclick=()=>{$('#ps').value=pick(PS_A)+' '+pick(PS_B);};
  $('#psf').onsubmit=e=>{e.preventDefault();const v=$('#ps').value.trim();if(!v){$('#ps').value=pick(PS_A)+' '+pick(PS_B);return;}ob.pseudo=v;obPhoto();};}
function obPhoto(){gate(`<h1>Ta tête de joueur</h1><p class="mute">La pire photo possible, c’est plus drôle.</p>
  ${ob.photo?'<p style="color:var(--gold);font-weight:700">L\u2019organisateur t\u2019a déjà fait un portrait. Garde-le ou change-le.</p>':''}<div id="phprev" class="av" style="width:150px;height:150px;margin:18px auto;font-size:60px;${ob.photo?`background-image:url('${safeUrl(ob.photo)}')`:''}">${ob.photo?'':esc(ob.pseudo[0]||'?')}</div>
  <input id="phin" type="file" accept="image/*">
  <div class="row" style="margin-top:14px;justify-content:center"><button class="btn ghost" id="skip">${ob.photo?'Sans photo':'Plus tard'}</button><button class="btn" id="phok" ${!ob.photo?'disabled':''}>${ob.photo?'Garder ce portrait':'Suivant'}</button></div>`);
  const inp=$('#phin');inp.onchange=()=>{const f=inp.files[0];if(f){ob.file=f;$('#phprev').style.backgroundImage=`url('${URL.createObjectURL(f)}')`;$('#phprev').textContent='';$('#phok').disabled=false;$('#phok').textContent='Suivant';}};
  $('#skip').onclick=()=>{ob.photo=null;ob.file=null;obScan();};
  $('#phok').onclick=()=>obScan();}
function rollStats(){const st={};STATS.forEach(k=>st[k]=35+Math.floor(Math.random()*64));const top=STATS.slice().sort((a,b)=>st[b]-st[a])[0];
  const ovr=Math.round((st.BLF+st.LEC+st.PAT+st.CHA+(100-st.TIL)*.6+st.TAP*.6)/4.8);return{stats:st,ovr:Math.max(40,Math.min(97,ovr)),poste:POSTES[top],scout:pick(SCOUT[top])};}
function obScan(){const lines=['Analyse de tes tics nerveux…','Calcul de ton taux de mauvaise foi…','Comptage de tes recaves imaginaires…','Interrogatoire de tes adversaires…','Le scout prend des notes…'];
  gate(`<h1>Le scout t’analyse</h1><div class="scan"><div class="bar"></div></div><p class="mute" id="scanl">${lines[0]}</p>`);let i=0;const iv=setInterval(()=>{i++;if(i>=lines.length){clearInterval(iv);ob.stats=rollStats();obCard();return;}$('#scanl').textContent=lines[i];},650);}
function obCard(){const p=Object.assign({name:ob.name,pseudo:ob.pseudo,photo:ob.photo},ob.stats);
  gate(`<h1>Ta carte officielle</h1><div style="margin:18px 0">${futCard(p,{flip:false})}</div><p class="scout">« ${esc(p.scout)} »<br><span class="small">— le scout</span></p>
  <p class="small mute" style="margin-top:8px">${STATS.map(k=>k+' '+STAT_NAMES[k]).join(' · ')}</p>
  <div class="row" style="justify-content:center;margin-top:16px"><button class="btn ghost" id="reroll">${ob.rerolls>=2?'Le scout est parti':'Contester la note'}</button><button class="btn" id="sign">Signer au club</button></div><p id="rmsg" class="mute small" style="min-height:1.4em;margin-top:8px"></p>`);
  setTimeout(()=>$('.fut')&&$('.fut').classList.add('flip'),250);
  $('#reroll').onclick=()=>{if(ob.rerolls>=2){$('#rmsg').textContent='Le scout a quitté le bâtiment. Ta note est définitive.';return;}ob.rerolls++;$('#rmsg').textContent=ob.rerolls===1?'Le scout soupire et recompte…':'Dernière fois. Il commence à s’énerver.';setTimeout(()=>{ob.stats=rollStats();obCard();},700);};
  $('#sign').onclick=async()=>{const b=$('#sign');b.disabled=true;b.textContent='Signature…';
    const profile=Object.assign({name:ob.name,pseudo:ob.pseudo,photo:ob.file?null:(ob.photo||null),joined:Date.now()},ob.stats);
    const {error}=await sb.rpc('claim_player',{p_slot:ob.slot,p_code:clubCode,p_profile:profile});
    if(error){b.disabled=false;b.textContent='Signer au club';toast(/prise/.test(error.message)?'Cette carte vient d\u2019être prise':'Échec : '+error.message);if(/prise/.test(error.message)){ob.step='who';obWho();}return;}
    me=ob.slot;await loadAll();
    if(ob.file){const url=await upload(ob.file);if(url){try{await db.doc('players/'+me).update({photo:url});}catch(e){}}}
    for(let i=0;i<14;i++)setTimeout(()=>fly(pick(['🃏','💰','🔥','♠️','♥️'])),i*90);setTimeout(enter,900);};}
function enter(){window.scrollTo(0,0);$('#gate').hidden=true;$('#app').hidden=false;route();}
function next(){
  const mine=Object.entries(S.players).find(([,p])=>owned(p));
  if(mine){me=mine[0];return enter();}
  if(!clubCode)return obCode();
  ob.step='who';obWho();
}

/* ================= base de données (Supabase) ================= */
/* Une table "docs" (chemin -> JSON) + temps réel : même interface que la V1. */
const store=new Map();const subs=new Set();
const colOf=p=>p.split('/').slice(0,-1).join('/');
function snapDoc(p){const d=store.get(p);return{id:p.split('/').pop(),exists:!!d,data:()=>d,metadata:{fromCache:false}};}
function emit(path){subs.forEach(f=>f(path));}
function docRef(path){return{path,id:path.split('/').pop(),
  get:async()=>snapDoc(path),
  set:async data=>{store.set(path,data);emit(path);const {error}=await sb.from('docs').upsert({path,collection:colOf(path),data,updated_at:new Date().toISOString()});if(error){throw {code:error.code||'refusé',message:error.message};}},
  update:async patch=>{const cur=store.get(path);if(!cur)throw {code:'invalid_argument'};const data=Object.assign({},cur,patch);store.set(path,data);emit(path);const {error}=await sb.from('docs').update({data,updated_at:new Date().toISOString()}).eq('path',path);if(error)throw {code:error.code||'refusé'};},
  delete:async()=>{store.delete(path);emit(path);const {error}=await sb.from('docs').delete().eq('path',path);if(error)throw {code:error.code||'refusé'};},
  onSnapshot:(fn)=>{const f=p=>{if(p===path||p==='*')fn(snapDoc(path));};subs.add(f);f('*');return()=>subs.delete(f);}};}
function colRef(col){return{onSnapshot:(fn)=>{const f=p=>{if(p==='*'||colOf(p)===col){const docs=[...store.keys()].filter(k=>colOf(k)===col).sort().map(snapDoc);fn({docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false}});}};subs.add(f);f('*');return()=>subs.delete(f);}};}
db={doc:docRef,collection:colRef};
async function loadAll(){const {data,error}=await sb.from('docs').select('path,data').not('path','like','transcripts/%').not('path','like','push/%');if(error)throw error;store.clear();(data||[]).forEach(r=>store.set(r.path,r.data));emit('*');}

/* ================= démarrage ================= */
gate(`<img src="logo.webp" alt="Tapis Club" class="gatelogo spin"><p class="mute">Le videur vérifie la liste…</p>`);
(async()=>{
  if(new URLSearchParams(location.search).has('demo')){window.__tapis={S,render,store,onChatSnap,setMe:v=>{me=v;}};me='toi';S.players={toi:{name:'Toi',pseudo:'Toi'}};$('#gate').hidden=true;$('#app').hidden=false;location.hash='enligne';route();setTimeout(startPractice,50);return;}
  if(!SUPABASE_URL||/XXXX/.test(SUPABASE_URL)){gate(`${BOUNCER}<h1>Tapis Club</h1><p class="mute">Le club n’est pas encore branché à sa base (config.js).</p>`);return;}
  sb=createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
  let {data:{session}}=await sb.auth.getSession();
  if(!session){const r=await sb.auth.signInAnonymously();if(r.error){gate(`${BOUNCER}<h1>Tapis Club</h1><p class="mute">Connexion impossible : ${esc(r.error.message)}</p>`);return;}session=r.data.session;}
  uid=session.user.id;
  try{await loadAll();}catch(e){gate(`${BOUNCER}<h1>Tapis Club</h1><p class="mute">La base ne répond pas. Recharge la page.</p>`);return;}
  sb.from('docs').select('path').limit(1);
  const {data:adm}=await sb.rpc('am_admin');isOwner=!!adm;
  sb.channel('docs').on('postgres_changes',{event:'*',schema:'public',table:'docs'},p=>{
    if(p.eventType==='DELETE'){const k=p.old&&p.old.path;if(k){store.delete(k);emit(k);}}else{const r=p.new;if(/^(transcripts|push)\//.test(String(r.path)))return;store.set(r.path,r.data);emit(r.path);}
  }).subscribe(st=>{if(st==='SUBSCRIBED'&&me)loadAll().catch(()=>{});});
  sb.channel('holes').on('postgres_changes',{event:'*',schema:'public',table:'hole_cards'},()=>{myCardsHand=-1;fetchMine();}).subscribe();
  fxChan=sb.channel('tapis-fx',{config:{broadcast:{self:false}}}).on('broadcast',{event:'react'},({payload:d})=>{if(d&&d.e)react(String(d.e).slice(0,4),String(d.from||''),String(d.id||rid()));}).on('broadcast',{event:'say'},({payload:d})=>hearSay(d)).subscribe();
  db.collection('players').onSnapshot(s=>{const o={};s.docs.forEach(d=>o[d.id]=d.data());S.players=o;render();});
  db.collection('nights').onSnapshot(s=>{S.nights=s.docs.map(d=>Object.assign({id:d.id},d.data()));render();});
  db.collection('memories').onSnapshot(s=>{S.memories=s.docs.map(d=>Object.assign({id:d.id},d.data()));render();});
  db.collection('onlineResults').onSnapshot(s=>{S.results=s.docs.map(d=>d.data());render();});
  db.collection('chat').onSnapshot(()=>{render();onChatSnap();});
  db.doc('planning/next').onSnapshot(s=>{S.planning=s.exists?s.data():null;render();});
  db.doc('food/next').onSnapshot(()=>{if(view==='planning'||view==='live')render();});
  db.doc('live/night').onSnapshot(s=>{S.live=s.exists?s.data():null;render();});
  db.doc('votes/online').onSnapshot(s=>{S.votes=s.exists?s.data():null;render();});
  db.doc('online/table').onSnapshot(s=>{const v=s.exists?s.data():null;const was=S.table;S.table=v;onTable(was);});
  next();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&me)loadAll().catch(()=>{});});
})();
function onTable(was){render();if(!me)return;fetchMine();const t=T();
  if(t&&t.status==='finished'&&was&&was.status==='playing'&&view==='enligne')setTimeout(()=>showResults(t),900);
  if(t&&t.status==='playing'&&was&&was.status!=='playing'&&document.querySelector('#sheet [data-results]'))closeModal();
  if(t&&t.gege&&(!was||!was.gege||was.gege.at!==t.gege.at))gegeSays(t.gege.line);}
function gegeSays(line){const b=document.getElementById('gegeBubble');if(!b)return;b.textContent=line.replace(/\b[a-z0-9-]{2,}\b/g,m=>S.players[m]?nm(m):m);b.classList.remove('pop');void b.offsetWidth;b.classList.add('pop');}
/* Gégé n'a pas d'horloge : les pages ouvertes le réveillent quand il faut */
/* filet de sécurité : si le temps réel décroche, on relit la table toutes les 4 s pendant une partie */
setInterval(async()=>{const t=T();if(!sb||!me||!t||t.status!=='playing'||document.hidden)return;
  try{const {data}=await sb.from('docs').select('data').eq('path','online/table').maybeSingle();if(data&&data.data&&(data.data.updated||0)>(t.updated||0)){const was=S.table;S.table=data.data;store.set('online/table',data.data);onTable(was);}}catch(e){}},4000);
let lastTick=0;
setInterval(()=>{const t=T();if(!me||!t||t.status!=='playing'||document.hidden)return;const h=t.hand;const now=Date.now();
  const lim=(t.turnMs||30000)+(((t.bank||{})[h&&h.toAct])??60000)+2000;
  const due=!h||(h.need==='deal'&&now-(h.doneAt||0)>4700)||(h.toAct&&!h.need&&now-(h.turnAt||0)>lim)||(h.runout&&h.need&&h.need!=='deal'&&now-(h.runAt||0)>1800);
  if(due&&now-lastTick>(h&&h.runout?1200:2500)){lastTick=now;croupier('tick');}},1000);
}
